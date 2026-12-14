import type { FirebaseApp } from 'firebase/app';
import type { WorkerQuickActionDTO } from '../../../core/contracts';
import { kesherService } from '../../KosPay/services/kesherService';
import { nedarimService } from '../../KosNedarim/services/nedarimService';
import {
  bulkAddTagToContacts,
  bulkAssignGroupToContacts,
  createContact,
  fetchLiveCrmAnalytics,
  mergeDuplicateContactsInDb,
  updateContactField,
} from '../../KosCrm/services/crmAnalyticsService';
import type { Contact, CRMAnalyticsFilter } from '../../KosCrm/types';
import { askWorkerStructuredPlan } from '../api/kosWorkersApi';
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
  badgeLabelHe?: string;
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
    promptHint:
      'פילוח לקוחות מהשרת, פתיחת איש קשר, עדכון פרטי בנק/צ׳קים, רישום תשלום, הודעת וואטסאפ, תיוג מרוכז ומיזוג כפילויות.',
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
    promptHint:
      'חיוב אשראי, בקשת Bit, קבלה ידנית באיזי קאונט, בדיקת כרטיס, פירוש קוד שגיאה וסנכרון עסקאות קשר.',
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
    promptHint:
      'פתיחת עסקת סליקה באשראי/Bit, הפקת קבלה ידנית תמ״ל 3 ובדיקת קופות בנדרים פלוס.',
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
    id: 'crm_ai_analytics',
    module: 'crm',
    titleHe: 'פילוח לקוחות ודוח CRM (שליפת שרת)',
    subtitleHe: 'שליפה חיה ממאגר ה-CRM לפי קריטריון פילוח וסינון מדויק',
    steps: [
      {
        key: 'segmentBy',
        questionHe: 'לפי איזה קריטריון לפלח את הלקוחות?',
        subtitleHe: 'הפילוח מתבצע ישירות מול מאגר הלקוחות בשרת',
        inputMode: 'choice',
        options: [
          { value: 'city', label: 'פילוח לפי עיר / ישוב', subtitle: 'כמות לקוחות והכנסות בכל עיר' },
          { value: 'tags', label: 'פילוח לפי תגיות', subtitle: 'התפלגות לקוחות לפי תגיות CRM' },
          { value: 'community', label: 'פילוח לפי קהילה / קבוצה', subtitle: 'כמות חברים בכל קבוצה' },
          { value: 'top_spenders', label: 'לקוחות מובילים (לפי הכנסות)', subtitle: 'דירוג המשלמים/תורמים הגבוהים ביותר' },
          { value: 'hot_leads', label: 'לידים הממתינים לטיפול', subtitle: 'סינון רשומות בסטטוס ליד' },
        ],
      },
      {
        key: 'contactType',
        questionHe: 'איזה סוג רשומות לכלול בפילוח?',
        inputMode: 'choice',
        options: [
          { value: 'all', label: 'כל אנשי הקשר והלידים' },
          { value: 'contacts', label: 'לקוחות משלמים בלבד' },
          { value: 'leads', label: 'לידים בלבד' },
        ],
      },
      {
        key: 'filterValue',
        questionHe: 'האם לסנן לערך ספציפי? (למשל שם עיר, שם תגית או סכום מינימלי)',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: ירושלים / VIP / 500',
        optional: true,
        skipLabel: 'הצג את כל הפילוח ללא סינון',
      },
    ],
  },
  {
    id: 'crm_create_contact',
    module: 'crm',
    titleHe: 'פתיחת איש קשר / תורם חדש',
    subtitleHe: 'שמירת כרטיס לקוח חדש ישירות ב-Firestore',
    steps: [
      { key: 'fullName', questionHe: 'מה השם המלא של איש הקשר / התורם?', inputMode: 'text', placeholderHe: 'לדוגמה: ישראל ישראלי' },
      { key: 'phone', questionHe: 'מה מספר הטלפון הנייד?', inputMode: 'text', placeholderHe: 'לדוגמה: 050-1234567' },
      { key: 'email', questionHe: 'מה כתובת האימייל? (אופציונלי)', inputMode: 'text', placeholderHe: 'israel@example.com', optional: true, skipLabel: 'דלג' },
      { key: 'tz', questionHe: 'מה מספר ת.ז / ח.פ? (נדרש לקבלה סעיף 46)', inputMode: 'text', placeholderHe: '9 ספרות', optional: true, skipLabel: 'דלג' },
      { key: 'city', questionHe: 'מאיזו עיר / ישוב?', inputMode: 'text', placeholderHe: 'לדוגמה: ירושלים', optional: true, skipLabel: 'דלג' },
      { key: 'company', questionHe: 'שם חברה / ארגון? (אופציונלי)', inputMode: 'text', placeholderHe: 'לדוגמה: אלפא בע״מ', optional: true, skipLabel: 'דלג ושמור כרטיס' },
    ],
  },
  {
    id: 'crm_bank_check_details',
    module: 'crm',
    titleHe: 'שמירת פרטי בנק וצ׳קים בכרטיס לקוח',
    subtitleHe: 'איתור הלקוח ב-CRM ועדכון פרטי הבנק שלו ב-Firestore',
    steps: [
      { key: 'clientName', questionHe: 'מה שם הלקוח הקיים ב-CRM?', inputMode: 'text', placeholderHe: 'שם מלא של הלקוח' },
      { key: 'bankName', questionHe: 'מה שם או מספר הבנק?', inputMode: 'text', placeholderHe: 'לדוגמה: 12 הפועלים' },
      { key: 'branchNumber', questionHe: 'מה מספר הסניף?', inputMode: 'text', placeholderHe: 'לדוגמה: 760' },
      { key: 'accountNumber', questionHe: 'מה מספר החשבון?', inputMode: 'text', placeholderHe: 'לדוגמה: 123456' },
      { key: 'accountOwner', questionHe: 'מה שם בעל החשבון? (אופציונלי)', inputMode: 'text', placeholderHe: 'שם מלא', optional: true, skipLabel: 'דלג ושמור' },
    ],
  },
  {
    id: 'crm_financial_record',
    module: 'crm',
    titleHe: 'רישום תשלום פיננסי בכרטיס לקוח',
    subtitleHe: 'עדכון סכום מצטבר ומספר עסקאות בכרטיס הלקוח ב-Firestore',
    steps: [
      { key: 'clientName', questionHe: 'מה שם הלקוח המשלם ב-CRM?', inputMode: 'text', placeholderHe: 'שם מלא' },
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
    titleHe: 'ניסוח ושליחת הודעת WhatsApp ללקוח',
    subtitleHe: 'הכנת הודעה מותאמת אישית עם קישור שליחה מיידי ל-WhatsApp',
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
    id: 'crm_bulk_tag_group',
    module: 'crm',
    titleHe: 'תיוג / שיוך קבוצה מרוכז ב-CRM',
    subtitleHe: 'סינון לקוחות מהשרת והחלת תגית או קבוצה ב-Firestore',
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
      {
        key: 'filterBy',
        questionHe: 'על איזה לקוחות להחיל את הפעולה?',
        inputMode: 'choice',
        options: [
          { value: 'city', label: 'לקוחות מעיר מסוימת' },
          { value: 'leads', label: 'כל הלידים במאגר' },
          { value: 'contacts', label: 'כל הלקוחות המשלמים' },
          { value: 'all', label: 'כל אנשי הקשר במאגר' },
        ],
      },
      {
        key: 'filterCity',
        questionHe: 'מה שם העיר לסינון?',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: ירושלים',
        condition: (a) => a.filterBy === 'city',
      },
    ],
  },
  {
    id: 'crm_sync_sources',
    module: 'crm',
    titleHe: 'מיזוג כפילויות וטיוב מאגר CRM',
    subtitleHe: 'איתור ואיחוד רשומות כפולות ב-Firestore לפי טלפון/מייל',
    steps: [
      {
        key: 'confirmDedup',
        questionHe: 'האם להריץ סריקה ומיזוג כפילויות על מאגר ה-CRM?',
        inputMode: 'choice',
        options: [
          { value: 'run', label: 'כן — אתר ומזג רשומות כפולות עכשיו' },
        ],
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
      { key: 'checkNumber', questionHe: 'מה מספר הצ׳ק?', inputMode: 'text', placeholderHe: 'לדוגמה: 100234', condition: (a) => a.paymentType === 'Check' },
      { key: 'bankName', questionHe: 'מה מספר או שם הבנק על הצ׳ק?', inputMode: 'text', placeholderHe: 'לדוגמה: 12 (הפועלים)', condition: (a) => a.paymentType === 'Check' || a.paymentType === 'BankTransfer' },
      { key: 'branchNumber', questionHe: 'מה מספר הסניף?', inputMode: 'text', placeholderHe: 'לדוגמה: 760', condition: (a) => a.paymentType === 'Check' || a.paymentType === 'BankTransfer' },
      { key: 'accountNumber', questionHe: 'מה מספר החשבון?', inputMode: 'text', placeholderHe: 'לדוגמה: 123456', condition: (a) => a.paymentType === 'Check' || a.paymentType === 'BankTransfer' },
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
    titleHe: 'שליפת יומן עסקאות ממסוף קשר',
    subtitleHe: 'משיכת עסקאות ממסוף קשר לפי טווח זמן',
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
      { key: 'checkNumber', questionHe: 'מה מספר הצ׳ק?', inputMode: 'text', placeholderHe: 'מספר צ׳ק', condition: (a) => a.paymentType === 'Check' },
      { key: 'bankName', questionHe: 'מה שם הבנק?', inputMode: 'text', placeholderHe: 'שם בנק', condition: (a) => a.paymentType === 'Check' },
      { key: 'branchNumber', questionHe: 'מה מספר הסניף?', inputMode: 'text', placeholderHe: 'סניף', condition: (a) => a.paymentType === 'Check' },
      { key: 'accountNumber', questionHe: 'מה מספר החשבון?', inputMode: 'text', placeholderHe: 'חשבון', condition: (a) => a.paymentType === 'Check' },
      { key: 'transferRef', questionHe: 'מה מספר האסמכתא של ההעברה?', inputMode: 'text', placeholderHe: 'מספר אסמכתא', condition: (a) => a.paymentType === 'BankTransfer' },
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

function findContactByName(contacts: Contact[], queryName: string): Contact | undefined {
  const norm = queryName.trim().toLowerCase();
  if (!norm) return undefined;
  return contacts.find((c) => {
    const name = String(c.conta_name || c.fullName || '').trim().toLowerCase();
    const phone = String(c.conta_phone || c.phone || '').trim().toLowerCase();
    return name === norm || name.includes(norm) || (phone && phone.includes(norm));
  });
}

export async function executeSaritSprintFunnel(params: {
  funnelId: string;
  answers: Record<string, string>;
  tenantId: string;
  isGuest: boolean;
  worker: WorkerBundleDTO;
  firebaseApp?: FirebaseApp;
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
  // 1. CRM SERVER QUERIES & WRITES (Real Firestore, NO Gemini fallback!)
  // -------------------------------------------------------------------------
  if (funnel.id === 'crm_ai_analytics') {
    if (guest || !params.firebaseApp) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'דרוש חיבור לשרת',
        summaryHe: 'פילוח לקוחות מתבצע ישירות מול מאגר ה-CRM של הטננט בשרת. התחברי למשרד כדי לשלוף נתונים חיים.',
        warningHe: 'לא ניתן לשלוף נתוני לקוחות אמיתיים במצב אורח.',
        collectedDataCards,
        outputCards: [],
      };
    }

    const segmentBy = params.answers.segmentBy || 'city';
    const typeFilter = (params.answers.contactType || 'all') as CRMAnalyticsFilter['typeFilter'];
    const filterValue = (params.answers.filterValue || '').trim();

    const filter: CRMAnalyticsFilter = {
      typeFilter,
      ...(segmentBy === 'tags' && filterValue ? { tag: filterValue } : {}),
      ...(segmentBy === 'community' && filterValue ? { community: filterValue } : {}),
      ...(segmentBy !== 'tags' && segmentBy !== 'community' && filterValue
        ? { searchTerm: filterValue }
        : {}),
    };

    const data = await fetchLiveCrmAnalytics(params.firebaseApp, params.tenantId, filter);
    const list =
      segmentBy === 'city' && filterValue
        ? (data.contacts || []).filter((c) =>
            String(c.mh_crm_city || c.kosun_crm_city || '')
              .toLowerCase()
              .includes(filterValue.toLowerCase())
          )
        : data.contacts || [];
    const avgSpent =
      data.totalContacts > 0 ? Math.round(data.totalSpent / data.totalContacts) : 0;

    const breakdownFields: SaritResultCardField[] = [];
    if (segmentBy === 'city') {
      const counts = new Map<string, { count: number; rev: number }>();
      for (const c of list) {
        const key = String(c.mh_crm_city || 'ללא עיר').trim();
        const prev = counts.get(key) || { count: 0, rev: 0 };
        counts.set(key, { count: prev.count + 1, rev: prev.rev + Number(c.total_spent || 0) });
      }
      Array.from(counts.entries())
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 8)
        .forEach(([city, stat]) => {
          breakdownFields.push({
            labelHe: city,
            value: `${stat.count} לקוחות (${stat.rev.toLocaleString('he-IL')} ₪)`,
            highlight: stat.rev > 0,
          });
        });
    } else if (segmentBy === 'tags') {
      const counts = new Map<string, number>();
      for (const c of list) {
        const tags = Array.isArray(c.tags) && c.tags.length > 0 ? c.tags : ['ללא תגית'];
        for (const t of tags) counts.set(t, (counts.get(t) || 0) + 1);
      }
      Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .forEach(([tag, cnt]) => {
          breakdownFields.push({ labelHe: tag, value: `${cnt} רשומות` });
        });
    } else if (segmentBy === 'community') {
      const counts = new Map<string, number>();
      for (const c of list) {
        const comm = String(c.community || 'ללא קהילה').trim();
        counts.set(comm, (counts.get(comm) || 0) + 1);
      }
      Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .forEach(([comm, cnt]) => {
          breakdownFields.push({ labelHe: comm, value: `${cnt} חברים` });
        });
    } else if (segmentBy === 'top_spenders') {
      const minAmt = Number(filterValue.replace(/[^\d.]/g, '')) || 0;
      list
        .filter((c) => Number(c.total_spent || 0) >= minAmt)
        .sort((a, b) => Number(b.total_spent || 0) - Number(a.total_spent || 0))
        .slice(0, 8)
        .forEach((c) => {
          breakdownFields.push({
            labelHe: `${c.conta_name || 'ללא שם'} (${c.conta_phone || '—'})`,
            value: `${Number(c.total_spent || 0).toLocaleString('he-IL')} ₪`,
            highlight: true,
          });
        });
    } else {
      // hot_leads
      list
        .filter((c) => c.is_lead || c.contact_type === 'lead')
        .slice(0, 8)
        .forEach((c) => {
          breakdownFields.push({
            labelHe: c.conta_name || 'ליד ללא שם',
            value: `${c.conta_phone || 'ללא טלפון'} · ${c.mh_crm_city || '—'}`,
          });
        });
    }

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: 'שליפה חיה מהשרת (קריאה בלבד)',
      summaryHe: `נשלפו ${data.totalContacts} רשומות תואמות מהשרת (סה״כ הכנסות בפלח: ${data.totalSpent.toLocaleString('he-IL')} ₪).`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'מדדי הפילוח מהשרת',
          badgeHe: `${data.totalContacts} תוצאות`,
          fields: [
            { labelHe: 'סה״כ רשומות בפלח', value: String(data.totalContacts), highlight: true },
            { labelHe: 'סה״כ הכנסות בפלח', value: `${data.totalSpent.toLocaleString('he-IL')} ₪`, highlight: true },
            { labelHe: 'לידים בפלח', value: String(data.totalLeads) },
            { labelHe: 'ממוצע ללקוח', value: `${avgSpent.toLocaleString('he-IL')} ₪` },
          ],
        },
        {
          titleHe: 'פירוט תוצאות הפילוח',
          badgeHe: `${breakdownFields.length} שורות`,
          fields:
            breakdownFields.length > 0
              ? breakdownFields
              : [{ labelHe: 'תוצאה', value: 'לא נמצאו רשומות התואמות לסינון שנבחר' }],
        },
      ],
    };
  }

  if (funnel.id === 'crm_create_contact') {
    const fullName = (params.answers.fullName || '').trim();
    const phone = (params.answers.phone || '').trim();
    if (guest || !params.firebaseApp) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'תצוגה מקדימה (לא נשמר)',
        summaryHe: `כרטיס הלקוח "${fullName}" מוכן לשמירה, אך במצב אורח לא מתבצעת כתיבה ל-Firestore.`,
        warningHe: 'התחברי למשרד כדי לשמור את איש הקשר במאגר החי.',
        collectedDataCards,
        outputCards: [],
      };
    }

    const created = await createContact(
      params.firebaseApp,
      {
        conta_name: fullName,
        conta_phone: phone,
        email: params.answers.email || '',
        tg1: params.answers.tz || '',
        mh_crm_city: params.answers.city || '',
        company_name: params.answers.company || '',
        lead_source: 'שרית — משרד דיגיטלי',
      },
      params.tenantId
    );

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: 'נשמר ב-Firestore',
      summaryHe: `איש הקשר "${created.conta_name}" נשמר בהצלחה במאגר ה-CRM.`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'רשומה שנשמרה ב-CRM',
          badgeHe: `ID: ${created.id || '—'}`,
          fields: [
            { labelHe: 'מזהה מסמך', value: created.id || '—', highlight: true },
            { labelHe: 'שם מלא', value: created.conta_name || fullName },
            { labelHe: 'טלפון', value: created.conta_phone || phone },
            ...(created.email ? [{ labelHe: 'אימייל', value: created.email }] : []),
            ...(created.mh_crm_city ? [{ labelHe: 'עיר', value: created.mh_crm_city }] : []),
          ],
        },
      ],
    };
  }

  if (funnel.id === 'crm_bank_check_details') {
    const clientName = (params.answers.clientName || '').trim();
    if (guest || !params.firebaseApp) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'תצוגה מקדימה (לא נשמר)',
        summaryHe: `נדרש חיבור למשרד כדי לעדכן פרטי בנק עבור "${clientName}" ב-Firestore.`,
        collectedDataCards,
        outputCards: [],
      };
    }

    const data = await fetchLiveCrmAnalytics(params.firebaseApp, params.tenantId);
    const contact = findContactByName(data.contacts, clientName);
    if (!contact || !contact.id) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'לקוח לא נמצא',
        summaryHe: `לא נמצא לקוח בשם "${clientName}" במאגר ה-CRM של הטננט, ולכן לא נשמרו נתונים.`,
        warningHe: 'בדקי את איות השם או צרי תחילה את איש הקשר.',
        collectedDataCards,
        outputCards: [],
      };
    }

    await updateContactField(params.firebaseApp, contact.id, 'bank_name', params.answers.bankName || '');
    await updateContactField(params.firebaseApp, contact.id, 'bank_branch', params.answers.branchNumber || '');
    await updateContactField(params.firebaseApp, contact.id, 'bank_account', params.answers.accountNumber || '');
    if (params.answers.accountOwner) {
      await updateContactField(params.firebaseApp, contact.id, 'bank_account_owner', params.answers.accountOwner);
    }

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: 'עודכן ב-Firestore',
      summaryHe: `פרטי הבנק נשמרו בכרטיס של "${contact.conta_name}".`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'שדות שנשמרו בכרטיס הלקוח',
          badgeHe: `ID: ${contact.id}`,
          fields: [
            { labelHe: 'לקוח שעודכן', value: contact.conta_name || clientName, highlight: true },
            { labelHe: 'בנק (bank_name)', value: params.answers.bankName || '—' },
            { labelHe: 'סניף (bank_branch)', value: params.answers.branchNumber || '—' },
            { labelHe: 'חשבון (bank_account)', value: params.answers.accountNumber || '—' },
          ],
        },
      ],
    };
  }

  if (funnel.id === 'crm_financial_record') {
    const clientName = (params.answers.clientName || '').trim();
    const amount = Number(params.answers.amount || 0);
    if (guest || !params.firebaseApp) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'תצוגה מקדימה (לא נשמר)',
        summaryHe: `נדרש חיבור למשרד כדי לתעד תשלום בסך ${amount.toLocaleString('he-IL')} ₪ עבור "${clientName}".`,
        collectedDataCards,
        outputCards: [],
      };
    }

    const data = await fetchLiveCrmAnalytics(params.firebaseApp, params.tenantId);
    const contact = findContactByName(data.contacts, clientName);
    if (!contact || !contact.id) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'לקוח לא נמצא',
        summaryHe: `לא נמצא לקוח בשם "${clientName}" במאגר ה-CRM — התשלום לא נשמר.`,
        collectedDataCards,
        outputCards: [],
      };
    }

    const nextSpent = Number(contact.total_spent || 0) + amount;
    const nextOrders = Number(contact.order_count || 0) + 1;
    await updateContactField(params.firebaseApp, contact.id, 'total_spent', nextSpent);
    await updateContactField(params.firebaseApp, contact.id, 'order_count', nextOrders);
    await updateContactField(params.firebaseApp, contact.id, 'last_payment_method', params.answers.paymentMethod || '');

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: 'נשמר ב-Firestore',
      summaryHe: `תשלום בסך ${amount.toLocaleString('he-IL')} ₪ תועד בכרטיס של "${contact.conta_name}".`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'שדות שעודכנו בכרטיס הלקוח',
          badgeHe: `ID: ${contact.id}`,
          fields: [
            { labelHe: 'לקוח', value: contact.conta_name || clientName },
            { labelHe: 'סה״כ מצטבר חדש (total_spent)', value: `${nextSpent.toLocaleString('he-IL')} ₪`, highlight: true },
            { labelHe: 'מספר עסקאות (order_count)', value: String(nextOrders) },
            { labelHe: 'אמצעי תשלום (last_payment_method)', value: params.answers.paymentMethod || '—' },
          ],
        },
      ],
    };
  }

  if (funnel.id === 'crm_bulk_tag_group') {
    const labelName = (params.answers.labelName || '').trim();
    const actionKind = params.answers.actionKind || 'tag';
    const filterBy = params.answers.filterBy || 'all';
    const filterCity = (params.answers.filterCity || '').trim();

    if (guest || !params.firebaseApp) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'תצוגה מקדימה (לא נשמר)',
        summaryHe: 'פעולות תיוג מרוכז דורשות חיבור פעיל למשרד ה-CRM.',
        collectedDataCards,
        outputCards: [],
      };
    }

    const filter: CRMAnalyticsFilter = {
      typeFilter: filterBy === 'leads' ? 'leads' : filterBy === 'contacts' ? 'contacts' : 'all',
      ...(filterBy === 'city' && filterCity ? { searchTerm: filterCity } : {}),
    };
    const data = await fetchLiveCrmAnalytics(params.firebaseApp, params.tenantId, filter);
    const matchedContacts =
      filterBy === 'city' && filterCity
        ? data.contacts.filter((c) =>
            String(c.mh_crm_city || c.kosun_crm_city || '')
              .toLowerCase()
              .includes(filterCity.toLowerCase())
          )
        : data.contacts;
    const ids = matchedContacts.map((c) => c.id).filter((id): id is string => Boolean(id));

    if (ids.length === 0) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'executed',
        badgeLabelHe: '0 רשומות תואמות',
        summaryHe: 'לא נמצאו אנשי קשר התואמים לקריטריון הסינון — לא בוצע שינוי.',
        collectedDataCards,
        outputCards: [],
      };
    }

    if (actionKind === 'group') {
      await bulkAssignGroupToContacts(params.firebaseApp, ids, labelName);
    } else {
      await bulkAddTagToContacts(params.firebaseApp, ids, labelName);
    }

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: `עודכנו ${ids.length} רשומות`,
      summaryHe: `התגית/קבוצה "${labelName}" הוחלה בהצלחה על ${ids.length} אנשי קשר ב-Firestore.`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'סיכום עדכון מרוכז ב-CRM',
          badgeHe: 'נשמר ב-Firestore',
          fields: [
            { labelHe: 'תגית / קבוצה שהוחלה', value: labelName, highlight: true },
            { labelHe: 'כמות רשומות שעודכנו', value: String(ids.length), highlight: true },
          ],
        },
      ],
    };
  }

  if (funnel.id === 'crm_sync_sources') {
    if (guest || !params.firebaseApp) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'תצוגה מקדימה',
        summaryHe: 'מיזוג כפילויות דורש חיבור פעיל למאגר הטננט.',
        collectedDataCards,
        outputCards: [],
      };
    }
    const res = await mergeDuplicateContactsInDb(params.firebaseApp);
    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: 'בוצע ב-Firestore',
      summaryHe: `מיזוג הכפילויות הסתיים: אוחדו ${res.mergedCount} רשומות והוסרו ${res.removedCount} כפילויות.`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'תוצאת מיזוג כפילויות',
          badgeHe: 'הושלם',
          fields: [
            { labelHe: 'רשומות שאוחדו', value: String(res.mergedCount), highlight: true },
            { labelHe: 'כפילויות שהוסרו', value: String(res.removedCount) },
          ],
        },
      ],
    };
  }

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
      badgeLabelHe: 'מוכן לשליחה (לא נשמר)',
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

  // -------------------------------------------------------------------------
  // 2. KESHER FUNNELS
  // -------------------------------------------------------------------------
  if (funnel.id === 'kesher_card_check') {
    const res = kesherService.validateCreditCard(params.answers.cardNumber || '');
    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: res.isValid ? 'כרטיס תקין' : 'כרטיס שגוי',
      summaryHe: res.isValid
        ? `הכרטיס תקין! מותג שזוהה: ${res.brand}.`
        : 'מספר הכרטיס אינו עובר אימות ספרת ביקורת (Luhn).',
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'תוצאת אימות כרטיס אשראי',
          badgeHe: res.isValid ? 'תקין' : 'לא תקין',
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
      badgeLabelHe: 'מילון שגיאות שב״א',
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
        badgeLabelHe: 'תצוגה מקדימה (לא שודר)',
        summaryHe: `הכנתי חיוב אשראי בסך ${amount.toLocaleString('he-IL')} ₪ עבור ${params.answers.clientName || 'לקוח'} במסוף קשר.`,
        warningHe: guest
          ? 'מצב אורח: החיוב לא שודר למסוף. התחברי למשרד כדי לבצע סליקה חיה.'
          : 'מסוף קשר טרם הוגדר בטננט זה — הנתונים נאספו ומוכנים לשידור לאחר חיבור המסוף.',
        collectedDataCards,
        outputCards: [],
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
      badgeLabelHe: 'שודר למסוף קשר',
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
        badgeLabelHe: 'תצוגה מקדימה (לא שודר)',
        summaryHe: `הכנתי בקשת תשלום ב-Bit בסך ${amount.toLocaleString('he-IL')} ₪ אל ${params.answers.phoneNumber}.`,
        warningHe: 'נדרש חיבור פעיל למסוף קשר כדי לשגר את בקשת ה-Bit.',
        collectedDataCards,
        outputCards: [],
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
      badgeLabelHe: 'נשלח ל-Bit',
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
        badgeLabelHe: 'תצוגה מקדימה (לא הופק)',
        summaryHe: `הכנתי קבלה ידנית (${params.answers.receiptType || '405'}) בסך ${amount.toLocaleString('he-IL')} ₪ עבור ${params.answers.clientName}.`,
        warningHe: 'נדרש חיבור פעיל למסוף קשר ואיזי קאונט להפקת מסמך רשמי.',
        collectedDataCards,
        outputCards: [],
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
      badgeLabelHe: 'הופקה קבלה באיזי קאונט',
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
        badgeLabelHe: 'דרוש חיבור לקשר',
        summaryHe: 'נדרש חיבור פעיל למסוף קשר כדי לשלוף עסקאות אמיתיות.',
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
      badgeLabelHe: `נשלפו ${txs.length} עסקאות`,
      summaryHe: `נשלפו ${txs.length} עסקאות ממסוף קשר בטווח שנבחר.`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'סיכום יומן עסקאות קשר',
          badgeHe: `${txs.length} רשומות`,
          fields: [{ labelHe: 'כמות עסקאות שנשלפו', value: String(txs.length), highlight: true }],
        },
      ],
    };
  }

  // -------------------------------------------------------------------------
  // 3. NEDARIM FUNNELS
  // -------------------------------------------------------------------------
  if (funnel.id === 'nedarim_test_connection') {
    if (guest) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'דרוש חיבור למשרד',
        summaryHe: 'בדיקת חיבור נדרים פלוס זמינה לאחר התחברות למשרד הטננט.',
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
      badgeLabelHe: res.success ? 'חיבור תקין' : 'שגיאת חיבור',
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
        badgeLabelHe: 'תצוגה מקדימה (לא שודר)',
        summaryHe: `הכנתי עסקת נדרים פלוס בסך ${amount.toLocaleString('he-IL')} ₪ עבור ${params.answers.clientName}.`,
        warningHe: 'מצב אורח: פתיחת עסקת סליקה חיה בנדרים פלוס מתבצעת מתוך המשרד המחובר.',
        collectedDataCards,
        outputCards: [],
      };
    }
    const res = await nedarimService.createTransaction(
      {
        amount,
        paymentType: params.answers.paymentType === 'bit' ? 'bit' : 'credit',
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
      badgeLabelHe: 'נפתחה עסקה בנדרים',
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

  // nedarim_manual_invoice
  const amount = Number(params.answers.amount || 0);
  if (guest) {
    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'preview',
      badgeLabelHe: 'תצוגה מקדימה (לא הופק)',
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
    badgeLabelHe: res.success ? 'הופקה קבלה בנדרים' : 'שגיאה',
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
          { labelHe: 'סטטוס', value: res.success ? 'הופקה בהצלחה' : res.error || 'נכשל' },
        ],
      },
    ],
  };
}
