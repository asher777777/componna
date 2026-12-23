import type { FirebaseApp } from 'firebase/app';
import { addDoc, collection, doc, getDocs, getFirestore, limit, query, setDoc } from 'firebase/firestore';
import { SYSTEM_COLLECTIONS, type WorkerQuickActionDTO } from '../../../core/contracts';
import type { ActivePaymentProvider } from '../../../core/connection/paymentProviderResolver';
import type { SaritTenantAssets } from './saritTenantAssetsService';
import { kesherService } from '../../KosPay/services/kesherService';
import { receiptGlossaryService } from '../../KosPay/services/receiptGlossaryService';
import { nedarimService } from '../../KosNedarim/services/nedarimService';
import {
  bulkAddTagToContacts,
  createContact,
  fetchLiveCrmAnalytics,
  mergeDuplicateContactsInDb,
  sanitizeContactNamesInDb,
  updateContactField,
} from '../../KosCrm/services/crmAnalyticsService';
import { createCrmSubscriptionsContract } from '../../KosCrm/services/crmSubscriptionsContractService';
import {
  addCommunityInteractionRecord,
  bulkAssignGroupToContacts as assignKosTogetherGroupToContacts,
  moveContactsBetweenGroups,
} from '../../KosTogether/services/firestoreService';
import {
  checkWhatsAppConnectionStatus,
  sendWhatsAppMessageDetailed,
  type GreenApiConfig,
} from '../../KosTogether/services/whatsappService';
import { getModuleGreenApiCredentials } from '../../../core/connection/tenantApiKeys';
import type { Contact, CRMAnalyticsFilter } from '../../KosCrm/types';
import { askWorkerStructuredPlan, executeWorkerActionOnServer } from '../api/kosWorkersApi';
import { EmailDispatchService } from '../../KosMail/services/emailDispatchService';
import type { WorkerBundleDTO } from '../types/kosWorkers.types';

export type SaritFunnelModule = 'crm' | 'kesher' | 'nedarim';

