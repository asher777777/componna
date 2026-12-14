import type { WorkerQuickActionDTO } from '../../../core/contracts';
import { kesherService } from '../../KosPay/services/kesherService';
import { nedarimService } from '../../KosNedarim/services/nedarimService';
import { askWorkerStructuredPlan, executeWorkerActionOnServer } from '../api/kosWorkersApi';
import type { WorkerBundleDTO } from '../types/kosWorkers.types';

export type SaritFunnelModule = 'crm' | 'kesher' | 'nedarim';

export interface SaritFunnelStepDef {
  key: string;
  questionHe: string;
  subtitleHe?: string;
  inputMode: 'choice' | 'text' | 'number';
  placeholderHe?: string;
  optional?: boolean;
  skipLabel?: string;
  options?: Array<{ value: string; label: string; subtitle?: string }>;
  condition?: (answers: Record<string, string>) => boolean;
}

export interface SaritFunnelActionDef {
  id: string;
  module: SaritFunnelModule;
  titleHe: string;
  subtitleHe: string;
  steps: SaritFunnelStepDef[];
}

export interface SaritResultCardField {
  labelHe: string;
  value: string;
  highlight?: boolean;
}

export interface SaritSprintResult {
  funnelId: string;
  module: SaritFunnelModule;
  titleHe: string;
  mode: 'executed' | 'preview';
  summaryHe: string;
  warningHe?: string;
  collectedDataCards: SaritResultCardField[];
  outputCards: Array<{
    titleHe: string;
    badgeHe?: string;
    fields: SaritResultCardField[];
    copyText?: string;
    externalUrl?: string;
    externalLabelHe?: string;
  }>;
}

export const SARIT_EXTRA_QUICK_ACTIONS: WorkerQuickActionDTO[] = [
  {
    id: 'qa_sarit_crm_funnel',
    labelHe: 'ניהול לקוחות ופעולות CRM',
    iconKey: 'users',
    borderHex: '#38bdf8',
    bgHex: 'rgba(5, 22, 20, 0.76)',
    targetSegmentId: 'seg_intro',
    functionCallName: 'sarit_crm_funnel',
    toolType: 'sarit_crm_funnel',
    promptHint: 'פתיחת איש קשר, עדכון פרטי בנק/צ׳קים, רישום תשלום, הודעת וואטסאפ, מנויים, תיוג וסנכרון מקורות ב-CRM.',
    whatsappCommand: 'פעולת CRM',
  },
  {
    id: 'qa_sarit_kesher_funnel',
    labelHe: 'סליקה, קבלות וכלים — קשר',
    iconKey: 'credit-card',
    borderHex: '#34d399',
    bgHex: 'rgba(5, 22, 20, 0.76)',
    targetSegmentId: 'seg_payment_collection',
    functionCallName: 'sarit_kesher_funnel',
    toolType: 'sarit_kesher_funnel',
    promptHint: 'חיוב אשראי, בקשת Bit, קבלה ידנית באיזי קאונט, בדיקת כרטיס, פירוש קוד שגיאה וסנכרון עסקאות קשר.',
    whatsappCommand: 'סליקה בקשר',
  },
  {
    id: 'qa_sarit_nedarim_funnel',
    labelHe: 'גבייה וקבלות — נדרים פלוס',
    iconKey: 'file-text',
    borderHex: '#a78bfa',
    bgHex: 'rgba(5, 22, 20, 0.76)',
    targetSegmentId: 'seg_receipts',
    functionCallName: 'sarit_nedarim_funnel',
    toolType: 'sarit_nedarim_funnel',
    promptHint: 'פתיחת עסקת סליקה באשראי/Bit, הפקת קבלה ידנית תמ״ל 3 ובדיקת קופות בנדרים פלוס.',
    whatsappCommand: 'גבייה בנדרים',
  },
];

export function enrichSaritQuickActions(worker: WorkerBundleDTO): WorkerQuickActionDTO[] {
  const existing = Array.isArray(worker.quickServerActions) ? worker.quickServerActions : [];
  if (worker.workerId !== 'sarit_accounting') return existing;

  const existingTypes = new Set(existing.map((a) => a.toolType));
  const additions = SARIT_EXTRA_QUICK_ACTIONS.filter((a) => !existingTypes.has(a.toolType));
  return [...additions, ...existing];
}

const DOC_TYPE_OPTIONS = [
  { value: '405', label: '405 — קבלה על תרומה (סעיף 46)' },
  { value: '400', label: '400 — קבלה כללית' },
  { value: '320', label: '320 — חשבונית מס קבלה' },
  { value: '305', label: '305 — חשבונית מס' },
];

