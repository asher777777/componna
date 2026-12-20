import {
  askWorkerStructuredPlan,
  executeWorkerActionOnServer,
} from '../api/kosWorkersApi';

export interface CreatedLiveAssetItem {
  kind: 'whatsapp_tree' | 'whatsapp_keyword' | 'crm_group' | 'lead_form' | 'scheduled_broadcast';
  id: string;
  collectionPath: string;
  labelHe: string;
  detailHe?: string;
  liveUrl?: string;
}

export interface KobyActionExecutionResult {
  actionType: 'whatsapp_automation' | 'crm_pipeline' | 'community_hub';
  mode: 'executed' | 'preview';
  summaryHe: string;
  createdAssets: CreatedLiveAssetItem[];
  waMeTestUrl?: string;
  triggerKeyword?: string;
  welcomeMessage?: string;
  botButtons?: Array<{ title: string; buttonText: string; replyText: string }>;
  formTitleHe?: string;
  formDescriptionHe?: string;
  formUrl?: string;
  formFields?: Array<{ label: string; type: string; required?: boolean; options?: string[] }>;
  autoReplyHe?: string;
  pipelineStagesHe?: string[];
  groups?: Array<{ id?: string; name: string; category?: string; description?: string; color?: string }>;
  broadcastTemplates?: Array<{ id?: string; titleHe: string; messageHe: string; timingHe?: string }>;
  warningHe?: string;
}

export interface KobyWorkerLike {
  id?: string;
  identity?: {
    nameHe?: string;
    roleHe?: string;
  };
  ai?: {
    systemPrompt?: string;
  };
  systemPrompt?: string;
}

export interface KobyBaseActionParams {
  tenantId: string;
  isGuest?: boolean;
  worker?: KobyWorkerLike;
  workerId?: string;
  companyName?: string;
  userMessage?: string;
  systemPrompt?: string;
  knowledgeContext?: string;
  kosunPhone?: string;
  fullDomain?: string;
}

export interface WhatsappAutomationActionParams extends KobyBaseActionParams {
  flowType?: string;
  businessNiche?: string;
  triggerKeyword?: string;
}

export interface CrmPipelineActionParams extends KobyBaseActionParams {
  businessSummary?: string;
  crmGroupsCap?: any;
  formBuilderCap?: any;
}

export interface CommunityHubActionParams extends KobyBaseActionParams {
  communityTopic?: string;
  communityGoal?: string;
  crmGroupsCap?: any;
}

const DEFAULT_KUSHAN_PHONE = '972544567299';
const DEFAULT_KOBY_WORKER_ID = 'koby_crm';
const DEFAULT_KOBY_SYSTEM_PROMPT =
  'אתה קובי, מנהל אוטומציות וואטסאפ, CRM וקהילה במשרד הדיגיטלי של KOSUN. תפקידך לתכנן נכסים עסקיים אמיתיים, מקצועיים וברורים בעברית תקנית.';

const BRANCH_CATEGORIES: Array<'marketing' | 'sales' | 'tech_support' | 'customer_service'> = [
  'marketing',
  'sales',
  'tech_support',
  'customer_service',
];

function isGuestMode(tenantId: string, isGuest?: boolean): boolean {
  if (isGuest) return true;
  const clean = String(tenantId || '').trim().toLowerCase();
  return !clean || clean === 'guest' || clean === 'anonymous' || clean === 'demo';
}

function resolveWorkerId(params: KobyBaseActionParams): string {
  return String(params.workerId || params.worker?.id || DEFAULT_KOBY_WORKER_ID).trim() || DEFAULT_KOBY_WORKER_ID;
}

function resolveSystemPrompt(params: KobyBaseActionParams): string {
  return (
    String(
      params.systemPrompt ||
        params.worker?.ai?.systemPrompt ||
        params.worker?.systemPrompt ||
        DEFAULT_KOBY_SYSTEM_PROMPT
    ).trim() || DEFAULT_KOBY_SYSTEM_PROMPT
  );
}

