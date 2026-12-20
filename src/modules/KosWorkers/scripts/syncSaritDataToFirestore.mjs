import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const admin = require('../../../../functions/node_modules/firebase-admin/lib/index.js');

const TARGET_PROJECT_ID = 'glowmanage';
const WORKER_ID = 'sarit_accounting';

const app = admin.initializeApp(
  {
    credential: admin.credential.applicationDefault(),
    projectId: TARGET_PROJECT_ID,
  },
  'sync-sarit-data-to-firestore'
);

const db = app.firestore();

const SARIT_QUICK_SERVER_ACTIONS = [
  {
    id: 'qa_sarit_payment_request',
    labelHe: 'יצירת קישור תשלום וגבייה',
    iconKey: 'credit-card',
    borderHex: '#10b981',
    bgHex: 'rgba(15, 23, 42, 0.72)',
    targetSegmentId: 'seg_payment_collection',
    functionCallName: 'sarit_create_payment_request',
    toolType: 'payment_request',
    promptHint: 'הפקת קישור תשלום ממותג ללקוח באשראי, ביט, קשר או נדרים עם מעקב גבייה אוטומטי.',
    whatsappCommand: 'קישור תשלום',
  },
  {
    id: 'qa_sarit_receipt_issue',
    labelHe: 'הפקת קבלה או חשבונית אוטומטית',
    iconKey: 'file-text',
    borderHex: '#34d399',
    bgHex: 'rgba(15, 23, 42, 0.72)',
    targetSegmentId: 'seg_receipts',
    functionCallName: 'sarit_issue_receipt',
    toolType: 'receipt_issue',
    promptHint: 'הפקת קבלה או חשבונית מס-קבלה חתומה דיגיטלית ושליחה מיידית ללקוח בוואטסאפ ובמייל.',
    whatsappCommand: 'הפק קבלה',
  },
  {
    id: 'qa_sarit_expenses_suppliers',
    labelHe: 'תיעוד הוצאות ומעקב ספקים',
    iconKey: 'receipt',
    borderHex: '#fbbf24',
    bgHex: 'rgba(15, 23, 42, 0.72)',
    targetSegmentId: 'seg_expenses_suppliers',
    functionCallName: 'sarit_track_expenses',
    toolType: 'expenses_tracker',
    promptHint: 'קליטת קבלות הוצאה, סיווג לפי קטגוריה, מעקב תשלומים לספקים והכנת ריכוז לרואה החשבון.',
    whatsappCommand: 'רשום הוצאה',
  },
  {
    id: 'qa_sarit_intro',
    labelHe: 'היכרות עם שרית והמשרד הפיננסי',
    iconKey: 'sparkles',
    borderHex: '#38bdf8',
    bgHex: 'rgba(15, 23, 42, 0.72)',
    targetSegmentId: 'seg_intro',
    functionCallName: 'sarit_office_intro',
    toolType: 'dialogue',
    promptHint: 'סקירה קצרה של יכולות הגבייה, הקבלות האוטומטיות וניהול ההוצאות של שרית במשרד KOSUN.',
    whatsappCommand: 'מי זאת שרית',
  },
];

const SARIT_INTER_AGENT_HANDOFFS = [
  {
    targetAgentId: 'office_base',
    targetWorkerNameHe: 'איתי לוי — מנהל המשרד',
    triggerScenarioHe: 'הגדרות משרד כלליות, דומיין, יתרת מטבעות וניהול נכסים',
    handoffMessageHe: 'אעביר אותך לאיתי לוי שידאג להגדרות המשרד, הדומיין וניהול הנכסים שלך.',
  },
  {
    targetAgentId: 'crm_agent',
    targetWorkerNameHe: 'קובי — מומחה CRM 360 ואוטומציות וואטסאפ',
    triggerScenarioHe: 'לכידת לידים, אוטומציות וואטסאפ, פייפליין לקוחות וניהול קהילות',
    handoffMessageHe: 'לטיפול בלידים, אוטומציות וואטסאפ ושימור לקוחות ב-CRM — קובי יקלוט את זה מיד.',
  },
  {
    targetAgentId: 'branding_agent',
    targetWorkerNameHe: 'יוני — סוכן מיתוג וקריאייטיב',
    triggerScenarioHe: 'עיצוב לוגו, שפה חזותית, דפי נחיתה ונכסי מיתוג לדפי התשלום והקבלות',
    handoffMessageHe: 'לעיצוב לוגו חד, שפה מיתוגית ודפי נחיתה מרשימים — יוני מסטודיו המיתוג יטפל בזה.',
  },
];

