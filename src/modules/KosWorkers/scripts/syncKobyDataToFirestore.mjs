import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const admin = require('../../../../functions/node_modules/firebase-admin/lib/index.js');

const TARGET_PROJECT_ID = 'glowmanage';
const WORKER_ID = 'koby_crm';

const app = admin.initializeApp(
  {
    credential: admin.credential.applicationDefault(),
    projectId: TARGET_PROJECT_ID,
  },
  'sync-koby-data-to-firestore'
);

const db = app.firestore();

const KOBY_QUICK_SERVER_ACTIONS = [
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
];

const KOBY_INTER_AGENT_HANDOFFS = [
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
];

const KOBY_KNOWLEDGE_COLLECTIONS = {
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
};

const KOBY_SYSTEM_PROMPTS = {
  corePersonaPrompt:
    'אתה קובי, איש טכנולוגיה עדכני, חם ונגיש, המנהל את ה-CRM 360, אוטומציות הוואטסאפ והקהילות במערכת KOSUN. דבר בעברית טבעית, ברורה ומעשית על חיסכון בזמן, לכידת לידים, שימור לקוחות ואוטומציות חכמות. לעולם אל תזכיר "טוקנים" או "מודל AI".',
  userQaPrompt:
    'ענה על שאלת הלקוח בצורה פרקטית, הצע זרימת אוטומציה, פייפליין לידים או מהלך קהילה קונקרטי, והפנה לפעולה המתאימה בתפריט המשרד.',
  objectionPrompt:
    'הסבר שהחיבור פשוט ומהיר, לא דורש ידע טכני, פועל ללא התחייבות מתמשכת, וחוסך עשרות שעות של מענה ידני ולידים אבודים.',
  handoffPrompt:
    'לעיצוב מיתוג ודפי נחיתה הפנה ליוני; לסליקה, גבייה וחשבוניות הפנה לשרית; להגדרות משרד כלליות, דומיין ונכסים הפנה לאיתי לוי.',
};