function resolveCompanyLabel(params: KobyBaseActionParams, fallback?: string): string {
  const name = String(params.companyName || fallback || '').trim();
  if (name) return name;
  const tid = String(params.tenantId || '').trim();
  if (tid && tid !== 'guest' && tid !== '_master') return tid;
  return 'העסק שלך';
}

function sanitizePhone(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return DEFAULT_KUSHAN_PHONE;
  if (digits.startsWith('0') && digits.length >= 9 && digits.length <= 10) {
    return `972${digits.slice(1)}`;
  }
  return digits;
}

// =============================================================================
// 1. WHATSAPP AUTOMATION ACTION
// =============================================================================

interface WhatsappPlanSchema {
  summaryHe?: string;
  triggerKeyword?: string;
  welcomeMessage?: string;
  botButtons?: Array<{
    category?: 'marketing' | 'sales' | 'tech_support' | 'customer_service';
    title?: string;
    buttonText?: string;
    description?: string;
    replyText?: string;
    semanticKeywords?: string[];
  }>;
}

export async function executeWhatsappAutomationAction(
  params: WhatsappAutomationActionParams
): Promise<KobyActionExecutionResult> {
  const workerId = resolveWorkerId(params);
  const companyName = resolveCompanyLabel(params, params.businessNiche);
  const guest = isGuestMode(params.tenantId, params.isGuest);
  const phone = sanitizePhone(params.kosunPhone);

  const userMessage =
    params.userMessage?.trim() ||
    [
      `סוג אוטומציה מבוקש: ${params.flowType || 'עץ שירות חכם בוואטסאפ'}`,
      `תחום / שם העסק: ${params.businessNiche || companyName}`,
      params.triggerKeyword ? `מילת טריגר מבוקשת: ${params.triggerKeyword}` : '',
    ]
      .filter(Boolean)
      .join('\n');

  const schemaPrompt = `${resolveSystemPrompt(params)}

עליך לתכנן עץ שירות אוטומטי בוואטסאפ (WhatsApp Service Tree) עבור "${companyName}".
החזר אובייקט JSON בדיוק לפי הסכמה הבאה (בעברית מלאה):
{
  "summaryHe": "משפט סיכום קצר ומקצועי על האוטומציה שנבנתה",
  "triggerKeyword": "מילת מפתח קצרה (1-2 מילים בעברית או אנגלית) להפעלת הבוט",
  "welcomeMessage": "הודעת פתיחה מזמינה וברורה ללקוח בוואטסאפ",
  "botButtons": [
    {
      "category": "marketing",
      "title": "כותרת הענף",
      "buttonText": "טקסט כפתור קצר (עד 18 תווים)",
      "description": "תיאור קצר של הענף",
      "replyText": "תשובה אוטומטית מלאה שהבוט שולח בלחיצה על הכפתור",
      "semanticKeywords": ["מילה1", "מילה2"]
    },
    {
      "category": "sales",
      "title": "כותרת מכירות / הצעת מחיר",
      "buttonText": "הצעת מחיר",
      "description": "תיאור קצר",
      "replyText": "תשובה אוטומטית למכירות",
      "semanticKeywords": ["מחיר", "הצעה"]
    },
    {
      "category": "tech_support",
      "title": "תמיכה ושאלות",
      "buttonText": "תמיכה",
      "description": "תיאור קצר",
      "replyText": "תשובה אוטומטית לתמיכה",
      "semanticKeywords": ["תמיכה", "עזרה"]
    },
    {
      "category": "customer_service",
      "title": "שירות לקוחות / נציג",
      "buttonText": "נציג אישי",
      "description": "תיאור קצר",
      "replyText": "תשובה אוטומטית לשירות לקוחות",
      "semanticKeywords": ["נציג", "שירות"]
    }
  ]
}`;

  let plan: WhatsappPlanSchema = {};
  try {
    plan = await askWorkerStructuredPlan<WhatsappPlanSchema>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId,
      systemPrompt: schemaPrompt,
      userMessage,
      functionCallName: 'koby_whatsapp_automation',
      toolType: 'whatsapp_automation',
      knowledgeContext: params.knowledgeContext,
    });
  } catch (err) {
    console.warn('[kobyActionExecutor] Falling back to default WhatsApp plan:', err);
  }

  const triggerKeyword =
    String(params.triggerKeyword || plan.triggerKeyword || '').trim() ||
    (companyName !== 'העסק שלך' ? companyName : 'שלום');

  const welcomeMessage =
    String(plan.welcomeMessage || '').trim() ||
    `שלום וברוכים הבאים ל-${companyName}! 👋 איך נוכל לעזור לך היום? בחר אחת מהאפשרויות למטה:`;

  const fallbackButtons: Array<{
    category: 'marketing' | 'sales' | 'tech_support' | 'customer_service';
    title: string;
    buttonText: string;
    description: string;
    replyText: string;
    semanticKeywords: string[];
  }> = [
    {
      category: 'marketing',
      title: 'מידע ושירותים',
      buttonText: 'מידע ושירותים',
      description: 'היכרות עם השירותים והפתרונות שלנו',
      replyText: `נשמח לספר לך על השירותים של ${companyName}! כתוב לנו במה אתה מתעניין ונשלח מידע מדויק.`,
      semanticKeywords: ['מידע', 'שירותים', 'פרטים'],
    },
    {
      category: 'sales',
      title: 'הצעת מחיר ומכירות',
      buttonText: 'הצעת מחיר',
      description: 'קבלת הצעת מחיר ותיאום שיחה',
      replyText: 'מעולה! כתוב לנו בקצרה מה הצורך שלך ונחזור אליך עם הצעת מחיר מותאמת.',
      semanticKeywords: ['מחיר', 'הצעה', 'מכירות'],
    },
    {
      category: 'tech_support',
      title: 'תמיכה ושאלות',
      buttonText: 'תמיכה',
      description: 'מענה מהיר לשאלות ותקלות',
      replyText: 'אנחנו כאן לעזור! תאר בקצרה את השאלה שלך ונטפל בזה בהקדם.',
      semanticKeywords: ['תמיכה', 'עזרה', 'שאלה'],
    },
    {
      category: 'customer_service',
      title: 'שיחה עם נציג',
      buttonText: 'נציג אישי',
      description: 'חיבור ישיר לנציג שירות',
      replyText: 'קיבלנו! השאר שם ונושא הפנייה ונציג אישי יחזור אליך בהקדם.',
      semanticKeywords: ['נציג', 'שירות', 'פגישה'],
    },
  ];

  const rawButtons = Array.isArray(plan.botButtons) ? plan.botButtons : [];
  const normalizedButtons = BRANCH_CATEGORIES.map((cat, idx) => {
    const src = rawButtons.find((b) => b?.category === cat) || rawButtons[idx] || {};
    const fb = fallbackButtons[idx];
    return {
      category: cat,
      title: String(src.title || fb.title).trim(),
      buttonText: String(src.buttonText || src.title || fb.buttonText).trim().slice(0, 20),
      description: String(src.description || fb.description).trim(),
      replyText: String(src.replyText || fb.replyText).trim(),
      semanticKeywords:
        Array.isArray(src.semanticKeywords) && src.semanticKeywords.length > 0
          ? src.semanticKeywords.map((k) => String(k).trim()).filter(Boolean)
          : fb.semanticKeywords,
    };
  });

  const previewWaMeUrl = `https://wa.me/${phone}?text=${encodeURIComponent(triggerKeyword)}`;
  const botButtonsSummary = normalizedButtons.map((b) => ({
    title: b.title,
    buttonText: b.buttonText,
    replyText: b.replyText,
  }));

  if (guest) {
    return {
      actionType: 'whatsapp_automation',
      mode: 'preview',
      summaryHe:
        String(plan.summaryHe || '').trim() ||
        `תכננתי עבור ${companyName} תסריט אוטומציית WhatsApp עם מילת טריגר "${triggerKeyword}" ו-${normalizedButtons.length} כפתורי שירות.`,
      createdAssets: [],
      waMeTestUrl: previewWaMeUrl,
      triggerKeyword,
      welcomeMessage,
      botButtons: botButtonsSummary,
      warningHe:
        'מצב תצוגה מקדימה בלבד (אורח): התסריט טרם נשמר במשרד שלך. התחבר כדי להפעיל עץ שירות אמיתי וניתוב WhatsApp חי.',
    };
  }

  const serverRes = await executeWorkerActionOnServer({
    tenantId: params.tenantId,
    workerId,
    actionType: 'whatsapp_automation',
    payload: {
      companyName,
      triggerKeyword,
      welcomeMessage,
      botButtons: normalizedButtons,
    },
  });

  return {
    actionType: 'whatsapp_automation',
    mode: 'executed',
    summaryHe:
      String(plan.summaryHe || '').trim() ||
      `עץ השירות של ${companyName} בוואטסאפ הופעל ונשמר במערכת! מילת הטריגר "${serverRes.triggerKeyword || triggerKeyword}" מנותבת אוטומטית.`,
    createdAssets: Array.isArray(serverRes.createdAssets) ? serverRes.createdAssets : [],
    waMeTestUrl: serverRes.waMeTestUrl || previewWaMeUrl,
    triggerKeyword: serverRes.triggerKeyword || triggerKeyword,
    welcomeMessage: serverRes.welcomeMessage || welcomeMessage,
    botButtons: botButtonsSummary,
  };
}

