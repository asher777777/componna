import type { OfficeBillingOverview, WorkerAgentKey } from '../types/kosWorkers.types';

const FUNCTIONS_BASE = 'https://us-central1-glowmanage.cloudfunctions.net';

export async function fetchTenantOfficeOverview(tenantId: string): Promise<OfficeBillingOverview> {
  const resp = await fetch(
    `${FUNCTIONS_BASE}/getTenantOfficeBillingOverview?tenantId=${encodeURIComponent(tenantId)}`
  );
  const data = await resp.json();
  if (!resp.ok || !data.success) {
    throw new Error(data.error || 'לא ניתן לטעון את נתוני המשרד והצוות.');
  }
  return data as OfficeBillingOverview;
}

export async function executePurchaseWithContract(params: {
  tenantId: string;
  kind: 'bundle' | 'agent' | 'office_rent' | 'overtime_pack';
  itemId: string;
  signatureDataUrl?: string;
  enableOvertime?: boolean;
  testSkipPayment?: boolean;
  fallbackClientName?: string;
  fallbackOwnerPhone?: string;
  fallbackFullDomain?: string;
}): Promise<{
  success: boolean;
  balanceCoins: number;
  contract: { contractId: string; pdfUrl: string; signedAtIso: string; whatsappSent?: boolean; whatsappError?: string };
}> {
  const resp = await fetch(`${FUNCTIONS_BASE}/purchaseOfficeItemWithContract`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await resp.json();
  if (!resp.ok || !data.success) {
    throw new Error(data.error || 'הרכישה נכשלה. בדוק את יתרת המשרד ונסה שוב.');
  }
  return data;
}

export async function executeKesherWalletTopup(params: {
  tenantId: string;
  amountILS: number;
  kesherPayload: Record<string, any>;
  signatureDataUrl?: string;
  purchaseDescriptionHe?: string;
}): Promise<{
  success: boolean;
  transactionId?: string;
  balanceCoins?: number;
  contract?: { contractId: string; pdfUrl: string; signedAtIso: string };
  error?: string;
}> {
  const resp = await fetch(`${FUNCTIONS_BASE}/kesherWalletTopup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await resp.json();
  if (!resp.ok || !data.success) {
    throw new Error(data.error || 'החיוב מול קשר נדחה.');
  }
  return data;
}

export async function updateAgentOvertimeSetting(params: {
  tenantId: string;
  agentId: WorkerAgentKey;
  overtimeEnabled: boolean;
}): Promise<boolean> {
  const resp = await fetch(`${FUNCTIONS_BASE}/toggleAgentOvertime`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await resp.json();
  if (!resp.ok || !data.success) {
    throw new Error(data.error || 'לא ניתן לעדכן הגדרת שעות נוספות.');
  }
  return true;
}

export async function askWorkerViaServer(params: {
  tenantId: string;
  workerId: string;
  systemPrompt: string;
  userMessage: string;
  functionCallName?: string;
  toolType?: string;
  knowledgeContext?: string;
}): Promise<string> {
  const knowledgeBlock = params.knowledgeContext?.trim()
    ? `\n\nמאגר ידע מקצועי רלוונטי של העובד:\n${params.knowledgeContext.trim()}`
    : '';

  const requestBody: Record<string, unknown> = {
    tenantId: params.tenantId,
    workerId: params.workerId,
    model: 'gemini-3.6-flash',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `${params.systemPrompt}${knowledgeBlock}\n\nשאלת המשתמש:\n${params.userMessage}\n\nענה בעברית טבעית, מקצועית ותמציתית (2–4 משפטים), בשפה של משרד דיגיטלי ונכסים, ללא אזכור של טוקנים או מערכות AI.`,
          },
        ],
      },
    ],
  };

  if (params.functionCallName) {
    requestBody.functionCallName = params.functionCallName;
  }
  if (params.toolType) {
    requestBody.toolType = params.toolType;
  }

  const resp = await fetch(`${FUNCTIONS_BASE}/geminiAiProxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'שגיאה בתקשורת מול העובד.');
  }
  const text =
    data?.candidates?.[0]?.content?.parts?.[0]?.text ||
    data?.text ||
    'קיבלתי את בקשתך. בוא נתקדם לשלב הבא במשרד.';
  return String(text).trim();
}

