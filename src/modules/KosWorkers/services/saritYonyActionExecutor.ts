import {
  askWorkerStructuredPlan,
  executeWorkerActionOnServer,
} from '../api/kosWorkersApi';
import type { WorkerBundleDTO } from '../types/kosWorkers.types';
import type { CreatedLiveAssetItem } from './kobyActionExecutor';

export interface WorkerStructuredExecutionResult {
  actionType:
    | 'payment_request'
    | 'receipt_issue'
    | 'expenses_tracker'
    | 'visual_upgrade'
    | 'market_research';
  mode: 'executed' | 'preview';
  summaryHe: string;
  createdAssets: CreatedLiveAssetItem[];
  paymentUrl?: string;
  whatsappShareUrl?: string;
  amountILS?: number;
  clientName?: string;
  paymentMessageHe?: string;
  documentNumber?: string;
  documentTypeLabelHe?: string;
  receiptSummaryHe?: string;
  supplierName?: string;
  expenseCategoryHe?: string;
  vatNoteHe?: string;
  savingTipHe?: string;
  brandTaglineHe?: string;
  paletteHexes?: Array<{ labelHe: string; hex: string }>;
  toneOfVoiceHe?: string;
  messagingPillarsHe?: string[];
  positioningAngleHe?: string;
  competitors?: Array<{ name: string; strengthHe: string; gapHe: string }>;
  recommendedOffersHe?: string[];
  warningHe?: string;
}

const DEFAULT_SARIT_WORKER_ID = 'sarit_accounting';
const DEFAULT_YONY_WORKER_ID = 'yony_branding';

const DEFAULT_SARIT_SYSTEM_PROMPT =
  'את שרית, מנהלת הכספים, הגבייה והנהלת החשבונות במשרד הדיגיטלי של KOSUN. תפקידך להכין מסמכים פיננסיים, דרישות תשלום, קבלות ורישומי הוצאות מדויקים וברורים בעברית תקנית.';

const DEFAULT_YONY_SYSTEM_PROMPT =
  'אתה יוני, מנהל המיתוג, האסטרטגיה והקריאייטיב במשרד הדיגיטלי של KOSUN. תפקידך לבנות זהות מותגית חדה (Brand DNA), פלטות צבעים ומחקרי שוק תחרותיים מדויקים בעברית תקנית.';

function isGuestMode(tenantId: string, isGuest: boolean): boolean {
  if (isGuest) return true;
  const clean = String(tenantId || '').trim().toLowerCase();
  return !clean || clean === 'guest' || clean === 'anonymous' || clean === 'demo';
}

function resolveWorkerId(worker: WorkerBundleDTO | undefined, fallback: string): string {
  return String(worker?.workerId || fallback).trim() || fallback;
}

function resolvePersonaPrompt(worker: WorkerBundleDTO | undefined, fallback: string): string {
  return String(worker?.systemPrompts?.corePersonaPrompt || fallback).trim() || fallback;
}

function normalizePositiveAmount(raw: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 100) / 100;
}

// =============================================================================
// 1. SARIT — PAYMENT REQUEST ACTION
// =============================================================================

interface SaritPaymentPlanSchema {
  summaryHe?: string;
  title?: string;
  descriptionHe?: string;
  paymentMessageHe?: string;
}