// =============================================================================
// 2. CRM PIPELINE ACTION
// =============================================================================

interface CrmPipelinePlanSchema {
  summaryHe?: string;
  formTitleHe?: string;
  formDescriptionHe?: string;
  submitButtonTextHe?: string;
  targetGroupNameHe?: string;
  targetGroupDescriptionHe?: string;
  fields?: Array<{ label?: string; type?: string; required?: boolean; options?: string[] }>;
  pipelineStagesHe?: string[];
  autoReplyHe?: string;
}

export async function executeCrmPipelineAction(
  params: CrmPipelineActionParams
): Promise<KobyActionExecutionResult> {
  const workerId = resolveWorkerId(params);
  const companyName = resolveCompanyLabel(params);
  const guest = isGuestMode(params.tenantId, params.isGuest);

  const userMessage =
    params.userMessage?.trim() ||
    params.businessSummary?.trim() ||
    `בנה משפך CRM וטופס לידים עבור ${companyName}`;

  const schemaPrompt = `${resolveSystemPrompt(params)}

עליך לתכנן משפך CRM מלא ואיכותי לקליטת וסינון לידים עבור "${companyName}" הכולל טופס לידים רב-שלבי, קבוצת CRM, שלבי פייפליין והודעת מענה אוטומטית.
כללים חשובים לאיכות התוצאה:
- צור בין 4 ל-6 שדות ממוקדים ומותאמים אישית לתחום העסק (למשל: שם מלא, טלפון / וואטסאפ, אימייל, שדה בחירה מסוג "single_choice" עם 3-4 אפשרויות לסינון צורך/תקציב, ושדה פתוח מסוג "textarea"). אל תסתפק בשם וטלפון בלבד!
- אל תחזור מילה במילה על אותו משפט בתיאור הקבוצה ובסיכום.
- כתוב הודעת תגובה אוטומטית מנומסת ואישית לוואטסאפ של הלקוח ("autoReplyHe").

החזר אובייקט JSON בדיוק לפי הסכמה הבאה (בעברית מלאה):
{
  "summaryHe": "סיכום תמציתי ומקצועי של משפך ה-CRM, קהל היעד ואיכות הסינון שנבנתה",
  "formTitleHe": "כותרת הטופס ללקוחות",
  "formDescriptionHe": "תיאור קצר ומשכנע המופיע מתחת לכותרת הטופס",
  "submitButtonTextHe": "טקסט כפתור השליחה (למשל: שלח וקבל מענה)",
  "targetGroupNameHe": "שם קבוצת הלידים ב-CRM",
  "targetGroupDescriptionHe": "תיאור תפעולי של הקבוצה וקהל הלידים שנכנס אליה",
  "fields": [
    { "label": "שם מלא", "type": "text", "required": true },
    { "label": "טלפון / וואטסאפ", "type": "tel", "required": true },
    { "label": "אימייל", "type": "email", "required": false },
    { "label": "באיזה שירות מדובר?", "type": "single_choice", "required": true, "options": ["אפשרות 1", "אפשרות 2", "אפשרות 3"] },
    { "label": "פרטים נוספים שחשוב שנדע", "type": "textarea", "required": false }
  ],
  "pipelineStagesHe": ["ליד חדש", "שיחת אפיון", "הצעת מחיר", "במשא ומתן", "לקוח סגור"],
  "autoReplyHe": "הודעת וואטסאפ אוטומטית הנשלחת לליד מיד לאחר מילוי הטופס"
}`;

  let plan: CrmPipelinePlanSchema = {};
  try {
    plan = await askWorkerStructuredPlan<CrmPipelinePlanSchema>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId,
      systemPrompt: schemaPrompt,
      userMessage,
      functionCallName: 'koby_crm_pipeline',
      toolType: 'crm_pipeline',
      knowledgeContext: params.knowledgeContext,
    });
  } catch (err) {
    console.warn('[kobyActionExecutor] Falling back to default CRM pipeline plan:', err);
  }

  const formTitleHe =
    String(plan.formTitleHe || '').trim() || `טופס לידים — ${companyName}`;
  const formDescriptionHe =
    String(plan.formDescriptionHe || '').trim() ||
    'השאירו פרטים ונחזור אליכם בהקדם עם הצעה מותאמת אישית.';
  const submitButtonTextHe =
    String(plan.submitButtonTextHe || '').trim() || 'שלח פרטים';
  const targetGroupNameHe =
    String(plan.targetGroupNameHe || '').trim() || `לידים חדשים — ${companyName}`;
  const targetGroupDescriptionHe =
    String(plan.targetGroupDescriptionHe || '').trim() ||
    'קבוצת קליטה אוטומטית ללידים חדשים מהטופס.';

  const formFields =
    Array.isArray(plan.fields) && plan.fields.length > 0
      ? plan.fields.slice(0, 10).map((f, idx) => {
          const options = Array.isArray(f?.options)
            ? f.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 8)
            : undefined;
          return {
            label: String(f?.label || `שדה ${idx + 1}`).trim(),
            type: String(f?.type || 'text').trim().toLowerCase(),
            required: f?.required !== undefined ? Boolean(f.required) : idx < 2,
            ...(options && options.length > 0 ? { options } : {}),
          };
        })
      : [
          { label: 'שם מלא', type: 'text', required: true },
          { label: 'טלפון / וואטסאפ', type: 'tel', required: true },
          { label: 'אימייל', type: 'email', required: false },
          { label: 'תחום עניין עיקרי', type: 'single_choice', required: true, options: ['ייעוץ ראשוני', 'שירות מותאם', 'קבלת הצעת מחיר'] },
          { label: 'במה נוכל לעזור?', type: 'textarea', required: false },
        ];

  const pipelineStagesHe =
    Array.isArray(plan.pipelineStagesHe) && plan.pipelineStagesHe.length > 0
      ? plan.pipelineStagesHe.map((s) => String(s).trim()).filter(Boolean).slice(0, 8)
      : ['ליד חדש', 'שיחת היכרות', 'הצעת מחיר', 'נסגר בהצלחה'];

  const autoReplyHe =
    String(plan.autoReplyHe || '').trim() ||
    `תודה שפנית ל-${companyName}! קיבלנו את הפרטים שלך ונחזור אליך בהקדם.`;

  if (guest) {
    const cleanDomain = String(params.fullDomain || 'kosun.pro')
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '');
    return {
      actionType: 'crm_pipeline',
      mode: 'preview',
      summaryHe:
        String(plan.summaryHe || '').trim() ||
        `תכננתי עבור ${companyName} טופס לידים ("${formTitleHe}") עם ${formFields.length} שדות ו-${pipelineStagesHe.length} שלבי פייפליין.`,
      createdAssets: [],
      formTitleHe,
      formDescriptionHe,
      formUrl: `https://${cleanDomain}/?formId=preview`,
      formFields,
      autoReplyHe,
      pipelineStagesHe,
      groups: [
        {
          name: targetGroupNameHe,
          category: 'group',
          description: targetGroupDescriptionHe,
          color: '#2563eb',
        },
      ],
      warningHe:
        'מצב תצוגה מקדימה בלבד (אורח): הטופס וקבוצת הלידים טרם נשמרו במשרד שלך. התחבר כדי ליצור טופס חי וקבוצת לקוחות אמיתית.',
    };
  }

  const serverRes = await executeWorkerActionOnServer({
    tenantId: params.tenantId,
    workerId,
    actionType: 'crm_pipeline',
    payload: {
      companyName,
      formTitleHe,
      formDescriptionHe,
      submitButtonTextHe,
      targetGroupNameHe,
      targetGroupDescriptionHe,
      fields: formFields,
      pipelineStagesHe,
      autoReplyHe,
    },
  });

  return {
    actionType: 'crm_pipeline',
    mode: 'executed',
    summaryHe:
      String(plan.summaryHe || '').trim() ||
      `טופס הלידים "${formTitleHe}" וקבוצת ה-CRM "${targetGroupNameHe}" נוצרו ונשמרו בהצלחה במערכת!`,
    createdAssets: Array.isArray(serverRes.createdAssets) ? serverRes.createdAssets : [],
    formTitleHe,
    formDescriptionHe,
    formUrl: serverRes.formUrl,
    formFields,
    autoReplyHe,
    pipelineStagesHe,
    groups: [
      {
        id: serverRes.groupId,
        name: targetGroupNameHe,
        category: 'group',
        description: targetGroupDescriptionHe,
        color: '#2563eb',
      },
    ],
  };
}