export async function askWorkerStructuredPlan<T>(params: {
  tenantId: string;
  workerId: string;
  systemPrompt: string;
  userMessage: string;
  functionCallName?: string;
  toolType?: string;
  knowledgeContext?: string;
}): Promise<T> {
  const knowledgeBlock = params.knowledgeContext?.trim()
    ? `\n\nמאגר ידע מקצועי רלוונטי של העובד:\n${params.knowledgeContext.trim()}`
    : '';

  const requestBody: Record<string, unknown> = {
    tenantId: params.tenantId,
    workerId: params.workerId,
    model: 'gemini-3.6-flash',
    responseMimeType: 'application/json',
    temperature: 0.4,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `${params.systemPrompt}${knowledgeBlock}\n\nבקשת המשתמש:\n${params.userMessage}\n\nהחזר JSON תקין בלבד (ללא טקסט חופשי לפני או אחרי).`,
          },
        ],
      },
    ],
  };

  if (params.functionCallName) {
    requestBody.functionCallName = params.functionCallName;
  }
  if (params.toolType) {
    requestBody.toolType = params.toolType;
  }

  const resp = await fetch(`${FUNCTIONS_BASE}/geminiAiProxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'שגיאה בתקשורת מול העובד.');
  }

  const rawText = String(
    data?.candidates?.[0]?.content?.parts?.[0]?.text || data?.text || ''
  ).trim();

  if (!rawText) {
    throw new Error('לא התקבלה תשובה מובנית מהעובד.');
  }

  // Strip optional markdown code fences (```json ... ```)
  const stripped = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(stripped) as T;
  } catch {
    // Fallback: attempt to extract the first top-level JSON object
    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(stripped.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('התשובה מהעובד לא הייתה בפורמט JSON תקין.');
  }
}

export async function executeWorkerActionOnServer(params: {
  tenantId: string;
  workerId: string;
  actionType:
    | 'whatsapp_automation'
    | 'crm_pipeline'
    | 'community_hub'
    | 'payment_request'
    | 'receipt_issue'
    | 'expenses_tracker'
    | 'visual_upgrade'
    | 'market_research';
  payload: any;
}): Promise<any> {
  const resp = await fetch(`${FUNCTIONS_BASE}/executeWorkerAction`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await resp.json();
  if (!resp.ok || !data?.success) {
    throw new Error(data?.error || 'הפעולה בשרת נכשלה. נסה שוב.');
  }
  return data;
}

export interface ExtractedCheckDetails {
  checkNumber?: string;
  bankName?: string;
  branchNumber?: string;
  accountNumber?: string;
  accountOwner?: string;
  amount?: number;
  dueDate?: string;
  notesHe?: string;
}

export async function extractCheckDetailsFromImage(params: {
  tenantId: string;
  workerId: string;
  base64Data: string;
  mimeType: string;
}): Promise<ExtractedCheckDetails> {
  const prompt = `אתה מנוע OCR וזיהוי פיננסי מדויק של צ׳קים בישראל.
נתח את תמונת הצ׳ק המצורפת וחלץ את הפרטים הבאים בפורמט JSON תקין בלבד (ללא טקסט נוסף):
{
  "checkNumber": "מספר הצ׳ק (ספרות בלבד)",
  "bankName": "מספר או שם הבנק (למשל: 12 הפועלים)",
  "branchNumber": "מספר הסניף",
  "accountNumber": "מספר החשבון",
  "accountOwner": "שם בעל החשבון / מושך הצ׳ק אם מופיע",
  "amount": 0,
  "dueDate": "תאריך הפירעון / התאריך שעל הצ׳ק (YYYY-MM-DD או DD/MM/YYYY אם מופיע)",
  "notesHe": "הערה קצרה בעברית אם יש פרט נוסף חשוב"
}
אם שדה מסוים אינו קריא או לא מופיע בצ׳ק, השאר מחרוזת ריקה "" (או 0 עבור amount).`;

  const resp = await fetch(`${FUNCTIONS_BASE}/geminiAiProxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tenantId: params.tenantId,
      workerId: params.workerId,
      model: 'gemini-3.6-flash',
      responseMimeType: 'application/json',
      temperature: 0.1,
      functionCallName: 'sarit_extract_check_image',
      toolType: 'receipt_issue',
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: params.mimeType || 'image/jpeg',
                data: params.base64Data,
              },
            },
          ],
        },
      ],
    }),
  });

  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error || 'שגיאה בפענוח תמונת הצ׳ק.');
  }

  const rawText = String(
    data?.candidates?.[0]?.content?.parts?.[0]?.text || data?.text || ''
  ).trim();

  if (!rawText) {
    throw new Error('לא התקבלה תשובה מפענוח הצ׳ק.');
  }

  const stripped = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(stripped) as ExtractedCheckDetails;
  } catch {
    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(stripped.slice(firstBrace, lastBrace + 1)) as ExtractedCheckDetails;
    }
    throw new Error('לא ניתן היה לקרוא את פרטי הצ׳ק מהתמונה.');
  }
}