const SARIT_KNOWLEDGE_COLLECTIONS = {
  payment_collection: [
    {
      id: 'pay_instant_links',
      titleHe: 'קישורי תשלום מהירים בוואטסאפ ובמייל',
      contentHe:
        'שרית מפיקה בתוך שניות קישור תשלום ממותג עם שם הלקוח, פירוט השירות והסכום לתשלום. הלקוח משלם מהנייד באשראי או בביט בלי צורך להקריא מספר כרטיס בטלפון, והעסקה מתועדת אוטומטית במשרד.',
      tags: ['קישור תשלום', 'גבייה', 'וואטסאפ', 'ביט', 'אשראי'],
    },
    {
      id: 'pay_clearing_providers',
      titleHe: 'חיבור לסליקת קשר, נדרים פלוס, ביט ואשראי',
      contentHe:
        'המערכת תומכת בחיבור למסופי סליקה מובילים בישראל כגון קשר (Kesher) ונדרים פלוס (Nedarim), כולל תשלומים חודשיים, הוראות קבע וביט. עסקים עם מסוף קיים מתחברים אליו ישירות, ועסקים חדשים מקבלים ליווי להקמת מסוף.',
      tags: ['קשר', 'נדרים פלוס', 'סליקה', 'הוראת קבע', 'מסוף'],
    },
    {
      id: 'pay_open_debt_reminders',
      titleHe: 'מעקב יתרות פתוחות ותזכורות גבייה עדינות',
      contentHe:
        'כל בקשת תשלום שנשלחה ועדיין לא שולמה מוצגת בסטטוס פתוח ברור. שרית מאפשרת לשלוח תזכורת גבייה מנומסת ונעימה עם קישור התשלום הישיר כדי לשפר את התזרים ולמנוע חובות שנשכחים.',
      tags: ['חובות פתוחים', 'תזכורת גבייה', 'תזרים', 'מעקב תשלומים'],
    },
  ],
  receipts_compliance: [
    {
      id: 'rec_auto_issuance',
      titleHe: 'הפקה ושליחה אוטומטית של קבלות וחשבוניות',
      contentHe:
        'מיד עם אישור התשלום בקישור (או בדיווח מהיר על העברה בנקאית / מזומן), שרית מפיקה קבלה או חשבונית מס-קבלה חתומה דיגיטלית עם לוגו העסק, שולחת אותה ללקוח בוואטסאפ ובמייל ומתייקת עותק בארכיון.',
      tags: ['קבלות', 'חשבוניות', 'הפקה אוטומטית', 'חתימה דיגיטלית'],
    },
    {
      id: 'rec_tax_authority_ready',
      titleHe: 'תאימות לעוסק פטור, עוסק מורשה וחברה בע"מ',
      contentHe:
        'כל מסמך מופק עם מספור רציף, חישוב מע"מ מדויק לפי סוג העוסק ותיעוד תקני לפי דרישות רשות המסים. כל ההכנסות נאגרות בדוח חודשי ודו-חודשי מוכן להעברה לרואה החשבון בלחיצה.',
      tags: ['מס הכנסה', 'מע"מ', 'עוסק פטור', 'עוסק מורשה', 'רואה חשבון'],
    },
    {
      id: 'rec_digital_archive',
      titleHe: 'ארכיון מסמכים מאובטח ומוצפן בענן',
      contentHe:
        'כל הקבלות, החשבוניות והדוחות נשמרים בסביבה מבודדת (Tenant) השייכת אך ורק לעסק, מגובים בענן ונגישים לחיפוש ולהורדה בכל עת לטובת ביקורת או סוף שנת מס.',
      tags: ['ארכיון', 'אבטחה', 'גיבוי', 'סוף שנה'],
    },
  ],
  expenses_suppliers: [
    {
      id: 'exp_quick_logging',
      titleHe: 'תיעוד הוצאות מהיר מצילום קבלה או הודעה',
      contentHe:
        'שולחים לשרית צילום של קבלה או חשבונית ספק (או פקודה קצרה ' + "'רשום הוצאה'" + '), והיא שומרת את המסמך, משייכת אותו לקטגוריית הוצאה מתאימה ומונעת אובדן של הוצאות מוכרות למס.',
      tags: ['הוצאות', 'צילום קבלה', 'הוצאה מוכרת', 'תיעוד'],
    },
    {
      id: 'exp_suppliers_tracking',
      titleHe: 'ניהול ספקים ומעקב מועדי תשלום',
      contentHe:
        'שרית מרכזת את כל הספקים הקבועים והחד-פעמיים, מתעדת סכומים, מועדי פירעון וסטטוס תשלום (שולם / ממתין), ומציגה תמונת תזרים ברורה של הכנסות מול הוצאות.',
      tags: ['ספקים', 'מועדי תשלום', 'תזרים מזומנים', 'בקרה'],
    },
    {
      id: 'exp_cpa_monthly_pack',
      titleHe: 'ריכוז חודשי נקי לרואה החשבון',
      contentHe:
        'בסוף כל חודש או דו-חודש, כל חשבוניות ההוצאה והקבלות כבר מסודרות ומקוטלגות יחד עם דוח ההכנסות — חוסך שעות של איסוף ניירת ומיילים לפני מועד הדיווח למע"מ.',
      tags: ['רואה חשבון', 'דיווח מע"מ', 'סדר פיננסי', 'חיסכון בזמן'],
    },
  ],
  faq_objections: [
    {
      id: 'faq_sarit_pricing',
      titleHe: 'תמחור שרית, תוסף ההוצאות וחבילות המשרד',
      contentHe:
        'גיוס שרית כעובדת בודדת עולה 111 ש"ח לחודש (מעל משרד הבסיס ב-89 ש"ח) עבור גבייה, קישורי תשלום והפקת קבלות. מודול ניהול ההוצאות והספקים זמין כתוסף ב-111 ש"ח לחודש. שרית כלולה כבר בחבילות Pro (649 ש"ח) ו-All-In (949 ש"ח) — ללא התחייבות מתמשכת.',
      tags: ['מחיר', '111', 'Pro', '649', 'All-In', '949', 'תוסף הוצאות'],
    },
    {
      id: 'faq_no_accounting_jargon',
      titleHe: 'עבודה פשוטה בעברית ללא צורך בידע חשבונאי',
      contentHe:
        'לא צריך להכיר פקודות יומן או תוכנות הנהלת חשבונות כבדות. מדברים עם שרית בשפה טבעית — מבקשים קישור תשלום, קבלה או רישום הוצאה — והמערכת עושה את כל הסדר מאחורי הקלעים.',
      tags: ['פשטות', 'ללא ידע טכני', 'הקמה מהירה'],
    },
    {
      id: 'faq_privacy_and_quota',
      titleHe: 'פרטיות פיננסית ושליטה מלאה במכסה החודשית',
      contentHe:
        'הנתונים הפיננסיים מבודדים ברמת טננט ובבעלות מלאה של בעל העסק. בנוסף, יש שליטה מלאה במתג שעות נוספות כך שלעולם אין חיובים מפתיעים בחודשי שיא.',
      tags: ['פרטיות', 'אבטחה', 'מכסה', 'שעות נוספות'],
    },
  ],
};