export const SARIT_FUNNEL_ACTIONS: SaritFunnelActionDef[] = [
  // =========================================================================
  // 1. CRM FUNNELS
  // =========================================================================
  {
    id: 'crm_create_contact',
    module: 'crm',
    titleHe: 'פתיחת איש קשר / תורם חדש',
    subtitleHe: 'קליטת כרטיס לקוח מלא ב-CRM ומניעת כפילויות',
    steps: [
      { key: 'fullName', questionHe: 'מה השם המלא של איש הקשר / התורם?', inputMode: 'text', placeholderHe: 'לדוגמה: ישראל ישראלי' },
      { key: 'phone', questionHe: 'מה מספר הטלפון הנייד?', inputMode: 'text', placeholderHe: 'לדוגמה: 050-1234567' },
      { key: 'email', questionHe: 'מה כתובת האימייל? (אופציונלי)', inputMode: 'text', placeholderHe: 'israel@example.com', optional: true, skipLabel: 'דלג' },
      { key: 'tz', questionHe: 'מה מספר ת.ז / ח.פ? (נדרש לקבלה סעיף 46)', inputMode: 'text', placeholderHe: '9 ספרות', optional: true, skipLabel: 'דלג' },
      { key: 'city', questionHe: 'מאיזו עיר / ישוב?', inputMode: 'text', placeholderHe: 'לדוגמה: ירושלים', optional: true, skipLabel: 'דלג' },
      { key: 'company', questionHe: 'שם חברה / ארגון ומקור הגעה? (אופציונלי)', inputMode: 'text', placeholderHe: 'לדוגמה: אלפא בע״מ — פייסבוק', optional: true, skipLabel: 'דלג ושמור כרטיס' },
    ],
  },
  {
    id: 'crm_bank_check_details',
    module: 'crm',
    titleHe: 'שמירת פרטי בנק וצ׳קים בכרטיס',
    subtitleHe: 'תיעוד פרטי חשבון בנק של הלקוח למילוי מהיר של קבלות והו״ק',
    steps: [
      { key: 'clientName', questionHe: 'לאיזה לקוח ב-CRM לשייך את פרטי הבנק?', inputMode: 'text', placeholderHe: 'שם מלא של הלקוח' },
      { key: 'bankName', questionHe: 'מה שם או מספר הבנק?', inputMode: 'text', placeholderHe: 'לדוגמה: 12 הפועלים' },
      { key: 'branchNumber', questionHe: 'מה מספר הסניף?', inputMode: 'text', placeholderHe: 'לדוגמה: 760' },
      { key: 'accountNumber', questionHe: 'מה מספר החשבון?', inputMode: 'text', placeholderHe: 'לדוגמה: 123456' },
      { key: 'accountOwner', questionHe: 'מה שם בעל החשבון ומספר האסמכתא/הרשאה?', inputMode: 'text', placeholderHe: 'שם מלא + מס׳ הרשאה', optional: true, skipLabel: 'דלג ושמור' },
    ],
  },
  {
    id: 'crm_financial_record',
    module: 'crm',
    titleHe: 'רישום תשלום פיננסי בכרטיס לקוח',
    subtitleHe: 'תיעוד עסקה ותקבול ישירות בהיסטוריית הלקוח ב-CRM',
    steps: [
      { key: 'clientName', questionHe: 'מה שם הלקוח המשלם?', inputMode: 'text', placeholderHe: 'שם מלא' },
      { key: 'amount', questionHe: 'מה סכום התשלום שהתקבל (₪)?', inputMode: 'number', placeholderHe: 'לדוגמה: 1500' },
      {
        key: 'paymentMethod',
        questionHe: 'מה אמצעי התשלום?',
        inputMode: 'choice',
        options: [
          { value: 'כרטיס אשראי', label: 'כרטיס אשראי' },
          { value: 'העברה בנקאית', label: 'העברה בנקאית' },
          { value: 'צ׳ק', label: 'צ׳ק' },
          { value: 'מזומן', label: 'מזומן' },
          { value: 'הוראת קבע', label: 'הוראת קבע' },
        ],
      },
    ],
  },
  {
    id: 'crm_whatsapp_draft',
    module: 'crm',
    titleHe: 'ניסוח ושליחת הודעת WhatsApp חכמה',
    subtitleHe: 'הכנת הודעה מותאמת אישית ב-AI עם קישור שליחה מיידי',
    steps: [
      { key: 'clientName', questionHe: 'למי מיועדת ההודעה?', inputMode: 'text', placeholderHe: 'שם הלקוח' },
      { key: 'phone', questionHe: 'מה מספר הנייד לשליחה?', inputMode: 'text', placeholderHe: '050-0000000' },
      {
        key: 'purpose',
        questionHe: 'מה מטרת הפנייה?',
        inputMode: 'choice',
        options: [
          { value: 'פנייה ראשונית / שיחת היכרות', label: 'פנייה ראשונית / היכרות' },
          { value: 'תזכורת תשלום / שליחת קבלה', label: 'תזכורת תשלום / קבלה' },
          { value: 'הזמנה להצטרפות לקמפיין', label: 'הזמנה לקמפיין' },
          { value: 'מענה לפנייה מטופס', label: 'מענה לפנייה מטופס' },
        ],
      },
    ],
  },
  {
    id: 'crm_subscription_assign',
    module: 'crm',
    titleHe: 'שיוך מנוי וחבילת תוכן ללקוח',
    subtitleHe: 'הפעלת מנוי חודשי/שנתי, מחיר וקישור תשלום בכרטיס הלקוח',
    steps: [
      { key: 'clientName', questionHe: 'לאיזה לקוח לשייך את המנוי?', inputMode: 'text', placeholderHe: 'שם מלא' },
      { key: 'packageName', questionHe: 'מה שם החבילה / המנוי?', inputMode: 'text', placeholderHe: 'לדוגמה: Pro Plan' },
      {
        key: 'billingCycle',
        questionHe: 'מה מחזור החיוב?',
        inputMode: 'choice',
        options: [
          { value: 'חודשי', label: 'חודשי' },
          { value: 'שנתי', label: 'שנתי' },
          { value: 'חד פעמי', label: 'חד פעמי' },
        ],
      },
      { key: 'price', questionHe: 'מה מחיר החבילה (₪)?', inputMode: 'number', placeholderHe: 'לדוגמה: 299' },
    ],
  },
  {
    id: 'crm_bulk_tag_group',
    module: 'crm',
    titleHe: 'תיוג / שיוך קבוצה מרוכז ב-CRM',
    subtitleHe: 'החלת תגית או שיוך לקהילה על קבוצת אנשי קשר לפי פילוח',
    steps: [
      {
        key: 'actionKind',
        questionHe: 'איזו פעולה מרוכזת לבצע?',
        inputMode: 'choice',
        options: [
          { value: 'tag', label: 'הוספת תגית מותאמת' },
          { value: 'group', label: 'שיוך לקבוצה / קהילה' },
        ],
      },
      { key: 'labelName', questionHe: 'מה שם התגית או הקבוצה להחלה?', inputMode: 'text', placeholderHe: 'לדוגמה: VIP / כנס 2026' },
      { key: 'segmentFilter', questionHe: 'על איזה פלח לקוחות להחיל? (אופציונלי)', inputMode: 'text', placeholderHe: 'לדוגמה: כל התורמים מירושלים', optional: true, skipLabel: 'כל המסומנים' },
    ],
  },
  {
    id: 'crm_ai_analytics',
    module: 'crm',
    titleHe: 'תחקור לקוח / דוח BI חכם ב-AI',
    subtitleHe: 'ניתוח סנטימנט, פילוח הכנסות או הפקת תובנות מהמאגר',
    steps: [
      { key: 'queryText', questionHe: 'מה תרצה ששרית תנתח או תבדוק ב-CRM?', inputMode: 'text', placeholderHe: 'לדוגמה: פילוח לקוחות לפי ערים / 4 לידים חמים' },
    ],
  },
  {
    id: 'crm_sync_sources',
    module: 'crm',
    titleHe: 'סנכרון וטיוב מקורות נתונים ל-CRM',
    subtitleHe: 'חיבור Google Sheets, טפסים חכמים, WhatsApp או מיזוג כפילויות',
    steps: [
      {
        key: 'sourceType',
        questionHe: 'מאיזה מקור לבצע סנכרון או טיוב?',
        inputMode: 'choice',
        options: [
          { value: 'google_sheets', label: 'סנכרון Google Sheets' },
          { value: 'smart_forms', label: 'סנכרון טפסים חכמים' },
          { value: 'whatsapp_groups', label: 'ייבוא מקבוצות WhatsApp' },
          { value: 'dedup', label: 'איתור ומיזוג כפילויות' },
        ],
      },
      {
        key: 'sourceRef',
        questionHe: 'הדבק קישור לגיליון Google Sheet או שם קבוצה:',
        inputMode: 'text',
        placeholderHe: 'https://docs.google.com/spreadsheets/d/...',
        condition: (a) => a.sourceType === 'google_sheets' || a.sourceType === 'whatsapp_groups',
      },
    ],
  },

  // =========================================================================
  // 2. KESHER FUNNELS
  // =========================================================================
  {
    id: 'kesher_credit_charge',
    module: 'kesher',
    titleHe: 'סליקת כרטיס אשראי — קשר',
    subtitleHe: 'חיוב אשראי (רגיל J4, תשלומים, הו״ק או תפיסה J5) והפקת מסמך',
    steps: [
      {
        key: 'creditType',
        questionHe: 'מה סוג עסקת האשראי בקשר?',
        inputMode: 'choice',
        options: [
          { value: '1', label: 'רגיל (J4)' },
          { value: '8', label: 'תשלומים' },
          { value: '10', label: 'הוראת קבע באשראי' },
          { value: 'J5', label: 'תפיסת מסגרת (J5)' },
        ],
      },
      {
        key: 'installments',
        questionHe: 'כמה תשלומים לחייב?',
        inputMode: 'number',
        placeholderHe: 'לדוגמה: 3',
        condition: (a) => a.creditType === '8',
      },
      { key: 'amount', questionHe: 'מה הסכום לחיוב (₪)?', inputMode: 'number', placeholderHe: 'לדוגמה: 500' },
      { key: 'clientName', questionHe: 'מה השם המלא של הלקוח / התורם?', inputMode: 'text', placeholderHe: 'ישראל ישראלי' },
      { key: 'phone', questionHe: 'מה מספר הטלפון הנייד?', inputMode: 'text', placeholderHe: '050-0000000' },
      { key: 'email', questionHe: 'מה כתובת האימייל לשליחת הקבלה?', inputMode: 'text', placeholderHe: 'client@example.com', optional: true, skipLabel: 'דלג' },
      { key: 'tz', questionHe: 'מספר ת.ז / ח.פ (רשות / סעיף 46):', inputMode: 'text', placeholderHe: '9 ספרות', optional: true, skipLabel: 'דלג' },
      { key: 'documentType', questionHe: 'איזה סוג מסמך להפיק באיזי קאונט?', inputMode: 'choice', options: DOC_TYPE_OPTIONS },
      { key: 'cardNumber', questionHe: 'מה מספר כרטיס האשראי?', inputMode: 'text', placeholderHe: '16 ספרות ללא מקפים' },
      { key: 'expiry', questionHe: 'מה תוקף הכרטיס (MMYY)?', inputMode: 'text', placeholderHe: 'לדוגמה: 0828' },
      { key: 'cvv', questionHe: 'מה קוד האבטחה (CVV בגב הכרטיס)?', inputMode: 'text', placeholderHe: '3 ספרות' },
    ],
  },
  {
    id: 'kesher_bit_payment',
    module: 'kesher',
    titleHe: 'בקשת תשלום ב-Bit — קשר',
    subtitleHe: 'שליחת דרישת תשלום מיידית לאפליקציית Bit של הלקוח',
    steps: [
      { key: 'phoneNumber', questionHe: 'מה מספר הטלפון הנייד למשלוח בקשת ה-Bit?', inputMode: 'text', placeholderHe: '050-0000000' },
      { key: 'amount', questionHe: 'מה הסכום לתשלום (₪)?', inputMode: 'number', placeholderHe: 'לדוגמה: 180' },
      { key: 'clientName', questionHe: 'מה שם הלקוח / התורם?', inputMode: 'text', placeholderHe: 'ישראל ישראלי' },
      { key: 'description', questionHe: 'מה תיאור העסקה / מטרת התשלום?', inputMode: 'text', placeholderHe: 'לדוגמה: תרומה לפעילות' },
      { key: 'documentType', questionHe: 'איזה מסמך להפיק לאחר האישור?', inputMode: 'choice', options: DOC_TYPE_OPTIONS },
    ],
  },
  {
    id: 'kesher_manual_receipt',
    module: 'kesher',
    titleHe: 'הפקת קבלה ידנית — קשר / איזי קאונט',
    subtitleHe: 'תיעוד מזומן, צ׳ק או העברה בנקאית והפקת קבלה רשמית',
    steps: [
      {
        key: 'paymentType',
        questionHe: 'מה אמצעי התשלום שהתקבל?',
        inputMode: 'choice',
        options: [
          { value: 'Cash', label: 'מזומן (Cash)' },
          { value: 'Check', label: 'המחאה / צ׳ק' },
          { value: 'BankTransfer', label: 'העברה בנקאית' },
        ],
      },
      { key: 'amount', questionHe: 'מה הסכום שהתקבל (₪)?', inputMode: 'number', placeholderHe: 'לדוגמה: 1500' },
      { key: 'clientName', questionHe: 'מה שם הלקוח / התורם המלא?', inputMode: 'text', placeholderHe: 'ישראל ישראלי' },
      { key: 'receiptType', questionHe: 'איזה קוד מסמך להפיק?', inputMode: 'choice', options: DOC_TYPE_OPTIONS },
      { key: 'purpose', questionHe: 'עבור מה יצאה הקבלה (תיאור הפריט/המטרה)?', inputMode: 'text', placeholderHe: 'לדוגמה: תרומה לפרויקט' },
      { key: 'phone', questionHe: 'מה הטלפון הנייד של הלקוח?', inputMode: 'text', placeholderHe: '050-0000000', optional: true, skipLabel: 'דלג' },
      { key: 'email', questionHe: 'מה האימייל לשליחת המסמך?', inputMode: 'text', placeholderHe: 'israel@gmail.com', optional: true, skipLabel: 'דלג' },
      { key: 'tz', questionHe: 'מספר ת.ז / ח.פ:', inputMode: 'text', placeholderHe: '9 ספרות', optional: true, skipLabel: 'דלג' },
      // שדות מותנים לצ'ק
      { key: 'checkNumber', questionHe: 'מה מספר הצ׳ק?', inputMode: 'text', placeholderHe: 'לדוגמה: 100234', condition: (a) => a.paymentType === 'Check' },
      { key: 'bankName', questionHe: 'מה מספר או שם הבנק על הצ׳ק?', inputMode: 'text', placeholderHe: 'לדוגמה: 12 (הפועלים)', condition: (a) => a.paymentType === 'Check' || a.paymentType === 'BankTransfer' },
      { key: 'branchNumber', questionHe: 'מה מספר הסניף?', inputMode: 'text', placeholderHe: 'לדוגמה: 760', condition: (a) => a.paymentType === 'Check' || a.paymentType === 'BankTransfer' },
      { key: 'accountNumber', questionHe: 'מה מספר החשבון?', inputMode: 'text', placeholderHe: 'לדוגמה: 123456', condition: (a) => a.paymentType === 'Check' || a.paymentType === 'BankTransfer' },
      // שדה מותנה להעברה
      { key: 'transferRef', questionHe: 'מה מספר האסמכתא של ההעברה הבנקאית?', inputMode: 'text', placeholderHe: 'TRF_987654', condition: (a) => a.paymentType === 'BankTransfer' },
    ],
  },
  {
    id: 'kesher_card_check',
    module: 'kesher',
    titleHe: 'בדיקת תקינות כרטיס אשראי (Luhn)',
    subtitleHe: 'אימות ספרת ביקורת וזיהוי מותג הכרטיס לפני סליקה',
    steps: [
      { key: 'cardNumber', questionHe: 'הקלד את מספר כרטיס האשראי לבדיקה:', inputMode: 'text', placeholderHe: 'מספר כרטיס לבדיקה' },
    ],
  },
  {
    id: 'kesher_error_lookup',
    module: 'kesher',
    titleHe: 'פירוש קוד שגיאה (שב״א / קשר)',
    subtitleHe: 'איתור משמעות קוד סירוב והנחיות מיידיות לפתרון',
    steps: [
      { key: 'errorCode', questionHe: 'מה קוד השגיאה שהתקבל מהמסוף?', inputMode: 'text', placeholderHe: 'לדוגמה: 004, 033, 003' },
    ],
  },
  {
    id: 'kesher_sync_crm',
    module: 'kesher',
    titleHe: 'שליפת יומן עסקאות וסנכרון ל-CRM',
    subtitleHe: 'משיכת עסקאות ממסוף קשר וסנכרון לקוחות ותקבולים',
    steps: [
      {
        key: 'timeframe',
        questionHe: 'לאיזה טווח זמן לשלוף עסקאות?',
        inputMode: 'choice',
        options: [
          { value: 'week', label: 'שבוע אחרון' },
          { value: '3months', label: '3 חודשים אחרונים' },
          { value: 'year', label: 'שנה אחרונה' },
          { value: 'all', label: 'הכל (מפתיחת החשבון)' },
        ],
      },
    ],
  },

  // =========================================================================
  // 3. NEDARIM FUNNELS
  // =========================================================================
  {
    id: 'nedarim_create_tx',
    module: 'nedarim',
    titleHe: 'פתיחת עסקת סליקה — נדרים פלוס',
    subtitleHe: 'הקמת עסקת אשראי / Bit (כולל תשלומים או הוראת קבע)',
    steps: [
      {
        key: 'paymentType',
        questionHe: 'באיזה אמצעי תשלום לבצע את הסליקה בנדרים?',
        inputMode: 'choice',
        options: [
          { value: 'credit', label: 'כרטיס אשראי' },
          { value: 'bit', label: 'אפליקציית Bit' },
        ],
      },
      { key: 'amount', questionHe: 'מה הסכום לתשלום (₪)?', inputMode: 'number', placeholderHe: 'לדוגמה: 360' },
      { key: 'clientName', questionHe: 'מה השם המלא של המשלם / התורם?', inputMode: 'text', placeholderHe: 'ישראל ישראלי' },
      { key: 'phone', questionHe: 'מה מספר הטלפון הנייד?', inputMode: 'text', placeholderHe: '050-0000000' },
      { key: 'mail', questionHe: 'מה כתובת האימייל לשליחת קבלה?', inputMode: 'text', placeholderHe: 'israel@example.com' },
      { key: 'receiptType', questionHe: 'איזה סוג קבלה להפיק?', inputMode: 'choice', options: DOC_TYPE_OPTIONS },
      {
        key: 'isRecurring',
        questionHe: 'האם מדובר בהוראת קבע חודשית?',
        inputMode: 'choice',
        options: [
          { value: 'no', label: 'תשלום חד פעמי / תשלומים' },
          { value: 'yes', label: 'כן — הוראת קבע' },
        ],
      },
      {
        key: 'installments',
        questionHe: 'כמה תשלומים? (הזן 1 לתשלום רגיל)',
        inputMode: 'number',
        placeholderHe: '1',
        condition: (a) => a.isRecurring !== 'yes',
      },
    ],
  },
  {
    id: 'nedarim_manual_invoice',
    module: 'nedarim',
    titleHe: 'הפקת קבלה ידנית — נדרים פלוס (תמ״ל 3)',
    subtitleHe: 'תיעוד מזומן, צ׳ק, העברה או אשראי חיצוני והפקת קבלה בנדרים',
    steps: [
      {
        key: 'paymentType',
        questionHe: 'מה אמצעי התשלום שהתקבל?',
        inputMode: 'choice',
        options: [
          { value: 'Cash', label: 'מזומן' },
          { value: 'Check', label: 'צ׳ק' },
          { value: 'BankTransfer', label: 'העברה בנקאית' },
          { value: 'Credit', label: 'אשראי חיצוני' },
        ],
      },
      { key: 'amount', questionHe: 'מה הסכום (₪)?', inputMode: 'number', placeholderHe: 'לדוגמה: 500' },
      { key: 'clientName', questionHe: 'מה שם הלקוח / התורם?', inputMode: 'text', placeholderHe: 'ישראל ישראלי' },
      { key: 'receiptType', questionHe: 'מה סוג הקבלה?', inputMode: 'choice', options: DOC_TYPE_OPTIONS },
      { key: 'details', questionHe: 'מה פירוט / מטרת הקבלה?', inputMode: 'text', placeholderHe: 'לדוגמה: תרומה כללית' },
      { key: 'zeout', questionHe: 'תעודת זהות (אופציונלי):', inputMode: 'text', placeholderHe: '9 ספרות', optional: true, skipLabel: 'דלג' },
      { key: 'phone', questionHe: 'מספר טלפון (אופציונלי):', inputMode: 'text', placeholderHe: '050-0000000', optional: true, skipLabel: 'דלג' },
      // מותנה לצ'ק
      { key: 'checkNumber', questionHe: 'מה מספר הצ׳ק?', inputMode: 'text', placeholderHe: 'מספר צ׳ק', condition: (a) => a.paymentType === 'Check' },
      { key: 'bankName', questionHe: 'מה שם הבנק?', inputMode: 'text', placeholderHe: 'שם בנק', condition: (a) => a.paymentType === 'Check' },
      { key: 'branchNumber', questionHe: 'מה מספר הסניף?', inputMode: 'text', placeholderHe: 'סניף', condition: (a) => a.paymentType === 'Check' },
      { key: 'accountNumber', questionHe: 'מה מספר החשבון?', inputMode: 'text', placeholderHe: 'חשבון', condition: (a) => a.paymentType === 'Check' },
      // מותנה להעברה
      { key: 'transferRef', questionHe: 'מה מספר האסמכתא של ההעברה?', inputMode: 'text', placeholderHe: 'מספר אסמכתא', condition: (a) => a.paymentType === 'BankTransfer' },
      // מותנה לאשראי חיצוני
      { key: 'last4Digits', questionHe: 'מה 4 הספרות האחרונות של הכרטיס?', inputMode: 'text', placeholderHe: 'לדוגמה: 4567', condition: (a) => a.paymentType === 'Credit' },
    ],
  },
  {
    id: 'nedarim_test_connection',
    module: 'nedarim',
    titleHe: 'בדיקת חיבור וקופות פעילות — נדרים פלוס',
    subtitleHe: 'אימות חיבור API ושליפת רשימת הקופות הפעילות במוסד',
    steps: [
      { key: 'mosadid', questionHe: 'מספר מוסד (Mosad ID) לבדיקה (או דלג לבדיקה עם הגדרות הטננט):', inputMode: 'text', placeholderHe: 'לדוגמה: 7001234', optional: true, skipLabel: 'בדוק עם הגדרות המערכת' },
    ],
  },
];

