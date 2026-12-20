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
        triggerScenarioHe: 'הגדרות משרד כלליות, דומיין, יתרת מטבעות וניהול נכסים',
        handoffMessageHe: 'אעביר אותך לאיתי לוי שידאג להגדרות המשרד, הדומיין והנכסים שלך.',
      },
      {
        targetAgentId: 'branding_agent',
        targetWorkerNameHe: 'יוני — סוכן מיתוג וקריאייטיב',
        triggerScenarioHe: 'עיצוב דף נחיתה, לוגו, שפה חזותית ותמונות אווירה',
        handoffMessageHe: 'בשביל דף נחיתה מעוצב, לוגו ושפה חזותית חדה — יוני מסטודיו המיתוג יטפל בזה.',
      },
      {
        targetAgentId: 'accounting_agent',
        targetWorkerNameHe: 'שרית — מנהלת החשבונות הדיגיטלית',
        triggerScenarioHe: 'סליקת אשראי, קישורי תשלום, הפקת קבלות וחשבוניות אוטומטיות',
        handoffMessageHe: 'לסליקה, קישורי גבייה והפקת קבלות וחשבוניות ללקוחות — שרית מנהלת החשבונות שלנו תסגור לך את הפינה.',
      },
    ],
    quickServerActions: [
      {
        id: 'qa_koby_whatsapp_flow',
        labelHe: 'תכנון אוטומציית וואטסאפ 24/7',
        iconKey: 'smartphone',
        borderHex: '#38bdf8',
        bgHex: 'rgba(15, 23, 42, 0.72)',
        targetSegmentId: 'seg_whatsapp_flow',
        functionCallName: 'koby_plan_whatsapp_automation',
        toolType: 'whatsapp_automation',
        promptHint: 'בניית זרימת מענה אוטומטי, סינון ותיוג לידים ושמירת קשר רציף בוואטסאפ 24/7.',
        whatsappCommand: 'אוטומציה',
      },
      {
        id: 'qa_koby_crm_leads',
        labelHe: 'ניהול פייפליין ולידים (CRM 360)',
        iconKey: 'users',
        borderHex: '#818cf8',
        bgHex: 'rgba(15, 23, 42, 0.72)',
        targetSegmentId: 'seg_landing_leads',
        functionCallName: 'koby_manage_crm_pipeline',
        toolType: 'crm_pipeline',
        promptHint: 'סידור שלבי פייפליין, תיוג לקוחות חמים, תזכורות פולו-אפ אוטומטיות ומניעת אובדן לידים.',
        whatsappCommand: 'לידים',
      },
      {
        id: 'qa_koby_community_hub',
        labelHe: 'ניהול קהילות ושימור לקוחות',
        iconKey: 'briefcase',
        borderHex: '#60a5fa',
        bgHex: 'rgba(15, 23, 42, 0.72)',
        targetSegmentId: 'seg_community',
        functionCallName: 'koby_plan_community_hub',
        toolType: 'community_hub',
        promptHint: 'בניית קבוצות שימור ב-/crm-groups, פילוח קהלים ותזמון מסרי ערך למכירות חוזרות.',
        whatsappCommand: 'קהילה',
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
        promptHint: 'יצירת דף נחיתה ממיר עם טופס שמכניס כל פנייה ישירות ל-CRM ושולח הודעת פתיחה בוואטסאפ.',
        whatsappCommand: 'דף לידים',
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
        spokenText: 'כל טופס שממולא בדף עובר אוטומטית לכרטיס הלקוח ולזרימת הוואטסאפ שלך.',
        imageUrl: shotUrls.closing || masterUrl,
        videoUrl: welcomeMp4Url || entryLoopMp4Url,
        directorMode: 'closing',
      },
    ],
    journeySteps: [
      {
        id: 'step_koby_1',
        widgetType: 'cards',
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
        descriptionHe: 'בחר או כתוב בקצרה (וואטסאפ, אינסטגרם, פייסבוק, אתר) כדי שקובי יתאים את הזרימה.',
        presenterImage: shotUrls.explaining || masterUrl,
        options: [
          { value: 'whatsapp', title: 'וואטסאפ עסקי', subtitle: 'הודעות ישירות ולידים חמים' },
          { value: 'social', title: 'אינסטגרם ופייסבוק', subtitle: 'פניות מקמפיינים ופוסטים' },
          { value: 'website_forms', title: 'אתר ודפי נחיתה', subtitle: 'טפסי השארת פרטים' },
        ],
      },
      {
        id: 'step_koby_3',
        widgetType: 'proposal',
        titleHe: 'המשרד של קובי מוכן לחבר את הלקוחות שלך',
        descriptionHe: 'הפעל את קובי כחלק מהצוות שלך ותתחיל לנהל אוטומציות, לידים וקהילות ממקום אחד.',
        presenterImage: shotUrls.closing || masterUrl,
      },
    ],
    knowledgeCollections: {
      whatsapp_automations: [
        {
          id: 'wa_instant_reply_247',
          titleHe: 'מענה מיידי 24/7 וסינון לידים חכם',
          contentHe:
            'קובי עונה לכל פנייה נכנסת בוואטסאפ בתוך שניות — גם בערבים, בלילות ובסופי שבוע. הזרימה שואלת 2–3 שאלות סינון קצרות (סוג שירות, דחיפות, תקציב), מתייגת את הליד אוטומטית ב-CRM ומעדכנת את בעל העסק רק כשהפנייה בשלה.',
          tags: ['וואטסאפ', 'מענה אוטומטי', '24/7', 'סינון לידים'],
        },
        {
          id: 'wa_switchboard_vs_private',
          titleHe: 'מרכזיית קושאן מול קו וואטסאפ עסקי פרטי',
          contentHe:
            'כברירת מחדל (141 ש"ח לחודש), קובי מפעיל את כל האוטומציות, הטפסים והתזכורות דרך מרכזיית קושאן ללא צורך בהכנת קו נפרד. עסקים שרוצים לשלוח הודעות, סטטוסים ושידורים ישירות ממספר הוואטסאפ העסקי שלהם מוסיפים את מוקדנית הוואטסאפ הפרטית (185 ש"ח לחודש, כלולה בחבילת Pro).',
          tags: ['מרכזיית קושאן', 'קו פרטי', 'מוקדנית וואטסאפ', '185'],
        },
        {
          id: 'wa_followup_sequences',
          titleHe: 'רצפי פולו-אפ ותזכורות שמונעות התקררות לידים',
          contentHe:
            'במקום שלידים יישכחו אחרי שיחה אחת, קובי מתזמן הודעת המשך עדינה אחרי 24–48 שעות אם הלקוח לא חזר, שולח קישור לדף שירות או הצעת מחיר, ומחזיר את השיחה לחיים בלי מאמץ ידני.',
          tags: ['פולו אפ', 'תזכורות', 'אוטומציה', 'המרה'],
        },
      ],
      crm_workflows: [
        {
          id: 'crm_360_card',
          titleHe: 'כרטיס לקוח 360 ומעקב מקור הגעה',
          contentHe:
            'כל פנייה מדף נחיתה, טופס אתר, אינסטגרם, פייסבוק או וואטסאפ נפתחת אוטומטית ככרטיס לקוח מסודר עם טלפון, תגיות, מקור קמפיין, היסטוריית שיחות וסטטוס טיפול עדכני.',
          tags: ['CRM 360', 'כרטיס לקוח', 'מקור הגעה', 'רב ערוצי'],
        },
        {
          id: 'crm_pipeline_stages',
          titleHe: 'ניהול פייפליין בשלבים ברורים עד לסגירה',
          contentHe:
            'קובי מארגן את הלידים לפי שלבים ברורים: ליד חדש → בשיחה → נשלחה הצעה → לקוח סגור / שימור. בכל שלב מוגדרת פעולת המשך כך שאף לקוח פוטנציאלי לא נופל בין הכיסאות.',
          tags: ['פייפליין', 'לידים', 'סגירה', 'סטטוסים'],
        },
        {
          id: 'crm_landing_sync',
          titleHe: 'סנכרון מיידי בין דפי נחיתה וטפסים ל-CRM',
          contentHe:
            'דפי לכידת הלידים במשרד מחוברים מראש ל-CRM בלי צורך בכלים חיצוניים כמו Zapier. שליחת טופס יוצרת מיד רשומת לקוח, מתייגת לפי הדף ומפעילה הודעת פתיחה אוטומטית בוואטסאפ.',
          tags: ['דף נחיתה', 'טפסים', 'לכידת לידים', 'סנכרון'],
        },
      ],
      community_playbooks: [
        {
          id: 'comm_crm_groups',
          titleHe: 'ניהול קהילות וקבוצות לקוחות ב-/crm-groups',
          contentHe:
            'ממשק הקהילות (/crm-groups) מאפשר לפלח לקוחות ומתעניינים לקבוצות ממוקדות (למשל VIP, רוכשים חוזרים, מתעניינים בסדנה) ולשלוח לכל קבוצה מסרי ערך, עדכונים והטבות מותאמות.',
          tags: ['קהילות', 'crm-groups', 'פילוח', 'קבוצות'],
        },
        {
          id: 'comm_retention_cadence',
          titleHe: 'שימור לקוחות וייצור מכירות חוזרות בלי להציק',
          contentHe:
            'קובי עוזר לבנות קצב תקשורת מאוזן: טיפים מקצועיים, הצצות מאחורי הקלעים והצעות בלעדיות לחברי קהילה — כך הלקוחות זוכרים את העסק וחוזרים לרכוש שוב ושוב.',
          tags: ['שימור לקוחות', 'מכירות חוזרות', 'מעורבות', 'ערך'],
        },
        {
          id: 'comm_vip_onboarding',
          titleHe: 'צירוף אוטומטי של לקוחות חדשים לקהילת המותג',
          contentHe:
            'מיד לאחר רכישה או סגירת עסקה, קובי שולח הודעת ברכה אישית, מזמין את הלקוח להצטרף לקהילה הייעודית ומבקש משוב קצר או המלצה בזמן הנכון.',
          tags: ['אונבורדינג', 'VIP', 'המלצות', 'קהילה'],
        },
      ],
      faq_objections: [
        {
          id: 'faq_pricing_bundles',
          titleHe: 'תמחור קובי וחבילות המשרד',
          contentHe:
            'גיוס קובי כעובד בודד עולה 141 ש"ח לחודש (מעל משרד הבסיס ב-89 ש"ח) וכולל עד 800 פעולות חודשיות ו-+2GB אחסון. קובי כבר כלול בחבילות Growth (379 ש"ח), Pro (649 ש"ח עם קו וואטסאפ פרטי וגבייה) ו-All-In (949 ש"ח) — הכול ללא התחייבות מתמשכת.',
          tags: ['מחיר', '141', 'Growth', 'Pro', 'All-In'],
        },
        {
          id: 'faq_no_tech_needed',
          titleHe: 'עלייה לאוויר מהירה ללא ידע טכני',
          contentHe:
            'לא צריך לדעת קוד, אוטומציות או אינטגרציות. מסבירים לקובי בעברית פשוטה מה העסק מציע ואילו שאלות שואלים לקוח חדש — ותוך דקות התסריט, הטופס וה-CRM מוכנים לעבודה.',
          tags: ['ללא ידע טכני', 'הקמה מהירה', 'פשטות'],
        },
        {
          id: 'faq_privacy_and_quota',
          titleHe: 'בעלות מלאה על הלידים ושליטה במכסת הפעולות',
          contentHe:
            'כל הלידים, הקהילות וההיסטוריה נשמרים בסביבה מבודדת (Tenant) ובבעלות מלאה של בעל העסק. בנוסף, יש שליטה מלאה במתג שעות נוספות מעל מכסת 800 הפעולות — ללא חיובים מפתיעים וללא כניסה למינוס.',
          tags: ['פרטיות', 'בעלות', 'מכסה', 'שעות נוספות'],
        },
      ],
    },
    systemPrompts: {
      corePersonaPrompt:
        'אתה קובי, איש טכנולוגיה עדכני, חם ונגיש, המנהל את ה-CRM 360, אוטומציות הוואטסאפ והקהילות במערכת KOSUN. דבר בעברית טבעית, ברורה ומעשית על חיסכון בזמן, לכידת לידים, שימור לקוחות ואוטומציות חכמות. לעולם אל תזכיר "טוקנים" או "מודל AI".',
      userQaPrompt:
        'ענה על שאלת הלקוח בצורה פרקטית, הצע זרימת אוטומציה, פייפליין לידים או מהלך קהילה קונקרטי, והפנה לפעולה המתאימה בתפריט המשרד.',
      objectionPrompt:
        'הסבר שהחיבור פשוט ומהיר, לא דורש ידע טכני, פועל ללא התחייבות מתמשכת, וחוסך עשרות שעות של מענה ידני ולידים אבודים.',
      handoffPrompt:
        'לעיצוב מיתוג ודפי נחיתה הפנה ליוני; לסליקה, גבייה וחשבוניות הפנה לשרית; להגדרות משרד כלליות, דומיין ונכסים הפנה לאיתי לוי.',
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
