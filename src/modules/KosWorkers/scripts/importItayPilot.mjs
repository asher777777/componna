import { createRequire } from 'module';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const require = createRequire(import.meta.url);
const admin = require('../../../../functions/node_modules/firebase-admin/lib/index.js');
const sharp = require('../../../../functions/node_modules/sharp');

const TARGET_PROJECT_ID = 'glowmanage';
const TARGET_BUCKET = 'glowmanage.firebasestorage.app';
const WORKER_ID = 'itay_reception';

const WORKER_DIR = 'C:/workers/דיוד';
const JOURNEY_UI_DIR = 'G:/האחסון שלי/מנהל עסקים/רכיבי הUI של המערכת';
const JOURNEY_PUBLIC_DIR = path.join(JOURNEY_UI_DIR, 'public/journey-export');

const app = admin.initializeApp(
  {
    credential: admin.credential.applicationDefault(),
    projectId: TARGET_PROJECT_ID,
    storageBucket: TARGET_BUCKET,
  },
  'import-itay-pilot'
);

const db = app.firestore();
const bucket = app.storage().bucket(TARGET_BUCKET);

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.mp4': 'video/mp4',
    '.json': 'application/json',
    '.txt': 'text/plain; charset=utf-8',
  };
  return map[ext] || 'application/octet-stream';
}

async function stripStudioBackgroundToTransparentWebp(localPath) {
  const { data, info } = await sharp(localPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const px = new Uint8Array(data);

  // Sample corner average as studio backdrop color (light neutral studio wall)
  const sampleIdx = [0, (w - 1) * 4, ((h - 1) * w) * 4, ((h - 1) * w + (w - 1)) * 4];
  let bgR = 0, bgG = 0, bgB = 0;
  for (const i of sampleIdx) {
    bgR += px[i];
    bgG += px[i + 1];
    bgB += px[i + 2];
  }
  bgR /= sampleIdx.length;
  bgG /= sampleIdx.length;
  bgB /= sampleIdx.length;

  const isNeutralLightBg = (idx) => {
    const r = px[idx], g = px[idx + 1], b = px[idx + 2];
    const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    return dist < 52 && sat < 26 && luma > 168;
  };

  // Flood-fill from all 4 image edges so white shirt inside the dark suit is NEVER touched!
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;

  const tryEnqueue = (x, y) => {
    const pos = y * w + x;
    if (visited[pos]) return;
    if (isNeutralLightBg(pos * 4)) {
      visited[pos] = 1;
      queue[tail++] = pos;
    }
  };

  for (let x = 0; x < w; x++) {
    tryEnqueue(x, 0);
    // Only seed bottom corners (left 18% and right 18%) so a white shirt touching the bottom center is never flooded
    if (x < w * 0.18 || x > w * 0.82) {
      tryEnqueue(x, h - 1);
    }
  }
  for (let y = 0; y < h; y++) {
    tryEnqueue(0, y);
    tryEnqueue(w - 1, y);
  }

  while (head < tail) {
    const pos = queue[head++];
    const x = pos % w;
    const y = (pos - x) / w;
    px[pos * 4 + 3] = 0; // transparent

    if (x > 0) tryEnqueue(x - 1, y);
    if (x < w - 1) tryEnqueue(x + 1, y);
    if (y > 0) tryEnqueue(x, y - 1);
    if (y < h - 1) tryEnqueue(x, y + 1);
  }

  // Soft 1px feathering on boundary pixels touching transparent pixels
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const pos = y * w + x;
      if (visited[pos]) continue;
      if (visited[pos - 1] || visited[pos + 1] || visited[pos - w] || visited[pos + w]) {
        const idx = pos * 4;
        const luma = 0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2];
        const sat = Math.max(px[idx], px[idx + 1], px[idx + 2]) - Math.min(px[idx], px[idx + 1], px[idx + 2]);
        if (luma > 170 && sat < 30) {
          px[idx + 3] = Math.round(px[idx + 3] * 0.25);
        }
      }
    }
  }

  return sharp(Buffer.from(px), { raw: { width: w, height: h, channels: 4 } })
    .webp({ quality: 90, alphaQuality: 100 })
    .toBuffer();
}

