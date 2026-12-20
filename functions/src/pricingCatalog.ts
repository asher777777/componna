/**
 * KOSUN Server Pricing Catalog & Unit Cost Calculator (ILS)
 * Single source of truth for Office Rent, Digital Employees, Bundles, Overtime Packs,
 * Gemini/Firebase unit costs, and WhatsApp command privileges.
 */

export const USD_TO_ILS = 3.7;

export type AgentId =
  | 'branding_agent'
  | 'crm_agent'
  | 'private_whatsapp_addon'
  | 'accounting_agent'
  | 'expenses_addon'
  | 'product_agent'
  | 'projects_agent';

export type BundleId = 'starter' | 'growth' | 'pro' | 'all_in';

export interface AgentCatalogItem {
  id: AgentId;
  titleHe: string;
  roleSummaryHe: string;
  monthlyPriceILS: number;
  maxInternalCostILS: number;
  includedActionsLabelHe: string;
  requiresAgentId?: AgentId;
  storageBonusGB: number;
  monthlyPageLimit?: number;
  whatsappKeywords: Array<{ command: string; description: string }>;
}

export interface BundleCatalogItem {
  id: BundleId;
  titleHe: string;
  subtitleHe: string;
  monthlyPriceILS: number;
  standaloneValueILS: number;
  maxInternalCostILS: number;
  includedAgentIds: AgentId[];
  highlightsHe: string[];
}

export interface OvertimePackItem {
  id: 'overtime_basic' | 'overtime_growth';
  titleHe: string;
  priceILS: number;
  extraOvertimeBudgetILS: number;
  extraStorageGB: number;
  descriptionHe: string;
}

export const OFFICE_BASE_RENT = {
  id: 'office_base',
  titleHe: 'שכירות המשרד הדיגיטלי (בסיס חובה)',
  monthlyPriceILS: 89,
  maxInternalCostILS: 3.5,
  includedStorageGB: 1,
  includedServerRequests: 50_000,
  highlightsHe: [
    'כתובת סאב-דומיין אישית (name.kosun.pro)',
    'כרטיס ביקור דיגיטלי ראשי + משרד ניהול אחורי (Back Office)',
    '1GB אחסון בסיסי ועד 50,000 בקשות שרת בחודש',
  ],
  whatsappKeywords: [
    { command: 'תפריט', description: 'פתיחת תפריט השירותים והניהול של המשרד בוואטסאפ' },
    { command: 'מצב משרד / יתרה', description: 'בדיקת יתרת המטבעות, מצב הצוות ונכסי המשרד' },
  ],
};