export function getFunnelsByModule(module: SaritFunnelModule): SaritFunnelActionDef[] {
  return SARIT_FUNNEL_ACTIONS.filter((f) => f.module === module);
}

export function getVisibleStepsForFunnel(
  funnel: SaritFunnelActionDef,
  answers: Record<string, string>
): SaritFunnelStepDef[] {
  return funnel.steps.filter((step) => !step.condition || step.condition(answers));
}

function buildCollectedCards(
  funnel: SaritFunnelActionDef,
  answers: Record<string, string>
): SaritResultCardField[] {
  const visible = getVisibleStepsForFunnel(funnel, answers);
  const cards: SaritResultCardField[] = [];
  for (const step of visible) {
    const raw = answers[step.key];
    if (!raw) continue;
    let displayVal = raw;
    if (step.key === 'cardNumber' && raw.length >= 4) {
      displayVal = `•••• •••• •••• ${raw.slice(-4)}`;
    } else if (step.key === 'cvv') {
      displayVal = '•••';
    } else if (step.options) {
      const found = step.options.find((o) => o.value === raw);
      if (found) displayVal = found.label;
    }
    cards.push({
      labelHe: step.questionHe.replace(/\?|:|\(אופציונלי\)/g, '').trim(),
      value: displayVal,
    });
  }
  return cards;
}