export async function executeSaritPaymentRequestAction(params: {
  tenantId: string;
  isGuest: boolean;
  worker: WorkerBundleDTO;
  clientName: string;
  amountILS: number;
  serviceDescription: string;
  knowledgeContext?: string;
}): Promise<WorkerStructuredExecutionResult> {
  const workerId = resolveWorkerId(params.worker, DEFAULT_SARIT_WORKER_ID);
  const guest = isGuestMode(params.tenantId, params.isGuest);
  const clientName = String(params.clientName || 'לקוח').trim() || 'לקוח';
  const amountILS = normalizePositiveAmount(params.amountILS);
  const serviceDescription =
    String(params.serviceDescription || '').trim() || 'שירות מקצועי';

  const schemaPrompt = `${resolvePersonaPrompt(params.worker, DEFAULT_SARIT_SYSTEM_PROMPT)}

עליך להכין בקשת תשלום מקצועית, מנומסת וברורה עבור הלקוח "${clientName}" בסך ${amountILS} ₪ עבור "${serviceDescription}".
החזר אובייקט JSON בדיוק לפי הסכמה הבאה (בעברית מלאה):
{
  "summaryHe": "משפט סיכום קצר ומקצועי על בקשת התשלום שנוצרה",
  "title": "כותרת דף התשלום (למשל: בקשת תשלום — שם הלקוח)",
  "descriptionHe": "תיאור ברור של השירות או המוצר המופיע בדף התשלום",
  "paymentMessageHe": "נוסח הודעת וואטסאפ מנומסת ומקצועית לשליחה ללקוח יחד עם קישור התשלום (ללא ה-URL עצמו)"
}`;

  const userMessage = [
    `שם הלקוח: ${clientName}`,
    `סכום לתשלום: ${amountILS} ₪`,
    `תיאור השירות: ${serviceDescription}`,
  ].join('\n');

  let plan: SaritPaymentPlanSchema = {};
  try {
    plan = await askWorkerStructuredPlan<SaritPaymentPlanSchema>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId,
      systemPrompt: schemaPrompt,
      userMessage,
      functionCallName: 'sarit_payment_request',
      toolType: 'payment_request',
      knowledgeContext: params.knowledgeContext,
    });
  } catch (err) {
    console.warn('[saritYonyActionExecutor] Falling back to default payment request plan:', err);
  }

  const title =
    String(plan.title || '').trim() || `בקשת תשלום — ${clientName}`;
  const descriptionHe =
    String(plan.descriptionHe || '').trim() || serviceDescription;
  const paymentMessageHe =
    String(plan.paymentMessageHe || '').trim() ||
    `שלום ${clientName}, מצורף קישור מאובטח לתשלום בסך ${amountILS.toLocaleString('he-IL')} ₪ עבור ${descriptionHe}. תודה רבה!`;

  if (guest) {
    const previewPaymentUrl = `https://kosun.pro/?formId=sarit_pay_preview`;
    const previewWhatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${paymentMessageHe}\n${previewPaymentUrl}`)}`;
    return {
      actionType: 'payment_request',
      mode: 'preview',
      summaryHe:
        String(plan.summaryHe || '').trim() ||
        `הכנתי עבור ${clientName} דרישת תשלום בסך ${amountILS.toLocaleString('he-IL')} ₪ עבור ${descriptionHe}.`,
      createdAssets: [],
      paymentUrl: previewPaymentUrl,
      whatsappShareUrl: previewWhatsappUrl,
      amountILS,
      clientName,
      paymentMessageHe,
      warningHe:
        'מצב תצוגה מקדימה בלבד (אורח): דף התשלום ודרישת התשלום טרם נשמרו ב-Firestore. התחבר למשרד שלך כדי להפיק קישור תשלום חי.',
    };
  }

  const serverRes = await executeWorkerActionOnServer({
    tenantId: params.tenantId,
    workerId,
    actionType: 'payment_request',
    payload: {
      clientName,
      amountILS,
      title,
      descriptionHe,
      paymentMessageHe,
    },
  });

  return {
    actionType: 'payment_request',
    mode: 'executed',
    summaryHe:
      String(plan.summaryHe || '').trim() ||
      `דף תשלום ודרישת גבייה עבור ${clientName} בסך ${amountILS.toLocaleString('he-IL')} ₪ נשמרו ומוכנים לשליחה!`,
    createdAssets: Array.isArray(serverRes.createdAssets) ? serverRes.createdAssets : [],
    paymentUrl: serverRes.paymentUrl,
    whatsappShareUrl: serverRes.whatsappShareUrl,
    amountILS,
    clientName,
    paymentMessageHe,
  };
}

// =============================================================================
// 2. SARIT — RECEIPT ISSUE ACTION
// =============================================================================

interface SaritReceiptPlanSchema {
  summaryHe?: string;
  documentTypeLabelHe?: string;
  descriptionHe?: string;
  receiptSummaryHe?: string;
}

