export interface KobyTenantPageSummary {
  id: string;
  title: string;
  slug?: string;
}

export interface KobyTenantAssets {
  dnaCompanyName: string;
  dnaNiche: string;
  dnaServices: string[];
  dnaAudiences: string[];
  pages: KobyTenantPageSummary[];
  crmGroupNames?: string[];
  crmGroupsCount: number;
  formsCount: number;
}

export interface KobyJourneyOption {
  value: string;
  label: string;
  subtitle?: string;
}

export interface KobyJourneyStepDefinition {
  id: string;
  stepNumber: number;
  totalSteps: number;
  questionHe: string;
  subtitleHe?: string;
  inputMode: 'choice_or_text' | 'text';
  placeholderHe: string;
  options?: KobyJourneyOption[];
  optional?: boolean;
  skipLabel?: string;
  isFinal?: boolean;
}

export interface KobyJourneyAnswers {
  // WhatsApp Automation
  waGoal?: string;
  waAudience?: string;
  waLinkedAsset?: string;
  waBotStyle?: string;
  waEndOutcome?: string;
  waTrigger?: string;
  waCustomNiche?: string;

  // CRM Pipeline
  crmTrack?: 'new_leads' | 'existing_clients' | 'test_lead';
  crmSource?: string;
  crmLinkedAsset?: string;
  crmFieldsPref?: string;
  crmFollowUpGoal?: string;

  // Community Hub
  communityType?: string;
  communityGoal?: string;
  communityContentStyle?: string;
  communityCadence?: string;
}

function buildLinkedAssetOptions(assets: KobyTenantAssets): KobyJourneyOption[] {
  const opts: KobyJourneyOption[] = [];

  for (const page of assets.pages.slice(0, 12)) {
    if (!page.title) continue;
    opts.push({
      value: `עמוד: ${page.title}${page.slug ? ` (/${page.slug})` : ''}`,
      label: page.title,
      subtitle: page.slug ? `עמוד באתר · /${page.slug}` : 'עמוד נחיתה קיים',
    });
  }

  for (const srv of assets.dnaServices.slice(0, 4)) {
    if (!srv) continue;
    if (opts.some((o) => o.label.includes(srv))) continue;
    opts.push({
      value: `שירות: ${srv}`,
      label: srv,
      subtitle: 'שירות מתוך ה-DNA של העסק',
    });
  }

  opts.push({
    value: 'כללי לכל העסק',
    label: 'כללי — לכל העסק',
    subtitle: 'ללא חיבור לעמוד בודד',
  });

  return opts;
}

// =============================================================================
// 1. WHATSAPP AUTOMATION JOURNEY (6 Focused Steps)
// =============================================================================

