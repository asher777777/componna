import { createRequire } from 'module';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const require = createRequire(import.meta.url);
const admin = require('../../../../functions/node_modules/firebase-admin/lib/index.js');

const TARGET_PROJECT_ID = 'glowmanage';
const TARGET_BUCKET = 'glowmanage.firebasestorage.app';
const WORKER_ID = 'koby_crm';

const KOBY_DIR =
  process.argv[2] ||
  'C:/Users/ovt57/.gemini/antigravity/brain/3ec04360-93b3-4a21-a1b0-ec368ac05930/scratch/koby_extract';

const app = admin.initializeApp(
  {
    credential: admin.credential.applicationDefault(),
    projectId: TARGET_PROJECT_ID,
    storageBucket: TARGET_BUCKET,
  },
  'import-koby-worker'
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
  };
  return map[ext] || 'application/octet-stream';
}

async function uploadLocalFile(localPath, storageRelPath) {
  if (!fs.existsSync(localPath)) {
    console.warn(`[importKobyWorker] Missing file: ${localPath}`);
    return '';
  }
  const storagePath = `tenants/_public/workers/${WORKER_ID}/${storageRelPath}`;
  const token = crypto.randomUUID();
  const buf = fs.readFileSync(localPath);
  const fileRef = bucket.file(storagePath);
  await fileRef.save(buf, {
    resumable: false,
    contentType: getContentType(localPath),
    metadata: {
      metadata: {
        firebaseStorageDownloadTokens: token,
        workerId: WORKER_ID,
      },
    },
  });
  return `https://firebasestorage.googleapis.com/v0/b/${TARGET_BUCKET}/o/${encodeURIComponent(storagePath)}?alt=media&token=${token}`;
}

