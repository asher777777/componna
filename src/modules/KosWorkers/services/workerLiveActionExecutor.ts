import {
  askWorkerStructuredPlan,
  executeWorkerActionOnServer,
} from '../api/kosWorkersApi';
import type { WorkerBundleDTO } from '../types/kosWorkers.types';

export interface WorkerCreatedAssetItem {
  kind: string;
  id: string;
  collectionPath: string;
  labelHe: string;
  detailHe?: string;
  liveUrl?: string;
}

export interface WorkerLiveExecutionResult {
  actionType:
    | 'payment_request'
    | 'receipt_issue'
    | 'expenses_tracker'
    | 'visual_upgrade'
    | 'market_research';
  mode: 'executed' | 'preview';
  summaryHe: string;
  createdAssets: WorkerCreatedAssetItem[];
  paymentUrl?: string;
  whatsappShareUrl?: string;
  amountILS?: number;
  serviceTitleHe?: string;
  paymentMessageHe?: string;
  docNumber?: string;
  docTypeHe?: string;
  clientNameHe?: string;
  receiptSummaryHe?: string;
  expenses?: Array<{
    id?: string;
    supplierName: string;
    categoryHe: string;
    amountILS: number;
    notesHe?: string;
  }>;
  taxTipsHe?: string[];
  brandNameHe?: string;
  taglineHe?: string;
  palette?: { primaryHex: string; secondaryHex: string; accentHex: string };
  toneOfVoiceHe?: string;
  keyMessagesHe?: string[];
  brandDnaRoute?: string;
  competitorsHe?: Array<{ name: string; strength: string; gap: string }>;
  differentiatorsHe?: string[];
  recommendedOffersHe?: string[];
  warningHe?: string;
}

const DEFAULT_SARIT_PROMPT =
  'את שרית, מנהלת הכספים, הגבייה והנהלת החשבונות במשרד הדיגיטלי של KOSUN. תפקידך לנסח דרישות תשלום, מסמכים חשבונאיים ורישום הוצאות בצורה מדויקת, בהירה ומקצועית בעברית תקנית.';

const DEFAULT_YONY_PROMPT =
  'אתה יוני, מנהל המיתוג, העיצוב והאסטרטגיה העסקית במשרד הדיגיטלי של KOSUN. תפקידך לבנות זהות מותגית חדה, פלטות צבעים מדויקות ודוחות מחקר שוק ובידול ישימים בעברית תקנית.';

function isGuestMode(tenantId: string, isGuest?: boolean): boolean {
  if (isGuest) return true;
  const clean = String(tenantId || '').trim().toLowerCase();
  return !clean || clean === 'guest' || clean === 'anonymous' || clean === 'demo';
}

function resolveWorkerSystemPrompt(worker: WorkerBundleDTO | undefined, fallback: string): string {
  const prompt = String(worker?.systemPrompts?.corePersonaPrompt || '').trim();
  return prompt || fallback;
}

function resolveHexColor(raw: unknown, fallback: string): string {
  const cleaned = String(raw || '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(cleaned) ? cleaned : fallback;
}

function sanitizePositiveAmount(raw: unknown, fallback: number): number {
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0) {
    return Math.round(n * 100) / 100;
  }
  return fallback;
}

// =============================================================================
// 1. PAYMENT REQUEST ACTION (Sarit)
// =============================================================================

interface PaymentRequestPlanSchema {
  summaryHe?: string;
  serviceTitleHe?: string;
  paymentMessageHe?: string;
}