export function getKobyWhatsappStep(
  stepIdx: number,
  assets: KobyTenantAssets
): KobyJourneyStepDefinition {
  const hasDna = Boolean(assets.dnaCompanyName || assets.dnaNiche);
  const dnaTag = assets.dnaCompanyName ? `מחובר ל-DNA של ${assets.dnaCompanyName}` : undefined;

  const steps: Array<Omit<KobyJourneyStepDefinition, 'stepNumber' | 'totalSteps'>> = [
    {
      id: 'waGoal',
      questionHe: 'מה המטרה המרכזית של אוטומציית הוואטסאפ?',
      subtitleHe: dnaTag,
      inputMode: 'choice_or_text',
      placeholderHe: 'או תאר במיקרופון מטרה אחרת...',
      options: [
        {
          value: 'קליטת לידים חדשים ומכירה',
          label: 'קליטת לידים חדשים ומכירה',
          subtitle: 'מענה תוך שניות, חימום וסינון לידים',
        },
        {
          value: 'מכירה חוזרת ושדרוג ללקוחות קיימים',
          label: 'מכירה ללקוחות קיימים',
          subtitle: 'הצעות המשך, חידושים ושדרוגים',
        },
        {
          value: 'בוט שאלות נפוצות ושירות לקוחות 24/7',
          label: 'בוט שאלות נפוצות ושירות',
          subtitle: 'מענה אוטומטי לשאלות שחוזרות על עצמן',
        },
        {
          value: 'תזכורות, תיאום פגישות ומניעת הברזות',
          label: 'תיאום פגישות ותזכורות',
          subtitle: 'אישור הגעה וקביעת מועד בקליק',
        },
      ],
    },
    {
      id: 'waAudience',
      questionHe: 'למי בדיוק האוטומציה הזו מדברת?',
      subtitleHe: 'נדייק את השפה והמסרים בדיוק לקהל הזה',
      inputMode: 'choice_or_text',
      placeholderHe: 'או ספר במיקרופון מי קהל היעד...',
      options: [
        ...assets.dnaAudiences.slice(0, 2).map((aud) => ({
          value: aud,
          label: aud,
          subtitle: 'מתוך ה-DNA שלך',
        })),
        { value: 'לידים חדשים מקמפיין או דף נחיתה', label: 'לידים חדשים מקמפיין / דף' },
        { value: 'לקוחות קיימים שרכשו בעבר', label: 'לקוחות קיימים (מכירה חוזרת)' },
        { value: 'מתעניינים שעדיין מתלבטים', label: 'מתעניינים קרים / מתלבטים' },
      ].slice(0, 4),
    },
    {
      id: 'waLinkedAsset',
      questionHe: 'לאיזה עמוד, שירות או מוצר לחבר את האוטומציה?',
      subtitleHe:
        assets.pages.length > 0
          ? 'זיהיתי עמודים ושירותים קיימים במשרד שלך — בחר או אמור שם עמוד'
          : 'אפשר לבחור מהשירותים שלך או להקליד שם עמוד ספציפי',
      inputMode: 'choice_or_text',
      placeholderHe: 'למשל: עמוד נחיתה למבצע / שם שירות...',
      options: buildLinkedAssetOptions(assets),
    },
    {
      id: 'waBotStyle',
      questionHe: 'איזה סוג בוט ואיך תרצה שינהל את השיחה?',
      subtitleHe: 'אפשר גם להגיד במיקרופון אילו שאלות ספציפיות לשאול',
      inputMode: 'choice_or_text',
      placeholderHe: 'או פרט אילו שאלות חשוב שהבוט ישאל...',
      options: [
        {
          value: 'תפריט כפתורים מהיר (בחירה בקליק)',
          label: 'תפריט כפתורים מהיר',
          subtitle: 'ניווט ברור למידע, מחיר, תמיכה ונציג',
        },
        {
          value: 'שאלון סינון קצר (2-3 שאלות לפני נציג)',
          label: 'שאלון סינון חכם',
          subtitle: 'בודק צורך, התאמה ודחיפות לפני חזרה',
        },
        {
          value: 'מענה ישיר + קישור למכירה או תיאום',
          label: 'מענה מהיר לסגירה',
          subtitle: 'עונה קצר ושולח ישר להזמנה / פגישה',
        },
        {
          value: 'שיחה אישית וחמה שמעבירה לנציג',
          label: 'שיחה אישית + העברה לנציג',
          subtitle: 'יחס אנושי, איסוף פרטים והעברה אליך',
        },
      ],
    },
    {
      id: 'waEndOutcome',
      questionHe: 'מה היעד שהלקוח צריך לבצע בסוף השיחה?',
      inputMode: 'choice_or_text',
      placeholderHe: 'או תאר את הפעולה הרצויה בסיום...',
      options: [
        { value: 'תיאום שיחה או פגישה', label: 'תיאום שיחה / פגישה' },
        { value: 'השארת פרטים ל-CRM וחזרה מנציג', label: 'השארת פרטים ל-CRM' },
        { value: 'מעבר לרכישה או קישור תשלום', label: 'רכישה / קישור תשלום' },
        { value: 'הצטרפות לקהילה או קבוצת VIP', label: 'כניסה לקהילה / קבוצת VIP' },
      ],
    },
    ...(!hasDna
      ? [
          {
            id: 'waCustomNiche',
            questionHe: 'באיזה תחום העסק שלך פועל?',
            inputMode: 'text' as const,
            placeholderHe: 'למשל: קליניקה / עריכת דין / חנות...',
            optional: true,
            skipLabel: 'דלג',
          },
        ]
      : []),
    {
      id: 'waTrigger',
      questionHe: 'איזו מילת טריגר תפעיל את האוטומציה?',
      subtitleHe: dnaTag ? `${dnaTag} · אפשר גם לדלג וקובי יבחר מילה מדויקת` : 'למשל: פרטים, מחירון, VIP, תור',
      inputMode: 'text',
      placeholderHe: 'למשל: פרטים / מחירון / VIP / תור...',
      optional: true,
      skipLabel: 'דלג והפק אוטומציה עכשיו',
      isFinal: true,
    },
  ];

  const safeIdx = Math.min(Math.max(stepIdx, 0), steps.length - 1);
  return {
    ...steps[safeIdx],
    stepNumber: safeIdx + 1,
    totalSteps: steps.length,
  };
}