// =============================================================================
// 3. COMMUNITY HUB ACTION
// =============================================================================

interface CommunityHubPlanSchema {
  summaryHe?: string;
  groupsToCreate?: Array<{
    name?: string;
    category?: string;
    description?: string;
    color?: string;
  }>;
  broadcastTemplates?: Array<{
    titleHe?: string;
    messageHe?: string;
    timingHe?: string;
  }>;
}

export async function executeCommunityHubAction(
  params: CommunityHubActionParams
): Promise<KobyActionExecutionResult> {
  const workerId = resolveWorkerId(params);
  const companyName = resolveCompanyLabel(params, params.communityTopic);
  const guest = isGuestMode(params.tenantId, params.isGuest);

  const userMessage =
    params.userMessage?.trim() ||
    [
      `נושא הקהילה: ${params.communityTopic || companyName}`,
      `מטרת הקהילה: ${params.communityGoal || 'שימור, ערך ומכירות חוזרות'}`,
    ].join('\n');

  const schemaPrompt = `${resolveSystemPrompt(params)}

עליך לבנות מערך קהילה ושימור לקוחות (Community Hub) עבור "${companyName}" הכולל עד 3 קבוצות קהילה ועד 3 טיוטות הודעות שידור מתוזמנות.
החזר אובייקט JSON בדיוק לפי הסכמה הבאה (בעברית מלאה):
{
  "summaryHe": "סיכום קצר ומקצועי על מערך הקהילה והשידורים שנבנה",
  "groupsToCreate": [
    {
      "name": "שם הקבוצה",
      "category": "community",
      "description": "תיאור קצר של מטרת הקבוצה",
      "color": "#10b981"
    }
  ],
  "broadcastTemplates": [
    {
      "titleHe": "כותרת הודעת השידור",
      "messageHe": "נוסח ההודעה המלא לשליחה לחברי הקהילה",
      "timingHe": "תזמון מומלץ (למשל: מיידי עם הצטרפות / יום ראשון 10:00)"
    }
  ]
}`;

  let plan: CommunityHubPlanSchema = {};
  try {
    plan = await askWorkerStructuredPlan<CommunityHubPlanSchema>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId,
      systemPrompt: schemaPrompt,
      userMessage,
      functionCallName: 'koby_community_hub',
      toolType: 'community_hub',
      knowledgeContext: params.knowledgeContext,
    });
  } catch (err) {
    console.warn('[kobyActionExecutor] Falling back to default Community Hub plan:', err);
  }

  const palette = ['#10b981', '#059669', '#0d9488', '#2563eb'];
  const groupsToCreate =
    Array.isArray(plan.groupsToCreate) && plan.groupsToCreate.length > 0
      ? plan.groupsToCreate.slice(0, 4).map((g, idx) => ({
          name: String(g?.name || `קהילת ${companyName} #${idx + 1}`).trim(),
          category: String(g?.category || 'community').trim(),
          description: String(g?.description || 'קבוצת לקוחות ועדכונים שוטפים.').trim(),
          color: String(g?.color || palette[idx % palette.length]).trim(),
        }))
      : [
          {
            name: `קהילת הלקוחות של ${companyName}`,
            category: 'community',
            description: 'עדכונים שוטפים, טיפים והטבות בלעדיות.',
            color: '#10b981',
          },
          {
            name: `מועדון VIP — ${companyName}`,
            category: 'community',
            description: 'גישה מוקדמת למבצעים ואירועים ללקוחות נאמנים.',
            color: '#059669',
          },
        ];

  const broadcastTemplates =
    Array.isArray(plan.broadcastTemplates) && plan.broadcastTemplates.length > 0
      ? plan.broadcastTemplates.slice(0, 4).map((b, idx) => ({
          titleHe: String(b?.titleHe || `טיוטת שידור #${idx + 1}`).trim(),
          messageHe: String(b?.messageHe || '').trim(),
          timingHe: String(b?.timingHe || 'מתוזמן ידנית').trim(),
        }))
      : [
          {
            titleHe: 'הודעת ברוכים הבאים לקהילה',
            messageHe: `ברוכים הבאים לקהילה של ${companyName}! שמחים שאתם איתנו. כאן תקבלו עדכונים שווים והטבות בלעדיות.`,
            timingHe: 'מיידי עם הצטרפות',
          },
          {
            titleHe: 'עדכון שבועי והטבה בלעדית',
            messageHe: `שבוע טוב מחברי ${companyName}! הכנו לכם טיפ קצר והטבה מיוחדת לשבוע הקרוב. השיבו להודעה לפרטים.`,
            timingHe: 'יום ראשון בשעה 10:00',
          },
        ];

  if (guest) {
    return {
      actionType: 'community_hub',
      mode: 'preview',
      summaryHe:
        String(plan.summaryHe || '').trim() ||
        `תכננתי עבור ${companyName} מערך קהילה עם ${groupsToCreate.length} קבוצות ו-${broadcastTemplates.length} תבניות שידור.`,
      createdAssets: [],
      groups: groupsToCreate,
      broadcastTemplates,
      warningHe:
        'מצב תצוגה מקדימה בלבד (אורח): הקבוצות וטיוטות השידור טרם נשמרו במשרד שלך. התחבר כדי ליצור נכסי קהילה אמיתיים.',
    };
  }

  const serverRes = await executeWorkerActionOnServer({
    tenantId: params.tenantId,
    workerId,
    actionType: 'community_hub',
    payload: {
      companyName,
      groupsToCreate,
      broadcastTemplates,
    },
  });

  return {
    actionType: 'community_hub',
    mode: 'executed',
    summaryHe:
      String(plan.summaryHe || '').trim() ||
      `נוצרו ${groupsToCreate.length} קבוצות קהילה ונשמרו ${broadcastTemplates.length} טיוטות שידור מוכנות במערכת!`,
    createdAssets: Array.isArray(serverRes.createdAssets) ? serverRes.createdAssets : [],
    groups: Array.isArray(serverRes.groups) ? serverRes.groups : groupsToCreate,
    broadcastTemplates: Array.isArray(serverRes.broadcastTemplates)
      ? serverRes.broadcastTemplates
      : broadcastTemplates,
  };
}