export async function executePaymentRequestAction(params: {
  tenantId: string;
  isGuest: boolean;
  worker: WorkerBundleDTO;
  serviceTitle: string;
  amountILS: number;
  clientName?: string;
  knowledgeContext?: string;
}): Promise<WorkerLiveExecutionResult> {
  const workerId = String(params.worker?.workerId || 'sarit_accounting').trim() || 'sarit_accounting';
  const guest = isGuestMode(params.tenantId, params.isGuest);
  const serviceTitleClean = String(params.serviceTitle || '').trim() || 'שירות מקצועי';
  const amountILS = sanitizePositiveAmount(params.amountILS, 250);
  const clientNameHe = String(params.clientName || '').trim();

  const schemaPrompt = `${resolveWorkerSystemPrompt(params.worker, DEFAULT_SARIT_PROMPT)}

עליך להכין דרישת תשלום מסודרת ומקצועית בעברית עבור השירות "${serviceTitleClean}" בסכום ₪${amountILS}${clientNameHe ? ` עבור הלקוח/ה ${clientNameHe}` : ''}.
החזר אובייקט JSON בדיוק לפי הסכמה הבאה (בעברית מלאה):
{
  "summaryHe": "משפט סיכום קצר ומקצועי על דרישת התשלום שנוצרה",
  "serviceTitleHe": "כותרת ברורה ומכובדת לשירות בטופס התשלום",
  "paymentMessageHe": "נוסח הודעת וואטסאפ אדיבה, קצרה וברורה לשליחת קישור התשלום ללקוח (ללא הקישור עצמו — הקישור יצורף אוטומטית בסוף)"
}`;

  const userMessage = [
    `שם השירות / מוצר: ${serviceTitleClean}`,
    `סכום לגבייה: ₪${amountILS}`,
    clientNameHe ? `שם הלקוח: ${clientNameHe}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  let plan: PaymentRequestPlanSchema = {};
  try {
    plan = await askWorkerStructuredPlan<PaymentRequestPlanSchema>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId,
      systemPrompt: schemaPrompt,
      userMessage,
      functionCallName: 'sarit_payment_request',
      toolType: 'payment_request',
      knowledgeContext: params.knowledgeContext,
    });
  } catch (err) {
    console.warn('[workerLiveActionExecutor] Falling back to default payment request plan:', err);
  }

  const serviceTitleHe = String(plan.serviceTitleHe || '').trim() || serviceTitleClean;
  const paymentMessageHe =
    String(plan.paymentMessageHe || '').trim() ||
    `שלום${clientNameHe ? ` ${clientNameHe}` : ''}, מצורף קישור מאובטח להסדרת התשלום עבור "${serviceTitleHe}" בסך ₪${amountILS}. תודה רבה!`;

  const previewPaymentUrl = `https://kosun.pro/?formId=sarit_pay_preview`;
  const previewWhatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${paymentMessageHe}\n${previewPaymentUrl}`)}`;

  if (guest) {
    return {
      actionType: 'payment_request',
      mode: 'preview',
      summaryHe:
        String(plan.summaryHe || '').trim() ||
        `הכנתי טיוטת דרישת תשלום עבור "${serviceTitleHe}" בסך ₪${amountILS}${clientNameHe ? ` ללקוח/ה ${clientNameHe}` : ''}.`,
      createdAssets: [],
      paymentUrl: previewPaymentUrl,
      whatsappShareUrl: previewWhatsappUrl,
      amountILS,
      serviceTitleHe,
      clientNameHe: clientNameHe || undefined,
      paymentMessageHe,
      warningHe:
        'מצב תצוגה מקדימה בלבד (אורח): טופס התשלום ודרישת התשלום טרם נשמרו ב-Firestore. התחבר למשרד שלך כדי להפיק קישור גבייה אמיתי.',
    };
  }

  const serverRes = await executeWorkerActionOnServer({
    tenantId: params.tenantId,
    workerId,
    actionType: 'payment_request',
    payload: {
      serviceTitleHe,
      amountILS,
      clientNameHe,
      paymentMessageHe,
    },
  });

  return {
    actionType: 'payment_request',
    mode: 'executed',
    summaryHe:
      String(plan.summaryHe || '').trim() ||
      `טופס תשלום פעיל ודרישת תשלום בסך ₪${amountILS} עבור "${serviceTitleHe}" נוצרו ונשמרו במערכת!`,
    createdAssets: Array.isArray(serverRes.createdAssets) ? serverRes.createdAssets : [],
    paymentUrl: serverRes.paymentUrl || previewPaymentUrl,
    whatsappShareUrl: serverRes.whatsappShareUrl || previewWhatsappUrl,
    amountILS,
    serviceTitleHe,
    clientNameHe: clientNameHe || undefined,
    paymentMessageHe,
  };
}

// =============================================================================
// 2. RECEIPT ISSUE ACTION (Sarit)
// =============================================================================

interface ReceiptIssuePlanSchema {
  summaryHe?: string;
  docTypeHe?: string;
  descriptionHe?: string;
  paymentMethodHe?: string;
  receiptSummaryHe?: string;
}

export async function executeReceiptIssueAction(params: {
  tenantId: string;
  isGuest: boolean;
  worker: WorkerBundleDTO;
  clientName: string;
  amountILS: number;
  description: string;
  docType?: string;
  paymentMethod?: string;
  knowledgeContext?: string;
}): Promise<WorkerLiveExecutionResult> {
  const workerId = String(params.worker?.workerId || 'sarit_accounting').trim() || 'sarit_accounting';
  const guest = isGuestMode(params.tenantId, params.isGuest);
  const clientNameHe = String(params.clientName || '').trim() || 'לקוח כללי';
  const amountILS = sanitizePositiveAmount(params.amountILS, 0);
  const rawDescription = String(params.description || '').trim() || 'שירותים מקצועיים';
  const requestedDocType = String(params.docType || '').trim() || 'חשבונית מס / קבלה';
  const requestedPaymentMethod = String(params.paymentMethod || '').trim() || 'העברה בנקאית';

  const schemaPrompt = `${resolveWorkerSystemPrompt(params.worker, DEFAULT_SARIT_PROMPT)}

עליך להכין טיוטת מסמך חשבונאי מסודרת בעברית (${requestedDocType}) עבור הלקוח "${clientNameHe}" בסכום ₪${amountILS}.
החזר אובייקט JSON בדיוק לפי הסכמה הבאה (בעברית מלאה):
{
  "summaryHe": "משפט סיכום קצר על הפקת המסמך החשבונאי",
  "docTypeHe": "סוג המסמך בעברית (למשל: חשבונית מס / קבלה, קבלה, חשבונית עסקה)",
  "descriptionHe": "פירוט שורה מקצועי וברור למסמך החשבונאי",
  "paymentMethodHe": "אמצעי התשלום בעברית",
  "receiptSummaryHe": "תקציר קצר של המסמך המוכן לאישור ושליחה ללקוח"
}`;

  const userMessage = [
    `שם הלקוח: ${clientNameHe}`,
    `סכום: ₪${amountILS}`,
    `פירוט השירות / עסקה: ${rawDescription}`,
    `סוג מסמך מבוקש: ${requestedDocType}`,
    `אמצעי תשלום: ${requestedPaymentMethod}`,
  ].join('\n');

  let plan: ReceiptIssuePlanSchema = {};
  try {
    plan = await askWorkerStructuredPlan<ReceiptIssuePlanSchema>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId,
      systemPrompt: schemaPrompt,
      userMessage,
      functionCallName: 'sarit_receipt_issue',
      toolType: 'receipt_issue',
      knowledgeContext: params.knowledgeContext,
    });
  } catch (err) {
    console.warn('[workerLiveActionExecutor] Falling back to default receipt issue plan:', err);
  }

  const docTypeHe = String(plan.docTypeHe || '').trim() || requestedDocType;
  const descriptionHe = String(plan.descriptionHe || '').trim() || rawDescription;
  const paymentMethodHe = String(plan.paymentMethodHe || '').trim() || requestedPaymentMethod;
  const receiptSummaryHe =
    String(plan.receiptSummaryHe || '').trim() ||
    `${docTypeHe} עבור ${clientNameHe} — ${descriptionHe} בסך ₪${amountILS} (${paymentMethodHe}).`;

  const previewDocNumber = `KOS-${new Date().getFullYear()}-0001`;

  if (guest) {
    return {
      actionType: 'receipt_issue',
      mode: 'preview',
      summaryHe:
        String(plan.summaryHe || '').trim() ||
        `הכנתי תצוגה מקדימה ל-${docTypeHe} עבור ${clientNameHe} בסך ₪${amountILS}.`,
      createdAssets: [],
      docNumber: previewDocNumber,
      docTypeHe,
      clientNameHe,
      amountILS,
      receiptSummaryHe,
      warningHe:
        'מצב תצוגה מקדימה בלבד (אורח): המסמך טרם נשמר ב-Firestore. התחבר למשרד שלך כדי לשמור מסמך חשבונאי ממוספר במערכת.',
    };
  }

  const serverRes = await executeWorkerActionOnServer({
    tenantId: params.tenantId,
    workerId,
    actionType: 'receipt_issue',
    payload: {
      docTypeHe,
      clientNameHe,
      amountILS,
      descriptionHe,
      paymentMethodHe,
    },
  });

  const docNumber = String(serverRes.docNumber || previewDocNumber);

  return {
    actionType: 'receipt_issue',
    mode: 'executed',
    summaryHe:
      String(plan.summaryHe || '').trim() ||
      `${docTypeHe} #${docNumber} עבור ${clientNameHe} בסך ₪${amountILS} נשמרה בהצלחה במערכת!`,
    createdAssets: Array.isArray(serverRes.createdAssets) ? serverRes.createdAssets : [],
    docNumber,
    docTypeHe,
    clientNameHe,
    amountILS,
    receiptSummaryHe,
  };
}