export const AGENTS_CATALOG: Record<AgentId, AgentCatalogItem> = {
  branding_agent: {
    id: 'branding_agent',
    titleHe: 'סוכן מיתוג ותוכן',
    roleSummaryHe: 'מיתוג מחדש של העסק, יצירת לוגו ותמונות אווירה, הקמת דפים דיגיטליים לפי אפיון ופריסה באתר.',
    monthlyPriceILS: 199,
    maxInternalCostILS: 22,
    includedActionsLabelHe: 'עד 5 עמודים בחודש + ספר מותג + 1GB אחסון KosCloud',
    storageBonusGB: 1,
    monthlyPageLimit: 5,
    whatsappKeywords: [
      { command: 'צור עמוד / ערוך עמוד', description: 'הקמת עמוד תדמית או עריכת טקסטים ותמונות באתר' },
      { command: 'מיתוג מחדש / לוגו', description: 'הפקת שפה ויזואלית, צבעים ותמונות אווירה לעסק' },
    ],
  },
  crm_agent: {
    id: 'crm_agent',
    titleHe: 'סוכן קשרי לקוחות (CRM ואוטומציות)',
    roleSummaryHe: 'חיבור טפסים, איסוף לידים, תיעוד שיחות ב-CRM ואוטומציות וואטסאפ בסיסיות דרך מרכזיית קושאן (₪100/חודש).',
    monthlyPriceILS: 100,
    maxInternalCostILS: 9,
    includedActionsLabelHe: 'חיבור טפסים ואוטומציות וואטסאפ בסיסי (עד 800 פעולות שיחה ולידים)',
    storageBonusGB: 0,
    whatsappKeywords: [
      { command: 'דף נחיתה / שלח פלייר', description: 'הפיכת פלייר או רעיון לדף נחיתה פעיל עם טופס לידים' },
      { command: 'הוסף טופס / לידים', description: 'חיבור טפסי הרשמה ותיעוד פניות אוטומטי ב-CRM' },
    ],
  },
  private_whatsapp_addon: {
    id: 'private_whatsapp_addon',
    titleHe: 'מוקדנית וואטסאפ פרטית (מספר עסקי ייעודי)',
    roleSummaryHe: 'בוט שירות אישי בוואטסאפ ממספר העסק הפרטי של הלקוח (תוספת ₪200/חודש מעל סוכן CRM ₪100 — סה"כ ₪300/חודש למסלול המשולב).',
    monthlyPriceILS: 200,
    maxInternalCostILS: 48.5,
    includedActionsLabelHe: 'בוט שירות אישי בוואטסאפ ממספר עסקי ייעודי (+₪200 כתוספת ל-CRM = ₪300/חודש סה"כ)',
    requiresAgentId: 'crm_agent',
    storageBonusGB: 0,
    whatsappKeywords: [
      { command: 'שלח סטטוס / שידור', description: 'שליחת עדכונים ושידורים לרשימות הלקוחות מהמספר העסקי' },
    ],
  },
  accounting_agent: {
    id: 'accounting_agent',
    titleHe: 'מנהל חשבון וגבייה',
    roleSummaryHe: 'חיבור סליקה לעמודים, גבייה אוטומטית, הפקת קבלות וניהול תקבולים.',
    monthlyPriceILS: 111,
    maxInternalCostILS: 4,
    includedActionsLabelHe: 'עד 500 פעולות סליקה, גבייה ומסמכים חשבונאיים',
    storageBonusGB: 0,
    whatsappKeywords: [
      { command: 'הפק קבלה / קישור תשלום', description: 'יצירת דרישת תשלום או קבלה ללקוח' },
    ],
  },
  expenses_addon: {
    id: 'expenses_addon',
    titleHe: 'עוזר הוצאות וספקים',
    roleSummaryHe: 'ניהול הוצאות שוטף, קליטת הוצאות ואיתור/השוואת ספקים חדשים ברשת.',
    monthlyPriceILS: 111,
    maxInternalCostILS: 12,
    includedActionsLabelHe: 'עד 250 פעולות רכש, מחקר ספקים והוצאות',
    requiresAgentId: 'accounting_agent',
    storageBonusGB: 0,
    whatsappKeywords: [
      { command: 'רשום הוצאה / חפש ספק', description: 'תיעוד הוצאה עסקית או איתור ספקים רלוונטיים' },
    ],
  },
  product_agent: {
    id: 'product_agent',
    titleHe: 'מנהל מוצר',
    roleSummaryHe: 'בניית קטלוג מוצרים ושירותים, תמחור חבילות, כתיבת והשבחת הצעות ערך ודפי מוצר.',
    monthlyPriceILS: 133,
    maxInternalCostILS: 12,
    includedActionsLabelHe: 'עד 200 פעולות אסטרטגיה, תמחור ומוצר',
    storageBonusGB: 0,
    whatsappKeywords: [
      { command: 'בנה חבילה / קטלוג', description: 'יצירת הצעת ערך, תמחור או דף מוצר חדש' },
    ],
  },
  projects_agent: {
    id: 'projects_agent',
    titleHe: 'מנהל פרויקטים',
    roleSummaryHe: 'ניהול משימות, לוחות זמנים, מעקב ביצוע מול לקוחות וספקים ותזכורות אוטומטיות.',
    monthlyPriceILS: 111,
    maxInternalCostILS: 6,
    includedActionsLabelHe: 'עד 500 עדכונים, משימות ותזכורות',
    storageBonusGB: 0,
    whatsappKeywords: [
      { command: 'משימה חדשה / סטטוס פרויקט', description: 'פתיחת משימה, תזכורת או מעקב התקדמות' },
    ],
  },
};