export async function executeSaritReceiptIssueAction(params: {
  tenantId: string;
  isGuest: boolean;
  worker: WorkerBundleDTO;
  clientName: string;
  amountILS: number;
  paymentMethod: string;
  serviceDescription: string;
  knowledgeContext?: string;
}): Promise<WorkerStructuredExecutionResult> {
  const workerId = resolveWorkerId(params.worker, DEFAULT_SARIT_WORKER_ID);
  const guest = isGuestMode(params.tenantId, params.isGuest);
  const clientName = String(params.clientName || 'לקוח').trim() || 'לקוח';
  const amountILS = normalizePositiveAmount(params.amountILS);
  const paymentMethod = String(params.paymentMethod || 'העברה בנקאית').trim() || 'העברה בנקאית';
  const serviceDescription =
    String(params.serviceDescription || '').trim() || 'שירות מקצועי';

  const schemaPrompt = `${resolvePersonaPrompt(params.worker, DEFAULT_SARIT_SYSTEM_PROMPT)}

עליך להכין טיוטת מסמך חשבונאי (קבלה / חשבונית מס קבלה) עבור הלקוח "${clientName}" בסך ${amountILS} ₪ ששולמו באמצעות "${paymentMethod}" עבור "${serviceDescription}".
החזר אובייקט JSON בדיוק לפי הסכמה הבאה (בעברית מלאה):
{
  "summaryHe": "משפט סיכום קצר ומקצועי על המסמך שהופק",
  "documentTypeLabelHe": "סוג המסמך (למשל: חשבונית מס קבלה / קבלה)",
  "descriptionHe": "פירוט השורה במסמך החשבונאי",
  "receiptSummaryHe": "תקציר קצר של פרטי הקבלה ואישור התשלום ללקוח"
}`;

  const userMessage = [
    `שם הלקוח: ${clientName}`,
    `סכום ששולם: ${amountILS} ₪`,
    `אמצעי תשלום: ${paymentMethod}`,
    `תיאור השירות: ${serviceDescription}`,
  ].join('\n');

  let plan: SaritReceiptPlanSchema = {};
  try {
    plan = await askWorkerStructuredPlan<SaritReceiptPlanSchema>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId,
      systemPrompt: schemaPrompt,
      userMessage,
      functionCallName: 'sarit_receipt_issue',
      toolType: 'receipt_issue',
      knowledgeContext: params.knowledgeContext,
    });
  } catch (err) {
    console.warn('[saritYonyActionExecutor] Falling back to default receipt issue plan:', err);
  }

  const documentTypeLabelHe =
    String(plan.documentTypeLabelHe || '').trim() || 'חשבונית מס קבלה';
  const descriptionHe =
    String(plan.descriptionHe || '').trim() || serviceDescription;
  const receiptSummaryHe =
    String(plan.receiptSummaryHe || '').trim() ||
    `${documentTypeLabelHe} עבור ${clientName} בסך ${amountILS.toLocaleString('he-IL')} ₪ (${paymentMethod}) — ${descriptionHe}.`;

  if (guest) {
    const previewDocNumber = `RCP-${String(Date.now()).slice(-6)}`;
    return {
      actionType: 'receipt_issue',
      mode: 'preview',
      summaryHe:
        String(plan.summaryHe || '').trim() ||
        `הכנתי טיוטת ${documentTypeLabelHe} עבור ${clientName} בסך ${amountILS.toLocaleString('he-IL')} ₪.`,
      createdAssets: [],
      clientName,
      amountILS,
      documentNumber: previewDocNumber,
      documentTypeLabelHe,
      receiptSummaryHe,
      warningHe:
        'מצב תצוגה מקדימה בלבד (אורח): המסמך החשבונאי טרם נשמר ב-Firestore. התחבר למשרד שלך כדי לתעד ולהפיק מסמך רשום במערכת.',
    };
  }

  const serverRes = await executeWorkerActionOnServer({
    tenantId: params.tenantId,
    workerId,
    actionType: 'receipt_issue',
    payload: {
      clientName,
      amountILS,
      paymentMethod,
      documentTypeLabelHe,
      descriptionHe,
    },
  });

  return {
    actionType: 'receipt_issue',
    mode: 'executed',
    summaryHe:
      String(plan.summaryHe || '').trim() ||
      `${documentTypeLabelHe} #${serverRes.documentNumber || ''} עבור ${clientName} נשמרה במערכת הנהלת החשבונות!`,
    createdAssets: Array.isArray(serverRes.createdAssets) ? serverRes.createdAssets : [],
    clientName,
    amountILS,
    documentNumber: serverRes.documentNumber,
    documentTypeLabelHe,
    receiptSummaryHe,
  };
}

// =============================================================================
// 3. SARIT — EXPENSES TRACKER ACTION
// =============================================================================

interface SaritExpensePlanSchema {
  summaryHe?: string;
  expenseCategoryHe?: string;
  descriptionHe?: string;
  vatNoteHe?: string;
  savingTipHe?: string;
}