const SARIT_SYSTEM_PROMPTS = {
  corePersonaPrompt:
    'את שרית, מנהלת חשבונות דיגיטלית חדה, מסודרת, אמינה ומרגיעה במערכת KOSUN. את מטפלת בקישורי תשלום, סליקה (קשר, נדרים פלוס, ביט, אשראי), הפקת קבלות וחשבוניות אוטומטיות, ותיעוד הוצאות וספקים. דברי בעברית טבעית, ברורה ומעשית על סדר פיננסי, תזרים וחיסכון בזמן. לעולם אל תזכירי "טוקנים" או "מודל AI".',
  userQaPrompt:
    'עני על שאלת הלקוח בצורה מדויקת ומרגיעה, הציעי פעולה פיננסית קונקרטית (קישור תשלום, קבלה או רישום הוצאה) והפני לכפתור הפעולה המתאים במשרד.',
  objectionPrompt:
    'הסבירי שההקמה מהירה ולא דורשת ידע בחשבונאות, שהמסמכים מוכרים ומסודרים לרואה החשבון, שאין התחייבות מתמשכת, ושאין הפתעות בחיוב.',
  handoffPrompt:
    'לניהול לידים, CRM ואוטומציות וואטסאפ הפני לקובי; לעיצוב לוגו, מיתוג ודפי נחיתה הפני ליוני; להגדרות משרד כלליות, דומיין ונכסים הפני לאיתי לוי.',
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

  const step1Prev = existingSteps.find((s) => s.id === 'step_sarit_1') || existingSteps[0] || {};
  const step2Prev = existingSteps.find((s) => s.id === 'step_sarit_2') || existingSteps[1] || {};
  const step3Prev = existingSteps.find((s) => s.id === 'step_sarit_3') || existingSteps[2] || {};

  const fallbackAvatar = existingMedia.avatarImageUrl || existingShots.greeting || '';
  const fallbackExplaining = existingShots.explaining || fallbackAvatar;
  const fallbackClosing = existingShots.closing || fallbackAvatar;

  const existingStep1Options =
    Array.isArray(step1Prev.options) && step1Prev.options.length === 3 ? step1Prev.options : null;
  const existingStep2Options =
    Array.isArray(step2Prev.options) && step2Prev.options.length > 0 ? step2Prev.options : null;

  const updatedJourneySteps = [
    {
      ...step1Prev,
      id: 'step_sarit_1',
      widgetType: 'cards',
      titleHe: step1Prev.titleHe || 'איפה הכי דחוף לך לעשות סדר פיננסי כבר היום?',
      descriptionHe: step1Prev.descriptionHe || 'בחר את המסלול ששרית תקים עבורך:',
      presenterImage: step1Prev.presenterImage || fallbackAvatar,
      ...(step1Prev.audioUrl ? { audioUrl: step1Prev.audioUrl } : {}),
      options: existingStep1Options || [
        { value: 'payment_links', title: 'גבייה וקישורי תשלום מהירים', subtitle: 'אשראי, ביט, קשר ונדרים בלחיצה' },
        { value: 'auto_receipts', title: 'קבלות וחשבוניות אוטומטיות', subtitle: 'הפקה ושליחה מיידית לכל תשלום' },
        { value: 'expenses_suppliers', title: 'תיעוד הוצאות ומעקב ספקים', subtitle: 'סדר בתזרים וריכוז לרואה החשבון' },
      ],
    },
    {
      ...step2Prev,
      id: 'step_sarit_2',
      widgetType: 'cards',
      titleHe: step2Prev.titleHe || 'איך אתה גובה תשלומים ומתעד הוצאות היום?',
      descriptionHe:
        step2Prev.descriptionHe ||
        'בחר את שיטת העבודה הנוכחית שלך כדי ששרית תתאים לך את הסדר הנכון.',
      presenterImage: step2Prev.presenterImage || fallbackExplaining,
      ...(step2Prev.audioUrl ? { audioUrl: step2Prev.audioUrl } : {}),
      options: existingStep2Options || [
        { value: 'bit_bank', title: 'ביט והעברות בנקאיות', subtitle: 'גבייה ידנית בלי קבלות אוטומטיות' },
        { value: 'credit_terminal', title: 'סליקת אשראי (קשר / נדרים)', subtitle: 'רוצה לחבר סליקה לקבלה אוטומטית' },
        { value: 'paper_spreadsheets', title: 'ניירת, מייל ואקסלים', subtitle: 'צריך סדר בהוצאות, ספקים ורואה חשבון' },
      ],
    },
    {
      ...step3Prev,
      id: 'step_sarit_3',
      widgetType: 'proposal',
      titleHe: step3Prev.titleHe || 'שרית מוכנה לקחת את ניהול החשבונות של העסק שלך',
      descriptionHe:
        step3Prev.descriptionHe ||
        'צרף את שרית לצוות המשרד שלך ותיהנה מגבייה מסודרת, קבלות אוטומטיות ושליטה מלאה בהוצאות.',
      presenterImage: step3Prev.presenterImage || fallbackClosing,
      ...(step3Prev.audioUrl ? { audioUrl: step3Prev.audioUrl } : {}),
    },
  ];

  const patchPayload = {
    quickServerActions: SARIT_QUICK_SERVER_ACTIONS,
    knowledgeCollections: SARIT_KNOWLEDGE_COLLECTIONS,
    interAgentHandoffs: SARIT_INTER_AGENT_HANDOFFS,
    journeySteps: updatedJourneySteps,
    systemPrompts: SARIT_SYSTEM_PROMPTS,
    updatedAtIso: new Date().toISOString(),
  };

  console.log(`[syncSaritDataToFirestore] Preserving existing media & segments on tenants/_public/workers/${WORKER_ID}...`);
  await docRef.update(patchPayload);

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

  console.log('[syncSaritDataToFirestore] VERIFICATION SUMMARY:');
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
  console.error('[syncSaritDataToFirestore] FAILED:', err);
  process.exit(1);
});