export const BUNDLES_CATALOG: Record<BundleId, BundleCatalogItem> = {
  starter: {
    id: 'starter',
    titleHe: 'משרד תדמית (Starter)',
    subtitleHe: 'משרד דיגיטלי + סוכן מיתוג ותוכן',
    monthlyPriceILS: 249,
    standaloneValueILS: 288,
    maxInternalCostILS: 25,
    includedAgentIds: ['branding_agent'],
    highlightsHe: [
      'סאב-דומיין אישי (name.kosun.pro) וכרטיס ביקור חי',
      'סוכן מיתוג ותוכן להקמת עד 5 עמודים בחודש, ספר מותג ותמונות אווירה',
      'סה"כ 2GB אחסון מדיה (1GB בסיס + 1GB KosCloud)',
    ],
  },
  growth: {
    id: 'growth',
    titleHe: 'משרד מכירות ולידים (Growth)',
    subtitleHe: 'משרד דיגיטלי + סוכן מיתוג + סוכן קשרי לקוחות',
    monthlyPriceILS: 379,
    standaloneValueILS: 388,
    maxInternalCostILS: 34,
    includedAgentIds: ['branding_agent', 'crm_agent'],
    highlightsHe: [
      'הכול מחבילת Starter + דפי נחיתה ואיסוף לידים ל-CRM',
      'אוטומציות וואטסאפ דרך מרכזיית קושאן',
      'עד 800 פעולות לקוח ומעקב מלא ב-CRM',
    ],
  },
  pro: {
    id: 'pro',
    titleHe: 'משרד עסקי מלא (Pro)',
    subtitleHe: 'משרד + מיתוג + קשרי לקוחות + מוקדנית פרטית + מנהל חשבון וגבייה',
    monthlyPriceILS: 649,
    standaloneValueILS: 699,
    maxInternalCostILS: 86,
    includedAgentIds: ['branding_agent', 'crm_agent', 'private_whatsapp_addon', 'accounting_agent'],
    highlightsHe: [
      'מספר וואטסאפ עסקי פרטי עם מוקדנית AI מלאה',
      'סליקת קשר, גבייה אוטומטית והפקת קבלות',
      'נוכחות, שיווק, לידים וגבייה תחת קורת גג אחת',
    ],
  },
  all_in: {
    id: 'all_in',
    titleHe: 'משרד מנכ"ל אולטימטיבי (All-In)',
    subtitleHe: 'כל הצוות המלא (7 עובדים דיגיטליים) + משרד דיגיטלי',
    monthlyPriceILS: 949,
    standaloneValueILS: 1054,
    maxInternalCostILS: 115,
    includedAgentIds: [
      'branding_agent',
      'crm_agent',
      'private_whatsapp_addon',
      'accounting_agent',
      'expenses_addon',
      'product_agent',
      'projects_agent',
    ],
    highlightsHe: [
      'כל 7 העובדים הדיגיטליים זמינים ופועלים במשרד שלך',
      'כולל מוקדנית פרטית, עוזר הוצאות, מנהל מוצר ומנהל פרויקטים',
      'חיסכון חודשי של ₪105 לעומת גיוס נפרד',
    ],
  },
};

export const OVERTIME_PACKS: Record<'overtime_basic' | 'overtime_growth', OvertimePackItem> = {
  overtime_basic: {
    id: 'overtime_basic',
    titleHe: 'בנק שעות נוספות בסיסי + 5GB אחסון',
    priceILS: 74,
    extraOvertimeBudgetILS: 18,
    extraStorageGB: 5,
    descriptionHe: 'הרחבת מכסת הפעולות של העובדים במשרד + 5GB אחסון מדיה',
  },
  overtime_growth: {
    id: 'overtime_growth',
    titleHe: 'בנק צמיחה והפקות + 15GB אחסון',
    priceILS: 185,
    extraOvertimeBudgetILS: 45,
    extraStorageGB: 15,
    descriptionHe: 'מכסת שעות נוספות מוגדלת + 15GB אחסון + תקציב הפקת 5 סרטונים מהירים',
  },
};