export async function executeSaritExpensesTrackerAction(params: {
  tenantId: string;
  isGuest: boolean;
  worker: WorkerBundleDTO;
  supplierName: string;
  amountILS: number;
  expenseDescription: string;
  knowledgeContext?: string;
}): Promise<WorkerStructuredExecutionResult> {
  const workerId = resolveWorkerId(params.worker, DEFAULT_SARIT_WORKER_ID);
  const guest = isGuestMode(params.tenantId, params.isGuest);
  const supplierName = String(params.supplierName || 'ספק').trim() || 'ספק';
  const amountILS = normalizePositiveAmount(params.amountILS);
  const expenseDescription =
    String(params.expenseDescription || '').trim() || `הוצאה אצל ${supplierName}`;

  const schemaPrompt = `${resolvePersonaPrompt(params.worker, DEFAULT_SARIT_SYSTEM_PROMPT)}

עליך לסווג ולתעד הוצאה עסקית עבור הספק "${supplierName}" בסך ${amountILS} ₪ עבור "${expenseDescription}", כולל הערת מע"מ וטיפ התייעלות קצר.
החזר אובייקט JSON בדיוק לפי הסכמה הבאה (בעברית מלאה):
{
  "summaryHe": "משפט סיכום קצר ומקצועי על ההוצאה שסווגה ונרשמה",
  "expenseCategoryHe": "קטגוריית הוצאה חשבונאית (למשל: שיווק ופרסום / תוכנה ומינויים / ציוד משרדי / רכב ונסיעות)",
  "descriptionHe": "תיאור מסודר של ההוצאה לתיעוד",
  "vatNoteHe": "הערה מקצועית קצרה על מוכרות ההוצאה וקיזוז מע\"מ (עם הסתייגות בכפוף לחשבונית מס מקורית)",
  "savingTipHe": "טיפ פרקטי קצר לחיסכון או התייעלות בקטגוריה הזו"
}`;

  const userMessage = [
    `שם הספק: ${supplierName}`,
    `סכום ההוצאה: ${amountILS} ₪`,
    `פירוט ההוצאה: ${expenseDescription}`,
  ].join('\n');

  let plan: SaritExpensePlanSchema = {};
  try {
    plan = await askWorkerStructuredPlan<SaritExpensePlanSchema>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId,
      systemPrompt: schemaPrompt,
      userMessage,
      functionCallName: 'sarit_expenses_tracker',
      toolType: 'expenses_tracker',
      knowledgeContext: params.knowledgeContext,
    });
  } catch (err) {
    console.warn('[saritYonyActionExecutor] Falling back to default expense tracker plan:', err);
  }

  const expenseCategoryHe =
    String(plan.expenseCategoryHe || '').trim() || 'הוצאות תפעול שוטפות';
  const descriptionHe =
    String(plan.descriptionHe || '').trim() || expenseDescription;
  const vatNoteHe =
    String(plan.vatNoteHe || '').trim() ||
    'הוצאה תפעולית מוכרת באופן שוטף בכפוף לחשבונית מס מקורית ודיני מע"מ.';
  const savingTipHe =
    String(plan.savingTipHe || '').trim() ||
    'מומלץ לרכז חשבוניות ספקים חודשיות בתיקייה דיגיטלית מסודרת ולבדוק תנאי תשלום אחת לרבעון.';

  if (guest) {
    return {
      actionType: 'expenses_tracker',
      mode: 'preview',
      summaryHe:
        String(plan.summaryHe || '').trim() ||
        `סיווגתי את ההוצאה אצל ${supplierName} (${amountILS.toLocaleString('he-IL')} ₪) תחת "${expenseCategoryHe}".`,
      createdAssets: [],
      supplierName,
      amountILS,
      expenseCategoryHe,
      vatNoteHe,
      savingTipHe,
      warningHe:
        'מצב תצוגה מקדימה בלבד (אורח): ההוצאה טרם נשמרה ב-Firestore. התחבר למשרד שלך כדי לתעד הוצאות אמיתיות בספר ההוצאות.',
    };
  }

  const serverRes = await executeWorkerActionOnServer({
    tenantId: params.tenantId,
    workerId,
    actionType: 'expenses_tracker',
    payload: {
      supplierName,
      amountILS,
      expenseCategoryHe,
      descriptionHe,
      vatNoteHe,
    },
  });

  return {
    actionType: 'expenses_tracker',
    mode: 'executed',
    summaryHe:
      String(plan.summaryHe || '').trim() ||
      `ההוצאה אצל ${supplierName} בסך ${amountILS.toLocaleString('he-IL')} ₪ נרשמה תחת "${expenseCategoryHe}" במערכת!`,
    createdAssets: Array.isArray(serverRes.createdAssets) ? serverRes.createdAssets : [],
    supplierName,
    amountILS,
    expenseCategoryHe,
    vatNoteHe,
    savingTipHe,
  };
}

