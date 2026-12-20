import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const admin = require('../../../../functions/node_modules/firebase-admin/lib/index.js');

const TARGET_PROJECT_ID = 'glowmanage';
const WORKER_ID = 'yony_branding';

const app = admin.initializeApp(
  {
    credential: admin.credential.applicationDefault(),
    projectId: TARGET_PROJECT_ID,
  },
  'sync-yony-data-to-firestore'
);

const db = app.firestore();

const YONY_QUICK_SERVER_ACTIONS = [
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
];

const YONY_INTER_AGENT_HANDOFFS = [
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
];

const YONY_KNOWLEDGE_COLLECTIONS = {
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
};

const YONY_SYSTEM_PROMPTS = {
  corePersonaPrompt:
    'אתה יוני, מעצב קריאייטיב ומנהל מותג דיגיטלי מודרני ואלגנטי במערכת KOSUN. אתה מדבר בעברית חמה, מקצועית וממוקדת תוצאות עסקיות. לעולם אל תזכיר "טוקנים" או "AI" — דבר רק על מיתוג, Brand DNA, נראות, בידול מול מתחרים, דפי נחיתה ותוצאות.',
  userQaPrompt:
    'ענה על שאלת הלקוח בגובה העיניים, תן טיפ מיתוגי מעשי אחד לפחות, והזמן אותו לבחור פעולה מהתפריט (שדרוג שפה חזותית, מחקר שוק ומתחרים או בניית עמוד נחיתה ממותג).',
  objectionPrompt:
    'הסבר שבמקום לשלם אלפי שקלים ולחכות שבועות לספקים מפוזרים, בסטודיו הדיגיטלי של יוני מקבלים תוצרים מהירים, אחידים ומדויקים בבעלות מלאה וללא התחייבות.',
  handoffPrompt:
    'לחיבור לידים, CRM 360 ואוטומציות וואטסאפ הפנה לקובי; לסליקה, גבייה, קבלות וחשבוניות הפנה לשרית מנהלת החשבונות הדיגיטלית; להגדרות משרד כלליות, דומיין ונכסים הפנה לאיתי לוי.',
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

  const step1Prev = existingSteps.find((s) => s.id === 'step_yony_1') || existingSteps[0] || {};
  const step2Prev = existingSteps.find((s) => s.id === 'step_yony_2') || existingSteps[1] || {};
  const step3Prev = existingSteps.find((s) => s.id === 'step_yony_3') || existingSteps[2] || {};

  const fallbackAvatar = existingMedia.avatarImageUrl || existingShots.greeting || '';
  const fallbackExplaining = existingShots.explaining || fallbackAvatar;
  const fallbackClosing = existingShots.closing || fallbackAvatar;

  const updatedJourneySteps = [
    {
      ...step1Prev,
      id: 'step_yony_1',
      widgetType: 'cards',
      titleHe: step1Prev.titleHe || 'איזה שדרוג מיתוגי הכי דחוף לעסק שלך?',
      descriptionHe: step1Prev.descriptionHe || 'בחר את הכיוון שתרצה שיוני יבנה איתך עכשיו:',
      presenterImage: step1Prev.presenterImage || fallbackAvatar,
      ...(step1Prev.audioUrl ? { audioUrl: step1Prev.audioUrl } : {}),
      options: [
        { value: 'brand_dna', title: 'זהות מותג ולוגו', subtitle: 'צבעים, טיפוגרפיה ומסר מנצח' },
        { value: 'landing_page', title: 'דף נחיתה ממותג', subtitle: 'עמוד שירותים שמביא פניות' },
        { value: 'competitor_edge', title: 'בידול מול מתחרים', subtitle: 'מחקר שוק ומיצוב העסק' },
      ],
    },
    {
      ...step2Prev,
      id: 'step_yony_2',
      widgetType: 'cards',
      titleHe: step2Prev.titleHe || 'ספר לי בקצרה על העסק וקהל היעד',
      descriptionHe:
        step2Prev.descriptionHe ||
        'הזן שם עסק ותחום פעילות כדי שיוני יתאים את הסגנון המדויק.',
      presenterImage: step2Prev.presenterImage || fallbackExplaining,
      options: step2Prev.options || [
        { value: 'services_b2c', title: 'שירותים ללקוחות פרטיים', subtitle: 'קליניקה, אימון, טיפוח או אירוח' },
        { value: 'b2b_consulting', title: 'שירותים לעסקים וייעוץ', subtitle: 'סמכות מקצועית ולידים איכותיים' },
        { value: 'ecommerce_brand', title: 'מותג מוצרים או חנות', subtitle: 'נראות יוקרתית והצגת קטלוג' },
      ],
    },
    {
      ...step3Prev,
      id: 'step_yony_3',
      widgetType: 'proposal',
      titleHe: step3Prev.titleHe || 'סטודיו המיתוג של יוני מוכן לעבודה',
      descriptionHe:
        step3Prev.descriptionHe ||
        'אפשר להפעיל את המשרד של יוני כחלק מהצוות שלך ולקבל תוצרים מיידיים.',
      presenterImage: step3Prev.presenterImage || fallbackClosing,
    },
  ];

  const patchPayload = {
    commercial: {
      agentId: 'branding_agent',
      monthlyPriceILS: 199,
      monthlyPageLimit: 5,
      includedActionsLabelHe: 'עד 5 עמודים בחודש + ספר מותג + 1GB אחסון KosCloud',
      storageBonusGB: 1,
      includedInBundles: ['starter', 'growth', 'pro', 'all_in'],
    },
    quickServerActions: YONY_QUICK_SERVER_ACTIONS,
    knowledgeCollections: YONY_KNOWLEDGE_COLLECTIONS,
    interAgentHandoffs: YONY_INTER_AGENT_HANDOFFS,
    journeySteps: updatedJourneySteps,
    systemPrompts: YONY_SYSTEM_PROMPTS,
    updatedAtIso: new Date().toISOString(),
  };

  console.log(`[syncYonyDataToFirestore] Preserving existing media & segments on tenants/_public/workers/${WORKER_ID}...`);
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

  console.log('[syncYonyDataToFirestore] VERIFICATION SUMMARY:');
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
  console.error('[syncYonyDataToFirestore] FAILED:', err);
  process.exit(1);
});