export interface AiActionMeteringInput {
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  imagesCount?: number;
  imageResolution?: '1k' | '2k' | '4k' | 'fast';
  videoSeconds?: number;
  videoTier?: 'fast' | 'standard';
  searchQueries?: number;
  audioMinutes?: number;
  audioLive?: boolean;
}

export interface AiActionCostResult {
  actualCostUSD: number;
  actualCostILS: number;
  retailPriceILS: number;
  netProfitILS: number;
}

/**
 * Calculates real Google Gemini/Firebase production cost and the 4x retail price (in ILS)
 * per BP/התוכנית_הכללית.md.
 */
export function calculateActionCostILS(input: AiActionMeteringInput): AiActionCostResult {
  const model = String(input.model || 'gemini-3.6-flash').toLowerCase();
  const inTok = Math.max(0, Number(input.inputTokens || 0));
  const outTok = Math.max(0, Number(input.outputTokens || 0));

  let inRatePer1M = 0.75;
  let outRatePer1M = 3.75;

  if (model.includes('hydrogen') || model.includes('gemini-4')) {
    inRatePer1M = 1.5;
    outRatePer1M = 7.5;
  } else if (model.includes('pro')) {
    inRatePer1M = 2.0;
    outRatePer1M = 12.0;
  } else if (model.includes('3.6-flash') || model.includes('3.8-flash')) {
    // Use 2027-safe flash baseline if post-2026, otherwise current 2026 rate
    const is2027OrLater = new Date().getUTCFullYear() >= 2027;
    inRatePer1M = is2027OrLater ? 1.5 : 0.75;
    outRatePer1M = is2027OrLater ? 7.5 : 3.75;
  }

  let costUSD = (inTok / 1_000_000) * inRatePer1M + (outTok / 1_000_000) * outRatePer1M;

  // Image generation
  const images = Math.max(0, Number(input.imagesCount || 0));
  if (images > 0) {
    const res = input.imageResolution || '1k';
    const perImgUSD =
      res === '4k' ? 0.24 : res === 'fast' ? 0.067 : 0.134;
    costUSD += images * perImgUSD;
  }

  // Video generation (Veo)
  const vidSec = Math.max(0, Number(input.videoSeconds || 0));
  if (vidSec > 0) {
    const perSecUSD = input.videoTier === 'standard' ? 0.4 : 0.1;
    costUSD += vidSec * perSecUSD;
  }

  // Google Search / Maps Grounding
  const searches = Math.max(0, Number(input.searchQueries || 0));
  if (searches > 0) {
    costUSD += searches * 0.014;
  }

  // Audio Transcription
  const audioMin = Math.max(0, Number(input.audioMinutes || 0));
  if (audioMin > 0) {
    costUSD += audioMin * (input.audioLive ? 0.009 : 0.005);
  }

  const actualCostILS = Number((costUSD * USD_TO_ILS).toFixed(4));
  // Retail markup matches BP table (~4x cost, minimum ₪0.05 per metered call)
  const retailPriceILS = Number(Math.max(0.05, actualCostILS * 4).toFixed(2));
  const netProfitILS = Number((retailPriceILS - actualCostILS).toFixed(4));

  return {
    actualCostUSD: Number(costUSD.toFixed(6)),
    actualCostILS,
    retailPriceILS,
    netProfitILS,
  };
}

export function getAvailableWhatsAppKeywords(hiredAgentIds: AgentId[]): Array<{ command: string; description: string }> {
  const list = [...OFFICE_BASE_RENT.whatsappKeywords];
  const seen = new Set<string>(list.map((k) => k.command));
  for (const agentId of hiredAgentIds) {
    const item = AGENTS_CATALOG[agentId];
    if (!item) continue;
    for (const kw of item.whatsappKeywords) {
      if (!seen.has(kw.command)) {
        seen.add(kw.command);
        list.push(kw);
      }
    }
  }
  return list;
}