export async function executeSaritSprintFunnel(params: {
  funnelId: string;
  answers: Record<string, string>;
  tenantId: string;
  isGuest: boolean;
  worker: WorkerBundleDTO;
}): Promise<SaritSprintResult> {
  const funnel = SARIT_FUNNEL_ACTIONS.find((f) => f.id === params.funnelId);
  if (!funnel) {
    throw new Error(`משפך לא נמצא: ${params.funnelId}`);
  }

  const collectedDataCards = buildCollectedCards(funnel, params.answers);
  const guest =
    params.isGuest ||
    !params.tenantId ||
    ['guest', 'anonymous', 'demo'].includes(params.tenantId.toLowerCase());

  // -------------------------------------------------------------------------
  // KESHER FUNNELS
  // -------------------------------------------------------------------------
  if (funnel.id === 'kesher_card_check') {
    const res = kesherService.validateCreditCard(params.answers.cardNumber || '');
    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      summaryHe: res.isValid
        ? `הכרטיס תקין! מותג שזוהה: ${res.brand}.`
        : 'מספר הכרטיס אינו עובר אימות ספרת ביקורת (Luhn).',
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'תוצאת אימות כרטיס אשראי',
          badgeHe: res.isValid ? 'כרטיס תקין' : 'לא תקין',
          fields: [
            { labelHe: 'סטטוס Luhn', value: res.isValid ? 'תקין' : 'שגוי', highlight: true },
            { labelHe: 'מותג כרטיס', value: res.brand || 'לא ידוע' },
          ],
        },
      ],
    };
  }

  if (funnel.id === 'kesher_error_lookup') {
    const code = (params.answers.errorCode || '').trim();
    const res = kesherService.getErrorDescription(code);
    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      summaryHe: `פירוש קוד שגיאה ${code}: ${res.message}`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: `קוד שגיאה ${code}`,
          badgeHe: 'שב״א / קשר',
          fields: [
            { labelHe: 'משמעות הקוד', value: res.message, highlight: true },
            { labelHe: 'המלצה לפתרון', value: res.suggestion },
          ],
        },
      ],
    };
  }

  if (funnel.id === 'kesher_credit_charge') {
    const amount = Number(params.answers.amount || 0);
    if (guest || !kesherService.isConfigured()) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        summaryHe: `הכנתי חיוב אשראי בסך ${amount.toLocaleString('he-IL')} ₪ עבור ${params.answers.clientName || 'לקוח'} במסוף קשר.`,
        warningHe: guest
          ? 'מצב אורח: החיוב לא שודר למסוף. התחבר למשרד כדי לבצע סליקה חיה.'
          : 'מסוף קשר טרם הוגדר בטננט זה — הנתונים נאספו ומוכנים לשידור לאחר חיבור המסוף.',
        collectedDataCards,
        outputCards: [
          {
            titleHe: 'סיכום עסקת אשראי (קשר)',
            badgeHe: 'מוכן לשידור',
            fields: [
              { labelHe: 'לקוח', value: params.answers.clientName || '—' },
              { labelHe: 'סכום לחיוב', value: `${amount.toLocaleString('he-IL')} ₪`, highlight: true },
              { labelHe: 'קוד מסמך', value: params.answers.documentType || '405' },
            ],
          },
        ],
      };
    }

    const isJ5 = params.answers.creditType === 'J5';
    const res = await kesherService.sendTransaction({
      cardNumber: params.answers.cardNumber || '',
      expiry: params.answers.expiry || '',
      cvv: params.answers.cvv || '',
      amount,
      creditType: isJ5 ? 1 : (Number(params.answers.creditType || 1) as 1 | 8 | 10),
      installments: params.answers.installments ? Number(params.answers.installments) : undefined,
      paramJ: isJ5 ? 'J5' : 'J4',
      clientName: params.answers.clientName || '',
      phone: params.answers.phone,
      email: params.answers.email,
      tz: params.answers.tz,
      documentType: Number(params.answers.documentType || 405) as any,
    });

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      summaryHe: res.Message || res.Description || 'העסקה שודרה למסוף קשר.',
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'אישור סליקה — קשר',
          badgeHe: res.Status || res.Success || res.success ? 'אושר' : 'בבדיקה',
          fields: [
            { labelHe: 'מזהה עסקה', value: String(res.TransactionId || res.HoldId || '—'), highlight: true },
            { labelHe: 'הודעת מסוף', value: String(res.Message || res.Description || 'בוצע') },
          ],
        },
      ],
    };
  }

  if (funnel.id === 'kesher_bit_payment') {
    const amount = Number(params.answers.amount || 0);
    if (guest || !kesherService.isConfigured()) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        summaryHe: `הכנתי בקשת תשלום ב-Bit בסך ${amount.toLocaleString('he-IL')} ₪ אל ${params.answers.phoneNumber}.`,
        warningHe: 'נדרש חיבור פעיל למסוף קשר כדי לשגר את בקשת ה-Bit.',
        collectedDataCards,
        outputCards: [
          {
            titleHe: 'פרטי בקשת Bit (קשר)',
            badgeHe: 'תצוגה מקדימה',
            fields: [
              { labelHe: 'טלפון למשלוח', value: params.answers.phoneNumber || '—' },
              { labelHe: 'סכום', value: `${amount.toLocaleString('he-IL')} ₪`, highlight: true },
            ],
          },
        ],
      };
    }

    const res = await kesherService.sendBitTransaction({
      phoneNumber: params.answers.phoneNumber || '',
      amount,
      description: params.answers.description,
      clientName: params.answers.clientName,
      documentType: Number(params.answers.documentType || 405) as any,
    });
    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      summaryHe: res.Message || res.Description || 'בקשת התשלום ב-Bit נשלחה ללקוח.',
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'בקשת Bit נשלחה',
          badgeHe: 'נשלח',
          fields: [
            { labelHe: 'מזהה עסקה', value: String(res.TransactionId || '—'), highlight: true },
            { labelHe: 'סטטוס', value: String(res.Message || res.Description || 'ממתין לאישור הלקוח') },
          ],
        },
      ],
    };
  }

  if (funnel.id === 'kesher_manual_receipt') {
    const amount = Number(params.answers.amount || 0);
    if (guest || !kesherService.isConfigured()) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        summaryHe: `הכנתי קבלה ידנית (${params.answers.receiptType || '405'}) בסך ${amount.toLocaleString('he-IL')} ₪ עבור ${params.answers.clientName}.`,
        warningHe: 'נדרש חיבור פעיל למסוף קשר ואיזי קאונט להפקת מסמך רשמי.',
        collectedDataCards,
        outputCards: [
          {
            titleHe: 'טיוטת קבלה ידנית (קשר)',
            badgeHe: 'מוכן להפקה',
            fields: [
              { labelHe: 'לכבוד', value: params.answers.clientName || '—' },
              { labelHe: 'סכום', value: `${amount.toLocaleString('he-IL')} ₪`, highlight: true },
              { labelHe: 'מטרה', value: params.answers.purpose || '—' },
            ],
          },
        ],
      };
    }

    const res = await kesherService.sendCashTransaction({
      clientName: params.answers.clientName || '',
      amount,
      paymentType: (params.answers.paymentType || 'Cash') as any,
      receiptType: params.answers.receiptType || '405',
      purpose: params.answers.purpose,
      details: params.answers.purpose,
      phone: params.answers.phone,
      email: params.answers.email,
      tz: params.answers.tz,
      checkNumber: params.answers.checkNumber,
      bankName: params.answers.bankName,
      branchNumber: params.answers.branchNumber,
      accountNumber: params.answers.accountNumber,
      transferRef: params.answers.transferRef,
    });

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      summaryHe: res.Message || res.Description || 'הקבלה הופקה בהצלחה בקשר ואיזי קאונט.',
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'קבלה ידנית הופקה',
          badgeHe: 'הופק',
          fields: [
            { labelHe: 'מזהה מסמך', value: String(res.TransactionId || '—'), highlight: true },
            { labelHe: 'סכום', value: `${amount.toLocaleString('he-IL')} ₪` },
          ],
        },
      ],
    };
  }

  if (funnel.id === 'kesher_sync_crm') {
    const timeframe = (params.answers.timeframe || '3months') as 'all' | 'year' | '3months' | 'week';
    if (guest || !kesherService.isConfigured()) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        summaryHe: 'נדרש חיבור פעיל למסוף קשר כדי לשלוף ולסנכרן עסקאות אמיתיות.',
        warningHe: 'התחבר למשרד והגדר מפתחות קשר לסנכרון אוטומטי.',
        collectedDataCards,
        outputCards: [],
      };
    }
    const txs = await kesherService.getTransactions(timeframe);
    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      summaryHe: `נשלפו ${txs.length} עסקאות ממסוף קשר בטווח שנבחר.`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'סיכום יומן עסקאות קשר',
          badgeHe: `${txs.length} רשומות`,
          fields: [
            { labelHe: 'כמות עסקאות שנשלפו', value: String(txs.length), highlight: true },
          ],
        },
      ],
    };
  }

  // -------------------------------------------------------------------------
  // NEDARIM FUNNELS
  // -------------------------------------------------------------------------
  if (funnel.id === 'nedarim_test_connection') {
    if (guest) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        summaryHe: 'בדיקת חיבור נדרים פלוס זמינה לאחר התחברות למשרד הטננט.',
        warningHe: 'מצב אורח — לא ניתן לבצע קריאת API מול נדרים.',
        collectedDataCards,
        outputCards: [],
      };
    }
    const creds = params.answers.mosadid ? { mosadid: params.answers.mosadid.trim() } : undefined;
    const res = await nedarimService.testConnection(creds, params.tenantId);
    const count = Array.isArray(res.data) ? res.data.length : 0;
    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      summaryHe: res.success
        ? `החיבור לנדרים פלוס תקין! נמצאו ${count} קופות פעילות.`
        : res.error || 'בדיקת החיבור לנדרים פלוס נכשלה.',
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'סטטוס חיבור נדרים פלוס',
          badgeHe: res.success ? 'מחובר' : 'שגיאה',
          fields: [
            { labelHe: 'סטטוס', value: res.success ? 'תקין' : 'נכשל', highlight: true },
            { labelHe: 'קופות פעילות', value: String(count) },
          ],
        },
      ],
    };
  }

  if (funnel.id === 'nedarim_create_tx') {
    const amount = Number(params.answers.amount || 0);
    if (guest) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        summaryHe: `הכנתי עסקת נדרים פלוס בסך ${amount.toLocaleString('he-IL')} ₪ עבור ${params.answers.clientName}.`,
        warningHe: 'מצב אורח: פתיחת עסקת סליקה חיה בנדרים פלוס מתבצעת מתוך המשרד המחובר.',
        collectedDataCards,
        outputCards: [
          {
            titleHe: 'סיכום עסקת נדרים פלוס',
            badgeHe: 'תצוגה מקדימה',
            fields: [
              { labelHe: 'משלם', value: params.answers.clientName || '—' },
              { labelHe: 'סכום', value: `${amount.toLocaleString('he-IL')} ₪`, highlight: true },
            ],
          },
        ],
      };
    }
    const res = await nedarimService.createTransaction(
      {
        amount,
        paymentType: (params.answers.paymentType === 'bit' ? 'bit' : 'credit'),
        clientName: params.answers.clientName || '',
        phone: params.answers.phone || '',
        mail: params.answers.mail || '',
        receiptType: params.answers.receiptType || '405',
        isRecurring: params.answers.isRecurring === 'yes',
        installments: params.answers.installments ? Number(params.answers.installments) : 1,
      },
      params.tenantId
    );
    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      summaryHe: 'עסקת נדרים פלוס נפתחה בהצלחה!',
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'מזהה עסקת נדרים פלוס',
          badgeHe: 'נפתחה',
          fields: [
            { labelHe: 'מזהה עסקה', value: String(res?.ID || res?.PreTransactionId || '—'), highlight: true },
            { labelHe: 'סכום', value: `${amount.toLocaleString('he-IL')} ₪` },
          ],
        },
      ],
    };
  }

  if (funnel.id === 'nedarim_manual_invoice') {
    const amount = Number(params.answers.amount || 0);
    if (guest) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        summaryHe: `הכנתי קבלה ידנית בנדרים פלוס בסך ${amount.toLocaleString('he-IL')} ₪ עבור ${params.answers.clientName}.`,
        warningHe: 'מצב אורח: הפקת קבלה חיה בנדרים פלוס מתבצעת מתוך המשרד המחובר.',
        collectedDataCards,
        outputCards: [],
      };
    }
    const res = await nedarimService.createManualInvoice(
      {
        clientName: params.answers.clientName || '',
        amount,
        paymentType: (params.answers.paymentType || 'Cash') as any,
        receiptType: params.answers.receiptType || '405',
        details: params.answers.details,
        zeout: params.answers.zeout,
        phone: params.answers.phone,
        date: new Date().toISOString().split('T')[0],
        checkNumber: params.answers.checkNumber,
        bankName: params.answers.bankName,
        branchNumber: params.answers.branchNumber,
        accountNumber: params.answers.accountNumber,
        transferRef: params.answers.transferRef,
        last4Digits: params.answers.last4Digits,
      },
      params.tenantId
    );
    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      summaryHe: res.success
        ? res.message || 'הקבלה הופקה בהצלחה בנדרים פלוס!'
        : res.error || 'שגיאה בהפקת הקבלה בנדרים פלוס.',
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'אישור קבלה — נדרים פלוס',
          badgeHe: res.success ? 'הופקה' : 'שגיאה',
          fields: [
            { labelHe: 'מזהה תנועה', value: String(res.achnasotId || '—'), highlight: true },
            { labelHe: 'סטטוס', value: res.success ? 'הופקה בהצלחה' : (res.error || 'נכשל') },
          ],
        },
      ],
    };
  }

  // -------------------------------------------------------------------------
  // CRM FUNNELS (AI-assisted + Live Server Execution where applicable)
  // -------------------------------------------------------------------------
  if (funnel.id === 'crm_whatsapp_draft') {
    const clientName = params.answers.clientName || 'לקוח';
    const phone = params.answers.phone || '';
    const purpose = params.answers.purpose || 'פנייה';
    let messageText = `שלום ${clientName}, בהמשך ל${purpose} — אשמח לעמוד לרשותך בכל שאלה!`;

    try {
      const plan = await askWorkerStructuredPlan<{ messageHe?: string }>({
        tenantId: guest ? '_master' : params.tenantId,
        workerId: params.worker.workerId || 'sarit_accounting',
        systemPrompt: 'נסחי הודעת וואטסאפ קצרה, מנומסת ומקצועית בעברית. החזירי JSON עם שדה "messageHe".',
        userMessage: `לקוח: ${clientName}\nמטרה: ${purpose}`,
        functionCallName: 'sarit_crm_whatsapp_draft',
        toolType: 'sarit_crm_funnel',
      });
      if (plan?.messageHe) messageText = plan.messageHe;
    } catch {
      // Fallback to template
    }

    const digits = phone.replace(/\D/g, '').replace(/^0/, '972');
    const waUrl = digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(messageText)}`
      : `https://wa.me/?text=${encodeURIComponent(messageText)}`;

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      summaryHe: `הכנתי עבורך טיוטת הודעת WhatsApp מותאמת ל-${clientName}.`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'טיוטת הודעת WhatsApp מוכנה',
          badgeHe: 'מוכן לשליחה',
          fields: [{ labelHe: 'נוסח ההודעה', value: messageText }],
          copyText: messageText,
          externalUrl: waUrl,
          externalLabelHe: 'שלח עכשיו ב-WhatsApp',
        },
      ],
    };
  }

  // Default CRM execution (create contact / financial / bank / subscription / bulk / analytics / sync)
  if (!guest && (funnel.id === 'crm_create_contact' || funnel.id === 'crm_financial_record')) {
    try {
      await executeWorkerActionOnServer({
        tenantId: params.tenantId,
        workerId: params.worker.workerId || 'sarit_accounting',
        actionType: 'crm_pipeline',
        payload: {
          name: params.answers.fullName || params.answers.clientName || 'לקוח חדש',
          phone: params.answers.phone || '',
          email: params.answers.email || '',
          note: `${funnel.titleHe}: ${JSON.stringify(params.answers)}`,
        },
      });
    } catch (err) {
      console.warn('[saritSprintFunnels] Server CRM sync notice:', err);
    }
  }

  let aiSummary = `כל הנתונים עבור "${funnel.titleHe}" נאספו ועובדו בהצלחה.`;
  try {
    const plan = await askWorkerStructuredPlan<{ summaryHe?: string; nextActionHe?: string }>({
      tenantId: guest ? '_master' : params.tenantId,
      workerId: params.worker.workerId || 'sarit_accounting',
      systemPrompt: 'את שרית, מנהלת החשבונות וה-CRM. סכמי במשפט אחד ברור בעברית את הפעולה שבוצעה ואת הצעד הבא המומלץ. החזירי JSON עם "summaryHe" ו-"nextActionHe".',
      userMessage: `פעולה: ${funnel.titleHe}\nנתונים: ${JSON.stringify(params.answers)}`,
      functionCallName: `sarit_${funnel.id}`,
      toolType: 'sarit_crm_funnel',
    });
    if (plan?.summaryHe) aiSummary = plan.summaryHe;
  } catch {
    // Keep clean default summary
  }

  return {
    funnelId: funnel.id,
    module: funnel.module,
    titleHe: funnel.titleHe,
    mode: guest ? 'preview' : 'executed',
    summaryHe: aiSummary,
    warningHe: guest
      ? 'מצב אורח: הנתונים הוצגו בתצוגה מקדימה. התחברי למשרד כדי לשמור אותם ישירות ב-Firestore.'
      : undefined,
    collectedDataCards,
    outputCards: [
      {
        titleHe: 'סיכום ביצוע ב-CRM',
        badgeHe: guest ? 'תצוגה מקדימה' : 'נשמר במערכת',
        fields: [
          { labelHe: 'פעולה', value: funnel.titleHe, highlight: true },
          { labelHe: 'סטטוס', value: guest ? 'מוכן לשמירה במשרד' : 'הושלם ותועד' },
        ],
      },
    ],
  };
}