// =============================================================================
// 3. EXPENSES TRACKER ACTION (Sarit)
// =============================================================================

interface ExpensesTrackerPlanSchema {
  summaryHe?: string;
  expenses?: Array<{
    supplierName?: string;
    categoryHe?: string;
    amountILS?: number;
    notesHe?: string;
  }>;
  taxTipsHe?: string[];
}

export async function executeExpensesTrackerAction(params: {
  tenantId: string;
  isGuest: boolean;
  worker: WorkerBundleDTO;
  expenseText: string;
  amountILS?: number;
  supplierName?: string;
  knowledgeContext?: string;
}): Promise<WorkerLiveExecutionResult> {
  const workerId = String(params.worker?.workerId || 'sarit_accounting').trim() || 'sarit_accounting';
  const guest = isGuestMode(params.tenantId, params.isGuest);
  const expenseText = String(params.expenseText || '').trim();
  const explicitSupplier = String(params.supplierName || '').trim();
  const explicitAmount =
    params.amountILS !== undefined && Number.isFinite(Number(params.amountILS))
      ? Math.max(0, Math.round(Number(params.amountILS) * 100) / 100)
      : undefined;

  const schemaPrompt = `${resolveWorkerSystemPrompt(params.worker, DEFAULT_SARIT_PROMPT)}

עליך לחלץ, לסווג ולארגן את ההוצאות העסקיות מהטקסט שסיפק בעל העסק (עד 5 הוצאות) ולהוסיף 2–3 טיפים קצרים ומעשיים להכרה במס/מע״מ בישראל.
החזר אובייקט JSON בדיוק לפי הסכמה הבאה (בעברית מלאה):
{
  "summaryHe": "משפט סיכום קצר על ההוצאות שסווגו ונרשמו",
  "expenses": [
    {
      "supplierName": "שם הספק",
      "categoryHe": "קטגוריה חשבונאית בעברית (למשל: שיווק ופרסום, תוכנה ודיגיטל, ציוד משרדי, נסיעות ודלק, ייעוץ מקצועי)",
      "amountILS": 150,
      "notesHe": "הערה קצרה על מטרת ההוצאה"
    }
  ],
  "taxTipsHe": [
    "טיפ מעשי קצר לניהול הוצאה זו והכרה במס/מע״מ"
  ]
}`;

  const userMessage = [
    `פירוט ההוצאה / הוצאות: ${expenseText || 'הוצאה עסקית שוטפת'}`,
    explicitSupplier ? `שם ספק שצוין: ${explicitSupplier}` : '',
    explicitAmount !== undefined ? `סכום שצוין: ₪${explicitAmount}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  let plan: ExpensesTrackerPlanSchema = {};
  try {
    plan = await askWorkerStructuredPlan<ExpensesTrackerPlanSchema>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId,
      systemPrompt: schemaPrompt,
      userMessage,
      functionCallName: 'sarit_expenses_tracker',
      toolType: 'expenses_tracker',
      knowledgeContext: params.knowledgeContext,
    });
  } catch (err) {
    console.warn('[workerLiveActionExecutor] Falling back to default expenses tracker plan:', err);
  }

  const normalizedExpenses =
    Array.isArray(plan.expenses) && plan.expenses.length > 0
      ? plan.expenses.slice(0, 5).map((item, idx) => {
          const parsedAmt = Number(item?.amountILS);
          const amt =
            Number.isFinite(parsedAmt) && parsedAmt >= 0
              ? Math.round(parsedAmt * 100) / 100
              : explicitAmount ?? 0;
          return {
            supplierName:
              String(item?.supplierName || explicitSupplier || `ספק #${idx + 1}`).trim() ||
              `ספק #${idx + 1}`,
            categoryHe: String(item?.categoryHe || 'הוצאות תפעול').trim() || 'הוצאות תפעול',
            amountILS: amt,
            notesHe: String(item?.notesHe || expenseText).trim(),
          };
        })
      : [
          {
            supplierName: explicitSupplier || 'ספק כללי',
            categoryHe: 'הוצאות תפעול',
            amountILS: explicitAmount ?? 0,
            notesHe: expenseText || 'הוצאה עסקית שנרשמה דרך שרית',
          },
        ];

  const taxTipsHe =
    Array.isArray(plan.taxTipsHe) && plan.taxTipsHe.length > 0
      ? plan.taxTipsHe.map((t) => String(t).trim()).filter(Boolean).slice(0, 4)
      : [
          'שמור את חשבונית המס המקורית עם מספר עוסק מורשה לצורך קיזוז מע״מ תקין.',
          'תייק הוצאות שוטפות לפי קטגוריות חודשיות כדי לשמור על תזרים ברור מול רואה החשבון.',
        ];

  const totalAmount = normalizedExpenses.reduce((sum, e) => sum + e.amountILS, 0);

  if (guest) {
    return {
      actionType: 'expenses_tracker',
      mode: 'preview',
      summaryHe:
        String(plan.summaryHe || '').trim() ||
        `סיווגתי ${normalizedExpenses.length} הוצאות עסקיות בסך כולל של ₪${totalAmount}.`,
      createdAssets: [],
      expenses: normalizedExpenses,
      taxTipsHe,
      warningHe:
        'מצב תצוגה מקדימה בלבד (אורח): ההוצאות טרם נשמרו ב-Firestore. התחבר למשרד שלך כדי לרשום אותן בספר ההוצאות האמיתי.',
    };
  }

  const serverRes = await executeWorkerActionOnServer({
    tenantId: params.tenantId,
    workerId,
    actionType: 'expenses_tracker',
    payload: {
      expenses: normalizedExpenses,
    },
  });

  const savedExpenses =
    Array.isArray(serverRes.expenses) && serverRes.expenses.length > 0
      ? serverRes.expenses.map((e: any) => ({
          id: e.id,
          supplierName: String(e.supplierName || ''),
          categoryHe: String(e.categoryHe || ''),
          amountILS: Number(e.amountILS) || 0,
          notesHe: e.notesHe ? String(e.notesHe) : undefined,
        }))
      : normalizedExpenses;

  return {
    actionType: 'expenses_tracker',
    mode: 'executed',
    summaryHe:
      String(plan.summaryHe || '').trim() ||
      `נרשמו ונשמרו ${savedExpenses.length} הוצאות עסקיות בסך כולל של ₪${totalAmount} בספר ההוצאות של המשרד!`,
    createdAssets: Array.isArray(serverRes.createdAssets) ? serverRes.createdAssets : [],
    expenses: savedExpenses,
    taxTipsHe,
  };
}