async function uploadLocalFile(localPath, storageRelPath, stripBackground = false) {
  if (!fs.existsSync(localPath)) return '';
  const storagePath = `tenants/_public/workers/${WORKER_ID}/${storageRelPath}`;
  const token = crypto.randomUUID();
  const buf = stripBackground
    ? await stripStudioBackgroundToTransparentWebp(localPath)
    : fs.readFileSync(localPath);
  const fileRef = bucket.file(storagePath);
  await fileRef.save(buf, {
    resumable: false,
    contentType: stripBackground ? 'image/webp' : getContentType(localPath),
    metadata: {
      metadata: {
        firebaseStorageDownloadTokens: token,
        workerId: WORKER_ID,
      },
    },
  });
  return `https://firebasestorage.googleapis.com/v0/b/${TARGET_BUCKET}/o/${encodeURIComponent(storagePath)}?alt=media&token=${token}`;
}

function readJsonSafe(p) {
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf-8'));
}

async function main() {
  console.log('[importItayPilot] Starting upload of Itay Levi assets to glowmanage...');
  const profileJson = readJsonSafe(path.join(WORKER_DIR, 'profile.json')) || {};
  const uiManifest = readJsonSafe(path.join(WORKER_DIR, 'client-ui-manifest.json')) || {};
  const journeyJson = readJsonSafe(path.join(JOURNEY_UI_DIR, 'journey-export/journey.json')) || { steps: [] };

  // 1. Upload 7 lookbook poses + office background
  const poseFiles = [
    'headshot_front_webp.webp',
    'headshot_side_profile_webp.webp',
    'headshot_three_quarter_left_webp.webp',
    'half_body_neutral_webp.webp',
    'half_body_expressive_webp.webp',
    'full_body_front_webp.webp',
    'full_body_dynamic_webp.webp',
  ];
  const poseUrls = {};
  for (const f of poseFiles) {
    const url = await uploadLocalFile(path.join(WORKER_DIR, f), `lookbook/${f}`, true);
    if (url) poseUrls[f] = url;
  }
  const rightShotUrl = await uploadLocalFile(
    path.join(JOURNEY_PUBLIC_DIR, 'shots/headshot_three_quarter_right_webp.webp'),
    'lookbook/headshot_three_quarter_right_webp.webp',
    true
  );
  const officeBgUrl = await uploadLocalFile(
    path.join(WORKER_DIR, 'רקע המשרד.jpg'),
    'lookbook/office_background.jpg'
  );

  // 2. Upload SVG design-system icons
  const designIcons = {};
  const iconsDir = path.join(WORKER_DIR, 'design-system/icons');
  if (fs.existsSync(iconsDir)) {
    for (const f of fs.readdirSync(iconsDir)) {
      if (!f.endsWith('.svg')) continue;
      const key = f.replace(/\.svg$/i, '');
      designIcons[key] = await uploadLocalFile(path.join(iconsDir, f), `icons/${f}`);
    }
  }

  // 3. Upload 5 Journey Scene images + 6 Journey audio files
  const sceneUrls = [];
  const sceneUrlMap = {};
  for (let i = 1; i <= 5; i++) {
    const url = await uploadLocalFile(
      path.join(JOURNEY_PUBLIC_DIR, `scenes/${i}.webp`),
      `scenes/${i}.webp`
    );
    if (url) {
      sceneUrls.push(url);
      sceneUrlMap[`/journey-export/scenes/${i}.webp`] = url;
    }
  }

  const journeyAudioMap = {};
  const jAudioDir = path.join(JOURNEY_PUBLIC_DIR, 'audio');
  if (fs.existsSync(jAudioDir)) {
    for (const f of fs.readdirSync(jAudioDir)) {
      if (!f.endsWith('.wav')) continue;
      const url = await uploadLocalFile(path.join(jAudioDir, f), `journey_audio/${f}`);
      if (url) journeyAudioMap[`/journey-export/audio/${f}`] = url;
    }
  }

  // 4. Upload all 9 segments from c:\workers\דיוד\segments
  const segmentsDir = path.join(WORKER_DIR, 'segments');
  const segments = [];
  const uiReelsById = new Map((uiManifest.reels || []).map((r) => [r.segmentId, r]));

  if (fs.existsSync(segmentsDir)) {
    for (const segId of fs.readdirSync(segmentsDir)) {
      const segFull = path.join(segmentsDir, segId);
      if (!fs.statSync(segFull).isDirectory()) continue;
      const director = readJsonSafe(path.join(segFull, 'director.json')) || {};
      const reelMeta = uiReelsById.get(segId) || {};

      let imgUrl = '';
      if (fs.existsSync(path.join(segFull, 'image.jpg'))) {
        imgUrl = await uploadLocalFile(path.join(segFull, 'image.jpg'), `segments/${segId}/image.jpg`);
      } else if (fs.existsSync(path.join(segFull, 'image.svg'))) {
        imgUrl = await uploadLocalFile(path.join(segFull, 'image.svg'), `segments/${segId}/image.svg`);
      }

      const iconUrl = fs.existsSync(path.join(segFull, 'icon.svg'))
        ? await uploadLocalFile(path.join(segFull, 'icon.svg'), `segments/${segId}/icon.svg`)
        : undefined;
      const audioUrl = fs.existsSync(path.join(segFull, 'audio.wav'))
        ? await uploadLocalFile(path.join(segFull, 'audio.wav'), `segments/${segId}/audio.wav`)
        : undefined;
      const videoUrl = fs.existsSync(path.join(segFull, 'video.mp4'))
        ? await uploadLocalFile(path.join(segFull, 'video.mp4'), `segments/${segId}/video.mp4`)
        : undefined;

      let spokenText = String(director?.spokenDialogueMeta?.text || reelMeta.spokenText || '').trim();
      // Fix truncated intro sentence and gender slashes from legacy export
      if (segId === 'seg_intro' && spokenText.endsWith('פשוט לח')) {
        spokenText =
          'ברוכים הבאים למשרד של קושאן — אינטראקציה שהיא נכס. אני איתי לוי, פקיד קבלה ומנהל משרד. התפקיד שלי הוא להקשיב לאתגרים שלכם, לענות ברמת מומחה ולייצר עבורכם נכסים דיגיטליים חיים. כשתרצו להתחיל, פשוט לחצו על הפעמון או כתבו לי מה תרצו לבנות היום.';
      }
      spokenText = spokenText.replace(/מפיק\/ה/g, 'מפיק').replace(/שומר\/ת/g, 'שומר');

      segments.push({
        segmentId: segId,
        title: String(director.title || reelMeta.title || segId),
        sceneRole: String(reelMeta.sceneRole || segId),
        spokenText,
        imageUrl: imgUrl || officeBgUrl,
        ...(iconUrl ? { iconUrl } : {}),
        ...(audioUrl ? { audioUrl } : {}),
        ...(videoUrl ? { videoUrl } : {}),
        directorMode: director?.directorInstructions?.directorMode || '',
        actingDirection: director?.directorInstructions?.actingDirection || '',
        idleBehavior: director?.directorInstructions?.idleBehavior || '',
        subtitleCards: Array.isArray(director?.subtitleCards) ? director.subtitleCards : [],
      });
    }
  }

  // 5. Rewrite journey steps with glowmanage URLs
  const journeySteps = (journeyJson.steps || []).map((st) => ({
    ...st,
    presenterImage: sceneUrlMap[st.presenterImage] || poseUrls['headshot_front_webp.webp'] || '',
    ...(st.audioUrl && journeyAudioMap[st.audioUrl] ? { audioUrl: journeyAudioMap[st.audioUrl] } : {}),
  }));

  // 6. Clean quickServerActions (fix truncated labels from legacy export)
  const quickServerActions = [
    {
      id: 'qa_market_intel',
      labelHe: 'סריקת שוק ומתחרים בזמן אמת',
      iconKey: 'sparkles',
      borderHex: '#34d399',
      bgHex: 'rgba(15, 23, 42, 0.72)',
      targetSegmentId: 'seg_market_research',
      functionCallName: 'kushan_run_market_intelligence',
      toolType: 'market_research',
      promptHint: 'סריקת מתחרים קיימים, השוואת הצעות ערך וזיהוי פערים מיידיים לקהל היעד.',
      whatsappCommand: 'מחקר שוק',
    },
    {
      id: 'qa_visual_brand',
      labelHe: 'שדרוג שפה חזותית ומותג',
      iconKey: 'briefcase',
      borderHex: '#14b8a6',
      bgHex: 'rgba(15, 23, 42, 0.72)',
      targetSegmentId: 'seg_visual_upgrade',
      functionCallName: 'kushan_upgrade_visual_brand',
      toolType: 'visual_upgrade',
      promptHint: 'ניתוח זהות קיימת והפקת ערכת מיתוג משודרגת הכוללת צבעים, טיפוגרפיה ומסר.',
      whatsappCommand: 'מיתוג מחדש',
    },
    {
      id: 'qa_landing_asset',
      labelHe: 'בניית עמוד נחיתה אוטונומי ממיר',
      iconKey: 'smartphone',
      borderHex: '#34d399',
      bgHex: 'rgba(15, 23, 42, 0.72)',
      targetSegmentId: 'seg_landing_page',
      functionCallName: 'kushan_build_landing_asset',
      toolType: 'landing_page',
      promptHint: 'הפיכת שיחה או פלייר לנכס דיגיטלי חי עם טופס לידים תוך שניות.',
      whatsappCommand: 'צור עמוד',
    },
    {
      id: 'qa_asset_review',
      labelHe: 'סקירת הנכסים ויתרת המשרד',
      iconKey: 'shield',
      borderHex: '#fbbf24',
      bgHex: 'rgba(15, 23, 42, 0.72)',
      targetSegmentId: 'seg_asset_review',
      functionCallName: 'getTenantOfficeBillingOverview',
      toolType: 'asset_review',
      promptHint: 'בדיקת כל הנכסים שכבר נבנו, מצב העובדים ויתרת ההשבחה במשרד.',
      whatsappCommand: 'מצב משרד',
    },
    {
      id: 'qa_bell_guidance',
      labelHe: 'איך הופכים כל אינטראקציה לנכס?',
      iconKey: 'lightbulb',
      borderHex: '#10b981',
      bgHex: 'rgba(15, 23, 42, 0.76)',
      targetSegmentId: 'seg_bell_prompt',
      functionCallName: 'kushan_office_tour',
      toolType: 'dialogue',
      promptHint: 'הסבר ברור על מתודולוגיית המשרד הדיגיטלי ושילוב צוות העובדים.',
      whatsappCommand: 'תפריט',
    },
  ];

  // 7. Extract structured knowledgeCollections from profile.json
  const knowledgeCollections = {};
  if (profileJson.collections && typeof profileJson.collections === 'object') {
    for (const [colKey, items] of Object.entries(profileJson.collections)) {
      if (!Array.isArray(items)) continue;
      knowledgeCollections[colKey] = items.map((it, idx) => ({
        id: String(it.id || `${colKey}_${idx}`),
        titleHe: String(it.title || it.topic || colKey),
        contentHe: String(it.content || it.summary || it.description || ''),
        tags: Array.isArray(it.tags) ? it.tags : [],
      }));
    }
  }

  const workerBundle = {
    workerId: WORKER_ID,
    schemaVersion: '4.0-kosun26',
    status: 'active',
    identity: {
      nameHe: 'איתי לוי',
      nameEn: 'Itay Levi',
      roleTitleHe: 'פקיד קבלה ומנהל משרד',
      roleTitleEn: 'Receptionist & Digital Office Manager',
      department: 'ניהול משרד ואדמיניסטרציה',
      gender: 'male',
      tagline: 'כל אינטראקציה הופכת לנכס דיגיטלי חי — משיחת קבלה ועד צוות עובדים שלם',
      bio: String(profileJson.bio || 'איתי לוי מנהל את קבלת הפנים של המשרד הדיגיטלי, מרכז את הנכסים ומנתב כל משימה למומחה הנכון בצוות.'),
      motto: 'אינטראקציה שהיא נכס',
      voiceName: String(profileJson.voiceName || 'Fenrir'),
      ttsModel: String(profileJson.ttsModel || 'gemini-3.8-flash-tts'),
      headerTitle: 'איתי לוי - פקיד קבלה ומנהל משרד',
      availabilityLabel: 'מחובר ומחכה לך',
      welcomeTitleLine1: 'ברוכים הבאים',
      welcomeTitleLine2: 'למשרד הדיגיטלי שלי',
      welcomeSubtitle: 'איזה כיף לפגוש אותך! ספר לי במה נוכל לקדם ולהשביח את העסק שלך היום.',
      primaryCtaLabel: 'מתחילים שיחה',
      voicePlaceholder: 'כתוב או הקלט: היי איתי, אני צריך...',
    },
    theme: uiManifest.theme || {
      primaryHex: '#10b981',
      secondaryHex: '#14b8a6',
      accentHex: '#34d399',
      backdropHex: '#071917',
      surfaceHex: '#0f2926',
      textOnAccentHex: '#041422',
      glowRgba: 'rgba(52, 211, 153, 0.42)',
      scrimCss: 'linear-gradient(180deg, rgba(7, 25, 23, 0.72) 0%, rgba(7, 25, 23, 0.25) 38%, rgba(7, 25, 23, 0.92) 100%)',
    },
    media: {
      avatarImageUrl: poseUrls['headshot_front_webp.webp'] || '',
      officeBackgroundUrl: officeBgUrl,
      shots: {
        greeting: poseUrls['headshot_front_webp.webp'] || '',
        enthusiastic: poseUrls['half_body_expressive_webp.webp'] || '',
        listening: poseUrls['half_body_neutral_webp.webp'] || '',
        empathy: rightShotUrl || poseUrls['headshot_side_profile_webp.webp'] || '',
        explaining: poseUrls['headshot_three_quarter_left_webp.webp'] || '',
        closing: poseUrls['full_body_dynamic_webp.webp'] || poseUrls['full_body_front_webp.webp'] || '',
      },
      scenes: sceneUrls,
      designIcons,
    },
    painPoints: [
      'לקוחות שפונים לעסק נתקלים בדף ריק או בהמתנה ארוכה — וכל אינטראקציה כזו אובדת במקום להפוך לנכס',
      'בעל העסק מבזבז שעות בתיאום בין מערכות מפוזרות (אתר, וואטסאפ, CRM, חשבוניות) במקום לנהל צמיחה',
      'חוסר בשקיפות: לא ברור מה נבנה החודש, אילו מסמכים נחתמו ומה באמת מניב תוצאות',
    ],
    uniqueMechanism:
      'אצלנו ה-AI הוא המערכת עצמה: איתי מקבל כל פנייה במשרד הדיגיטלי (name.kosun.pro), מתעד אותה כנכס, ומפעיל בלחיצה את צוות המומחים המגויסים שלך.',
    commercial: {
      agentId: 'office_base',
      monthlyPriceILS: 89,
      includedActionsLabelHe: 'סאב-דומיין אישי, כרטיס ביקור חי, משרד ניהול אחורי, 1GB אחסון ועד 50,000 בקשות שרת',
      storageBonusGB: 1,
      includedInBundles: ['starter', 'growth', 'pro', 'all_in'],
    },
    interAgentHandoffs: [
      {
        targetAgentId: 'branding_agent',
        targetWorkerNameHe: 'סוכן מיתוג ותוכן',
        triggerScenarioHe: 'מיתוג מחדש, לוגו ובניית עמודי תדמית',
        handoffMessageHe: 'כדי להפיק לך לוגו, תמונות אווירה ודפים מלאים — אני מעביר אותך לסוכן המיתוג שלנו.',
      },
      {
        targetAgentId: 'crm_agent',
        targetWorkerNameHe: 'סוכן קשרי לקוחות (CRM)',
        triggerScenarioHe: 'דפי נחיתה, איסוף לידים ואוטומציות וואטסאפ',
        handoffMessageHe: 'לאיסוף לידים חמים ושמירה אוטומטית על קשר בוואטסאפ — כדאי לצרף את סוכן קשרי הלקוחות.',
      },
      {
        targetAgentId: 'accounting_agent',
        targetWorkerNameHe: 'מנהל חשבון וגבייה',
        triggerScenarioHe: 'סליקת קשר, גבייה אוטומטית והפקת קבלות',
        handoffMessageHe: 'כדי לחבר סליקה ולהוציא קבלות אוטומטית מהמשרד — מנהל החשבון שלנו יטפל בזה.',
      },
    ],
    quickServerActions,
    segments,
    journeySteps,
    knowledgeCollections,
    systemPrompts: {
      corePersonaPrompt:
        'אתה איתי לוי, פקיד הקבלה ומנהל המשרד הדיגיטלי במערכת KOSUN ("אינטראקציה שהיא נכס"). אתה מדבר בעברית טבעית, חמה, סמכותית וישירה בגובה העיניים. לעולם אל תזכיר "טוקנים", "פרומפטים" או "מודל AI" — דבר רק על המשרד, הצוות והנכסים הדיגיטליים.',
      userQaPrompt:
        'ענה על שאלת הלקוח בצורה תמציתית ומעשית, תן ערך מיידי, והסבר איזה נכס ניתן להפיק כבר עכשיו במשרד.',
      objectionPrompt:
        'אם הלקוח חושש מעלות או מהתחייבות: הדגש שבקושאן אין התחייבות ואין מינוס, היתרה מוגנת, וכל מסמך ודף שנוצרים נשארים בבעלות מלאה של הלקוח.',
      handoffPrompt:
        'כאשר הלקוח מבקש מיתוג/לוגו הפנה לסוכן המיתוג (₪178); לדפי נחיתה ולידים הפנה לסוכן קשרי הלקוחות (₪141); למספר וואטסאפ פרטי הפנה למוקדנית הפרטית (₪185); לסליקה וקבלות הפנה למנהל החשבון (₪111).',
    },
    updatedAtIso: new Date().toISOString(),
  };

  await db.collection('tenants').doc('_public').collection('workers').doc(WORKER_ID).set(workerBundle, { merge: true });
  console.log(`[importItayPilot] SUCCESS! Published tenants/_public/workers/${WORKER_ID} with ${segments.length} segments, ${sceneUrls.length} scenes, ${Object.keys(designIcons).length} icons.`);
  process.exit(0);
}

main().catch((err) => {
  console.error('[importItayPilot] FAILED:', err);
  process.exit(1);
});