export interface SaritFunnelStepDef {
  key: string;
  questionHe: string;
  subtitleHe?: string;
  inputMode: 'choice' | 'text' | 'number' | 'check_upload';
  placeholderHe?: string;
  optional?: boolean;
  skipLabel?: string;
  options?: Array<{ value: string; label: string; subtitle?: string }>;
  optionsResolver?: (
    answers: Record<string, string>,
    assets?: SaritTenantAssets
  ) => Array<{ value: string; label: string; subtitle?: string }> | undefined;
  condition?: (answers: Record<string, string>, assets?: SaritTenantAssets) => boolean;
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

export interface SaritContactRow {
  id?: string;
  name: string;
  phone?: string;
  email?: string;
  detailHe?: string;
  badgeHe?: string;
}

export interface SaritSuggestedAction {
  labelHe: string;
  subtitleHe?: string;
  kind: 'copy' | 'whatsapp' | 'link' | 'new_action';
  copyText?: string;
  url?: string;
}

export interface SaritSprintResult {
  funnelId: string;
  module: SaritFunnelModule;
  titleHe: string;
  mode: 'executed' | 'preview';
  badgeLabelHe?: string;
  summaryHe: string;
  warningHe?: string;
  contactsList?: SaritContactRow[];
  suggestedActions?: SaritSuggestedAction[];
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

export function enrichSaritQuickActions(
  worker: WorkerBundleDTO,
  activePaymentProvider?: ActivePaymentProvider
): WorkerQuickActionDTO[] {
  const existing = Array.isArray(worker.quickServerActions) ? worker.quickServerActions : [];
  if (worker.workerId !== 'sarit_accounting') return existing;

  const isAllowedByProvider = (toolType?: string) => {
    if (!activePaymentProvider) return true;
    if (toolType === 'sarit_kesher_funnel') return activePaymentProvider === 'kesher';
    if (toolType === 'sarit_nedarim_funnel') return activePaymentProvider === 'nedarim';
    return true;
  };

  const filteredExisting = existing.filter((a) => isAllowedByProvider(a.toolType));
  const existingTypes = new Set(filteredExisting.map((a) => a.toolType));
  const additions = SARIT_EXTRA_QUICK_ACTIONS.filter(
    (a) => isAllowedByProvider(a.toolType) && !existingTypes.has(a.toolType)
  );
  return [...additions, ...filteredExisting];
}

const DOC_TYPE_OPTIONS = [
  { value: '405', label: '405 — קבלה על תרומה (סעיף 46)' },
  { value: '400', label: '400 — קבלה כללית' },
  { value: '320', label: '320 — חשבונית מס קבלה' },
  { value: '305', label: '305 — חשבונית מס' },
];

function makeClientSelectStep(questionHe: string): SaritFunnelStepDef {
  return {
    key: 'clientSelect',
    questionHe,
    subtitleHe: 'בחר לקוח קיים מה-CRM למילוי אוטומטי של הפרטים, או הוסף ידנית:',
    inputMode: 'choice',
    condition: (_a, assets) => Boolean(assets?.contacts?.length),
    optionsResolver: (_a, assets) => {
      if (!assets?.contacts?.length) return undefined;
      return [
        ...assets.contacts.slice(0, 12).map((c) => ({
          value: c.id,
          label: c.name,
          subtitle: [c.phone, c.city, c.totalSpent > 0 ? `${c.totalSpent.toLocaleString('he-IL')} ₪` : '']
            .filter(Boolean)
            .join(' · '),
        })),
        {
          value: '__manual__',
          label: '+ לקוח חדש / הקלדה ידנית',
          subtitle: 'הזנת שם ופרטים ידנית',
        },
      ];
    },
  };
}

function makeManualClientNameStep(questionHe: string): SaritFunnelStepDef {
  return {
    key: 'clientName',
    questionHe,
    inputMode: 'text',
    placeholderHe: 'ישראל ישראלי',
    condition: (a, assets) => !assets?.contacts?.length || a.clientSelect === '__manual__',
  };
}

function makeManualPhoneStep(questionHe: string, optional = false): SaritFunnelStepDef {
  return {
    key: 'phone',
    questionHe,
    inputMode: 'text',
    placeholderHe: '050-0000000',
    optional,
    skipLabel: 'דלג',
    condition: (a, assets) =>
      (!assets?.contacts?.length || a.clientSelect === '__manual__') && !a.phone,
  };
}

function makeManualEmailStep(questionHe: string, optional = true): SaritFunnelStepDef {
  return {
    key: 'email',
    questionHe,
    inputMode: 'text',
    placeholderHe: 'israel@example.com',
    optional,
    skipLabel: 'דלג',
    condition: (a, assets) =>
      (!assets?.contacts?.length || a.clientSelect === '__manual__') && !a.email,
  };
}

function makeManualTzStep(): SaritFunnelStepDef {
  return {
    key: 'tz',
    questionHe: 'מספר ת.ז / ח.פ (רשות / סעיף 46):',
    inputMode: 'text',
    placeholderHe: '9 ספרות',
    optional: true,
    skipLabel: 'דלג',
    condition: (a, assets) =>
      (!assets?.contacts?.length || a.clientSelect === '__manual__') && !a.tz,
  };
}

function makeGlossarySelectStep(questionHe: string): SaritFunnelStepDef {
  return {
    key: 'purposeSelect',
    questionHe,
    subtitleHe: 'בחר פריט מהגלוסרי למילוי אוטומטי של המטרה והסכום:',
    inputMode: 'choice',
    condition: (_a, assets) => Boolean(assets?.glossaryItems?.length),
    optionsResolver: (_a, assets) => {
      if (!assets?.glossaryItems?.length) return undefined;
      return [
        ...assets.glossaryItems.slice(0, 10).map((g) => ({
          value: g.id,
          label: g.name,
          subtitle: `${g.defaultPrice.toLocaleString('he-IL')} ₪${g.category ? ` · ${g.category}` : ''}`,
        })),
        {
          value: '__manual__',
          label: '+ מטרה אחרת (הקלדה ידנית)',
          subtitle: 'הזנת תיאור וסכום חופשי',
        },
      ];
    },
  };
}

function makeSavedBankShortcutStep(): SaritFunnelStepDef {
  return {
    key: 'useSavedBank',
    questionHe: 'נמצאו פרטי בנק שמורים בכרטיס הלקוח — להשתמש בהם?',
    inputMode: 'choice',
    condition: (a) =>
      (a.paymentType === 'Check' || a.paymentType === 'BankTransfer') &&
      Boolean(a.savedBankName && a.savedAccountNumber),
    optionsResolver: (a) => [
      {
        value: 'yes',
        label: `כן — ${a.savedBankName} (סניף ${a.savedBranchNumber || '—'})`,
        subtitle: `חשבון ${a.savedAccountNumber}`,
      },
      {
        value: 'no',
        label: 'הזן פרטי בנק חדשים',
      },
    ],
  };
}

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
        questionHe: 'האם לסנן לערך ספציפי?',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: ירושלים / VIP / 500',
        optional: true,
        skipLabel: 'הצג את כל הפילוח ללא סינון',
        optionsResolver: (a, assets) => {
          if (!assets) return undefined;
          if (a.segmentBy === 'city' && assets.cities.length > 0) {
            return [
              ...assets.cities.slice(0, 10).map((c) => ({
                value: c.name,
                label: c.name,
                subtitle: `${c.count} רשומות`,
              })),
              { value: '', label: 'הצג את כל הערים' },
            ];
          }
          if (a.segmentBy === 'tags' && assets.tags.length > 0) {
            return [
              ...assets.tags.slice(0, 10).map((t) => ({
                value: t.name,
                label: t.name,
                subtitle: `${t.count} רשומות`,
              })),
              { value: '', label: 'הצג את כל התגיות' },
            ];
          }
          if (a.segmentBy === 'community' && assets.communities.length > 0) {
            return [
              ...assets.communities.slice(0, 10).map((g) => ({
                value: g.name,
                label: g.name,
                subtitle: `${g.count} חברים`,
              })),
              { value: '', label: 'הצג את כל הקהילות' },
            ];
          }
          return undefined;
        },
      },
    ],
  },
  {
    id: 'crm_create_contact',
    module: 'crm',
    titleHe: 'פתיחת איש קשר / תורם חדש',
    subtitleHe: 'שמירת כרטיס לקוח חדש ישירות במערכת הלקוחות',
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
    subtitleHe: 'איתור הלקוח ועדכון פרטי הבנק שלו בתיק הלקוח',
    steps: [
      makeClientSelectStep('בחר את הלקוח הקיים ב-CRM:'),
      makeManualClientNameStep('מה שם הלקוח הקיים ב-CRM?'),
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
    subtitleHe: 'עדכון סכום מצטבר ומספר עסקאות בכרטיס הלקוח',
    steps: [
      makeClientSelectStep('בחר את הלקוח המשלם ב-CRM:'),
      makeManualClientNameStep('מה שם הלקוח המשלם ב-CRM?'),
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
      {
        key: 'moveToGroup',
        questionHe: 'להעביר / לשייך את הלקוח לקבוצה או קהילה לאחר התשלום? (אופציונלי)',
        inputMode: 'text',
        placeholderHe: 'בחר קהילה או הקלד שם קבוצה',
        optional: true,
        skipLabel: 'דלג ללא שיוך לקהילה',
        optionsResolver: (_a, assets) => {
          if (!assets?.communities?.length) return undefined;
          return assets.communities.slice(0, 12).map((c) => ({
            value: c.name,
            label: c.name,
            subtitle: `${c.count} חברים`,
          }));
        },
      },
    ],
  },
  {
    id: 'crm_whatsapp_draft',
    module: 'crm',
    titleHe: 'ניסוח ושליחת הודעת WhatsApp ללקוח',
    subtitleHe: 'הכנת הודעה מותאמת אישית עם קישור שליחה מיידי ל-WhatsApp',
    steps: [
      makeClientSelectStep('למי מיועדת ההודעה?'),
      makeManualClientNameStep('למי מיועדת ההודעה?'),
      makeManualPhoneStep('מה מספר הנייד לשליחה?', false),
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
    id: 'crm_send_receipt_or_doc',
    module: 'crm',
    titleHe: 'שליחת קבלה / מסמך ללקוח מה-CRM',
    subtitleHe: 'בחירת איש קשר וקבלה או מסמך קיים (מקשר/המשרד/KosCloud) ושליחה ישירה בוואטסאפ',
    steps: [
      makeClientSelectStep('לאיזה לקוח מה-CRM לשלוח קבלה או מסמך?'),
      makeManualClientNameStep('מה שם הלקוח?'),
      makeManualPhoneStep('מה מספר הנייד לשליחת הקבלה / המסמך?', false),
      {
        key: 'docSelect',
        questionHe: 'איזו קבלה או מסמך לשלוח ללקוח?',
        subtitleHe: 'נשלפים קבלות מקשר, מסמכים חשבונאיים, דרישות תשלום ו-PDF מ-KosCloud:',
        inputMode: 'choice',
        condition: (_a, assets) => Boolean(assets?.documents?.length),
        optionsResolver: (_a, assets) => {
          if (!assets?.documents?.length) return undefined;
          return [
            ...assets.documents.slice(0, 12).map((d) => ({
              value: d.id,
              label: d.title,
              subtitle: d.subtitle,
            })),
            {
              value: '__manual_doc__',
              label: '+ הזנת תיאור / קישור מסמך ידנית',
              subtitle: 'כתיבת פרטי קבלה או קישור חופשי',
            },
          ];
        },
      },
      {
        key: 'manualDocText',
        questionHe: 'מה פרטי הקבלה / המסמך או הקישור לשליחה?',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: קבלה #200 בסך 150 ש״ח עבור תרומה',
        condition: (a, assets) => !assets?.documents?.length || a.docSelect === '__manual_doc__',
      },
      {
        key: 'sendMode',
        questionHe: 'איך לשלוח את המסמך ללקוח?',
        inputMode: 'choice',
        options: [
          { value: 'auto', label: 'שליחה אוטומטית בוואטסאפ (Green API)' },
          { value: 'link', label: 'יצירת קישור שליחה מהיר ב-WhatsApp' },
        ],
      },
    ],
  },
  {
    id: 'sarit_send_email',
    module: 'crm',
    titleHe: 'שליחת מייל ללקוח — KosMail',
    subtitleHe: 'שליחת הודעת אימייל מקצועית ללקוח מתוך מודול המיילים ושמירת כתובת המייל ב-CRM',
    steps: [
      makeClientSelectStep('למי לשלוח את המייל?'),
      makeManualClientNameStep('מה שם הנמען?'),
      makeManualEmailStep('מה כתובת האימייל של הלקוח?', false),
      { key: 'emailSubject', questionHe: 'מה נושא המייל?', inputMode: 'text', placeholderHe: 'לדוגמה: עדכון חשוב / סיכום פגישה' },
      { key: 'emailBody', questionHe: 'מה תוכן ההודעה?', inputMode: 'text', placeholderHe: 'שלום, מצורף העדכון...' },
    ],
  },
  {
    id: 'crm_whatsapp_auto_send',
    module: 'crm',
    titleHe: 'שליחת הודעת WhatsApp אוטומטית (Green API)',
    subtitleHe: 'שליחה ישירה מהשרת דרך Green API או יצירת קישור wa.me מיידי',
    steps: [
      makeClientSelectStep('למי לשלוח את הודעת ה-WhatsApp?'),
      makeManualClientNameStep('מה שם הנמען?'),
      makeManualPhoneStep('מה מספר הנייד לשליחה?', false),
      {
        key: 'messageMode',
        questionHe: 'איך תרצי לנסח את ההודעה?',
        inputMode: 'choice',
        options: [
          { value: 'custom', label: 'הקלדת הודעה חופשית' },
          { value: 'ai_draft', label: 'ניסוח אוטומטי מותאם עם AI לפי מטרה' },
        ],
      },
      {
        key: 'customMessage',
        questionHe: 'מה תוכן ההודעה לשליחה?',
        inputMode: 'text',
        placeholderHe: 'שלום, רציתי לעדכן אותך לגבי...',
        condition: (a) => a.messageMode === 'custom',
      },
      {
        key: 'purpose',
        questionHe: 'מה מטרת הפנייה לניסוח האוטומטי?',
        inputMode: 'choice',
        condition: (a) => a.messageMode === 'ai_draft',
        options: [
          { value: 'פנייה ראשונית / שיחת היכרות', label: 'פנייה ראשונית / היכרות' },
          { value: 'תזכורת תשלום / שליחת קבלה', label: 'תזכורת תשלום / קבלה' },
          { value: 'עדכון שוטף לחברי הקהילה', label: 'עדכון לחברי הקהילה' },
          { value: 'הזמנה להצטרפות לקמפיין', label: 'הזמנה לקמפיין' },
        ],
      },
    ],
  },
  {
    id: 'crm_bulk_tag_group',
    module: 'crm',
    titleHe: 'תיוג / שיוך קבוצה מרוכז ב-CRM',
    subtitleHe: 'סינון לקוחות והחלת תגית או קבוצה על כולם יחד',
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
      {
        key: 'labelName',
        questionHe: 'מה שם התגית או הקבוצה להחלה?',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: VIP / כנס 2026',
        optionsResolver: (a, assets) => {
          if (!assets) return undefined;
          const source = a.actionKind === 'group' ? assets.communities : assets.tags;
          if (!source.length) return undefined;
          return source.slice(0, 10).map((item) => ({
            value: item.name,
            label: item.name,
            subtitle: `${item.count} רשומות קיימות`,
          }));
        },
      },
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
        questionHe: 'בחר את העיר לסינון:',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: ירושלים',
        condition: (a) => a.filterBy === 'city',
        optionsResolver: (_a, assets) => {
          if (!assets?.cities?.length) return undefined;
          return assets.cities.slice(0, 12).map((c) => ({
            value: c.name,
            label: c.name,
            subtitle: `${c.count} רשומות`,
          }));
        },
      },
    ],
  },
  {
    id: 'crm_sync_sources',
    module: 'crm',
    titleHe: 'מיזוג כפילויות וטיוב מאגר CRM',
    subtitleHe: 'איתור ואיחוד אנשי קשר כפולים וניקוי שמות פגומים במאגר',
    steps: [
      {
        key: 'cleanMode',
        questionHe: 'איזו פעולת טיוב להריץ על מאגר ה-CRM?',
        inputMode: 'choice',
        options: [
          { value: 'dedup_and_sanitize', label: 'מיזוג כפילויות + ניקוי שמות פגומים' },
          { value: 'dedup_only', label: 'מיזוג כפילויות בלבד' },
          { value: 'sanitize_only', label: 'ניקוי שמות פגומים בלבד' },
        ],
      },
    ],
  },
  {
    id: 'crm_subscriptions_manage',
    module: 'crm',
    titleHe: 'ניהול מנויים, חבילות וקופונים (CRM)',
    subtitleHe: 'צפייה באנליטיקת מנויים, שיוך חבילות ללקוחות ויצירת קופוני הנחה',
    steps: [
      {
        key: 'subMode',
        questionHe: 'איזו פעולה לבצע במערכת המנויים?',
        inputMode: 'choice',
        options: [
          { value: 'analytics', label: 'סיכום אנליטיקה ומנויים פעילים' },
          { value: 'assign', label: 'שיוך חבילה / הפעלת מנוי ללקוח' },
          { value: 'coupon', label: 'יצירת קופון הנחה חדש' },
        ],
      },
      {
        key: 'clientSelect',
        questionHe: 'בחר לקוח מה-CRM להפעלת המנוי:',
        subtitleHe: 'בחר לקוח קיים מהמאגר:',
        inputMode: 'choice',
        condition: (a, assets) => a.subMode === 'assign' && Boolean(assets?.contacts?.length),
        optionsResolver: (_a, assets) => {
          if (!assets?.contacts?.length) return undefined;
          return [
            ...assets.contacts.slice(0, 12).map((c) => ({
              value: c.id,
              label: c.name,
              subtitle: [c.phone, c.email].filter(Boolean).join(' · '),
            })),
            {
              value: '__manual__',
              label: '+ חיפוש לפי שם ידני',
              subtitle: 'הקלדת שם הלקוח לחיפוש במאגר',
            },
          ];
        },
      },
      {
        key: 'clientName',
        questionHe: 'מה שם הלקוח לחיפוש במאגר המנויים?',
        inputMode: 'text',
        placeholderHe: 'ישראל ישראלי',
        condition: (a, assets) =>
          a.subMode === 'assign' && (!assets?.contacts?.length || a.clientSelect === '__manual__'),
      },
      {
        key: 'packageId',
        questionHe: 'בחר את החבילה להפעלה:',
        inputMode: 'text',
        placeholderHe: 'מזהה חבילה (packageId)',
        condition: (a) => a.subMode === 'assign',
        optionsResolver: (_a, assets) => {
          if (!assets?.packages?.length) return undefined;
          return assets.packages.map((p) => ({
            value: p.id,
            label: p.name,
            subtitle: `${p.price.toLocaleString('he-IL')} ₪`,
          }));
        },
      },
      {
        key: 'discountCode',
        questionHe: 'קוד קופון להחלה (אופציונלי):',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: VIP20',
        optional: true,
        skipLabel: 'דלג ללא קופון',
        condition: (a) => a.subMode === 'assign',
      },
      {
        key: 'paymentMethod',
        questionHe: 'אמצעי תשלום (אופציונלי):',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: כרטיס אשראי / העברה בנקאית',
        optional: true,
        skipLabel: 'דלג',
        condition: (a) => a.subMode === 'assign',
      },
      {
        key: 'couponCode',
        questionHe: 'מה קוד הקופון החדש?',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: SUMMER25',
        condition: (a) => a.subMode === 'coupon',
      },
      {
        key: 'discountType',
        questionHe: 'מה סוג ההנחה?',
        inputMode: 'choice',
        condition: (a) => a.subMode === 'coupon',
        options: [
          { value: 'percentage', label: 'אחוז הנחה (%)' },
          { value: 'fixed', label: 'סכום הנחה קבוע (₪)' },
        ],
      },
      {
        key: 'discountValue',
        questionHe: 'מה ערך ההנחה?',
        inputMode: 'number',
        placeholderHe: 'לדוגמה: 20',
        condition: (a) => a.subMode === 'coupon',
      },
      {
        key: 'couponDescription',
        questionHe: 'תיאור קצר לקופון (אופציונלי):',
        inputMode: 'text',
        placeholderHe: 'הנחת השקה למנויים חדשים',
        optional: true,
        skipLabel: 'דלג ושמור',
        condition: (a) => a.subMode === 'coupon',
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
      makeClientSelectStep('בחר את הלקוח / התורם לחיוב:'),
      makeManualClientNameStep('מה השם המלא של הלקוח / התורם?'),
      makeManualPhoneStep('מה מספר הטלפון הנייד?', false),
      makeManualEmailStep('מה כתובת האימייל לשליחת הקבלה?', true),
      makeManualTzStep(),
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
      makeClientSelectStep('בחר את הלקוח למשלוח בקשת ה-Bit:'),
      {
        key: 'phoneNumber',
        questionHe: 'מה מספר הטלפון הנייד למשלוח בקשת ה-Bit?',
        inputMode: 'text',
        placeholderHe: '050-0000000',
        condition: (a) => !a.phoneNumber,
      },
      { key: 'amount', questionHe: 'מה הסכום לתשלום (₪)?', inputMode: 'number', placeholderHe: 'לדוגמה: 180' },
      makeManualClientNameStep('מה שם הלקוח / התורם?'),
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
      makeClientSelectStep('למי יוצאת הקבלה / החשבונית?'),
      makeManualClientNameStep('מה שם הלקוח / התורם החדש?'),
      makeManualPhoneStep('מה הטלפון הנייד של הלקוח?', true),
      makeManualEmailStep('מה האימייל לשליחת המסמך?', true),
      makeManualTzStep(),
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
      {
        key: 'checkImageScan',
        questionHe: 'העלאת צילום צ׳ק לזיהוי פרטים ב-AI (אופציונלי)',
        subtitleHe: 'שרית תחלץ אוטומטית את פרטי הצ׳ק, תוסיף לקבלה ותשמור בכרטיס הלקוח',
        inputMode: 'check_upload',
        optional: true,
        skipLabel: 'דלג והזן פרטי צ׳ק ידנית',
        condition: (a) => a.paymentType === 'Check',
      },
      makeGlossarySelectStep('עבור מה יצאה הקבלה?'),
      {
        key: 'purpose',
        questionHe: 'עבור מה יצאה הקבלה (תיאור הפריט/המטרה)?',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: תרומה לפרויקט',
        condition: (a, assets) => !assets?.glossaryItems?.length || a.purposeSelect === '__manual__',
      },
      {
        key: 'amount',
        questionHe: 'מה הסכום שהתקבל (₪)?',
        inputMode: 'number',
        placeholderHe: 'לדוגמה: 1500',
        condition: (a) => !a.amount,
      },
      { key: 'receiptType', questionHe: 'איזה קוד מסמך להפיק?', inputMode: 'choice', options: DOC_TYPE_OPTIONS },
      makeSavedBankShortcutStep(),
      { key: 'checkNumber', questionHe: 'מה מספר הצ׳ק?', inputMode: 'text', placeholderHe: 'לדוגמה: 100234', condition: (a) => a.paymentType === 'Check' && !a.checkNumber },
      { key: 'bankName', questionHe: 'מה מספר או שם הבנק על הצ׳ק?', inputMode: 'text', placeholderHe: 'לדוגמה: 12 (הפועלים)', condition: (a) => ((a.paymentType === 'Check' && !a.bankName) || a.paymentType === 'BankTransfer') && a.useSavedBank !== 'yes' },
      { key: 'branchNumber', questionHe: 'מה מספר הסניף?', inputMode: 'text', placeholderHe: 'לדוגמה: 760', condition: (a) => ((a.paymentType === 'Check' && !a.branchNumber) || a.paymentType === 'BankTransfer') && a.useSavedBank !== 'yes' },
      { key: 'accountNumber', questionHe: 'מה מספר החשבון?', inputMode: 'text', placeholderHe: 'לדוגמה: 123456', condition: (a) => ((a.paymentType === 'Check' && !a.accountNumber) || a.paymentType === 'BankTransfer') && a.useSavedBank !== 'yes' },
      { key: 'checkDueDate', questionHe: 'מה תאריך הפירעון / הפקדה של הצ׳ק? (אופציונלי)', inputMode: 'text', placeholderHe: 'לדוגמה: 2026-12-30', optional: true, skipLabel: 'דלג', condition: (a) => a.paymentType === 'Check' && !a.checkDueDate },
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
    titleHe: 'שליפת יומן עסקאות וסנכרון ל-CRM — קשר',
    subtitleHe: 'משיכת עסקאות ממסוף קשר, פילוח לפי אמצעי תשלום ואפשרות סנכרון מלא ל-CRM',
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
      {
        key: 'syncToCrm',
        questionHe: 'האם לסנכרן גם לקוחות ועסקאות חדשות ל-CRM?',
        inputMode: 'choice',
        optional: true,
        skipLabel: 'לא — הצג דוח יומן עסקאות בלבד',
        options: [
          { value: 'yes', label: 'כן — סנכרן ל-CRM והפק דוח התפלגות' },
          { value: 'no', label: 'לא — הצג דוח יומן עסקאות בלבד' },
        ],
      },
    ],
  },
  {
    id: 'kesher_webhook_setup',
    module: 'kesher',
    titleHe: 'חיבור Webhook לקבלות מיידיות — קשר',
    subtitleHe: 'יצירת כתובת Webhook אישית לטננט ובדיקת תקינות חיה מול השרת',
    steps: [
      {
        key: 'confirmTest',
        questionHe: 'להפיק כתובת Webhook ייחודית לעסק ולבדוק שהיא תקינה ומגיבה?',
        inputMode: 'choice',
        options: [
          { value: 'yes', label: 'כן — הפק ובדוק תקינות עכשיו' },
        ],
      },
    ],
  },
  {
    id: 'sarit_quote_order',
    module: 'kesher',
    titleHe: 'הפקת הצעת מחיר / הזמנה + עמוד תשלום',
    subtitleHe: 'יצירת הצעת מחיר או הזמנה המתורגמת מיד לעמוד סליקה ותשלום ללקוח',
    steps: [
      makeClientSelectStep('למי להפיק את הצעת המחיר / ההזמנה?'),
      makeManualClientNameStep('מה שם הלקוח / החברה?'),
      makeManualPhoneStep('מה מספר הנייד של הלקוח (לשליחת ההזמנה והקישור)?', false),
      makeManualEmailStep('מה כתובת האימייל של הלקוח? (אופציונלי)', true),
      { key: 'quoteDescription', questionHe: 'מה פירוט ההזמנה / השירות בהצעת המחיר?', inputMode: 'text', placeholderHe: 'לדוגמה: חבילת ליווי עסקי חודשית' },
      { key: 'amount', questionHe: 'מה הסכום הכולל לתשלום (₪)?', inputMode: 'number', placeholderHe: 'לדוגמה: 1200' },
    ],
  },
  {
    id: 'kesher_glossary_add',
    module: 'kesher',
    titleHe: 'הוספת פריט קבוע לגלוסרי הקבלות',
    subtitleHe: 'שמירת פריט או שירות קבוע עם מחיר ברירת מחדל להפקת קבלות מהירה',
    steps: [
      {
        key: 'itemName',
        questionHe: 'מה שם הפריט או השירות להוספה לגלוסרי?',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: תרומה לפעילות השוטפת',
      },
      {
        key: 'defaultPrice',
        questionHe: 'מה מחיר ברירת המחדל (₪)?',
        inputMode: 'number',
        placeholderHe: 'לדוגמה: 180',
      },
      {
        key: 'category',
        questionHe: 'לאיזו קטגוריה לשייך את הפריט? (אופציונלי)',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: תרומות / כללי',
        optional: true,
        skipLabel: 'דלג (כללי)',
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
      makeClientSelectStep('בחר את המשלם / התורם:'),
      makeManualClientNameStep('מה השם המלא של המשלם / התורם?'),
      makeManualPhoneStep('מה מספר הטלפון הנייד?', false),
      {
        key: 'mail',
        questionHe: 'מה כתובת האימייל לשליחת קבלה?',
        inputMode: 'text',
        placeholderHe: 'israel@example.com',
        condition: (a) => !a.mail,
      },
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
      makeClientSelectStep('למי יוצאת הקבלה / החשבונית?'),
      makeManualClientNameStep('מה שם הלקוח / התורם החדש?'),
      {
        key: 'zeout',
        questionHe: 'תעודת זהות (אופציונלי):',
        inputMode: 'text',
        placeholderHe: '9 ספרות',
        optional: true,
        skipLabel: 'דלג',
        condition: (a, assets) => (!assets?.contacts?.length || a.clientSelect === '__manual__') && !a.zeout,
      },
      makeManualPhoneStep('מספר טלפון (אופציונלי):', true),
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
      {
        key: 'checkImageScan',
        questionHe: 'העלאת צילום צ׳ק לזיהוי פרטים ב-AI (אופציונלי)',
        subtitleHe: 'שרית תחלץ אוטומטית את פרטי הצ׳ק, תוסיף לקבלה ותשמור בכרטיס הלקוח',
        inputMode: 'check_upload',
        optional: true,
        skipLabel: 'דלג והזן פרטי צ׳ק ידנית',
        condition: (a) => a.paymentType === 'Check',
      },
      makeGlossarySelectStep('מה פירוט / מטרת הקבלה?'),
      {
        key: 'details',
        questionHe: 'מה פירוט / מטרת הקבלה?',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: תרומה כללית',
        condition: (a, assets) => !assets?.glossaryItems?.length || a.purposeSelect === '__manual__',
      },
      {
        key: 'amount',
        questionHe: 'מה הסכום (₪)?',
        inputMode: 'number',
        placeholderHe: 'לדוגמה: 500',
        condition: (a) => !a.amount,
      },
      { key: 'receiptType', questionHe: 'מה סוג הקבלה?', inputMode: 'choice', options: DOC_TYPE_OPTIONS },
      makeSavedBankShortcutStep(),
      { key: 'checkNumber', questionHe: 'מה מספר הצ׳ק?', inputMode: 'text', placeholderHe: 'מספר צ׳ק', condition: (a) => a.paymentType === 'Check' && !a.checkNumber },
      { key: 'bankName', questionHe: 'מה שם הבנק?', inputMode: 'text', placeholderHe: 'שם בנק', condition: (a) => a.paymentType === 'Check' && a.useSavedBank !== 'yes' && !a.bankName },
      { key: 'branchNumber', questionHe: 'מה מספר הסניף?', inputMode: 'text', placeholderHe: 'סניף', condition: (a) => a.paymentType === 'Check' && a.useSavedBank !== 'yes' && !a.branchNumber },
      { key: 'accountNumber', questionHe: 'מה מספר החשבון?', inputMode: 'text', placeholderHe: 'חשבון', condition: (a) => a.paymentType === 'Check' && a.useSavedBank !== 'yes' && !a.accountNumber },
      { key: 'checkDueDate', questionHe: 'מה תאריך הפירעון / הפקדה של הצ׳ק? (אופציונלי)', inputMode: 'text', placeholderHe: 'לדוגמה: 2026-12-30', optional: true, skipLabel: 'דלג', condition: (a) => a.paymentType === 'Check' && !a.checkDueDate },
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
  answers: Record<string, string>,
  assets?: SaritTenantAssets
): SaritFunnelStepDef[] {
  return funnel.steps
    .filter((step) => !step.condition || step.condition(answers, assets))
    .map((step) => {
      const resolvedOptions = step.optionsResolver ? step.optionsResolver(answers, assets) : undefined;
      if (resolvedOptions && resolvedOptions.length > 0) {
        return {
          ...step,
          inputMode: 'choice' as const,
          options: resolvedOptions,
        };
      }
      return step;
    });
}

export function applySaritFunnelStepAnswer(
  stepKey: string,
  val: string,
  prevAnswers: Record<string, string>,
  assets?: SaritTenantAssets
): Record<string, string> {
  const next: Record<string, string> = { ...prevAnswers, [stepKey]: val };

  if (stepKey === 'clientSelect' && val !== '__manual__' && assets?.contacts?.length) {
    const contact = assets.contacts.find((c) => c.id === val);
    if (contact) {
      next.clientName = contact.name;
      if (contact.phone) {
        next.phone = contact.phone;
        next.phoneNumber = contact.phone;
      }
      if (contact.email) {
        next.email = contact.email;
        next.mail = contact.email;
      }
      if (contact.tz) {
        next.tz = contact.tz;
        next.zeout = contact.tz;
      }
      if (contact.bankName) next.savedBankName = contact.bankName;
      if (contact.bankBranch) next.savedBranchNumber = contact.bankBranch;
      if (contact.bankAccount) next.savedAccountNumber = contact.bankAccount;
    }
  }

  if (stepKey === 'purposeSelect' && val !== '__manual__' && assets?.glossaryItems?.length) {
    const item = assets.glossaryItems.find((g) => g.id === val);
    if (item) {
      next.purpose = item.name;
      next.details = item.name;
      if (item.defaultPrice > 0) {
        next.amount = String(item.defaultPrice);
      }
    }
  }

  if (stepKey === 'useSavedBank' && val === 'yes') {
    if (prevAnswers.savedBankName) next.bankName = prevAnswers.savedBankName;
    if (prevAnswers.savedBranchNumber) next.branchNumber = prevAnswers.savedBranchNumber;
    if (prevAnswers.savedAccountNumber) next.accountNumber = prevAnswers.savedAccountNumber;
  }

  if (stepKey === 'docSelect' && val !== '__manual_doc__' && assets?.documents?.length) {
    const docItem = assets.documents.find((d) => d.id === val);
    if (docItem) {
      next.docTitle = docItem.title;
      next.docShareText = docItem.shareText;
      if (docItem.url) next.docUrl = docItem.url;
    }
  }

  return next;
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

function buildTenantCrmCollections(tenantId: string) {
  const effTenant = (tenantId || '').trim() || '_master';
  return {
    contacts: `tenants/${effTenant}/${SYSTEM_COLLECTIONS.CONTACTS}`,
    leads: `tenants/${effTenant}/mod_crm_leads`,
    groups: `tenants/${effTenant}/${SYSTEM_COLLECTIONS.GROUPS}`,
    customFields: `tenants/${effTenant}/crm_custom_fields`,
    savedViews: `tenants/${effTenant}/crm_analytics_saved_views`,
    forms: `tenants/${effTenant}/${SYSTEM_COLLECTIONS.SMART_FORMS}`,
    formSubmissionsSubcollection: 'submissions',
  };
}

function isKesherTxSuccess(res: any): boolean {
  if (!res) return false;
  if (res.Success === true || res.success === true) return true;
  if (res.Status === '000' || res.Status === 0 || res.status === '000') return true;
  if (res.Error || res.error || res.Success === false || res.success === false) return false;
  return Boolean(res.TransactionId || res.HoldId);
}

function ensureKesherInitialized(firebaseApp: FirebaseApp | undefined, tenantId: string) {
  if (firebaseApp) {
    kesherService.attachFirestore(getFirestore(firebaseApp), tenantId || '_master');
  }
  kesherService.loadSettings();
}

function buildReceiptOwnerWhatsappUrl(ownerPhone: string | undefined, text: string): string {
  const digits = String(ownerPhone || '')
    .replace(/\D/g, '')
    .replace(/^0/, '972');
  return digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

async function persistCheckDetailsAndReminder(params: {
  firebaseApp: FirebaseApp | undefined;
  tenantId: string;
  guest: boolean;
  answers: Record<string, string>;
  amount: number;
  receiptRefId?: string;
  crmCollections: ReturnType<typeof buildTenantCrmCollections>;
}): Promise<{ savedToContact: boolean; savedReminder: boolean }> {
  if (params.guest || !params.firebaseApp || params.answers.paymentType !== 'Check') {
    return { savedToContact: false, savedReminder: false };
  }

  let savedToContact = false;
  let savedReminder = false;
  const effTenant = (params.tenantId || '').trim() || '_master';

  let contactId =
    params.answers.clientSelect && params.answers.clientSelect !== '__manual__'
      ? params.answers.clientSelect
      : '';

  if (!contactId && params.answers.clientName) {
    try {
      const data = await fetchLiveCrmAnalytics(
        params.firebaseApp,
        params.tenantId,
        undefined,
        params.crmCollections
      );
      const found = findContactByName(data.contacts, params.answers.clientName);
      if (found?.id) contactId = found.id;
    } catch {
      // Ignore lookup error
    }
  }

  if (contactId) {
    try {
      const updates: Array<[string, string]> = [];
      if (params.answers.bankName) updates.push(['bank_name', params.answers.bankName]);
      if (params.answers.branchNumber) updates.push(['bank_branch', params.answers.branchNumber]);
      if (params.answers.accountNumber) updates.push(['bank_account', params.answers.accountNumber]);
      if (params.answers.accountOwner) updates.push(['bank_account_owner', params.answers.accountOwner]);
      if (params.answers.checkNumber) updates.push(['last_check_number', params.answers.checkNumber]);
      for (const [field, value] of updates) {
        await updateContactField(params.firebaseApp, contactId, field, value, params.crmCollections);
      }
      if (updates.length > 0) savedToContact = true;
    } catch {
      // Non-fatal
    }
  }

  if (params.answers.checkDepositReminder === 'yes') {
    try {
      const db = getFirestore(params.firebaseApp);
      await addDoc(collection(db, 'tenants', effTenant, 'check_deposit_reminders'), {
        clientName: params.answers.clientName || 'לקוח',
        contactId: contactId || null,
        amountILS: params.amount,
        checkNumber: params.answers.checkNumber || '',
        bankName: params.answers.bankName || '',
        branchNumber: params.answers.branchNumber || '',
        accountNumber: params.answers.accountNumber || '',
        dueDate: params.answers.checkDueDate || '',
        receiptRefId: params.receiptRefId || '',
        status: 'pending',
        createdAtIso: new Date().toISOString(),
        createdByWorkerId: 'sarit_accounting',
      });
      savedReminder = true;
    } catch {
      // Non-fatal
    }
  }

  return { savedToContact, savedReminder };
}

export async function executeSaritSprintFunnel(params: {
  funnelId: string;
  answers: Record<string, string>;
  tenantId: string;
  isGuest: boolean;
  worker: WorkerBundleDTO;
  firebaseApp?: FirebaseApp;
  activePaymentProvider?: ActivePaymentProvider;
  ownerPhone?: string;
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
  const crmCollections = buildTenantCrmCollections(params.tenantId);

  // Persist any missing or newly entered contact details (phone, email, tz) back to CRM
  if (!guest && params.firebaseApp && funnel.id !== 'crm_create_contact') {
    const cId = String(params.answers.contactId || '').trim();
    const enteredName = String(params.answers.clientName || '').trim();
    const enteredPhone = String(params.answers.phone || '').trim();
    const enteredEmail = String(params.answers.email || params.answers.mail || '').trim();
    const enteredTz = String(params.answers.tz || '').trim();
    if (cId && cId !== '__manual__') {
      try {
        if (enteredPhone) {
          await updateContactField(params.firebaseApp, cId, 'phone', enteredPhone, crmCollections);
        }
        if (enteredEmail) {
          await updateContactField(params.firebaseApp, cId, 'email', enteredEmail, crmCollections);
        }
        if (enteredTz) {
          await updateContactField(params.firebaseApp, cId, 'tz', enteredTz, crmCollections);
        }
      } catch (syncErr) {
        console.warn('[saritSprintFunnels] Contact update skipped:', syncErr);
      }
    } else if (enteredName && (enteredPhone || enteredEmail)) {
      try {
        await createContact(
          params.firebaseApp,
          {
            conta_name: enteredName,
            conta_phone: enteredPhone || '',
            email: enteredEmail || '',
          },
          params.tenantId,
          crmCollections
        );
      } catch (createErr) {
        console.warn('[saritSprintFunnels] Manual contact auto-create skipped:', createErr);
      }
    }
  }

  if (
    params.activePaymentProvider &&
    ((funnel.module === 'kesher' && params.activePaymentProvider !== 'kesher') ||
      (funnel.module === 'nedarim' && params.activePaymentProvider !== 'nedarim'))
  ) {
    const activeLabel =
      params.activePaymentProvider === 'nedarim' ? 'נדרים פלוס (KosNedarim)' : 'קשר (KosPay)';
    const requestedLabel = funnel.module === 'nedarim' ? 'נדרים פלוס' : 'קשר';
    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'preview',
      badgeLabelHe: 'רכיב סליקה לא פעיל',
      summaryHe: `בטננט זה מוגדר רכיב סליקה פעיל מסוג ${activeLabel} בלבד, ולכן לא ניתן להפעיל במקביל את ${requestedLabel}.`,
      warningHe: 'רק ספק סליקה אחד יכול לתפקד בכל טננט.',
      collectedDataCards,
      outputCards: [],
    };
  }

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

    const data = await fetchLiveCrmAnalytics(params.firebaseApp, params.tenantId, filter, crmCollections);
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

    const analyticsContacts: SaritContactRow[] = list.slice(0, 20).map((c) => ({
      id: c.id,
      name: String(c.conta_name || c.mh_crm_name || 'איש קשר').trim(),
      phone: String(c.conta_phone || c.mh_crm_phone || '').trim() || undefined,
      email: String(c.conta_email || c.mh_crm_email || '').trim() || undefined,
      detailHe:
        Number(c.total_spent || 0) > 0
          ? `${Number(c.total_spent).toLocaleString('he-IL')} ₪`
          : String(c.mh_crm_city || c.kosun_crm_city || '').trim() || undefined,
      badgeHe: c.is_lead || c.contact_type === 'lead' ? 'ליד' : 'לקוח',
    }));

    const analyticsExport = analyticsContacts
      .map((c) => [c.name, c.phone, c.detailHe].filter(Boolean).join(' · '))
      .join('\n');

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: `${data.totalContacts} אנשי קשר`,
      summaryHe: `נמצאו ${data.totalContacts} אנשי קשר תואמים (סה״כ הכנסות: ${data.totalSpent.toLocaleString('he-IL')} ₪).`,
      contactsList: analyticsContacts,
      suggestedActions: [
        ...(analyticsExport
          ? [
              {
                labelHe: `העתק רשימת ${analyticsContacts.length} אנשי קשר`,
                subtitleHe: 'מוכן להדבקה או להעברה לאקסל',
                kind: 'copy' as const,
                copyText: analyticsExport,
              },
            ]
          : []),
        {
          labelHe: 'בצע פעולה נוספת על הלקוחות',
          subtitleHe: 'שיוך לקבוצה, תיוג או שליחת הודעה',
          kind: 'new_action',
        },
      ],
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'סיכום הפילוח',
          badgeHe: `${data.totalContacts} תוצאות`,
          fields: [
            { labelHe: 'סה״כ אנשי קשר', value: String(data.totalContacts), highlight: true },
            { labelHe: 'סה״כ הכנסות', value: `${data.totalSpent.toLocaleString('he-IL')} ₪`, highlight: true },
            { labelHe: 'לידים', value: String(data.totalLeads) },
            { labelHe: 'ממוצע ללקוח', value: `${avgSpent.toLocaleString('he-IL')} ₪` },
          ],
        },
        ...(breakdownFields.length > 0
          ? [
              {
                titleHe: 'פירוט לפי פלח',
                badgeHe: `${breakdownFields.length} ערכים`,
                fields: breakdownFields,
              },
            ]
          : []),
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
        summaryHe: `כרטיס הלקוח "${fullName}" מוכן לשמירה (במצב אורח השינויים לא נשמרים במשרד).`,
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
      params.tenantId,
      crmCollections
    );

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: 'נשמר במשרד',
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
        summaryHe: `נדרש חיבור למשרד כדי לעדכן פרטי בנק עבור "${clientName}".`,
        collectedDataCards,
        outputCards: [],
      };
    }

    const data = await fetchLiveCrmAnalytics(params.firebaseApp, params.tenantId, undefined, crmCollections);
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

    await updateContactField(params.firebaseApp, contact.id, 'bank_name', params.answers.bankName || '', crmCollections);
    await updateContactField(params.firebaseApp, contact.id, 'bank_branch', params.answers.branchNumber || '', crmCollections);
    await updateContactField(params.firebaseApp, contact.id, 'bank_account', params.answers.accountNumber || '', crmCollections);
    if (params.answers.accountOwner) {
      await updateContactField(params.firebaseApp, contact.id, 'bank_account_owner', params.answers.accountOwner, crmCollections);
    }

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: 'עודכן בהצלחה',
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

    const data = await fetchLiveCrmAnalytics(params.firebaseApp, params.tenantId, undefined, crmCollections);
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
    await updateContactField(params.firebaseApp, contact.id, 'total_spent', nextSpent, crmCollections);
    await updateContactField(params.firebaseApp, contact.id, 'order_count', nextOrders, crmCollections);
    await updateContactField(params.firebaseApp, contact.id, 'last_payment_method', params.answers.paymentMethod || '', crmCollections);

    const moveToGroup = (params.answers.moveToGroup || '').trim();
    let groupStatusMsg = '';
    if (moveToGroup) {
      const db = getFirestore(params.firebaseApp);
      const effTenant = (params.tenantId || '').trim() || '_master';
      const togetherColls = {
        contacts: crmCollections.contacts,
        groups: crmCollections.groups,
        interactions: `tenants/${effTenant}/${SYSTEM_COLLECTIONS.INTERACTIONS}`,
      };
      const prevCommunity = String(contact.community || '').trim();
      if (prevCommunity && prevCommunity !== moveToGroup) {
        await moveContactsBetweenGroups(db, [contact.id], prevCommunity, moveToGroup, togetherColls);
      } else {
        await assignKosTogetherGroupToContacts(db, [contact.id], moveToGroup, togetherColls);
      }
      await addCommunityInteractionRecord(
        db,
        {
          contactId: contact.id,
          contactName: contact.conta_name || clientName,
          contactPhone: contact.conta_phone || '',
          type: 'donation',
          title: 'רישום תשלום ושיוך לקהילה',
          content: `תועד תשלום בסך ${amount.toLocaleString('he-IL')} ₪ (${params.answers.paymentMethod || 'לא צוין'}) והלקוח שויך לקהילה "${moveToGroup}".`,
          date: new Date().toISOString(),
          status: 'completed',
          groupName: moveToGroup,
          metadata: {
            amount,
            paymentMethod: params.answers.paymentMethod || '',
            source: 'sarit_crm_financial_record',
          },
        },
        togetherColls
      );
      groupStatusMsg = ` ושויך לקהילה "${moveToGroup}"`;
    }

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: 'נשמר במשרד',
      summaryHe: `תשלום בסך ${amount.toLocaleString('he-IL')} ₪ תועד בכרטיס של "${contact.conta_name}"${groupStatusMsg}.`,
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
            ...(moveToGroup
              ? [{ labelHe: 'קהילה / קבוצה משויכת', value: moveToGroup, highlight: true }]
              : []),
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
    const data = await fetchLiveCrmAnalytics(params.firebaseApp, params.tenantId, filter, crmCollections);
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
      await assignKosTogetherGroupToContacts(getFirestore(params.firebaseApp), ids, labelName, {
        contacts: crmCollections.contacts,
        groups: crmCollections.groups,
      });
    } else {
      await bulkAddTagToContacts(params.firebaseApp, ids, labelName, crmCollections);
    }

    const contactRows: SaritContactRow[] = matchedContacts.slice(0, 20).map((c) => ({
      id: c.id,
      name: String(c.conta_name || c.mh_crm_name || 'איש קשר').trim(),
      phone: String(c.conta_phone || c.mh_crm_phone || '').trim() || undefined,
      email: String(c.conta_email || c.mh_crm_email || '').trim() || undefined,
      detailHe: String(c.mh_crm_city || c.kosun_crm_city || '').trim() || undefined,
      badgeHe: labelName,
    }));

    const exportLines = contactRows
      .map((c) => [c.name, c.phone, c.email].filter(Boolean).join(' · '))
      .join('\n');

    const firstWithPhone = contactRows.find((c) => c.phone);
    const cleanPhone = firstWithPhone?.phone
      ? firstWithPhone.phone.replace(/\D/g, '').replace(/^0/, '972')
      : '';

    const suggestedActions: SaritSuggestedAction[] = [
      {
        labelHe: `העתק את רשימת ${ids.length} אנשי הקשר`,
        subtitleHe: 'שם, טלפון ואימייל מוכנים להדבקה או אקסל',
        kind: 'copy',
        copyText: exportLines,
      },
      ...(cleanPhone
        ? [
            {
              labelHe: `שלח הודעת וואטסאפ ל-${firstWithPhone?.name}`,
              subtitleHe: firstWithPhone?.phone,
              kind: 'whatsapp' as const,
              url: `https://wa.me/${cleanPhone}`,
            },
          ]
        : []),
      {
        labelHe: 'בצע פעולה נוספת על הלקוחות',
        subtitleHe: 'פילוח, שיוך נוסף או שליחת הודעה',
        kind: 'new_action',
      },
    ];

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: `עודכנו ${ids.length} אנשי קשר`,
      summaryHe:
        actionKind === 'group'
          ? `שויכו בהצלחה ${ids.length} אנשי קשר לקבוצת "${labelName}".`
          : `התגית "${labelName}" נוספה בהצלחה ל-${ids.length} אנשי קשר.`,
      contactsList: contactRows,
      suggestedActions,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'פרטי העדכון',
          badgeHe: 'הושלם',
          fields: [
            {
              labelHe: actionKind === 'group' ? 'קבוצה' : 'תגית',
              value: labelName,
              highlight: true,
            },
            { labelHe: 'כמות אנשי קשר', value: String(ids.length), highlight: true },
          ],
          copyText: exportLines,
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
        summaryHe: 'מיזוג כפילויות וניקוי שמות דורשים חיבור פעיל למאגר הטננט.',
        collectedDataCards,
        outputCards: [],
      };
    }
    const cleanMode = params.answers.cleanMode || 'dedup_and_sanitize';
    const runDedup = cleanMode !== 'sanitize_only';
    const runSanitize = cleanMode !== 'dedup_only';

    const dedupRes = runDedup
      ? await mergeDuplicateContactsInDb(params.firebaseApp, crmCollections)
      : { mergedCount: 0, removedCount: 0 };
    const sanitizeRes = runSanitize
      ? await sanitizeContactNamesInDb(params.firebaseApp, 'all', crmCollections)
      : { sanitizedCount: 0, extractedTagsCount: 0 };

    const summaryParts: string[] = [];
    if (runDedup) {
      summaryParts.push(`אוחדו ${dedupRes.mergedCount} רשומות והוסרו ${dedupRes.removedCount} כפילויות`);
    }
    if (runSanitize) {
      summaryParts.push(`נוקו ${sanitizeRes.sanitizedCount} שמות וחולצו ${sanitizeRes.extractedTagsCount} תגיות`);
    }

    const fields: SaritResultCardField[] = [];
    if (runDedup) {
      fields.push(
        { labelHe: 'רשומות שאוחדו', value: String(dedupRes.mergedCount), highlight: true },
        { labelHe: 'כפילויות שהוסרו', value: String(dedupRes.removedCount) }
      );
    }
    if (runSanitize) {
      fields.push(
        { labelHe: 'שמות שנוקו וטויבו', value: String(sanitizeRes.sanitizedCount), highlight: true },
        { labelHe: 'תגיות שחולצו משמות', value: String(sanitizeRes.extractedTagsCount) }
      );
    }

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: 'בוצע בהצלחה',
      summaryHe: `טיוב המאגר הסתיים: ${summaryParts.join(' · ')}.`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'תוצאת טיוב מאגר ה-CRM',
          badgeHe: 'הושלם',
          fields,
        },
      ],
    };
  }

  if (funnel.id === 'crm_subscriptions_manage') {
    if (guest || !params.firebaseApp) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'תצוגה מקדימה (לא נשמר)',
        summaryHe: 'ניהול מנויים, חבילות וקופונים דורש חיבור פעיל למאגר הטננט.',
        collectedDataCards,
        outputCards: [],
      };
    }

    const subMode = params.answers.subMode || 'analytics';
    const subsContract = createCrmSubscriptionsContract({
      db: getFirestore(params.firebaseApp),
      firebaseApp: params.firebaseApp,
      tenantId: params.tenantId,
    });

    if (subMode === 'analytics') {
      const [summary, packages, coupons] = await Promise.all([
        subsContract.getAnalyticsSummary(),
        subsContract.getPackages(),
        subsContract.getCoupons(),
      ]);
      const activePackages = packages.filter((p) => p.isActive);
      const activeCoupons = coupons.filter((c) => c.isActive);

      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'executed',
        badgeLabelHe: `${summary.activeSubscribers} מנויים פעילים`,
        summaryHe: `נמצאו ${summary.activeSubscribers} מנויים פעילים ב-${activePackages.length} חבילות (MRR: ${summary.mrr.toLocaleString('he-IL')} ₪).`,
        collectedDataCards,
        outputCards: [
          {
            titleHe: 'אנליטיקת מנויים והכנסות חוזרות',
            badgeHe: 'נתוני אמת',
            fields: [
              { labelHe: 'מנויים פעילים', value: String(summary.activeSubscribers), highlight: true },
              { labelHe: 'מנויי ניסיון (Trial)', value: String(summary.trialSubscribers) },
              { labelHe: 'הכנסה חודשית חוזרת (MRR)', value: `${summary.mrr.toLocaleString('he-IL')} ₪`, highlight: true },
              { labelHe: 'הכנסה שנתית צפויה (ARR)', value: `${summary.arr.toLocaleString('he-IL')} ₪` },
              { labelHe: 'סה״כ הכנסות שנגבו', value: `${summary.totalCollectedRevenue.toLocaleString('he-IL')} ₪` },
              { labelHe: 'חבילות פעילות / קופונים פעילים', value: `${activePackages.length} חבילות · ${activeCoupons.length} קופונים` },
            ],
          },
          ...(activePackages.length > 0
            ? [
                {
                  titleHe: 'חבילות מנוי פעילות',
                  badgeHe: `${activePackages.length} חבילות`,
                  fields: activePackages.slice(0, 6).map((pkg) => ({
                    labelHe: pkg.name,
                    value: `${pkg.price.toLocaleString('he-IL')} ₪ (${pkg.billingCycle})`,
                  })),
                },
              ]
            : []),
        ],
      };
    }

    if (subMode === 'assign') {
      const selectedId = (params.answers.clientSelect || '').trim();
      const manualName = (params.answers.clientName || '').trim();
      const packageId = (params.answers.packageId || '').trim();
      const discountCode = (params.answers.discountCode || '').trim() || undefined;
      const paymentMethod = (params.answers.paymentMethod || '').trim() || undefined;

      let contactId = selectedId && selectedId !== '__manual__' ? selectedId : '';
      if (!contactId && manualName) {
        const subscribers = await subsContract.getSubscriberContacts();
        const norm = manualName.toLowerCase();
        const matched = subscribers.find(
          (c) =>
            c.name.toLowerCase() === norm ||
            c.name.toLowerCase().includes(norm) ||
            (c.phone && c.phone.includes(manualName))
        );
        if (matched) contactId = matched.id;
      }

      if (!contactId || !packageId) {
        return {
          funnelId: funnel.id,
          module: funnel.module,
          titleHe: funnel.titleHe,
          mode: 'preview',
          badgeLabelHe: 'חסרים פרטים',
          summaryHe: 'לא אותר איש קשר או מזהה חבילה תקין להפעלת המנוי.',
          collectedDataCards,
          outputCards: [],
        };
      }

      const createdSub = await subsContract.assignPackageToContact({
        contactId,
        packageId,
        discountCode,
        paymentMethod,
        status: 'active',
      });

      if (!createdSub) {
        return {
          funnelId: funnel.id,
          module: funnel.module,
          titleHe: funnel.titleHe,
          mode: 'preview',
          badgeLabelHe: 'לא נמצא במאגר',
          summaryHe: 'לא ניתן היה לשייך את החבילה — בדקי שמזהה הלקוח והחבילה קיימים בטננט.',
          collectedDataCards,
          outputCards: [],
        };
      }

      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'executed',
        badgeLabelHe: 'מנוי הופעל',
        summaryHe: `המנוי לחבילת "${createdSub.packageName}" הופעל בהצלחה עבור ${createdSub.contactName}.`,
        collectedDataCards,
        outputCards: [
          {
            titleHe: 'פרטי המנוי הפעיל',
            badgeHe: createdSub.id,
            fields: [
              { labelHe: 'לקוח', value: createdSub.contactName },
              { labelHe: 'חבילה', value: createdSub.packageName, highlight: true },
              { labelHe: 'סכום לתשלום', value: `${createdSub.finalAmount.toLocaleString('he-IL')} ₪`, highlight: true },
              { labelHe: 'תאריך חיוב הבא', value: createdSub.nextBillingDate || 'חד-פעמי' },
            ],
          },
        ],
      };
    }

    // subMode === 'coupon'
    const couponCode = (params.answers.couponCode || '').trim().toUpperCase();
    const discountType = params.answers.discountType === 'fixed' ? 'fixed' : 'percentage';
    const discountValue = Number(params.answers.discountValue || 0);
    const description = (params.answers.couponDescription || '').trim();

    if (!couponCode || discountValue <= 0) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'פרטי קופון חסרים',
        summaryHe: 'יש להזין קוד קופון וערך הנחה חיובי.',
        collectedDataCards,
        outputCards: [],
      };
    }

    const savedCoupon = await subsContract.saveCoupon({
      code: couponCode,
      discountType,
      discountValue,
      description,
      isActive: true,
    });

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: 'קופון נוצר',
      summaryHe: `קופון ההנחה "${savedCoupon.code}" נשמר בהצלחה במערכת המנויים.`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'פרטי קופון ההנחה',
          badgeHe: 'פעיל',
          fields: [
            { labelHe: 'קוד קופון', value: savedCoupon.code, highlight: true },
            {
              labelHe: 'ערך הנחה',
              value:
                savedCoupon.discountType === 'percentage'
                  ? `${savedCoupon.discountValue}%`
                  : `${savedCoupon.discountValue.toLocaleString('he-IL')} ₪`,
              highlight: true,
            },
            ...(savedCoupon.description ? [{ labelHe: 'תיאור', value: savedCoupon.description }] : []),
          ],
        },
      ],
    };
  }

  if (funnel.id === 'crm_send_receipt_or_doc') {
    const clientName = (params.answers.clientName || 'לקוח').trim();
    const phone = (params.answers.phone || '').trim();
    const docTitle = (params.answers.docTitle || 'קבלה / מסמך').trim();
    const docBody = (params.answers.docShareText || params.answers.manualDocText || '').trim();
    const messageText = `שלום ${clientName},\nמצורפים פרטי המסמך שלך:\n${docBody}`;

    const digits = phone.replace(/\D/g, '').replace(/^0/, '972');
    const waUrl = digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(messageText)}`
      : `https://wa.me/?text=${encodeURIComponent(messageText)}`;

    const sendMode = params.answers.sendMode || 'auto';
    let sentViaGreenApi = false;
    let sendNoteHe = '';

    if (!guest && sendMode === 'auto' && phone) {
      const hubCreds = getModuleGreenApiCredentials('whatsapp-green-api-hub');
      const crmCreds = getModuleGreenApiCredentials('crm-analytics');
      const idInstance = hubCreds.instanceId || crmCreds.instanceId;
      const apiTokenInstance = hubCreds.token || crmCreds.token;
      const greenApiConfig: GreenApiConfig = { idInstance, apiTokenInstance };
      if (idInstance && apiTokenInstance) {
        try {
          const sendRes = await sendWhatsAppMessageDetailed(phone, messageText, greenApiConfig);
          sentViaGreenApi = Boolean(sendRes?.ok);
          if (!sentViaGreenApi) {
            sendNoteHe = sendRes?.error || 'השליחה האוטומטית נכשלה — השתמש בכפתור השליחה הישיר.';
          }
        } catch (err: any) {
          sendNoteHe = err?.message || 'השליחה האוטומטית נכשלה.';
        }
      } else {
        sendNoteHe = 'Green API לא מוגדר בטננט — השתמש בכפתור השליחה הישיר ל-WhatsApp.';
      }
    }

    if (!guest && params.firebaseApp && params.answers.clientSelect && params.answers.clientSelect !== '__manual__') {
      try {
        const effTenant = (params.tenantId || '').trim() || '_master';
        await addCommunityInteractionRecord(
          getFirestore(params.firebaseApp),
          {
            contactId: params.answers.clientSelect,
            contactName: clientName,
            contactPhone: phone,
            type: 'whatsapp',
            title: `נשלחה קבלה / מסמך: ${docTitle}`,
            content: messageText,
            date: new Date().toISOString(),
            status: 'completed',
            metadata: { source: 'sarit_crm_send_receipt_or_doc' },
          },
          { interactions: `tenants/${effTenant}/${SYSTEM_COLLECTIONS.INTERACTIONS}` }
        );
      } catch {
        // Non-fatal
      }
    }

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: sentViaGreenApi ? 'executed' : 'preview',
      badgeLabelHe: sentViaGreenApi ? 'נשלח ללקוח בוואטסאפ' : 'מוכן לשליחה',
      summaryHe: sentViaGreenApi
        ? `המסמך "${docTitle}" נשלח בהצלחה ל-${clientName} (${phone}) ותועד ב-CRM.`
        : `הכנתי את המסמך "${docTitle}" לשליחה עבור ${clientName}.`,
      warningHe: sendNoteHe || undefined,
      suggestedActions: [
        {
          labelHe: `שלח ב-WhatsApp ל-${clientName}`,
          subtitleHe: phone || 'פתיחת WhatsApp',
          kind: 'whatsapp',
          url: waUrl,
        },
        {
          labelHe: 'העתק פרטי מסמך',
          kind: 'copy',
          copyText: messageText,
        },
      ],
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'פרטי שליחת מסמך מה-CRM',
          badgeHe: sentViaGreenApi ? 'נשלח' : 'מוכן',
          fields: [
            { labelHe: 'לקוח', value: clientName, highlight: true },
            { labelHe: 'מסמך', value: docTitle },
            ...(phone ? [{ labelHe: 'טלפון', value: phone }] : []),
          ],
          copyText: messageText,
          externalUrl: waUrl,
          externalLabelHe: 'פתח ב-WhatsApp',
        },
      ],
    };
  }

  if (funnel.id === 'crm_whatsapp_auto_send') {
    const clientName = (params.answers.clientName || 'לקוח').trim();
    const phone = (params.answers.phone || '').trim();
    const messageMode = params.answers.messageMode || 'custom';
    const purpose = (params.answers.purpose || 'פנייה').trim();
    let messageText = (params.answers.customMessage || '').trim();

    if (messageMode === 'ai_draft' || !messageText) {
      messageText = `שלום ${clientName}, בהמשך ל${purpose} — אשמח לעמוד לרשותך בכל שאלה!`;
      try {
        const plan = await askWorkerStructuredPlan<{ messageHe?: string }>({
          tenantId: guest ? '_master' : params.tenantId,
          workerId: params.worker.workerId || 'sarit_accounting',
          systemPrompt: 'נסחי הודעת וואטסאפ קצרה, מנומסת ומקצועית בעברית. החזירי JSON עם שדה "messageHe".',
          userMessage: `לקוח: ${clientName}\nמטרה: ${purpose}`,
          functionCallName: 'sarit_crm_whatsapp_auto_send',
          toolType: 'sarit_crm_funnel',
        });
        if (plan?.messageHe) messageText = plan.messageHe;
      } catch {
        // Fallback to template
      }
    }

    const digits = phone.replace(/\D/g, '').replace(/^0/, '972');
    const waUrl = digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(messageText)}`
      : `https://wa.me/?text=${encodeURIComponent(messageText)}`;

    const hubCreds = getModuleGreenApiCredentials('whatsapp-green-api-hub');
    const crmCreds = getModuleGreenApiCredentials('crm-analytics');
    const idInstance = hubCreds.instanceId || crmCreds.instanceId;
    const apiTokenInstance = hubCreds.token || crmCreds.token;
    const greenApiConfig: GreenApiConfig = { idInstance, apiTokenInstance };

    if (!guest && idInstance && apiTokenInstance && phone) {
      const conn = await checkWhatsAppConnectionStatus(greenApiConfig);
      if (conn.status === 'authorized') {
        const sendRes = await sendWhatsAppMessageDetailed(phone, messageText, greenApiConfig);
        if (sendRes.ok) {
          if (params.firebaseApp && params.answers.clientSelect && params.answers.clientSelect !== '__manual__') {
            const effTenant = (params.tenantId || '').trim() || '_master';
            await addCommunityInteractionRecord(
              getFirestore(params.firebaseApp),
              {
                contactId: params.answers.clientSelect,
                contactName: clientName,
                contactPhone: phone,
                type: 'whatsapp',
                title: 'הודעת WhatsApp אוטומטית (שרית)',
                content: messageText,
                date: new Date().toISOString(),
                status: 'completed',
                metadata: { idMessage: sendRes.idMessage, source: 'sarit_whatsapp_auto_send' },
              },
              { interactions: `tenants/${effTenant}/${SYSTEM_COLLECTIONS.INTERACTIONS}` }
            );
          }

          return {
            funnelId: funnel.id,
            module: funnel.module,
            titleHe: funnel.titleHe,
            mode: 'executed',
            badgeLabelHe: 'נשלח ב-Green API',
            summaryHe: `ההודעה נשלחה בהצלחה ל-${clientName} (${phone}) דרך Green API.`,
            collectedDataCards,
            outputCards: [
              {
                titleHe: 'אישור שליחת WhatsApp',
                badgeHe: 'נשלח מהשרת',
                fields: [
                  { labelHe: 'נמען', value: `${clientName} (${phone})` },
                  { labelHe: 'מזהה הודעה', value: sendRes.idMessage || 'נשלח', highlight: true },
                  { labelHe: 'נוסח ההודעה', value: messageText },
                ],
                copyText: messageText,
              },
            ],
          };
        }

        return {
          funnelId: funnel.id,
          module: funnel.module,
          titleHe: funnel.titleHe,
          mode: 'preview',
          badgeLabelHe: 'שגיאת שליחה — קישור חלופי',
          summaryHe: `השליחה האוטומטית דרך Green API נכשלה (${sendRes.error || 'שגיאה לא ידועה'}). הכנתי קישור שליחה ישיר ב-WhatsApp.`,
          warningHe: sendRes.error || 'לא ניתן היה לשלוח דרך Green API.',
          collectedDataCards,
          outputCards: [
            {
              titleHe: 'שליחה ידנית מהירה (wa.me)',
              badgeHe: 'גיבוי',
              fields: [{ labelHe: 'נוסח ההודעה', value: messageText }],
              copyText: messageText,
              externalUrl: waUrl,
              externalLabelHe: 'שלח עכשיו ב-WhatsApp',
            },
          ],
        };
      }
    }

    const statusNote = guest
      ? 'במצב אורח לא מתבצעת שליחה אוטומטית מהשרת — ניתן לשלוח ישירות דרך הקישור.'
      : !idInstance || !apiTokenInstance
      ? 'מפתחות Green API אינם מוגדרים בטננט זה — ניתן לשלוח ישירות דרך הקישור.'
      : 'חיבור Green API אינו מורשה כרגע — ניתן לשלוח ישירות דרך הקישור.';

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: 'קישור wa.me מוכן',
      summaryHe: `הודעת WhatsApp עבור ${clientName} מוכנה לשליחה ישירה.`,
      warningHe: statusNote,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'שליחה ישירה ב-WhatsApp',
          badgeHe: 'wa.me',
          fields: [
            { labelHe: 'סטטוס Green API', value: statusNote },
            { labelHe: 'נוסח ההודעה', value: messageText },
          ],
          copyText: messageText,
          externalUrl: waUrl,
          externalLabelHe: 'פתח ושלח ב-WhatsApp',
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
    if (!guest) {
      ensureKesherInitialized(params.firebaseApp, params.tenantId);
    }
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
    const isOk = isKesherTxSuccess(res);

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: isOk ? 'שודר למסוף קשר' : 'שגיאה בסליקה',
      summaryHe: res.Message || res.Description || res.Error || (isOk ? 'העסקה שודרה למסוף קשר.' : 'העסקה נדחתה במסוף קשר.'),
      warningHe: !isOk ? String(res.Message || res.Description || res.Error || 'בדקי את פרטי הכרטיס או הגדרות המסוף.') : undefined,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'אישור סליקה — קשר',
          badgeHe: isOk ? 'אושר' : 'נכשל',
          fields: [
            { labelHe: 'מזהה עסקה', value: String(res.TransactionId || res.HoldId || '—'), highlight: true },
            { labelHe: 'הודעת מסוף', value: String(res.Message || res.Description || res.Error || (isOk ? 'בוצע' : 'שגיאה')) },
          ],
        },
      ],
    };
  }

  if (funnel.id === 'kesher_bit_payment') {
    const amount = Number(params.answers.amount || 0);
    if (!guest) {
      ensureKesherInitialized(params.firebaseApp, params.tenantId);
    }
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
    const isOk = isKesherTxSuccess(res);
    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: isOk ? 'נשלח ל-Bit' : 'שגיאה בשליחה ל-Bit',
      summaryHe: res.Message || res.Description || res.Error || (isOk ? 'בקשת התשלום ב-Bit נשלחה ללקוח.' : 'שליחת בקשת ה-Bit נכשלה.'),
      warningHe: !isOk ? String(res.Message || res.Description || res.Error || 'בדקי את הגדרות מסוף קשר.') : undefined,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'בקשת Bit',
          badgeHe: isOk ? 'נשלח' : 'נכשל',
          fields: [
            { labelHe: 'מזהה עסקה', value: String(res.TransactionId || '—'), highlight: true },
            { labelHe: 'סטטוס', value: String(res.Message || res.Description || res.Error || (isOk ? 'ממתין לאישור הלקוח' : 'שגיאה')) },
          ],
        },
      ],
    };
  }

  if (funnel.id === 'kesher_manual_receipt') {
    const amount = Number(params.answers.amount || 0);
    if (!guest) {
      ensureKesherInitialized(params.firebaseApp, params.tenantId);
    }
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
    const isOk = isKesherTxSuccess(res);
    const checkPersistence = await persistCheckDetailsAndReminder({
      firebaseApp: params.firebaseApp,
      tenantId: params.tenantId,
      guest,
      answers: params.answers,
      amount,
      receiptRefId: String(res.TransactionId || ''),
      crmCollections,
    });

    const receiptText = [
      `קבלה ידנית — קשר / איזי קאונט`,
      `לקוח: ${params.answers.clientName || '—'}`,
      `סכום: ₪${amount.toLocaleString('he-IL')}`,
      `אמצעי תשלום: ${params.answers.paymentType || 'Cash'}`,
      params.answers.purpose ? `פירוט: ${params.answers.purpose}` : '',
      params.answers.checkNumber ? `צ׳ק #${params.answers.checkNumber} (בנק ${params.answers.bankName || '—'} סניף ${params.answers.branchNumber || '—'} חשבון ${params.answers.accountNumber || '—'})` : '',
      params.answers.checkDueDate ? `תאריך פירעון/הפקדה: ${params.answers.checkDueDate}` : '',
      res.TransactionId ? `מזהה מסמך: ${res.TransactionId}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: isOk ? 'הופקה קבלה באיזי קאונט' : 'שגיאה בהפקת קבלה',
      summaryHe: res.Message || res.Description || res.Error || (isOk ? 'הקבלה הופקה בהצלחה בקשר ואיזי קאונט.' : 'הפקת הקבלה נכשלה.'),
      warningHe: !isOk ? String(res.Message || res.Description || res.Error || 'בדקי את חיבור קשר ואיזי קאונט.') : undefined,
      suggestedActions: [
        {
          labelHe: params.ownerPhone
            ? 'שלח קבלה לוואטסאפ של בעל הטננט'
            : 'שלח קבלה לוואטסאפ',
          subtitleHe: params.ownerPhone || 'פתיחת WhatsApp עם סיכום הקבלה',
          kind: 'whatsapp',
          url: buildReceiptOwnerWhatsappUrl(params.ownerPhone, receiptText),
        },
        {
          labelHe: 'העתק סיכום קבלה',
          kind: 'copy',
          copyText: receiptText,
        },
      ],
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'קבלה ידנית',
          badgeHe: isOk ? 'הופק' : 'נכשל',
          fields: [
            { labelHe: 'מזהה מסמך', value: String(res.TransactionId || '—'), highlight: true },
            { labelHe: 'לקוח', value: params.answers.clientName || '—' },
            { labelHe: 'סכום', value: `${amount.toLocaleString('he-IL')} ₪` },
            ...(checkPersistence.savedToContact
              ? [{ labelHe: 'מסד נתונים לקוח', value: 'פרטי הצ׳ק והבנק נשמרו בכרטיס הלקוח', highlight: true }]
              : []),
            ...(checkPersistence.savedReminder
              ? [
                  {
                    labelHe: 'תזכורת הפקדת צ׳ק',
                    value: params.answers.checkDueDate
                      ? `נשמרה תזכורת ל-${params.answers.checkDueDate}`
                      : 'נשמרה תזכורת להפקדת הצ׳ק',
                    highlight: true,
                  },
                ]
              : []),
          ],
          copyText: receiptText,
        },
      ],
    };
  }

  if (funnel.id === 'sarit_send_email') {
    const toEmail = String(params.answers.email || params.answers.mail || '').trim();
    const clientName = String(params.answers.clientName || 'לקוח').trim();
    const subject = String(params.answers.emailSubject || `הודעה ממשרד ${params.worker.identity?.nameHe || 'שרית'}`).trim();
    const bodyText = String(params.answers.emailBody || '').trim();
    if (guest) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'תצוגה מקדימה',
        summaryHe: `טיוטת מייל ל-${clientName} (${toEmail}): ${subject}`,
        collectedDataCards,
        outputCards: [],
      };
    }

    const dispatcher = new EmailDispatchService(false, params.tenantId);
    const htmlContent = `<div dir="rtl" style="font-family: Heebo, Arial, sans-serif; line-height: 1.7; color: #0f172a;"><p>שלום ${clientName},</p><p>${bodyText.replace(/\n/g, '<br/>')}</p><p style="color: #475569; font-size: 13px; margin-top: 20px;">נשלח על ידי שרית • משרד הנהלת חשבונות</p></div>`;
    const sendRes = await dispatcher.send({
      to: toEmail,
      subject,
      htmlContent,
      textContent: `שלום ${clientName},\n\n${bodyText}`,
      tenantId: params.tenantId,
    });

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: sendRes.success ? 'המייל נשלח בהצלחה ✓' : 'שגיאה בשליחת מייל',
      summaryHe: sendRes.success
        ? `המייל "${subject}" נשלח בהצלחה אל ${toEmail} דרך KosMail (${sendRes.provider}), ופרטי הלקוח נשמרו ב-CRM.`
        : sendRes.error || 'שליחת המייל נכשלה — בדקי את מפתחות KosMail בהגדרות.',
      ...(sendRes.success ? {} : { warningHe: sendRes.error }),
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'סטטוס שליחת אימייל — KosMail',
          badgeHe: sendRes.success ? sendRes.provider : 'שגיאה',
          fields: [
            { labelHe: 'נמען', value: `${clientName} (${toEmail})`, highlight: true },
            { labelHe: 'נושא', value: subject },
            { labelHe: 'ספק שליחה', value: sendRes.provider || 'KosMail' },
            ...(sendRes.messageId ? [{ labelHe: 'מזהה הודעה', value: sendRes.messageId }] : []),
          ],
        },
      ],
    };
  }

  if (funnel.id === 'sarit_quote_order') {
    const amount = Number(params.answers.amount || 0);
    const clientName = String(params.answers.clientName || 'לקוח').trim();
    const phone = String(params.answers.phone || '').trim();
    const email = String(params.answers.email || params.answers.mail || '').trim();
    const quoteDesc = String(params.answers.quoteDescription || 'הזמנת שירות').trim();

    if (guest) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'תצוגה מקדימה',
        summaryHe: `טיוטת הצעת מחיר / הזמנה בסך ₪${amount.toLocaleString('he-IL')} עבור ${clientName}.`,
        collectedDataCards,
        outputCards: [],
      };
    }

    const quoteId = `quote_${Date.now()}`;
    if (params.firebaseApp) {
      const db = getFirestore(params.firebaseApp);
      await setDoc(doc(db, 'tenants', params.tenantId, 'accounting_documents', quoteId), {
        id: quoteId,
        type: 'quote',
        docTypeHe: 'הצעת מחיר / הזמנה',
        docNumber: quoteId.slice(-6),
        clientNameHe: clientName,
        phone,
        email,
        descriptionHe: quoteDesc,
        amountILS: amount,
        status: 'quote',
        createdAtIso: new Date().toISOString(),
        createdByWorkerId: 'sarit_accounting',
      });
    }

    const serverRes = await executeWorkerActionOnServer({
      tenantId: params.tenantId,
      workerId: params.worker.workerId || 'sarit_accounting',
      actionType: 'payment_request',
      payload: {
        serviceTitleHe: quoteDesc,
        amountILS: amount,
        clientNameHe: clientName,
        phone,
        email,
        contactId: params.answers.contactId || undefined,
      },
    });

    const basePayUrl = String(serverRes.paymentUrl || '');
    const payUrl = basePayUrl
      ? `${basePayUrl}${basePayUrl.includes('?') ? '&' : '?'}amount=${encodeURIComponent(String(amount))}&service=${encodeURIComponent(quoteDesc)}&clientName=${encodeURIComponent(clientName)}`
      : '';
    const waDigits = phone.replace(/\D/g, '').replace(/^0/, '972');
    const waMessage = `שלום ${clientName}, מצורפת הצעת מחיר / הזמנה עבור "${quoteDesc}" בסך ₪${amount.toLocaleString('he-IL')}.\nלאישור ותשלום מאובטח בלחיצה אחת:\n${payUrl}`;
    const waShareUrl = waDigits
      ? `https://wa.me/${waDigits}?text=${encodeURIComponent(waMessage)}`
      : `https://wa.me/?text=${encodeURIComponent(waMessage)}`;

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: 'הזמנה + עמוד תשלום מוכנים ✓',
      summaryHe: `הצעת המחיר / ההזמנה עבור ${clientName} (₪${amount.toLocaleString('he-IL')}) נשמרה ותורגמה לעמוד תשלום חי!`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'הצעת מחיר / הזמנה + קישור סליקה',
          badgeHe: `₪${amount.toLocaleString('he-IL')}`,
          fields: [
            { labelHe: 'לקוח', value: clientName, highlight: true },
            { labelHe: 'פירוט ההזמנה', value: quoteDesc },
            { labelHe: 'סכום לתשלום (נעול)', value: `₪${amount.toLocaleString('he-IL')}`, highlight: true },
            ...(payUrl ? [{ labelHe: 'קישור לעמוד התשלום', value: payUrl, highlight: true }] : []),
          ],
        },
      ],
      suggestedActions: [
        ...(payUrl
          ? [{ kind: 'link' as const, labelHe: 'פתח עמוד תשלום וסליקה ↗', url: payUrl }]
          : []),
        { kind: 'whatsapp' as const, labelHe: 'שלח הזמנה וקישור תשלום בוואטסאפ', url: waShareUrl },
      ],
    };
  }

  if (funnel.id === 'kesher_webhook_setup') {
    const rawTid = params.tenantId || '_master';
    const tid = encodeURIComponent(rawTid);
    const webhookUrl = `https://us-central1-glowmanage.cloudfunctions.net/kesherWebhook?tenantId=${tid}`;
    let pingOk = false;
    let pingError = '';
    for (const pingUrl of [
      `/api/kesher-webhook?tenantId=${tid}&ping=1`,
      `${webhookUrl}&ping=1`,
    ]) {
      try {
        const pingRes = await fetch(pingUrl);
        const pingJson = await pingRes.json().catch(() => ({}));
        if (pingRes.ok && pingJson?.pong === true && pingJson?.tenantId === rawTid) {
          pingOk = true;
          break;
        }
        pingError = `קוד תגובה ${pingRes.status}`;
      } catch (err: any) {
        pingError = err?.message || 'שגיאת תקשורת';
      }
    }

    let kesherTerminalOk: boolean | null = null;
    if (!guest) {
      ensureKesherInitialized(params.firebaseApp, params.tenantId);
      if (kesherService.isConfigured()) {
        const connRes = await kesherService.testConnection().catch(() => ({ success: false }));
        kesherTerminalOk = Boolean(connRes?.success);
      }
    }

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: pingOk ? 'Webhook תקין ופעיל ✓' : 'נדרשת בדיקה',
      summaryHe: pingOk
        ? 'כתובת ה-Webhook של הטננט הופקה ונבדקה בהצלחה מול השרת! העסקאות מהמערכת מזריקות אותה אוטומטית, וניתן להדביק אותה גם בהגדרות מסוף קשר (ultra.kesherhk.info).'
        : `הכתובת הופקה אך בדיקת הזמינות נכשלה (${pingError || 'אין תגובה'}).`,
      ...(pingOk ? {} : { warningHe: `בדיקת ה-Webhook נכשלה: ${pingError || 'שגיאה לא ידועה'}` }),
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'אימות וחיבור Webhook לטננט',
          badgeHe: pingOk ? 'תקין ומאומת ✓' : 'שגיאה בבדיקה',
          fields: [
            { labelHe: 'מזהה טננט', value: rawTid, highlight: true },
            { labelHe: 'בדיקת תקינות Webhook', value: pingOk ? 'עבר בהצלחה — הכתובת פעילה ומגיבה ✓' : `נכשל (${pingError})`, highlight: true },
            ...(kesherTerminalOk !== null
              ? [{ labelHe: 'סטטוס מסוף קשר', value: kesherTerminalOk ? 'מחובר ותקין ✓' : 'שגיאת חיבור לקשר' }]
              : []),
            { labelHe: 'כתובת Webhook להדבקה בקשר', value: webhookUrl, highlight: true },
            { labelHe: 'איפה מדביקים בקשר?', value: 'ultra.kesherhk.info ← הגדרות מסוף ← Webhook / כתובת התראות' },
          ],
        },
      ],
    };
  }

  if (funnel.id === 'kesher_sync_crm') {
    const timeframe = (params.answers.timeframe || '3months') as 'all' | 'year' | '3months' | 'week';
    const syncToCrm = params.answers.syncToCrm === 'yes';
    if (!guest) {
      ensureKesherInitialized(params.firebaseApp, params.tenantId);
    }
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
    const breakdown: Record<
      'CreditCard' | 'Bit' | 'Cash' | 'Check' | 'BankTransfer' | 'StandingOrder',
      { labelHe: string; count: number; amount: number }
    > = {
      CreditCard: { labelHe: 'אשראי', count: 0, amount: 0 },
      Bit: { labelHe: 'Bit', count: 0, amount: 0 },
      Cash: { labelHe: 'מזומן', count: 0, amount: 0 },
      Check: { labelHe: 'צ׳ק', count: 0, amount: 0 },
      BankTransfer: { labelHe: 'העברה בנקאית', count: 0, amount: 0 },
      StandingOrder: { labelHe: 'הוראת קבע', count: 0, amount: 0 },
    };

    const seenKeys = new Set<string>();
    let totalAmount = 0;
    let totalRecordsCount = 0;
    for (const tx of txs) {
      const parsedMethod = kesherService.parseTransactionPaymentMethod(tx);
      const rawTotal =
        tx.Total !== undefined
          ? tx.Total
          : tx.Sum !== undefined
            ? tx.Sum
            : tx.Amount !== undefined
              ? tx.Amount
              : tx.amount !== undefined
                ? tx.amount
                : 0;
      const parsedTotal =
        typeof rawTotal === 'number'
          ? rawTotal
          : parseFloat(String(rawTotal).replace(/[^0-9.-]/g, '') || '0');
      let amount = Number.isFinite(parsedTotal) ? parsedTotal : 0;
      if (tx.Service && (String(tx.Service).includes('הוראת קבע') || String(tx.Service).includes('דף תשלום'))) {
        amount = amount / 100;
      } else if (tx.Comment4 === 'שידור הוק' || tx.ObligationReference) {
        amount = amount / 100;
      } else if (amount >= 500 && Number.isInteger(amount) && !tx.doc_number && !tx.DocNumber && !tx.CopyDoc && !tx.OriginalDoc) {
        amount = amount / 100;
      }

      const docKey = String(tx.DocNumber || tx.doc_number || '').trim();
      const txKey = String(tx.NumTransaction || tx.TranId || tx.Id || '').trim();
      if (docKey) seenKeys.add(`doc:${docKey}`);
      if (txKey) seenKeys.add(`tx:${txKey}`);
      seenKeys.add(`amt:${Math.round(amount * 100)}`);

      totalAmount += amount;
      totalRecordsCount += 1;
      const bucket = breakdown[parsedMethod.method];
      if (bucket) {
        bucket.count += 1;
        bucket.amount += amount;
      }
    }

    // Merge local Firestore accounting_documents & mod_accounting_transactions (checks, cash, bank transfers, etc.)
    try {
      if (!params.firebaseApp) throw new Error('No firebaseApp');
      const db = getFirestore(params.firebaseApp);
      const tRef = doc(db, 'tenants', params.tenantId);
      const cutoffDate = new Date();
      if (timeframe === 'week') cutoffDate.setDate(cutoffDate.getDate() - 7);
      else if (timeframe === '3months') cutoffDate.setMonth(cutoffDate.getMonth() - 3);
      else if (timeframe === 'year') cutoffDate.setFullYear(cutoffDate.getFullYear() - 1);
      else cutoffDate.setFullYear(2020);
      const cutoffMs = cutoffDate.getTime();

      const classifyLocalMethod = (
        rawMethod: string
      ): 'CreditCard' | 'Bit' | 'Cash' | 'Check' | 'BankTransfer' | 'StandingOrder' => {
        const m = String(rawMethod || '').toLowerCase();
        if (m.includes('צ׳ק') || m.includes("צ'ק") || m.includes('שיק') || m.includes('check')) return 'Check';
        if (m.includes('מזומן') || m.includes('cash')) return 'Cash';
        if (m.includes('העברה') || m.includes('בנק') || m.includes('bank')) return 'BankTransfer';
        if (m.includes('bit') || m.includes('ביט')) return 'Bit';
        if (m.includes('הוראת קבע') || m.includes('הוק') || m.includes('standing')) return 'StandingOrder';
        return 'CreditCard';
      };

      const [docsSnap, localTxSnap] = await Promise.all([
        getDocs(query(collection(tRef, 'accounting_documents'), limit(150))),
        getDocs(query(collection(tRef, 'mod_accounting_transactions'), limit(150))),
      ]);

      const localCandidates: any[] = [];
      docsSnap.forEach((d: any) => localCandidates.push({ _id: d.id, ...(d.data() as any) }));
      localTxSnap.forEach((d: any) => {
        const data = d.data() as any;
        if (data?.type === 'expense') return;
        localCandidates.push({ _id: d.id, ...data });
      });

      for (const item of localCandidates) {
        const amt = Number(item.amountILS ?? item.amount ?? item.Total ?? 0);
        if (!Number.isFinite(amt) || amt <= 0) continue;
        const createdIso = String(item.createdAtIso || item.updatedAtIso || item.date || '');
        const createdMs = createdIso ? Date.parse(createdIso) : Date.now();
        if (Number.isFinite(createdMs) && createdMs < cutoffMs) continue;

        const dNum = String(item.docNumber || item.receiptNumber || '').trim();
        const rId = String(item.refId || item.paymentRef || '').trim();
        if (dNum && seenKeys.has(`doc:${dNum}`)) continue;
        if (rId && seenKeys.has(`tx:${rId}`)) continue;
        const methodKey = classifyLocalMethod(
          `${item.paymentMethodHe || ''} ${item.paymentMethod || ''} ${item.description || ''} ${item.descriptionHe || ''}`
        );
        // Avoid duplicating an already-synced CreditCard/Bit transaction with identical amount
        if ((methodKey === 'CreditCard' || methodKey === 'Bit') && seenKeys.has(`amt:${Math.round(amt * 100)}`)) {
          continue;
        }
        if (dNum) seenKeys.add(`doc:${dNum}`);
        if (rId) seenKeys.add(`tx:${rId}`);

        totalAmount += amt;
        totalRecordsCount += 1;
        const bucket = breakdown[methodKey];
        if (bucket) {
          bucket.count += 1;
          bucket.amount += amt;
        }
      }
    } catch (mergeErr) {
      console.warn('[kesher_sync_crm] Local Firestore merge skipped:', mergeErr);
    }

    const breakdownFields: SaritResultCardField[] = [
      { labelHe: 'סה״כ עסקאות שנשלפו', value: String(totalRecordsCount), highlight: true },
      { labelHe: 'סה״כ סכום כולל', value: `₪${totalAmount.toLocaleString('he-IL', { maximumFractionDigits: 2 })}`, highlight: true },
      ...(['CreditCard', 'Bit', 'Cash', 'Check', 'BankTransfer', 'StandingOrder'] as const).map((key) => {
        const entry = breakdown[key];
        return {
          labelHe: entry.labelHe,
          value: `${entry.count} עסקאות (₪${entry.amount.toLocaleString('he-IL', { maximumFractionDigits: 2 })})`,
        };
      }),
    ];

    const outputCards: SaritSprintResult['outputCards'] = [
      {
        titleHe: 'התפלגות יומן עסקאות קשר',
        badgeHe: `${totalRecordsCount} רשומות`,
        fields: breakdownFields,
      },
    ];

    let summaryHe = `נשלפו ${totalRecordsCount} עסקאות ממסוף קשר ויומן המשרד בסך ₪${totalAmount.toLocaleString('he-IL', { maximumFractionDigits: 2 })}.`;
    let warningHe: string | undefined;

    if (syncToCrm) {
      const db = params.firebaseApp ? getFirestore(params.firebaseApp) : undefined;
      const syncRes = await kesherService.syncCustomersToCRM(timeframe, undefined, db);
      if (syncRes.success) {
        summaryHe = `${summaryHe} סונכרנו ל-CRM: ${syncRes.createdContactsCount} לקוחות חדשים ו-${syncRes.updatedContactsCount} לקוחות עודכנו.`;
        outputCards.push({
          titleHe: 'תוצאות סנכרון ל-CRM',
          badgeHe: 'סונכרן',
          fields: [
            { labelHe: 'לקוחות חדשים שנוצרו', value: String(syncRes.createdContactsCount), highlight: true },
            { labelHe: 'לקוחות קיימים שעודכנו', value: String(syncRes.updatedContactsCount), highlight: true },
            { labelHe: 'עסקאות שעובדו', value: String(syncRes.totalTransactions) },
            ...(syncRes.message ? [{ labelHe: 'הודעת מערכת', value: syncRes.message }] : []),
          ],
        });
      } else {
        warningHe = syncRes.error || 'סנכרון הלקוחות ל-CRM נכשל.';
      }
    }

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: syncToCrm ? `נשלפו ${txs.length} וסונכרנו` : `נשלפו ${txs.length} עסקאות`,
      summaryHe,
      ...(warningHe ? { warningHe } : {}),
      collectedDataCards,
      outputCards,
    };
  }

  if (funnel.id === 'kesher_glossary_add') {
    const itemName = (params.answers.itemName || '').trim();
    const defaultPrice = Number(params.answers.defaultPrice || 0);
    const category = (params.answers.category || '').trim() || 'כללי';

    if (guest || !params.firebaseApp) {
      return {
        funnelId: funnel.id,
        module: funnel.module,
        titleHe: funnel.titleHe,
        mode: 'preview',
        badgeLabelHe: 'דרוש חיבור לשרת',
        summaryHe: 'הוספת פריט קבוע לגלוסרי הקבלות נשמרת בשרת הטננט. התחברי למשרד כדי לשמור.',
        collectedDataCards,
        outputCards: [],
      };
    }

    if (!itemName) {
      throw new Error('יש להזין שם פריט תקין לגלוסרי.');
    }
    if (!Number.isFinite(defaultPrice) || defaultPrice < 0) {
      throw new Error('יש להזין מחיר ברירת מחדל תקין (0 ומעלה).');
    }

    const db = getFirestore(params.firebaseApp);
    const effTenant = (params.tenantId || '').trim() || '_master';
    receiptGlossaryService.attachFirestore(db, effTenant);

    const savedItem = await receiptGlossaryService.saveOrUpdateItem({
      name: itemName,
      defaultPrice,
      category,
    });

    await setDoc(
      doc(db, 'tenants', effTenant, 'kesher_receipt_glossary', savedItem.id),
      JSON.parse(JSON.stringify(savedItem)),
      { merge: true }
    );

    return {
      funnelId: funnel.id,
      module: funnel.module,
      titleHe: funnel.titleHe,
      mode: 'executed',
      badgeLabelHe: 'נשמר בגלוסרי',
      summaryHe: `הפריט "${savedItem.name}" (₪${savedItem.defaultPrice}) נשמר בגלוסרי הקבלות תחת קטגוריה "${savedItem.category || category}".`,
      collectedDataCards,
      outputCards: [
        {
          titleHe: 'פריט חדש בגלוסרי הקבלות',
          badgeHe: savedItem.category || category,
          fields: [
            { labelHe: 'שם הפריט', value: savedItem.name, highlight: true },
            { labelHe: 'מחיר ברירת מחדל', value: `₪${savedItem.defaultPrice}`, highlight: true },
            { labelHe: 'קטגוריה', value: savedItem.category || category },
            { labelHe: 'מזהה פריט', value: savedItem.id },
          ],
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
  const checkPersistence = await persistCheckDetailsAndReminder({
    firebaseApp: params.firebaseApp,
    tenantId: params.tenantId,
    guest,
    answers: params.answers,
    amount,
    receiptRefId: String(res.achnasotId || ''),
    crmCollections,
  });

  const nedarimReceiptText = [
    `קבלה ידנית — נדרים פלוס`,
    `לקוח: ${params.answers.clientName || '—'}`,
    `סכום: ₪${amount.toLocaleString('he-IL')}`,
    `אמצעי תשלום: ${params.answers.paymentType || 'Cash'}`,
    params.answers.details ? `פירוט: ${params.answers.details}` : '',
    params.answers.checkNumber ? `צ׳ק #${params.answers.checkNumber} (בנק ${params.answers.bankName || '—'} סניף ${params.answers.branchNumber || '—'} חשבון ${params.answers.accountNumber || '—'})` : '',
    params.answers.checkDueDate ? `תאריך פירעון/הפקדה: ${params.answers.checkDueDate}` : '',
    res.achnasotId ? `מזהה תנועה: ${res.achnasotId}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    funnelId: funnel.id,
    module: funnel.module,
    titleHe: funnel.titleHe,
    mode: 'executed',
    badgeLabelHe: res.success ? 'הופקה קבלה בנדרים' : 'שגיאה',
    summaryHe: res.success
      ? res.message || 'הקבלה הופקה בהצלחה בנדרים פלוס!'
      : res.error || 'שגיאה בהפקת הקבלה בנדרים פלוס.',
    suggestedActions: [
      {
        labelHe: params.ownerPhone
          ? 'שלח קבלה לוואטסאפ של בעל הטננט'
          : 'שלח קבלה לוואטסאפ',
        subtitleHe: params.ownerPhone || 'פתיחת WhatsApp עם סיכום הקבלה',
        kind: 'whatsapp',
        url: buildReceiptOwnerWhatsappUrl(params.ownerPhone, nedarimReceiptText),
      },
      {
        labelHe: 'העתק סיכום קבלה',
        kind: 'copy',
        copyText: nedarimReceiptText,
      },
    ],
    collectedDataCards,
    outputCards: [
      {
        titleHe: 'אישור קבלה — נדרים פלוס',
        badgeHe: res.success ? 'הופקה' : 'שגיאה',
        fields: [
          { labelHe: 'מזהה תנועה', value: String(res.achnasotId || '—'), highlight: true },
          { labelHe: 'לקוח', value: params.answers.clientName || '—' },
          { labelHe: 'סטטוס', value: res.success ? 'הופקה בהצלחה' : res.error || 'נכשל' },
          ...(checkPersistence.savedToContact
            ? [{ labelHe: 'מסד נתונים לקוח', value: 'פרטי הצ׳ק והבנק נשמרו בכרטיס הלקוח', highlight: true }]
            : []),
          ...(checkPersistence.savedReminder
            ? [
                {
                  labelHe: 'תזכורת הפקדת צ׳ק',
                  value: params.answers.checkDueDate
                    ? `נשמרה תזכורת ל-${params.answers.checkDueDate}`
                    : 'נשמרה תזכורת להפקדת הצ׳ק',
                  highlight: true,
                },
              ]
            : []),
        ],
        copyText: nedarimReceiptText,
      },
    ],
  };
}