export interface ExtractedInvoiceDetails {
  supplierName: string;
  amountILS: number;
  description: string;
  categoryHe: string;
  invoiceDate: string;
}

function parseGeminiJson<T>(rawText: string, errorFallback: string): T {
  const stripped = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(stripped) as T;
  } catch {
    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(stripped.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error(errorFallback);
  }
}

export async function extractInvoiceDetailsFromImage(params: {
  tenantId: string;
  workerId: string;
  base64Data: string;
  mimeType: string;
}): Promise<ExtractedInvoiceDetails> {
  const prompt = `אתה מנוע OCR וזיהוי חשבוניות וקבלות הוצאה בישראל.
נתח את תמונת החשבונית/קבלה המצורפת וחלץ את הפרטים הבאים בפורמט JSON תקין בלבד (ללא טקסט נוסף):
{
  "supplierName": "שם הספק / העסק",
  "amountILS": 0,
  "description": "תיאור קצר וברור של ההוצאה בעברית",
  "categoryHe": "קטגוריית הוצאה (למשל: שיווק ופרסום, תוכנה ודיגיטל, דלק ותחבורה, משרד וציוד, ייעוץ)",
  "invoiceDate": "תאריך החשבונית (YYYY-MM-DD או DD/MM/YYYY אם מופיע)"
}
אם שדה אינו קריא, השאר מחרוזת ריקה "" (או 0 עבור amountILS).`;

  const resp = await fetch(`${FUNCTIONS_BASE}/geminiAiProxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tenantId: params.tenantId,
      workerId: params.workerId,
      model: 'gemini-3.6-flash',
      responseMimeType: 'application/json',
      temperature: 0.1,
      functionCallName: 'sarit_extract_invoice_image',
      toolType: 'expenses_tracker',
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: params.mimeType || 'image/jpeg',
                data: params.base64Data,
              },
            },
          ],
        },
      ],
    }),
  });

  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error || 'שגיאה בפענוח תמונת החשבונית.');
  }

  const rawText = String(
    data?.candidates?.[0]?.content?.parts?.[0]?.text || data?.text || ''
  ).trim();
  if (!rawText) {
    throw new Error('לא התקבלה תשובה מפענוח החשבונית.');
  }
  return parseGeminiJson<ExtractedInvoiceDetails>(rawText, 'לא ניתן היה לקרוא את פרטי החשבונית מהתמונה.');
}

export interface GenerateWorkerReportPdfResponse {
  success: boolean;
  reportId: string;
  pdfUrl: string;
  storagePath: string;
  kosCloudItemId: string;
  pageCount: number;
  whatsappSent: boolean;
  whatsappError?: string;
  createdAtIso: string;
}

export async function generateWorkerReportPdf(params: {
  tenantId: string;
  workerId: string;
  workerNameHe: string;
  workerRoleHe?: string;
  clientName?: string;
  titleHe: string;
  markdownContent: string;
  accentHex?: string;
  recipientPhone?: string;
  sendWhatsApp?: boolean;
}): Promise<GenerateWorkerReportPdfResponse> {
  const resp = await fetch(`${FUNCTIONS_BASE}/generateWorkerReportPdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await resp.json();
  if (!resp.ok || !data?.success) {
    throw new Error(data?.error || 'לא ניתן להפיק את מסמך ה-PDF כרגע.');
  }
  return data as GenerateWorkerReportPdfResponse;
}