// =============================================================================
// 4. VISUAL BRAND UPGRADE ACTION (Yony)
// =============================================================================

interface VisualBrandPlanSchema {
  summaryHe?: string;
  brandNameHe?: string;
  taglineHe?: string;
  palette?: {
    primaryHex?: string;
    secondaryHex?: string;
    accentHex?: string;
  };
  toneOfVoiceHe?: string;
  keyMessagesHe?: string[];
}

export async function executeVisualBrandAction(params: {
  tenantId: string;
  isGuest: boolean;
  worker: WorkerBundleDTO;
  businessName: string;
  businessStyle: string;
  knowledgeContext?: string;
}): Promise<WorkerLiveExecutionResult> {
  const workerId = String(params.worker?.workerId || 'yony_branding').trim() || 'yony_branding';
  const guest = isGuestMode(params.tenantId, params.isGuest);
  const businessName = String(params.businessName || '').trim() || 'המותג שלך';
  const businessStyle = String(params.businessStyle || '').trim() || 'מודרני, נקי ויוקרתי';

  const schemaPrompt = `${resolveWorkerSystemPrompt(params.worker, DEFAULT_YONY_PROMPT)}

עליך לבנות ספר מותג תמציתי ומדויק (Brand DNA) עבור "${businessName}" בסגנון "${businessStyle}".
החזר אובייקט JSON בדיוק לפי הסכמה הבאה (בעברית מלאה, עם קודי צבע HEX תקינים):
{
  "summaryHe": "משפט סיכום קצר ומקצועי על הזהות המותגית שנבנתה",
  "brandNameHe": "שם המותג בעברית",
  "taglineHe": "סלוגן חד וקליט למותג",
  "palette": {
    "primaryHex": "#1e3a8a",
    "secondaryHex": "#0f172a",
    "accentHex": "#f59e0b"
  },
  "toneOfVoiceHe": "תיאור ברור של שפת המותג וטון הדיבור מול לקוחות",
  "keyMessagesHe": [
    "מסר מרכזי 1",
    "מסר מרכזי 2",
    "מסר מרכזי 3"
  ]
}`;

  const userMessage = [
    `שם העסק / מותג: ${businessName}`,
    `סגנון וכיוון מיתוג מבוקש: ${businessStyle}`,
  ].join('\n');

  let plan: VisualBrandPlanSchema = {};
  try {
    plan = await askWorkerStructuredPlan<VisualBrandPlanSchema>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId,
      systemPrompt: schemaPrompt,
      userMessage,
      functionCallName: 'yony_visual_upgrade',
      toolType: 'visual_upgrade',
      knowledgeContext: params.knowledgeContext,
    });
  } catch (err) {
    console.warn('[workerLiveActionExecutor] Falling back to default visual brand plan:', err);
  }

  const brandNameHe = String(plan.brandNameHe || '').trim() || businessName;
  const taglineHe =
    String(plan.taglineHe || '').trim() || `${brandNameHe} — נוכחות מותגית חדה שמושכת לקוחות`;
  const palette = {
    primaryHex: resolveHexColor(plan.palette?.primaryHex, '#1e3a8a'),
    secondaryHex: resolveHexColor(plan.palette?.secondaryHex, '#0f172a'),
    accentHex: resolveHexColor(plan.palette?.accentHex, '#f59e0b'),
  };
  const toneOfVoiceHe =
    String(plan.toneOfVoiceHe || '').trim() ||
    `מקצועי, בטוח וחדשני בסגנון ${businessStyle} — ברור, מזמין וממוקד ערך.`;
  const keyMessagesHe =
    Array.isArray(plan.keyMessagesHe) && plan.keyMessagesHe.length > 0
      ? plan.keyMessagesHe.map((m) => String(m).trim()).filter(Boolean).slice(0, 5)
      : [
          `${brandNameHe} מביאה חוויית לקוח מובילה עם תוצאות מדידות.`,
          'שילוב של אסתטיקה מוקפדת, אמינות וחדשנות בכל נקודת מפגש.',
          'פתרון מדויק שחוסך זמן ומבדל את העסק מול כל מתחרה.',
        ];

  if (guest) {
    return {
      actionType: 'visual_upgrade',
      mode: 'preview',
      summaryHe:
        String(plan.summaryHe || '').trim() ||
        `בניתי תצוגה מקדימה ל-Brand DNA של ${brandNameHe} עם פלטת צבעים, סלוגן ומסרי ליבה.`,
      createdAssets: [],
      brandNameHe,
      taglineHe,
      palette,
      toneOfVoiceHe,
      keyMessagesHe,
      brandDnaRoute: '/brand-dna',
      warningHe:
        'מצב תצוגה מקדימה בלבד (אורח): ספר המותג (Brand DNA) טרם נשמר ב-Firestore. התחבר למשרד שלך כדי לשמור ולהחיל את המיתוג במערכת.',
    };
  }

  const serverRes = await executeWorkerActionOnServer({
    tenantId: params.tenantId,
    workerId,
    actionType: 'visual_upgrade',
    payload: {
      brandName: brandNameHe,
      taglineHe,
      palette,
      toneOfVoiceHe,
      keyMessagesHe,
    },
  });

  return {
    actionType: 'visual_upgrade',
    mode: 'executed',
    summaryHe:
      String(plan.summaryHe || '').trim() ||
      `ספר המותג (Brand DNA) של ${brandNameHe} נשמר בהצלחה במערכת ומוכן לשימוש בכל הנכסים!`,
    createdAssets: Array.isArray(serverRes.createdAssets) ? serverRes.createdAssets : [],
    brandNameHe,
    taglineHe,
    palette,
    toneOfVoiceHe,
    keyMessagesHe,
    brandDnaRoute: serverRes.brandDnaRoute || '/brand-dna',
  };
}

