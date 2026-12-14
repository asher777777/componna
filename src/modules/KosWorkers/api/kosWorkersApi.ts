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