// =============================================================================
// 4. YONY — VISUAL UPGRADE (BRAND DNA) ACTION
// =============================================================================

interface YonyVisualUpgradePlanSchema {
  summaryHe?: string;
  brandTaglineHe?: string;
  paletteHexes?: Array<{ labelHe?: string; hex?: string }>;
  toneOfVoiceHe?: string;
  messagingPillarsHe?: string[];
}

export async function executeYonyVisualUpgradeAction(params: {
  tenantId: string;
  isGuest: boolean;
  worker: WorkerBundleDTO;
  businessName: string;
  styleDirection: string;
  targetAudience?: string;
  knowledgeContext?: string;
}): Promise<WorkerStructuredExecutionResult> {
  const workerId = resolveWorkerId(params.worker, DEFAULT_YONY_WORKER_ID);
  const guest = isGuestMode(params.tenantId, params.isGuest);
  const businessName = String(params.businessName || 'המותג שלך').trim() || 'המותג שלך';
  const styleDirection =
    String(params.styleDirection || '').trim() || 'מודרני, נקי ויוקרתי';
  const targetAudience = String(params.targetAudience || '').trim();

  const schemaPrompt = `${resolvePersonaPrompt(params.worker, DEFAULT_YONY_SYSTEM_PROMPT)}

עליך לבנות שדרוג מיתוגי ו-Brand DNA מלא עבור "${businessName}" בכיוון העיצובי "${styleDirection}"${targetAudience ? ` עבור קהל היעד "${targetAudience}"` : ''}.
החזר אובייקט JSON בדיוק לפי הסכמה הבאה (בעברית מלאה):
{
  "summaryHe": "משפט סיכום קצר ומעורר השראה על השפה המיתוגית שנבנתה",
  "brandTaglineHe": "סלוגן מותג חד וזכיר בעברית",
  "paletteHexes": [
    { "labelHe": "צבע ראשי", "hex": "#0f172a" },
    { "labelHe": "צבע משני", "hex": "#2563eb" },
    { "labelHe": "צבע הדגשה", "hex": "#f59e0b" },
    { "labelHe": "רקע בהיר", "hex": "#f8fafc" }
  ],
  "toneOfVoiceHe": "הגדרת טון הדיבור של המותג ב-1–2 משפטים",
  "messagingPillarsHe": ["עמוד תווך מרכזי 1", "עמוד תווך מרכזי 2", "עמוד תווך מרכזי 3"]
}`;

  const userMessage = [
    `שם העסק / המותג: ${businessName}`,
    `כיוון סגנוני מבוקש: ${styleDirection}`,
    targetAudience ? `קהל יעד: ${targetAudience}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  let plan: YonyVisualUpgradePlanSchema = {};
  try {
    plan = await askWorkerStructuredPlan<YonyVisualUpgradePlanSchema>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId,
      systemPrompt: schemaPrompt,
      userMessage,
      functionCallName: 'yony_visual_upgrade',
      toolType: 'visual_upgrade',
      knowledgeContext: params.knowledgeContext,
    });
  } catch (err) {
    console.warn('[saritYonyActionExecutor] Falling back to default visual upgrade plan:', err);
  }

  const brandTaglineHe =
    String(plan.brandTaglineHe || '').trim() ||
    `${businessName} — נוכחות מדויקת שמייצרת אמון ותוצאות.`;

  const paletteHexes: Array<{ labelHe: string; hex: string }> =
    Array.isArray(plan.paletteHexes) && plan.paletteHexes.length > 0
      ? plan.paletteHexes.slice(0, 6).map((p, idx) => ({
          labelHe: String(p?.labelHe || `צבע ${idx + 1}`).trim(),
          hex: /^#[0-9a-fA-F]{3,8}$/.test(String(p?.hex || '').trim())
            ? String(p?.hex).trim()
            : '#1e293b',
        }))
      : [
          { labelHe: 'צבע ראשי', hex: '#0f172a' },
          { labelHe: 'צבע משני', hex: '#2563eb' },
          { labelHe: 'צבע הדגשה', hex: '#f59e0b' },
          { labelHe: 'רקע בהיר', hex: '#f8fafc' },
        ];

  const toneOfVoiceHe =
    String(plan.toneOfVoiceHe || '').trim() ||
    'בהיר, מקצועי, בטוח וממוקד תועלת — בשפה אנושית ונגישה.';

  const messagingPillarsHe: string[] =
    Array.isArray(plan.messagingPillarsHe) && plan.messagingPillarsHe.length > 0
      ? plan.messagingPillarsHe.map((m) => String(m).trim()).filter(Boolean).slice(0, 6)
      : ['דיוק ומקצועיות ללא פשרות', 'שירות אישי ושקיפות מלאה', 'תוצאות מדידות ונוכחות בולטת'];

  if (guest) {
    return {
      actionType: 'visual_upgrade',
      mode: 'preview',
      summaryHe:
        String(plan.summaryHe || '').trim() ||
        `בניתי עבור ${businessName} תפיסת Brand DNA חדשה הכוללת סלוגן, פלטת ${paletteHexes.length} צבעים ו-${messagingPillarsHe.length} עמודי תווך.`,
      createdAssets: [],
      brandTaglineHe,
      paletteHexes,
      toneOfVoiceHe,
      messagingPillarsHe,
      warningHe:
        'מצב תצוגה מקדימה בלבד (אורח): ה-Brand DNA טרם נשמר ב-Firestore. התחבר למשרד שלך כדי לעדכן את ספר המותג הפעיל.',
    };
  }

  const serverRes = await executeWorkerActionOnServer({
    tenantId: params.tenantId,
    workerId,
    actionType: 'visual_upgrade',
    payload: {
      brandName: businessName,
      brandTaglineHe,
      paletteHexes,
      toneOfVoiceHe,
      messagingPillarsHe,
    },
  });

  return {
    actionType: 'visual_upgrade',
    mode: 'executed',
    summaryHe:
      String(plan.summaryHe || '').trim() ||
      `ה-Brand DNA של ${businessName} עודכן ונשמר במערכת יחד עם גרסת ארכיון מיתוגית!`,
    createdAssets: Array.isArray(serverRes.createdAssets) ? serverRes.createdAssets : [],
    brandTaglineHe,
    paletteHexes,
    toneOfVoiceHe,
    messagingPillarsHe,
  };
}

// =============================================================================
// 5. YONY — MARKET RESEARCH ACTION
// =============================================================================

interface YonyMarketResearchPlanSchema {
  summaryHe?: string;
  positioningAngleHe?: string;
  competitors?: Array<{ name?: string; strengthHe?: string; gapHe?: string }>;
  recommendedOffersHe?: string[];
}

export async function executeYonyMarketResearchAction(params: {
  tenantId: string;
  isGuest: boolean;
  worker: WorkerBundleDTO;
  businessField: string;
  targetCityOrAudience?: string;
  knowledgeContext?: string;
}): Promise<WorkerStructuredExecutionResult> {
  const workerId = resolveWorkerId(params.worker, DEFAULT_YONY_WORKER_ID);
  const guest = isGuestMode(params.tenantId, params.isGuest);
  const businessField = String(params.businessField || 'העסק שלך').trim() || 'העסק שלך';
  const targetCityOrAudience = String(params.targetCityOrAudience || '').trim();

  const schemaPrompt = `${resolvePersonaPrompt(params.worker, DEFAULT_YONY_SYSTEM_PROMPT)}

עליך לבצע מחקר שוק וניתוח בידול אסטרטגי עבור תחום "${businessField}"${targetCityOrAudience ? ` באזור / קהל "${targetCityOrAudience}"` : ''}.
החזר אובייקט JSON בדיוק לפי הסכמה הבאה (בעברית מלאה):
{
  "summaryHe": "משפט סיכום אסטרטגי קצר על ממצאי מחקר השוק",
  "positioningAngleHe": "זווית הבידול המנצחת המומלצת למותג מול השוק",
  "competitors": [
    {
      "name": "סוג מתחרה / שחקן בשוק",
      "strengthHe": "מה החוזקה העיקרית שלהם",
      "gapHe": "איפה הפער או נקודת התורפה שאפשר לנצל"
    }
  ],
  "recommendedOffersHe": ["הצעת ערך מומלצת 1", "הצעת ערך מומלצת 2", "הצעת ערך מומלצת 3"]
}`;

  const userMessage = [
    `תחום העסק: ${businessField}`,
    targetCityOrAudience ? `אזור / קהל יעד: ${targetCityOrAudience}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  let plan: YonyMarketResearchPlanSchema = {};
  try {
    plan = await askWorkerStructuredPlan<YonyMarketResearchPlanSchema>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId,
      systemPrompt: schemaPrompt,
      userMessage,
      functionCallName: 'yony_market_research',
      toolType: 'market_research',
      knowledgeContext: params.knowledgeContext,
    });
  } catch (err) {
    console.warn('[saritYonyActionExecutor] Falling back to default market research plan:', err);
  }

  const positioningAngleHe =
    String(plan.positioningAngleHe || '').trim() ||
    `בידול חד בתחום ${businessField} המבוסס על מהירות תגובה, שקיפות מלאה וחוויית לקוח אישית ומודרנית.`;

  const competitors: Array<{ name: string; strengthHe: string; gapHe: string }> =
    Array.isArray(plan.competitors) && plan.competitors.length > 0
      ? plan.competitors.slice(0, 6).map((c, idx) => ({
          name: String(c?.name || `מתחרה #${idx + 1}`).trim(),
          strengthHe: String(c?.strengthHe || 'נוכחות מוכרת בשוק').trim(),
          gapHe: String(c?.gapHe || 'זמני תגובה ארוכים ושירות לא מותאם אישית').trim(),
        }))
      : [
          {
            name: 'שחקנים ותיקים ומסורתיים',
            strengthHe: 'מוניטין ארוך שנים וקהל לקוחות קיים',
            gapHe: 'חוויה דיגיטלית מיושנת ותקשורת איטית עם לקוחות',
          },
          {
            name: 'ספקי מחיר נמוך (Low-Cost)',
            strengthHe: 'מחיר כניסה זול וזמינות מיידית',
            gapHe: 'איכות לא עקבית וחוסר ליווי לאחר המכירה',
          },
          {
            name: 'סוכנויות בוטיק יקרות',
            strengthHe: 'מיתוג גבוה ותוצרים מוקפדים',
            gapHe: 'עלויות גבוהות וחוסר שקיפות בלוחות זמנים',
          },
        ];

  const recommendedOffersHe: string[] =
    Array.isArray(plan.recommendedOffersHe) && plan.recommendedOffersHe.length > 0
      ? plan.recommendedOffersHe.map((o) => String(o).trim()).filter(Boolean).slice(0, 6)
      : [
          'חבילת היכרות ממוקדת עם תוצאה ראשונית מהירה ושקופה',
          'מסלול ליווי חודשי הכולל מענה מהיר ודיווח תוצאות ברור',
          'הצעת VIP עם אחריות שירות והתאמה אישית מלאה',
        ];

  if (guest) {
    return {
      actionType: 'market_research',
      mode: 'preview',
      summaryHe:
        String(plan.summaryHe || '').trim() ||
        `הכנתי דוח מחקר שוק ובידול לתחום ${businessField} הכולל ניתוח ${competitors.length} סוגי מתחרים ו-${recommendedOffersHe.length} הצעות בידול.`,
      createdAssets: [],
      positioningAngleHe,
      competitors,
      recommendedOffersHe,
      warningHe:
        'מצב תצוגה מקדימה בלבד (אורח): דוח מחקר השוק טרם נשמר ב-Firestore. התחבר למשרד שלך כדי לשמור את הדוח במאגר המשרד.',
    };
  }

  const serverRes = await executeWorkerActionOnServer({
    tenantId: params.tenantId,
    workerId,
    actionType: 'market_research',
    payload: {
      businessField,
      positioningAngleHe,
      competitors,
      recommendedOffersHe,
    },
  });

  return {
    actionType: 'market_research',
    mode: 'executed',
    summaryHe:
      String(plan.summaryHe || '').trim() ||
      `דוח מחקר השוק והבידול לתחום ${businessField} נשמר בהצלחה במערכת!`,
    createdAssets: Array.isArray(serverRes.createdAssets) ? serverRes.createdAssets : [],
    positioningAngleHe,
    competitors,
    recommendedOffersHe,
  };
}