async function main() {
  console.log(`[importKobyWorker] Reading Koby kit from: ${KOBY_DIR}`);
  const manifestPath = path.join(KOBY_DIR, 'manifest.json');
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf-8'))
    : {};

  // 1. Upload master & shots
  const masterUrl = await uploadLocalFile(path.join(KOBY_DIR, 'master.jpg'), 'master.jpg');
  const shotNames = ['idle', 'happy', 'empathy', 'explaining', 'thinking', 'closing'];
  const shotUrls = {};
  for (const s of shotNames) {
    shotUrls[s] = await uploadLocalFile(path.join(KOBY_DIR, 'shots', `${s}.jpg`), `shots/${s}.jpg`);
  }

  // 2. Upload videos & welcome audio
  const welcomeMp4Url = await uploadLocalFile(path.join(KOBY_DIR, 'welcome.mp4'), 'welcome.mp4');
  const entryLoopMp4Url = await uploadLocalFile(path.join(KOBY_DIR, 'entry_loop.mp4'), 'entry_loop.mp4');
  const waitingLoopMp4Url = await uploadLocalFile(path.join(KOBY_DIR, 'waiting_loop.mp4'), 'waiting_loop.mp4');
  const welcomeWavUrl = await uploadLocalFile(path.join(KOBY_DIR, 'welcome.wav'), 'welcome.wav');

  const introText =
    String(manifest.intro_text || '').trim() ||
    'היי, איזה כיף שנפגשנו! אני קובי, ואני כאן כדי להפוך את הלקוחות שלכם למעורבים ונאמנים יותר. אני בונה עבורכם אוטומציות חכמות בוואטספ וברשתות החברתיות, מנהל ומטפח את הקהילות הדיגיטליות שלכם, וחוסך לכם עשרות שעות עבודה יקרות.';

  const workerBundle = {
    workerId: WORKER_ID,
    schemaVersion: '4.0-kosun26',
    status: 'active',
    displayMode: {
      hasDisplayPage: true,
      displayPageTitleHe: 'קהילות, וואטסאפ ולידים — קובי',
      displayRoute: '/crm-groups',
    },
    backofficeMode: {
      enabled: true,
      capabilitiesHe: [
        'ניהול לקוחות ולידים (CRM 360)',
        'אוטומציות וואטסאפ ובוטים',
        'ניהול קהילות וקבוצות',
        'פילוח לקוחות ושימור',
      ],
    },
    identity: {
      nameHe: 'קובי',
      nameEn: 'Koby',
      roleTitleHe: 'מנהל קשרי לקוחות, אוטומציות וואטסאפ וקהילות',
      roleTitleEn: 'CRM, WhatsApp Automations & Community Manager',
      department: 'קשרי לקוחות, וואטסאפ וקהילות',
      gender: 'male',
      tagline: 'אוטומציות חכמות בוואטסאפ וברשתות, ניהול קהילות ושימור לקוחות ללא מאמץ',
      bio: `${manifest.persona_style || ''} ${introText}`.trim(),
      motto: 'כל פנייה הופכת לקשר ארוך טווח',
      voiceName: String(manifest.voice || 'Puck'),
      ttsModel: 'gemini-3.8-flash-tts',
      headerTitle: 'קובי — סוכן קשרי לקוחות ואוטומציות',
      availabilityLabel: 'מחובר לזרימות הוואטסאפ וה-CRM',
      welcomeTitleLine1: 'שלום, כאן קובי',
      welcomeTitleLine2: 'מרכז ה-CRM והאוטומציות',
      welcomeSubtitle: 'מוכנים להפוך את הלקוחות שלכם למעורבים ונאמנים יותר ולחסוך עשרות שעות עבודה?',
      primaryCtaLabel: 'בואו נחבר אוטומציות',
      voicePlaceholder: 'דבר או כתוב אל קובי: איך לחבר וואטסאפ ולידים...',
    },
    theme: {
      primaryHex: '#2563eb',
      secondaryHex: '#06b6d4',
      accentHex: '#38bdf8',
      backdropHex: '#071226',
      surfaceHex: '#0f1d36',
      textOnAccentHex: '#041422',
      glowRgba: 'rgba(56, 189, 248, 0.42)',
      scrimCss: 'linear-gradient(180deg, rgba(7, 18, 38, 0.72) 0%, rgba(7, 18, 38, 0.25) 38%, rgba(7, 18, 38, 0.92) 100%)',
    },
    media: {
      avatarImageUrl: shotUrls.happy || masterUrl,
      officeBackgroundUrl: masterUrl || shotUrls.idle,
      shots: {
        greeting: shotUrls.happy || masterUrl,
        enthusiastic: shotUrls.happy || masterUrl,
        listening: shotUrls.idle || masterUrl,
        empathy: shotUrls.empathy || shotUrls.idle,
        explaining: shotUrls.explaining || masterUrl,
        closing: shotUrls.closing || shotUrls.happy,
      },
      scenes: [masterUrl, shotUrls.idle, shotUrls.explaining, shotUrls.closing].filter(Boolean),
      designIcons: {},
    },
    painPoints: [
      'לידים נכנסים מוואטסאפ ומרשתות חברתיות ונופלים בין הכיסאות כי אין מעקב אוטומטי',
      'בעל העסק מבזבז שעות על מענה חוזר לשאלות נפוצות במקום לנהל צמיחה',
      'לקוחות קיימים שוכחים מהעסק כי אין מערכת שימור, קהילה ומעקב מסודר',
    ],
    uniqueMechanism:
      'קובי מחבר את הוואטסאפ, הרשתות החברתיות והטפסים ישירות ל-CRM חי, ומפעיל אוטומציות שימור וקהילה שעובדות 24/7.',
    commercial: {
      agentId: 'crm_agent',
      monthlyPriceILS: 141,
      includedActionsLabelHe: 'CRM 360, אוטומציות וואטסאפ ורשתות, ניהול קהילות ושימור לקוחות',
      storageBonusGB: 2,
      includedInBundles: ['growth', 'pro', 'all_in'],
    },
    interAgentHandoffs: [
      {
        targetAgentId: 'office_base',
        targetWorkerNameHe: 'איתי לוי — מנהל המשרד',
        triggerScenarioHe: 'הגדרות כלליות, פתיחת חשבון וניהול נכסים',
        handoffMessageHe: 'אעביר אותך לאיתי לוי שידאג להגדרות המשרד שלך.',
      },
      {
        targetAgentId: 'branding_agent',
        targetWorkerNameHe: 'יוני — סוכן מיתוג וקריאייטיב',
        triggerScenarioHe: 'עיצוב דף נחיתה, לוגו ושדרוג מותג',
        handoffMessageHe: 'בשביל דף נחיתה מעוצב ושפה חזותית חדה — יוני מסטודיו המיתוג יטפל בזה.',
      },
    ],
    quickServerActions: [
      {
        id: 'qa_koby_whatsapp_flow',
        labelHe: 'תכנון אוטומציית וואטסאפ ולידים',
        iconKey: 'smartphone',
        borderHex: '#38bdf8',
        bgHex: 'rgba(15, 23, 42, 0.72)',
        targetSegmentId: 'seg_whatsapp_flow',
        functionCallName: 'koby_plan_whatsapp_automation',
        toolType: 'dialogue',
        promptHint: 'בניית זרימת מענה אוטומטי, תיוג לידים ושמירת קשר רציף בוואטסאפ.',
        whatsappCommand: 'אוטומציה',
      },
      {
        id: 'qa_koby_landing_leads',
        labelHe: 'בניית דף לכידת לידים מסונכרן CRM',
        iconKey: 'sparkles',
        borderHex: '#34d399',
        bgHex: 'rgba(15, 23, 42, 0.72)',
        targetSegmentId: 'seg_landing_leads',
        functionCallName: 'kushan_build_landing_asset',
        toolType: 'landing_page',
        promptHint: 'יצירת דף נחיתה עם טופס שמכניס כל פנייה ישירות ל-CRM ולוואטסאפ.',
        whatsappCommand: 'דף לידים',
      },
      {
        id: 'qa_koby_market_community',
        labelHe: 'ניתוח קהל יעד ואסטרטגיית קהילה',
        iconKey: 'briefcase',
        borderHex: '#60a5fa',
        bgHex: 'rgba(15, 23, 42, 0.72)',
        targetSegmentId: 'seg_community',
        functionCallName: 'kushan_run_market_intelligence',
        toolType: 'market_research',
        promptHint: 'איתור ערוצי הקהל שלך ובניית תוכנית מעורבות ללקוחות קיימים.',
        whatsappCommand: 'קהילה',
      },
      {
        id: 'qa_koby_intro',
        labelHe: 'הכירו את המשרד של קובי',
        iconKey: 'lightbulb',
        borderHex: '#fbbf24',
        bgHex: 'rgba(15, 23, 42, 0.76)',
        targetSegmentId: 'seg_intro',
        functionCallName: 'koby_office_intro',
        toolType: 'dialogue',
        promptHint: 'איך קובי חוסך שעות עבודה והופך כל פנייה ללקוח נאמן.',
        whatsappCommand: 'מי זה קובי',
      },
    ],
    segments: [
      {
        segmentId: 'seg_intro',
        title: 'היכרות עם קובי — אוטומציות ו-CRM',
        sceneRole: 'intro',
        spokenText: introText,
        imageUrl: shotUrls.happy || masterUrl,
        videoUrl: welcomeMp4Url,
        audioUrl: welcomeWavUrl,
        directorMode: 'tech_presenter',
        actingDirection: 'חיוך חם ונגיש, טון טכנולוגי ברור ובטוח.',
      },
      {
        segmentId: 'seg_whatsapp_flow',
        title: 'אוטומציות חכמות בוואטסאפ וברשתות',
        sceneRole: 'whatsapp_automation',
        spokenText: 'בוא נבנה תרשים זרימה חכם שעונה ללקוחות תוך שניות בוואטסאפ, מתייג אותם ב-CRM ודואג שאף ליד לא יתקרר.',
        imageUrl: shotUrls.explaining || masterUrl,
        videoUrl: entryLoopMp4Url || welcomeMp4Url,
        directorMode: 'explaining',
      },
      {
        segmentId: 'seg_community',
        title: 'ניהול וטיפוח קהילות דיגיטליות',
        sceneRole: 'community',
        spokenText: 'קהילה חיה שומרת על הלקוחות שלך מחוברים ומעורבים — בוא נתאים את המסרים והקבוצות לקהל שלך.',
        imageUrl: shotUrls.thinking || masterUrl,
        videoUrl: waitingLoopMp4Url || entryLoopMp4Url,
        directorMode: 'analytical',
      },
      {
        segmentId: 'seg_landing_leads',
        title: 'דף לידים מחובר ל-CRM',
        sceneRole: 'landing_page',
        spokenText: 'כל טופס שנמלא בדף עובר אוטומטית לכרטיס הלקוח ולזרימת הוואטסאפ שלך.',
        imageUrl: shotUrls.closing || masterUrl,
        videoUrl: welcomeMp4Url || entryLoopMp4Url,
        directorMode: 'closing',
      },
    ],
    journeySteps: [
      {
        id: 'step_koby_1',
        widgetType: 'entry',
        titleHe: 'איזה תהליך לקוחות הכי חשוב לך להפוך לאוטומטי?',
        descriptionHe: 'בחר את המסלול שקובי יקים עבורך:',
        presenterImage: shotUrls.happy || masterUrl,
        audioUrl: welcomeWavUrl,
        options: [
          { value: 'whatsapp_bot', title: 'מענה ואוטומציות בוואטסאפ', subtitle: 'תגובה מיידית 24/7 וניתוב לידים' },
          { value: 'crm_pipeline', title: 'סדר בלקוחות ובלידים (CRM)', subtitle: 'כרטיס לקוח ותיעוד מלא' },
          { value: 'community_hub', title: 'טיפוח קהילה ושימור', subtitle: 'שמירה על מעורבות ומכירות חוזרות' },
        ],
      },
      {
        id: 'step_koby_2',
        widgetType: 'cards',
        titleHe: 'באילו ערוצים הלקוחות פונים אליך היום?',
        descriptionHe: 'כתוב בקצרה (וואטסאפ, אינסטגרם, פייסבוק, אתר) כדי שקובי יתאים את הזרימה.',
        presenterImage: shotUrls.explaining || masterUrl,
      },
      {
        id: 'step_koby_3',
        widgetType: 'proposal',
        titleHe: 'המשרד של קובי מוכן לחבר את הלקוחות שלך',
        descriptionHe: 'הפעל את קובי כחלק מהצוות שלך ותתחיל לנהל אוטומציות וקהילות ממקום אחד.',
        presenterImage: shotUrls.closing || masterUrl,
      },
    ],
    knowledgeCollections: {},
    systemPrompts: {
      corePersonaPrompt:
        'אתה קובי, איש טכנולוגיה עדכני, חם ונגיש, המנהל את ה-CRM, אוטומציות הוואטסאפ והקהילות במערכת KOSUN. דבר בעברית טבעית, ברורה ומעשית על חיסכון בזמן, שימור לקוחות ואוטומציות חכמות. לעולם אל תזכיר "טוקנים" או "מודל AI".',
      userQaPrompt:
        'ענה על שאלת הלקוח בצורה פרקטית, הצע זרימת אוטומציה או שימור קונקרטית, והפנה לפעולה בתפריט המשרד.',
      objectionPrompt:
        'הסבר שהחיבור פשוט ומהיר, לא דורש ידע טכני, וחוסך עשרות שעות של מענה ידני ולידים אבודים.',
      handoffPrompt:
        'לעיצוב מיתוג ודפים הפנה ליוני; להגדרות משרד כלליות הפנה לאיתי לוי.',
    },
    updatedAtIso: new Date().toISOString(),
  };

  await db.collection('tenants').doc('_public').collection('workers').doc(WORKER_ID).set(workerBundle, { merge: true });
  console.log(`[importKobyWorker] SUCCESS! Published tenants/_public/workers/${WORKER_ID}`);
  process.exit(0);
}

main().catch((err) => {
  console.error('[importKobyWorker] FAILED:', err);
  process.exit(1);
});