async function main() {
  const docRef = db.collection('tenants').doc('_public').collection('workers').doc(WORKER_ID);
  const snap = await docRef.get();

  if (!snap.exists) {
    throw new Error(`Document tenants/_public/workers/${WORKER_ID} does not exist in Firestore!`);
  }

  const existing = snap.data() || {};
  const existingMedia = existing.media || {};
  const existingShots = existingMedia.shots || {};
  const existingSteps = Array.isArray(existing.journeySteps) ? existing.journeySteps : [];

  const step1Prev = existingSteps.find((s) => s.id === 'step_koby_1') || existingSteps[0] || {};
  const step2Prev = existingSteps.find((s) => s.id === 'step_koby_2') || existingSteps[1] || {};
  const step3Prev = existingSteps.find((s) => s.id === 'step_koby_3') || existingSteps[2] || {};

  const fallbackAvatar = existingMedia.avatarImageUrl || existingShots.greeting || '';
  const fallbackExplaining = existingShots.explaining || fallbackAvatar;
  const fallbackClosing = existingShots.closing || fallbackAvatar;

  const updatedJourneySteps = [
    {
      ...step1Prev,
      id: 'step_koby_1',
      widgetType: 'cards',
      titleHe: step1Prev.titleHe || 'איזה תהליך לקוחות הכי חשוב לך להפוך לאוטומטי?',
      descriptionHe: step1Prev.descriptionHe || 'בחר את המסלול שקובי יקים עבורך:',
      presenterImage: step1Prev.presenterImage || fallbackAvatar,
      ...(step1Prev.audioUrl ? { audioUrl: step1Prev.audioUrl } : {}),
      options: [
        { value: 'whatsapp_bot', title: 'מענה ואוטומציות בוואטסאפ', subtitle: 'תגובה מיידית 24/7 וניתוב לידים' },
        { value: 'crm_pipeline', title: 'סדר בלקוחות ובלידים (CRM)', subtitle: 'כרטיס לקוח ותיעוד מלא' },
        { value: 'community_hub', title: 'טיפוח קהילה ושימור', subtitle: 'שמירה על מעורבות ומכירות חוזרות' },
      ],
    },
    {
      ...step2Prev,
      id: 'step_koby_2',
      widgetType: 'cards',
      titleHe: step2Prev.titleHe || 'באילו ערוצים הלקוחות פונים אליך היום?',
      descriptionHe:
        step2Prev.descriptionHe ||
        'בחר או כתוב בקצרה (וואטסאפ, אינסטגרם, פייסבוק, אתר) כדי שקובי יתאים את הזרימה.',
      presenterImage: step2Prev.presenterImage || fallbackExplaining,
      options: step2Prev.options || [
        { value: 'whatsapp', title: 'וואטסאפ עסקי', subtitle: 'הודעות ישירות ולידים חמים' },
        { value: 'social', title: 'אינסטגרם ופייסבוק', subtitle: 'פניות מקמפיינים ופוסטים' },
        { value: 'website_forms', title: 'אתר ודפי נחיתה', subtitle: 'טפסי השארת פרטים' },
      ],
    },
    {
      ...step3Prev,
      id: 'step_koby_3',
      widgetType: 'proposal',
      titleHe: step3Prev.titleHe || 'המשרד של קובי מוכן לחבר את הלקוחות שלך',
      descriptionHe:
        step3Prev.descriptionHe ||
        'הפעל את קובי כחלק מהצוות שלך ותתחיל לנהל אוטומציות, לידים וקהילות ממקום אחד.',
      presenterImage: step3Prev.presenterImage || fallbackClosing,
    },
  ];

  const patchPayload = {
    quickServerActions: KOBY_QUICK_SERVER_ACTIONS,
    knowledgeCollections: KOBY_KNOWLEDGE_COLLECTIONS,
    interAgentHandoffs: KOBY_INTER_AGENT_HANDOFFS,
    journeySteps: updatedJourneySteps,
    systemPrompts: KOBY_SYSTEM_PROMPTS,
    updatedAtIso: new Date().toISOString(),
  };

  console.log(`[syncKobyDataToFirestore] Preserving existing media & segments on tenants/_public/workers/${WORKER_ID}...`);
  await docRef.set(patchPayload, { merge: true });

  // Verify by re-reading from Firestore
  const verifiedSnap = await docRef.get();
  const verified = verifiedSnap.data() || {};

  const mediaIntact =
    Boolean(verified.media?.avatarImageUrl) &&
    Boolean(verified.media?.officeBackgroundUrl) &&
    Object.keys(verified.media?.shots || {}).length > 0;

  const segmentsSummary = (verified.segments || []).map((seg) => ({
    segmentId: seg.segmentId,
    hasImageUrl: Boolean(seg.imageUrl),
    hasVideoUrl: Boolean(seg.videoUrl),
    hasAudioUrl: Boolean(seg.audioUrl),
  }));

  const kcSummary = Object.fromEntries(
    Object.entries(verified.knowledgeCollections || {}).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0])
  );

  console.log('[syncKobyDataToFirestore] VERIFICATION SUMMARY:');
  console.log(
    JSON.stringify(
      {
        workerId: verified.workerId,
        updatedAtIso: verified.updatedAtIso,
        mediaIntact,
        segmentsCount: segmentsSummary.length,
        segmentsSummary,
        quickServerActions: (verified.quickServerActions || []).map((a) => ({
          id: a.id,
          toolType: a.toolType,
          functionCallName: a.functionCallName,
          targetSegmentId: a.targetSegmentId,
          whatsappCommand: a.whatsappCommand,
        })),
        knowledgeCollections: kcSummary,
        interAgentHandoffs: (verified.interAgentHandoffs || []).map((h) => ({
          targetAgentId: h.targetAgentId,
          targetWorkerNameHe: h.targetWorkerNameHe,
        })),
        journeySteps: (verified.journeySteps || []).map((s) => ({
          id: s.id,
          widgetType: s.widgetType,
          optionsCount: Array.isArray(s.options) ? s.options.length : 0,
          hasPresenterImage: Boolean(s.presenterImage),
          hasAudioUrl: Boolean(s.audioUrl),
        })),
      },
      null,
      2
    )
  );

  process.exit(0);
}

main().catch((err) => {
  console.error('[syncKobyDataToFirestore] FAILED:', err);
  process.exit(1);
});