export function buildKobyWhatsappUserMessage(
  answers: KobyJourneyAnswers,
  assets: KobyTenantAssets
): string {
  return [
    `מטרת האוטומציה: ${answers.waGoal || 'אוטומציית וואטסאפ חכמה'}`,
    `קהל יעד מדויק: ${answers.waAudience || assets.dnaAudiences.join(', ') || 'לקוחות ומתעניינים'}`,
    `חיבור לעמוד / שירות: ${answers.waLinkedAsset || 'כללי לכל העסק'}`,
    `אופי הבוט והשאלות: ${answers.waBotStyle || 'תפריט כפתורים מהיר'}`,
    `יעד בסוף השיחה: ${answers.waEndOutcome || 'תיאום שיחה או השארת פרטים'}`,
    assets.dnaCompanyName ? `שם העסק (Brand DNA): ${assets.dnaCompanyName}` : '',
    answers.waCustomNiche || assets.dnaNiche
      ? `תחום העסק: ${answers.waCustomNiche || assets.dnaNiche}`
      : '',
    answers.waTrigger ? `מילת טריגר מבוקשת: ${answers.waTrigger}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

// =============================================================================
// 2. CRM PIPELINE JOURNEY (5 Focused Steps + Quick Test Lead Branch)
// =============================================================================

export function getKobyCrmStep(
  stepIdx: number,
  answers: KobyJourneyAnswers,
  assets: KobyTenantAssets
): KobyJourneyStepDefinition {
  const dnaTag = assets.dnaCompanyName ? `מחובר ל-DNA של ${assets.dnaCompanyName}` : undefined;

  if (stepIdx === 0) {
    return {
      id: 'crmTrack',
      stepNumber: 1,
      totalSteps: 5,
      questionHe: 'איזה תהליך CRM נבנה עכשיו?',
      subtitleHe: dnaTag,
      inputMode: 'choice_or_text',
      placeholderHe: 'או תאר במיקרופון מה תרצה לנהל ב-CRM...',
      options: [
        {
          value: 'new_leads',
          label: 'משפך קליטה ללידים חדשים',
          subtitle: 'טופס חכם + קבוצת CRM + מעקב אוטומטי',
        },
        {
          value: 'existing_clients',
          label: 'משפך שימור ומכירה ללקוחות קיימים',
          subtitle: 'חידושים, שדרוגים ומעקב אחרי רכישה',
        },
        {
          value: 'test_lead',
          label: 'הוספת ליד בדיקה מהיר ל-CRM',
          subtitle: 'בדיקה חיה של קליטת ליד במערכת',
        },
      ],
    };
  }

  if (answers.crmTrack === 'test_lead') {
    if (stepIdx === 1) {
      return {
        id: 'testLeadName',
        stepNumber: 2,
        totalSteps: 3,
        questionHe: 'מה השם המלא של הליד?',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: דניאל כהן',
      };
    }
    return {
      id: 'testLeadPhone',
      stepNumber: 3,
      totalSteps: 3,
      questionHe: 'מה מספר הטלפון של הליד?',
      inputMode: 'text',
      placeholderHe: 'לדוגמה: 050-0000000',
      isFinal: true,
    };
  }

  const isExisting = answers.crmTrack === 'existing_clients';
  const pipelineSteps: Array<Omit<KobyJourneyStepDefinition, 'stepNumber' | 'totalSteps'>> = [
    {
      id: 'crmSource',
      questionHe: isExisting
        ? 'מאיזו קבוצה או נקודת מגע מגיעים הלקוחות הקיימים?'
        : 'מאיפה מגיעים רוב הלידים למשפך הזה?',
      inputMode: 'choice_or_text',
      placeholderHe: 'או כתוב / אמור מקור אחר...',
      options: isExisting
        ? [
            { value: 'לקוחות שרכשו בחצי השנה האחרונה', label: 'לקוחות שרכשו לאחרונה' },
            { value: 'לקוחות ישנים שרוצים להחזיר לפעילות', label: 'לקוחות ותיקים / רדומים' },
            { value: 'מנויים לפני חידוש או שדרוג', label: 'לפני חידוש / שדרוג חבילה' },
            { value: 'קבוצת VIP / קהילת לקוחות', label: 'קבוצת VIP / קהילה' },
          ]
        : [
            { value: 'דף נחיתה או האתר שלנו', label: 'דף נחיתה / אתר' },
            { value: 'וואטסאפ ורשתות חברתיות', label: 'וואטסאפ ורשתות חברתיות' },
            { value: 'קמפיין ממומן (פייסבוק / גוגל / טיקטוק)', label: 'קמפיין ממומן' },
            { value: 'הפניות ושיחות נכנסות', label: 'הפניות ושיחות נכנסות' },
          ],
    },
    {
      id: 'crmLinkedAsset',
      questionHe: 'לאיזה עמוד, מוצר או שירות לחבר את המשפך?',
      subtitleHe:
        assets.pages.length > 0
          ? 'בחר עמוד או שירות קיים שלך, או אמור במיקרופון'
          : undefined,
      inputMode: 'choice_or_text',
      placeholderHe: 'למשל: שירות מסוים או עמוד נחיתה...',
      options: buildLinkedAssetOptions(assets),
    },
    {
      id: 'crmFieldsPref',
      questionHe: 'איזה מידע הכי חשוב לאסוף מהלקוח בטופס?',
      subtitleHe: 'טופס קצר מביא יותר לידים, טופס ממוקד מסנן טוב יותר',
      inputMode: 'choice_or_text',
      placeholderHe: 'או אמור אילו שדות בדיוק לכלול...',
      options: [
        {
          value: 'שם וטלפון בלבד (מקסימום המרות)',
          label: 'שם וטלפון בלבד',
          subtitle: 'מינימום חיכוך, מקסימום פניות',
        },
        {
          value: 'שם, טלפון + במה מתעניין',
          label: 'שם, טלפון + תחום עניין',
          subtitle: 'איזון מושלם בין כמות לאיכות',
        },
        {
          value: 'שם, טלפון + תקציב ודחיפות',
          label: 'שאלון סינון (כולל תקציב/דחיפות)',
          subtitle: 'מביא רק פניות בשלות',
        },
      ],
    },
    {
      id: 'crmFollowUpGoal',
      questionHe: 'מה יקרה אוטומטית רגע אחרי שהלקוח משאיר פרטים?',
      inputMode: 'choice_or_text',
      placeholderHe: 'או תאר את רצף המעקב הרצוי...',
      options: [
        { value: 'הודעת וואטסאפ מיידית + תיוג ב-CRM', label: 'וואטסאפ מיידי + תיוג ב-CRM' },
        { value: 'שליחת קישור לתיאום שיחה / פגישה', label: 'שליחת קישור לתיאום פגישה' },
        { value: 'רצף של 3 הודעות חימום ומעקב', label: 'רצף 3 הודעות מעקב וחימום' },
        { value: 'שליחת הצעה מיוחדת ללקוח חוזר', label: 'הצעה בלעדית לסגירה מהירה' },
      ],
      isFinal: true,
    },
  ];

  const relIdx = Math.min(Math.max(stepIdx - 1, 0), pipelineSteps.length - 1);
  return {
    ...pipelineSteps[relIdx],
    stepNumber: relIdx + 2,
    totalSteps: pipelineSteps.length + 1,
  };
}

export function buildKobyCrmUserMessage(
  answers: KobyJourneyAnswers,
  assets: KobyTenantAssets
): string {
  return [
    `שם העסק: ${assets.dnaCompanyName || 'העסק שלי'}`,
    assets.dnaNiche ? `תחום ו-DNA: ${assets.dnaNiche}` : '',
    `סוג המשפך: ${
      answers.crmTrack === 'existing_clients'
        ? 'שימור ומכירה חוזרת ללקוחות קיימים'
        : 'קליטה והמרה של לידים חדשים'
    }`,
    `מקור הכניסה: ${answers.crmSource || 'דף נחיתה ווואטסאפ'}`,
    `עמוד / שירות מחובר: ${answers.crmLinkedAsset || 'כללי לכל העסק'}`,
    `העדפת שדות בטופס: ${answers.crmFieldsPref || 'שם, טלפון + תחום עניין'}`,
    `תגובה אוטומטית ומעקב: ${answers.crmFollowUpGoal || 'הודעת וואטסאפ מיידית + תיוג ב-CRM'}`,
    `טפסים קיימים במערכת: ${assets.formsCount}`,
    `קבוצות CRM קיימות: ${assets.crmGroupsCount}`,
  ]
    .filter(Boolean)
    .join('\n');
}

// =============================================================================
// 3. COMMUNITY HUB JOURNEY (4 Focused Steps)
// =============================================================================

export function getKobyCommunityStep(
  stepIdx: number,
  assets: KobyTenantAssets
): KobyJourneyStepDefinition {
  const dnaTag = assets.dnaCompanyName ? `מחובר ל-DNA של ${assets.dnaCompanyName}` : undefined;

  const steps: Array<Omit<KobyJourneyStepDefinition, 'stepNumber' | 'totalSteps'>> = [
    {
      id: 'communityType',
      questionHe: 'איזו קהילה או קבוצת לקוחות נקים?',
      subtitleHe: dnaTag,
      inputMode: 'choice_or_text',
      placeholderHe: 'או כתוב / אמור שם ונושא לקהילה...',
      options: [
        {
          value: 'מועדון לקוחות VIP (לקוחות קיימים)',
          label: 'מועדון לקוחות VIP',
          subtitle: 'שימור והטבות ללקוחות שכבר קנו',
        },
        {
          value: 'קהילת ערך ותוכן למתעניינים',
          label: 'קהילת ערך למתעניינים',
          subtitle: 'חימום קהל והפיכה ללקוחות',
        },
        {
          value: 'קבוצת השקות, מבצעים והטבות',
          label: 'קבוצת מבצעים והשקות',
          subtitle: 'מכירות מהירות וגישה מוקדמת',
        },
        {
          value: 'קהילת ליווי לשירות או קורס פעיל',
          label: 'קהילת ליווי ושירות',
          subtitle: 'תמיכה, שאלות ותחושת שייכות',
        },
      ],
    },
    {
      id: 'communityGoal',
      questionHe: 'מה היעד העסקי המרכזי של הקהילה?',
      inputMode: 'choice_or_text',
      placeholderHe: 'או ספר במיקרופון מה התוצאה שאתה רוצה...',
      options: [
        { value: 'מכירות חוזרות ושדרוגים ללקוחות קיימים', label: 'מכירות חוזרות ושדרוגים' },
        { value: 'חימום מתעניינים והמרה ללקוחות משלמים', label: 'המרת מתעניינים ללקוחות' },
        { value: 'שימור, נאמנות והפניות (חבר מביא חבר)', label: 'שימור והפניות חבר מביא חבר' },
        { value: 'השקת מוצר, שירות או אירוע חדש', label: 'השקת מוצר / אירוע חדש' },
      ],
    },
    {
      id: 'communityContentStyle',
      questionHe: 'איזה סוג תוכן והודעות חברי הקהילה יקבלו?',
      inputMode: 'choice_or_text',
      placeholderHe: 'או תאר את סגנון התוכן שמתאים לך...',
      options: [
        { value: 'טיפים קצרים וערך שבועי מעשי', label: 'טיפים וערך מעשי' },
        { value: 'הצעות בלעדיות ומבצעים לחברים בלבד', label: 'הטבות ומבצעים בלעדיים' },
        { value: 'סיפורי הצלחה, מאחורי הקלעים ועדכונים', label: 'סיפורי הצלחה ועדכונים' },
        { value: 'שילוב מאוזן של 80% ערך + 20% הצעת מכירה', label: 'שילוב ערך + הצעות מכירה' },
      ],
    },
    {
      id: 'communityCadence',
      questionHe: 'באיזו תדירות תרצה לשדר הודעות לקהילה?',
      inputMode: 'choice_or_text',
      placeholderHe: 'או אמור יום ושעה מועדפים...',
      options: [
        { value: 'פעם בשבוע ביום קבוע', label: 'פעם בשבוע (יום קבוע)' },
        { value: 'פעמיים בשבוע (ערך + הצעה)', label: 'פעמיים בשבוע' },
        { value: 'רק בהשקות ומבצעים מיוחדים', label: 'רק בהשקות ומבצעים' },
      ],
      optional: true,
      skipLabel: 'דלג והפק תכנית קהילה עכשיו',
      isFinal: true,
    },
  ];

  const safeIdx = Math.min(Math.max(stepIdx, 0), steps.length - 1);
  return {
    ...steps[safeIdx],
    stepNumber: safeIdx + 1,
    totalSteps: steps.length,
  };
}

export function buildKobyCommunityUserMessage(
  answers: KobyJourneyAnswers,
  assets: KobyTenantAssets
): string {
  return [
    `שם העסק: ${assets.dnaCompanyName || 'העסק שלי'}`,
    assets.dnaNiche ? `תחום ו-DNA: ${assets.dnaNiche}` : '',
    `סוג הקהילה: ${answers.communityType || 'קהילת לקוחות VIP'}`,
    `יעד עסקי מרכזי: ${answers.communityGoal || 'שימור ומכירות חוזרות'}`,
    `סגנון התוכן והשידורים: ${answers.communityContentStyle || 'שילוב ערך והצעות בלעדיות'}`,
    `תדירות שידור מועדפת: ${answers.communityCadence || 'פעם בשבוע'}`,
  ]
    .filter(Boolean)
    .join('\n');
}
