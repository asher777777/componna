import { createRequire } from 'module';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const require = createRequire(import.meta.url);
const admin = require('../../../../functions/node_modules/firebase-admin/lib/index.js');

const TARGET_PROJECT_ID = 'glowmanage';
const TARGET_BUCKET = 'glowmanage.firebasestorage.app';
const WORKER_ID = 'yony_branding';

const YONY_DIR =
  process.argv[2] ||
  'C:/Users/ovt57/.gemini/antigravity/brain/3ec04360-93b3-4a21-a1b0-ec368ac05930/scratch/yony_extract';

const app = admin.initializeApp(
  {
    credential: admin.credential.applicationDefault(),
    projectId: TARGET_PROJECT_ID,
    storageBucket: TARGET_BUCKET,
  },
  'import-yony-worker'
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
    console.warn(`[importYonyWorker] Missing file: ${localPath}`);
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
  console.log(`[importYonyWorker] Reading Yony kit from: ${YONY_DIR}`);
  const manifestPath = path.join(YONY_DIR, 'manifest.json');
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf-8'))
    : {};

  // 1. Upload master & shots
  const masterUrl = await uploadLocalFile(path.join(YONY_DIR, 'master.jpg'), 'master.jpg');
  const shotNames = ['idle', 'happy', 'empathy', 'explaining', 'thinking', 'closing'];
  const shotUrls = {};
  for (const s of shotNames) {
    shotUrls[s] = await uploadLocalFile(path.join(YONY_DIR, 'shots', `${s}.jpg`), `shots/${s}.jpg`);
  }

  // 2. Upload videos & welcome audio
  const welcomeMp4Url = await uploadLocalFile(path.join(YONY_DIR, 'welcome.mp4'), 'welcome.mp4');
  const entryLoopMp4Url = await uploadLocalFile(path.join(YONY_DIR, 'entry_loop.mp4'), 'entry_loop.mp4');
  const waitingLoopMp4Url = await uploadLocalFile(path.join(YONY_DIR, 'waiting_loop.mp4'), 'waiting_loop.mp4');
  const welcomeWavUrl = await uploadLocalFile(path.join(YONY_DIR, 'welcome.wav'), 'welcome.wav');

  const introText =
    String(manifest.intro_text || '').trim() ||
    'שלום! שמי יוני, ואני כאן כדי לעזור לעסק שלכם לבלוט מעל כולם ברשת. אני בונה עבורכם מיתוג דיגיטלי שלם – מלוגו ודפי נחיתה ועד תוכן מדויק, והכל מבוסס על מחקרי שוק מעמיקים.';

  const workerBundle = {
    workerId: WORKER_ID,
    schemaVersion: '4.0-kosun26',
    status: 'active',
    displayMode: {
      hasDisplayPage: true,
      displayPageTitleHe: 'סטודיו המיתוג והנכסים של יוני',
      displayRoute: '/brand-dna',
    },
    backofficeMode: {
      enabled: true,
      capabilitiesHe: [
        'בניית זהות מותג ולוגו',
        'שדרוג שפה חזותית',
        'מחקר מתחרים ושוק',
        'בניית עמודי נחיתה ממותגים',
      ],
    },
    identity: {
      nameHe: 'יוני',
      nameEn: 'Yony',
      roleTitleHe: 'מעצב קריאייטיב ומנהל מותג דיגיטלי',
      roleTitleEn: 'Creative Designer & Digital Brand Manager',
      department: 'מיתוג, קריאייטיב ונכסי דיגיטל',
      gender: 'male',
      tagline: 'מיתוג דיגיטלי שלם — מלוגו ודפי נחיתה ועד תוכן מדויק שמבוסס על מחקרי שוק',
      bio: `${manifest.persona_style || ''} ${introText}`.trim(),
      motto: 'נראות מקצועית שמביאה תוצאות',
      voiceName: String(manifest.voice || 'Puck'),
      ttsModel: 'gemini-3.8-flash-tts',
      headerTitle: 'יוני — סוכן מיתוג וקריאייטיב',
      availabilityLabel: 'זמין בסטודיו הדיגיטלי',
      welcomeTitleLine1: 'שלום, כאן יוני',
      welcomeTitleLine2: 'הסטודיו למיתוג דיגיטלי',
      welcomeSubtitle: 'מוכנים לקחת את המותג שלכם שלב אחד קדימה ולבלוט מעל כולם ברשת?',
      primaryCtaLabel: 'בואו נמתג את העסק',
      voicePlaceholder: 'דבר או כתוב אל יוני: אני רוצה לשדרג את המיתוג...',
    },
    theme: {
      primaryHex: '#6366f1',
      secondaryHex: '#0ea5e9',
      accentHex: '#38bdf8',
      backdropHex: '#090d1a',
      surfaceHex: '#111827',
      textOnAccentHex: '#041422',
      glowRgba: 'rgba(56, 189, 248, 0.42)',
      scrimCss: 'linear-gradient(180deg, rgba(9, 13, 26, 0.72) 0%, rgba(9, 13, 26, 0.25) 38%, rgba(9, 13, 26, 0.92) 100%)',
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
      'העסק נראה חובבני או לא אחיד ברשת, ולקוחות פוטנציאליים מתמקחים על מחיר במקום לראות ערך',
      'בזבוז זמן יקר מול ספקים מפוזרים על לוגו, עיצובים, דפי נחיתה ותוכן שלא מדבר באותה שפה',
      'אתר או דף נחיתה שלא מבליטים את הייחודיות של העסק מול המתחרים',
    ],
    uniqueMechanism:
      'יוני מחבר מחקר שוק מעמיק עם עיצוב מודרני ואלגנטי, ומפיק לעסק זהות מותג שלמה, פלטת צבעים ודפי נחיתה ממירים תוך דקות.',
    commercial: {
      agentId: 'branding_agent',
      monthlyPriceILS: 199,
      monthlyPageLimit: 5,
      includedActionsLabelHe: 'עד 5 עמודים בחודש + ספר מותג + 1GB אחסון KosCloud',
      storageBonusGB: 1,
      includedInBundles: ['starter', 'growth', 'pro', 'all_in'],
    },
    interAgentHandoffs: [
      {
        targetAgentId: 'office_base',
        targetWorkerNameHe: 'איתי לוי — מנהל המשרד',
        triggerScenarioHe: 'הגדרות משרד כלליות, דומיין, יתרת מטבעות וניהול נכסים',
        handoffMessageHe: 'אעביר אותך לאיתי לוי שידאג להגדרות המשרד, הדומיין והנכסים שלך.',
      },
      {
        targetAgentId: 'crm_agent',
        targetWorkerNameHe: 'קובי — סוכן CRM, וואטסאפ וקהילות',
        triggerScenarioHe: 'חיבור טפסי הלידים מדפי הנחיתה ל-CRM, אוטומציות וואטסאפ 24/7 וקהילות לקוחות',
        handoffMessageHe: 'אחרי שבנינו דף נחיתה ומיתוג חזק, קובי ידאג שכל ליד ייכנס אוטומטית ל-CRM ויקבל מענה מיידי בוואטסאפ.',
      },
      {
        targetAgentId: 'accounting_agent',
        targetWorkerNameHe: 'שרית — מנהלת החשבונות הדיגיטלית',
        triggerScenarioHe: 'סליקת אשראי, קישורי תשלום, הפקת קבלות וחשבוניות אוטומטיות ללקוחות',
        handoffMessageHe: 'לסליקה, קישורי תשלום והפקת קבלות וחשבוניות אוטומטיות — שרית מנהלת החשבונות הדיגיטלית תסגור לך את הפינה.',
      },
    ],
    quickServerActions: [
      {
        id: 'qa_yony_visual_brand',
        labelHe: 'שדרוג שפה חזותית וזהות מותג',
        iconKey: 'briefcase',
        borderHex: '#38bdf8',
        bgHex: 'rgba(15, 23, 42, 0.72)',
        targetSegmentId: 'seg_visual_upgrade',
        functionCallName: 'kushan_upgrade_visual_brand',
        toolType: 'visual_upgrade',
        promptHint: 'גיבוש Brand DNA, פלטת צבעים, טון דיבור, לוגו וזהות עסקית שמבליטים את העסק.',
        whatsappCommand: 'מיתוג מחדש',
      },
      {
        id: 'qa_yony_market_research',
        labelHe: 'מחקר שוק ומתחרים למותג',
        iconKey: 'sparkles',
        borderHex: '#818cf8',
        bgHex: 'rgba(15, 23, 42, 0.72)',
        targetSegmentId: 'seg_market_research',
        functionCallName: 'kushan_run_market_intelligence',
        toolType: 'market_research',
        promptHint: 'מיפוי מתחרים ברשת, ניתוח בידול ומציאת יתרון תחרותי שנשמר כנכס במשרד.',
        whatsappCommand: 'מחקר שוק',
      },
      {
        id: 'qa_yony_landing_asset',
        labelHe: 'בניית עמוד נחיתה ממותג',
        iconKey: 'smartphone',
        borderHex: '#34d399',
        bgHex: 'rgba(15, 23, 42, 0.72)',
        targetSegmentId: 'seg_landing_page',
        functionCallName: 'kushan_build_landing_asset',
        toolType: 'landing_page',
        promptHint: 'הפיכת זהות המותג שלך לדף נחיתה חד, ממיר ומחובר אוטומטית ל-CRM של קובי.',
        whatsappCommand: 'צור עמוד',
      },
      {
        id: 'qa_yony_intro',
        labelHe: 'הכירו את הסטודיו של יוני',
        iconKey: 'lightbulb',
        borderHex: '#fbbf24',
        bgHex: 'rgba(15, 23, 42, 0.76)',
        targetSegmentId: 'seg_intro',
        functionCallName: 'yony_studio_intro',
        toolType: 'dialogue',
        promptHint: 'איך מיתוג דיגיטלי שלם חוסך זמן מול ספקים ומביא לקוחות איכותיים יותר.',
        whatsappCommand: 'מי זה יוני',
      },
    ],
    segments: [
      {
        segmentId: 'seg_intro',
        title: 'היכרות עם יוני — סטודיו המיתוג',
        sceneRole: 'intro',
        spokenText: introText,
        imageUrl: shotUrls.happy || masterUrl,
        videoUrl: welcomeMp4Url,
        audioUrl: welcomeWavUrl,
        directorMode: 'studio_presenter',
        actingDirection: 'חיוך בטוח, מבט ישיר למצלמה, אנרגיה קריאייטיבית ומזמינה.',
      },
      {
        segmentId: 'seg_visual_upgrade',
        title: 'שדרוג שפה חזותית וזהות מותג',
        sceneRole: 'visual_upgrade',
        spokenText: 'בוא נבנה לעסק שלך שפה חזותית אחידה ומודרנית — מלוגו ופלטת צבעים ועד תוכן מדויק שמושך את הלקוחות הנכונים.',
        imageUrl: shotUrls.explaining || masterUrl,
        videoUrl: entryLoopMp4Url || welcomeMp4Url,
        directorMode: 'explaining',
      },
      {
        segmentId: 'seg_market_research',
        title: 'מחקר שוק ומתחרים',
        sceneRole: 'market_research',
        spokenText: 'מיתוג חזק מתחיל במחקר שוק מעמיק. בוא נבדוק מה המתחרים שלך עושים ואיך נגרום לך לבלוט מעל כולם.',
        imageUrl: shotUrls.thinking || masterUrl,
        videoUrl: waitingLoopMp4Url || entryLoopMp4Url,
        directorMode: 'analytical',
      },
      {
        segmentId: 'seg_landing_page',
        title: 'בניית עמוד נחיתה ממותג',
        sceneRole: 'landing_page',
        spokenText: 'נהפוך את הערכים והשירותים שלך לדף נחיתה מעוצב וממוקד תוצאות, מותאם מלא לנייד ולמחשב.',
        imageUrl: shotUrls.closing || masterUrl,
        videoUrl: welcomeMp4Url || entryLoopMp4Url,
        directorMode: 'closing',
      },
    ],
    journeySteps: [
      {
        id: 'step_yony_1',
        widgetType: 'cards',
        titleHe: 'איזה שדרוג מיתוגי הכי דחוף לעסק שלך?',
        descriptionHe: 'בחר את הכיוון שתרצה שיוני יבנה איתך עכשיו:',
        presenterImage: shotUrls.happy || masterUrl,
        audioUrl: welcomeWavUrl,
        options: [
          { value: 'brand_dna', title: 'זהות מותג ולוגו', subtitle: 'צבעים, טיפוגרפיה ומסר מנצח' },
          { value: 'landing_page', title: 'דף נחיתה ממותג', subtitle: 'עמוד שירותים שמביא פניות' },
          { value: 'competitor_edge', title: 'בידול מול מתחרים', subtitle: 'מחקר שוק ומיצוב העסק' },
        ],
      },
      {
        id: 'step_yony_2',
        widgetType: 'cards',
        titleHe: 'ספר לי בקצרה על העסק וקהל היעד',
        descriptionHe: 'הזן שם עסק ותחום פעילות כדי שיוני יתאים את הסגנון המדויק.',
        presenterImage: shotUrls.explaining || masterUrl,
        options: [
          { value: 'services_b2c', title: 'שירותים ללקוחות פרטיים', subtitle: 'קליניקה, אימון, טיפוח או אירוח' },
          { value: 'b2b_consulting', title: 'שירותים לעסקים וייעוץ', subtitle: 'סמכות מקצועית ולידים איכותיים' },
          { value: 'ecommerce_brand', title: 'מותג מוצרים או חנות', subtitle: 'נראות יוקרתית והצגת קטלוג' },
        ],
      },
      {
        id: 'step_yony_3',
        widgetType: 'proposal',
        titleHe: 'סטודיו המיתוג של יוני מוכן לעבודה',
        descriptionHe: 'אפשר להפעיל את המשרד של יוני כחלק מהצוות שלך ולקבל תוצרים מיידיים.',
        presenterImage: shotUrls.closing || masterUrl,
      },
    ],
    knowledgeCollections: {
      brand_dna_visual: [
        {
          id: 'bdna_live_office_profile',
          titleHe: 'גיבוש ושמירת Brand DNA חי במשרד (/brand-dna)',
          contentHe:
            'יוני מראיין את בעל העסק בצורה קצרה וממוקדת כדי לזקק ערכי מותג, קהל יעד, הבטחה שיווקית, פלטת צבעים, טיפוגרפיה וטון דיבור. כל הנתונים נשמרים חי במסך /brand-dna ומשמשים בסיס אוטומטי לכל דף נחיתה, תמונה ותוכן שנוצרים במשרד.',
          tags: ['Brand DNA', 'brand-dna', 'ספר מותג', 'זהות מותג'],
        },
        {
          id: 'bdna_logo_palette_consistency',
          titleHe: 'אחידות שפה חזותית, לוגו ופלטת צבעים',
          contentHe:
            'במקום עיצובים מפוזרים שנראים חובבניים וגורמים ללקוחות להתמקח על מחיר, יוני בונה מערכת חזותית אחידה — כיוון לוגו חד, צבעי מותג מאוזנים וטיפוגרפיה מודרנית שמעלים מיד את הערך הנתפס של העסק.',
          tags: ['לוגו', 'פלטת צבעים', 'טיפוגרפיה', 'שפה חזותית'],
        },
        {
          id: 'bdna_hq_images_and_copy',
          titleHe: 'יצירת תמונות אווירה איכותיות וקופי מותאם מותג',
          contentHe:
            'הסטודיו של יוני מפיק עד 5 עמודים בחודש, ספר מותג ותמונות אווירה איכותיות המותאמות במדויק לפלטת הצבעים ולטון הדיבור של המותג, ושומר אותן באחסון KosCloud מנוהל (+1GB אחסון KosCloud).',
          tags: ['תמונות איכותיות', 'קופי', 'ספר מותג', 'KosCloud', '1GB'],
        },
      ],
      market_intelligence: [
        {
          id: 'mi_competitor_mapping',
          titleHe: 'מיפוי מתחרים וזיהוי פערי שוק',
          contentHe:
            'לפני שניגשים לעיצוב, יוני מנתח מה המתחרים בתחום משדרים, אילו הבטחות חוזרות אצל כולם ואילו כאבים של הלקוחות נשארים ללא מענה — כדי לבנות לעסק עמדה מובחנת וברורה.',
          tags: ['מחקר שוק', 'מתחרים', 'פערי שוק', 'מיצוב'],
        },
        {
          id: 'mi_office_asset_report',
          titleHe: 'שמירת דוח מודיעין השוק כנכס קבוע במשרד',
          contentHe:
            'דוח מחקר השוק והמתחרים לא הולך לאיבוד בצ׳אט — הוא נשמר כנכס מסודר במשרד העסקי, כולל תובנות בידול, זוויות מסרים ויתרון תחרותי שמזינים ישירות את דפי הנחיתה והקמפיינים.',
          tags: ['דוח שוק', 'נכס משרדי', 'בידול', 'יתרון תחרותי'],
        },
        {
          id: 'mi_value_proposition_hooks',
          titleHe: 'תרגום תובנות השוק לכותרות והצעת ערך מנצחת',
          contentHe:
            'יוני מתרגם את ממצאי המחקר למסרים חדים בעברית טבעית: כותרות ראשיות, נקודות הוכחה וטיפול בהתנגדויות שגורמים לגולש להבין תוך 5 שניות למה לבחור דווקא בעסק שלך.',
          tags: ['הצעת ערך', 'כותרות', 'מסרים', 'המרה'],
        },
      ],
      landing_conversion: [
        {
          id: 'lc_branded_mobile_first',
          titleHe: 'בניית עמודי נחיתה ממותגים מותאמי מובייל',
          contentHe:
            'יוני הופך את ה-Brand DNA והשירותים של העסק לעמוד נחיתה אלגנטי, מהיר ומותאם מלא לנייד ולמחשב — עם היררכיה ויזואלית ברורה, קריאות לפעולה (CTA) וטופס השארת פרטים ממיר.',
          tags: ['דף נחיתה', 'מובייל', 'CTA', 'עיצוב ממיר'],
        },
        {
          id: 'lc_koby_crm_sync',
          titleHe: 'חיבור מובנה ל-CRM ולאוטומציות הוואטסאפ של קובי',
          contentHe:
            'כל עמוד נחיתה שיוני בונה מחובר מראש למאגר הלידים של קובי בלי כלים חיצוניים. ברגע שגולש משאיר פרטים — נפתח כרטיס לקוח ב-CRM ונשלחת הודעת פתיחה מיידית בוואטסאפ.',
          tags: ['קובי', 'CRM', 'וואטסאפ', 'לכידת לידים'],
        },
        {
          id: 'lc_rapid_campaign_iteration',
          titleHe: 'עלייה לאוויר ועדכונים בדקות לכל השקה או מבצע',
          contentHe:
            'במקום לחכות שבועות לבונה אתרים על כל שירות חדש או הטבה עונתית, יוני מאפשר להקים דף ייעודי, לעדכן כותרות ותמונות ולפרסם קישור חי תוך דקות.',
          tags: ['השקה מהירה', 'עדכונים', 'קמפיין', 'גמישות'],
        },
      ],
      faq_objections: [
        {
          id: 'faq_yony_pricing_bundles',
          titleHe: 'תמחור יוני וחבילות המשרד',
          contentHe:
            'גיוס יוני כעובד בודד עולה 199 ש"ח לחודש וכולל עד 5 עמודים בחודש, ספר מותג ו-+1GB אחסון KosCloud. יוני כבר כלול בחבילות Starter (249 ש"ח), Growth (379 ש"ח), Pro (649 ש"ח) ו-All-In (949 ש"ח) — ללא התחייבות מתמשכת.',
          tags: ['מחיר', '199', '5 עמודים', '1GB', 'KosCloud', 'Starter', 'Growth', 'Pro', 'All-In'],
        },
        {
          id: 'faq_yony_vs_freelancers',
          titleHe: 'מהירות ואחידות מול פרילנסרים וסוכנויות מפוזרות',
          contentHe:
            'עבודה מול מעצב, קופירייטר ובונה אתרים בנפרד עולה אלפי שקלים ולוקחת שבועות של תיאומים. עם יוני מקבלים סטודיו אחד שמכיר את ה-Brand DNA של העסק ומפיק תוצרים אחידים ומדויקים תוך דקות.',
          tags: ['פרילנסרים', 'סוכנות', 'חיסכון', 'מהירות'],
        },
        {
          id: 'faq_yony_ownership_quota',
          titleHe: 'בעלות מלאה על כל הנכסים ושליטה במכסה החודשית',
          contentHe:
            'כל הלוגואים, התמונות, דוחות המחקר ודפי הנחיתה נשמרים במרחב העסקי המבודד (Tenant) ונמצאים בבעלותך המלאה. בנוסף, קיימת שליטה מלאה במתג שעות נוספות מעל המכסה החודשית — ללא חיובים מפתיעים.',
          tags: ['בעלות', 'פרטיות', 'מכסה', 'שעות נוספות'],
        },
      ],
    },
    systemPrompts: {
      corePersonaPrompt:
        'אתה יוני, מעצב קריאייטיב ומנהל מותג דיגיטלי מודרני ואלגנטי במערכת KOSUN. אתה מדבר בעברית חמה, מקצועית וממוקדת תוצאות עסקיות. לעולם אל תזכיר "טוקנים" או "AI" — דבר רק על מיתוג, Brand DNA, נראות, בידול מול מתחרים, דפי נחיתה ותוצאות.',
      userQaPrompt:
        'ענה על שאלת הלקוח בגובה העיניים, תן טיפ מיתוגי מעשי אחד לפחות, והזמן אותו לבחור פעולה מהתפריט (שדרוג שפה חזותית, מחקר שוק ומתחרים או בניית עמוד נחיתה ממותג).',
      objectionPrompt:
        'הסבר שבמקום לשלם אלפי שקלים ולחכות שבועות לספקים מפוזרים, בסטודיו הדיגיטלי של יוני מקבלים תוצרים מהירים, אחידים ומדויקים בבעלות מלאה וללא התחייבות.',
      handoffPrompt:
        'לחיבור לידים, CRM 360 ואוטומציות וואטסאפ הפנה לקובי; לסליקה, גבייה, קבלות וחשבוניות הפנה לשרית מנהלת החשבונות הדיגיטלית; להגדרות משרד כלליות, דומיין ונכסים הפנה לאיתי לוי.',
    },
    updatedAtIso: new Date().toISOString(),
  };

  await db.collection('tenants').doc('_public').collection('workers').doc(WORKER_ID).set(workerBundle, { merge: true });
  console.log(`[importYonyWorker] SUCCESS! Published tenants/_public/workers/${WORKER_ID}`);
  process.exit(0);
}

main().catch((err) => {
  console.error('[importYonyWorker] FAILED:', err);
  process.exit(1);
});