// =============================================================================
// 5. MARKET RESEARCH ACTION (Yony)
// =============================================================================

interface MarketResearchPlanSchema {
  summaryHe?: string;
  competitorsHe?: Array<{
    name?: string;
    strength?: string;
    gap?: string;
  }>;
  differentiatorsHe?: string[];
  recommendedOffersHe?: string[];
}

export async function executeMarketResearchAction(params: {
  tenantId: string;
  isGuest: boolean;
  worker: WorkerBundleDTO;
  businessName: string;
  businessNiche: string;
  businessGoal?: string;
  knowledgeContext?: string;
}): Promise<WorkerLiveExecutionResult> {
  const workerId = String(params.worker?.workerId || 'yony_branding').trim() || 'yony_branding';
  const guest = isGuestMode(params.tenantId, params.isGuest);
  const businessName = String(params.businessName || '').trim() || 'העסק שלך';
  const businessNiche = String(params.businessNiche || '').trim() || businessName;
  const businessGoal = String(params.businessGoal || '').trim();

  const schemaPrompt = `${resolveWorkerSystemPrompt(params.worker, DEFAULT_YONY_PROMPT)}

עליך להכין דוח מחקר שוק ובידול אסטרטגי עבור העסק "${businessName}" בתחום "${businessNiche}"${businessGoal ? ` במטרה: ${businessGoal}` : ''}.
החזר אובייקט JSON בדיוק לפי הסכמה הבאה (בעברית מלאה):
{
  "summaryHe": "תקציר מנהלים קצר וחד של ממצאי השוק והזדמנות הבידול",
  "competitorsHe": [
    {
      "name": "סוג מתחרה או שחקן אופייני בשוק",
      "strength": "נקודת החוזק העיקרית שלו",
      "gap": "החולשה או הפער שאפשר לנצל מולו"
    }
  ],
  "differentiatorsHe": [
    "נקודת בידול מנצחת 1",
    "נקודת בידול מנצחת 2",
    "נקודת בידול מנצחת 3"
  ],
  "recommendedOffersHe": [
    "הצעת ערך או חבילת שירות מומלצת 1",
    "הצעת ערך או חבילת שירות מומלצת 2"
  ]
}`;

  const userMessage = [
    `שם העסק: ${businessName}`,
    `תחום ונישה: ${businessNiche}`,
    businessGoal ? `יעד עסקי עיקרי: ${businessGoal}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  let plan: MarketResearchPlanSchema = {};
  try {
    plan = await askWorkerStructuredPlan<MarketResearchPlanSchema>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId,
      systemPrompt: schemaPrompt,
      userMessage,
      functionCallName: 'yony_market_research',
      toolType: 'market_research',
      knowledgeContext: params.knowledgeContext,
    });
  } catch (err) {
    console.warn('[workerLiveActionExecutor] Falling back to default market research plan:', err);
  }

  const competitorsHe =
    Array.isArray(plan.competitorsHe) && plan.competitorsHe.length > 0
      ? plan.competitorsHe.slice(0, 5).map((c, idx) => ({
          name: String(c?.name || `מתחרה #${idx + 1}`).trim(),
          strength: String(c?.strength || 'נוכחות ותיקה בשוק').trim(),
          gap: String(c?.gap || 'זמינות איטית וחוסר התאמה אישית').trim(),
        }))
      : [
          {
            name: 'ספקים מסורתיים בתחום',
            strength: 'ותק והיכרות רחבה בשוק המקומי',
            gap: 'תהליכים איטיים, חוסר שקיפות וזמינות נמוכה ללקוח',
          },
          {
            name: 'שחקני לואו-קוסט דיגיטליים',
            strength: 'מחיר כניסה נמוך ומהירות התחלה',
            gap: 'תוצאות גנריות ללא ליווי אישי ובידול אמיתי',
          },
        ];

  const differentiatorsHe =
    Array.isArray(plan.differentiatorsHe) && plan.differentiatorsHe.length > 0
      ? plan.differentiatorsHe.map((d) => String(d).trim()).filter(Boolean).slice(0, 5)
      : [
          `ליווי אישי מהיר בשילוב אוטומציה חכמה לתחום ${businessNiche}`,
          'שקיפות מלאה בתוצרים, בלוחות הזמנים ובתמחור',
          'מיתוג חד שמשדר סמכות ואמינות מהרגע הראשון',
        ];

  const recommendedOffersHe =
    Array.isArray(plan.recommendedOffersHe) && plan.recommendedOffersHe.length > 0
      ? plan.recommendedOffersHe.map((o) => String(o).trim()).filter(Boolean).slice(0, 5)
      : [
          'פגישת אבחון ממוקדת עם מפת דרכים ברורה ל-30 יום',
          'חבילת השקה וצמיחה הכוללת תוצרים מדידים וליווי שוטף',
        ];

  const summaryHe =
    String(plan.summaryHe || '').trim() ||
    `דוח מחקר שוק עבור ${businessName} בתחום "${businessNiche}" — כולל ${competitorsHe.length} פרופילים של מתחרים, ${differentiatorsHe.length} נקודות בידול ו-${recommendedOffersHe.length} הצעות מומלצות.`;

  if (guest) {
    return {
      actionType: 'market_research',
      mode: 'preview',
      summaryHe,
      createdAssets: [],
      competitorsHe,
      differentiatorsHe,
      recommendedOffersHe,
      warningHe:
        'מצב תצוגה מקדימה בלבד (אורח): דוח מחקר השוק טרם נשמר ב-Firestore. התחבר למשרד שלך כדי לשמור את הדוח בארכיון המשרד.',
    };
  }

  const serverRes = await executeWorkerActionOnServer({
    tenantId: params.tenantId,
    workerId,
    actionType: 'market_research',
    payload: {
      nicheHe: businessNiche,
      competitorsHe,
      differentiatorsHe,
      recommendedOffersHe,
      summaryHe,
    },
  });

  return {
    actionType: 'market_research',
    mode: 'executed',
    summaryHe,
    createdAssets: Array.isArray(serverRes.createdAssets) ? serverRes.createdAssets : [],
    competitorsHe,
    differentiatorsHe,
    recommendedOffersHe,
  };
}
