import { collection, getDocs, limit, query, type Firestore } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import type { WorkerBundleDTO, WorkerQuickActionDTO } from '../types/kosWorkers.types';
import type { TenantDataGapItem, WorkerActionUsageRecord } from './workerUsageAndGapsService';
import type { WorkerUserProfile } from './workerUserProfileService';
import type { OfficeDeckCardItem, OfficeDeckDetailRow } from '../components/WorkerOfficeCardDeck';

export interface DynamicOfficeCardItem {
  action: WorkerQuickActionDTO;
  badgeHe?: string;
  badgeTone?: 'gap' | 'ai' | 'discovery' | 'habit';
  reasonHe?: string;
}

const DEFAULT_MAX_CARDS = 4;

export function resolveDynamicOfficeCards(params: {
  worker: WorkerBundleDTO;
  actions: WorkerQuickActionDTO[];
  usageMap: Record<string, WorkerActionUsageRecord>;
  gaps: TenantDataGapItem[];
  maxCards?: number;
}): DynamicOfficeCardItem[] {
  const { actions, usageMap, gaps, maxCards = DEFAULT_MAX_CARDS } = params;
  if (!Array.isArray(actions) || actions.length === 0 || maxCards <= 0) {
    return [];
  }

  const limitCount = Math.min(maxCards, actions.length);
  const selected: DynamicOfficeCardItem[] = [];
  const usedActionIds = new Set<string>();

  // Layer 1: Actions matching tenant gaps (highest priority)
  const sortedGaps = [...gaps].sort((a, b) => b.priority - a.priority);
  for (const gap of sortedGaps) {
    if (selected.length >= limitCount) break;
    if (!gap.targetToolType) continue;

    const matchingAction = actions.find(
      (a) => a.toolType === gap.targetToolType && !usedActionIds.has(a.id)
    );
    if (matchingAction) {
      usedActionIds.add(matchingAction.id);
      selected.push({
        action: matchingAction,
        badgeHe: 'חסר להפעלה',
        badgeTone: 'gap',
        reasonHe: gap.titleHe,
      });
    }
  }

  // Layer 2: Actions with highest usageCount (habit)
  const habitCandidates = actions
    .filter((a) => !usedActionIds.has(a.id) && (usageMap[a.id]?.usageCount ?? 0) > 0)
    .sort((a, b) => {
      const countDiff = (usageMap[b.id]?.usageCount ?? 0) - (usageMap[a.id]?.usageCount ?? 0);
      if (countDiff !== 0) return countDiff;
      return (usageMap[b.id]?.lastUsedAtIso ?? '').localeCompare(
        usageMap[a.id]?.lastUsedAtIso ?? ''
      );
    });

  for (const candidate of habitCandidates) {
    if (selected.length >= limitCount) break;
    usedActionIds.add(candidate.id);
    selected.push({
      action: candidate,
      badgeHe: 'בשימוש קבוע',
      badgeTone: 'habit',
      reasonHe: candidate.promptHint?.trim()
        ? candidate.promptHint.trim().slice(0, 55)
        : 'פעולה זמינה להפעלה מהירה',
    });
  }

  // Layer 3: Up to 1 unseen action (discovery)
  let hasDiscoveryCard = false;
  if (selected.length < limitCount) {
    const unseenAction = actions.find(
      (a) => !usedActionIds.has(a.id) && !usageMap[a.id]
    );
    if (unseenAction) {
      usedActionIds.add(unseenAction.id);
      hasDiscoveryCard = true;
      selected.push({
        action: unseenAction,
        badgeHe: 'כדאי להכיר',
        badgeTone: 'discovery',
        reasonHe: 'כלי חדש שעדיין לא הפעלת במשרד',
      });
    }
  }

  // Layer 4: Remaining slots filled in order from actions
  let assignedAiRecommendation = false;
  for (const action of actions) {
    if (selected.length >= limitCount) break;
    if (usedActionIds.has(action.id)) continue;

    usedActionIds.add(action.id);
    if (!hasDiscoveryCard && !assignedAiRecommendation) {
      assignedAiRecommendation = true;
      selected.push({
        action,
        badgeHe: 'מומלץ עכשיו',
        badgeTone: 'ai',
        reasonHe: 'התאמה חכמה לזרימת העבודה שלך',
      });
    } else {
      selected.push({
        action,
      });
    }
  }

  return selected;
}

export function buildDynamicActionDeckCards(params: {
  worker: WorkerBundleDTO;
  actions: WorkerQuickActionDTO[];
  usageMap: Record<string, WorkerActionUsageRecord>;
  gaps: TenantDataGapItem[];
  getCompactLabel: (action: WorkerQuickActionDTO) => string;
}): OfficeDeckCardItem[] {
  const { worker, actions, usageMap, gaps, getCompactLabel } = params;
  if (!Array.isArray(actions) || actions.length === 0) return [];

  const primary = worker.theme?.primaryHex || '#0284c7';
  const secondary = worker.theme?.secondaryHex || '#059669';
  const accent = worker.theme?.accentHex || '#d97706';

  const findByToolOrKw = (toolTypes: string[], kws: string[]) =>
    actions.find((a) => toolTypes.includes(a.toolType)) ||
    actions.find((a) => kws.some((kw) => `${a.labelHe} ${a.id}`.includes(kw)));

  const isFinanceWorker =
    worker.workerId.includes('sarit') ||
    worker.commercial?.agentId === 'accounting_agent' ||
    actions.some((a) => a.toolType === 'expenses_tracker');

  if (isFinanceWorker) {
    const receiptAct = findByToolOrKw(['receipt_issue'], ['קבלה', 'חשבונית']) || actions[0];
    const paymentAct = findByToolOrKw(['payment_request'], ['גבייה', 'קישור תשלום', 'תשלום']) || actions[0];
    const crmAct = findByToolOrKw(['crm_pipeline'], ['לקוחות', 'crm', 'CRM']) || actions[0];
    const expenseAct = findByToolOrKw(['expenses_tracker'], ['הוצא', 'ספק']) || actions[0];
    const otherActs = actions.filter(
      (a) => ![receiptAct.id, paymentAct.id, crmAct.id, expenseAct.id].includes(a.id)
    );
    const ranked = resolveDynamicOfficeCards({ worker, actions, usageMap, gaps, maxCards: 6 });
    const topRec = ranked[0]?.action || receiptAct;
    const gapAct = ranked.find((r) => r.badgeTone === 'gap')?.action || otherActs[0] || actions[0];

    const compactRecLabel = (act: WorkerQuickActionDTO) => {
      const lbl = getCompactLabel(act);
      return lbl.length > 22 ? lbl.slice(0, 21).trim() : lbl;
    };

    return [
      {
        id: `act_card_receipt_${receiptAct.id}`,
        titleHe: 'הפקת קבלה / חשבונית',
        valueHe: 'מזומן · צ׳ק · העברה · שליחה',
        accentHex: '#10b981',
        actionId: receiptAct.id,
        detailRows: [
          { id: 'r_issue', titleHe: 'הפקת קבלה / חשבונית', metaHe: 'מזומן · צ׳ק · העברה · צילום חכם', badgeHe: 'בצע', actionId: receiptAct.id },
          { id: 'r_quote', titleHe: 'הפקת הצעת מחיר / הזמנה', metaHe: 'מתורגם לעמוד סליקה ותשלום', badgeHe: 'בצע', actionId: 'qa_sarit_kesher_funnel' },
          { id: 'r_send', titleHe: 'שליחת קבלה קיימת ללקוח', metaHe: 'בחירת לקוח ושליחה בוואטסאפ', badgeHe: 'בצע', actionId: crmAct.id },
        ],
      },
      {
        id: `act_card_payment_${paymentAct.id}`,
        titleHe: 'גביית תשלום וקישור',
        valueHe: 'קישור · אשראי · וואטסאפ',
        accentHex: accent,
        actionId: paymentAct.id,
        detailRows: [
          { id: 'p_link', titleHe: 'יצירת קישור תשלום ללקוח', metaHe: 'אשראי / ביט · דף סליקה חי', badgeHe: 'בצע', actionId: paymentAct.id },
          { id: 'p_wa', titleHe: 'דרישת תשלום מהירה בוואטסאפ', metaHe: 'הודעה מוכנה לשליחה', badgeHe: 'בצע', actionId: paymentAct.id },
          { id: 'p_funnel', titleHe: 'דף גבייה ומכירה מהיר', metaHe: 'תשלום מיידי מלקוח', badgeHe: 'בצע', actionId: paymentAct.id },
        ],
      },
      {
        id: `act_card_crm_${crmAct.id}`,
        titleHe: 'ניהול לקוחות CRM',
        valueHe: 'איתור · תיוג · מסמכים',
        accentHex: secondary,
        actionId: crmAct.id,
        detailRows: [
          { id: 'c_manage', titleHe: 'צפייה וניהול כרטיסי לקוח', metaHe: 'היסטוריית תשלומים וקבלות', badgeHe: 'בצע', actionId: crmAct.id },
          { id: 'c_send', titleHe: 'שליחת מסמך ללקוח מה-CRM', metaHe: 'קבלה / דרישת תשלום', badgeHe: 'בצע', actionId: crmAct.id },
          { id: 'c_email', titleHe: 'שליחת מייל ללקוח (KosMail)', metaHe: 'אימייל מעוצב + שמירה ב-CRM', badgeHe: 'בצע', actionId: crmAct.id },
          { id: 'c_seg', titleHe: 'פילוח לקוחות וסגמנטים', metaHe: 'לידים חמים ומשלמים', badgeHe: 'בצע', actionId: crmAct.id },
        ],
      },
      {
        id: `act_card_expense_${expenseAct.id}`,
        titleHe: 'תיעוד הוצאות וספקים',
        valueHe: 'סריקה · ספקים · מעקב',
        accentHex: primary,
        actionId: expenseAct.id,
        detailRows: [
          { id: 'e_new', titleHe: 'תיעוד הוצאה עסקית חדשה', metaHe: 'שמירה בספר ההוצאות', badgeHe: 'בצע', actionId: expenseAct.id },
          { id: 'e_scan', titleHe: 'סריקת חשבונית ספק', metaHe: 'חילוץ סכום, תאריך וספק', badgeHe: 'בצע', actionId: expenseAct.id },
          { id: 'e_sup', titleHe: 'מעקב ספקים ותשלומים', metaHe: 'סיכום הוצאות לפי ספק', badgeHe: 'בצע', actionId: expenseAct.id },
        ],
      },
      {
        id: `act_card_rec_${topRec.id}`,
        titleHe: 'מומלץ עכשיו',
        valueHe: compactRecLabel(topRec),
        accentHex: '#10b981',
        actionId: topRec.id,
        detailRows: ranked.slice(0, 5).map((r, idx) => ({
          id: `rec_${idx}_${r.action.id}`,
          titleHe: getCompactLabel(r.action),
          metaHe: r.reasonHe || r.action.promptHint?.slice(0, 55),
          badgeHe: r.badgeTone === 'gap' ? 'השלם' : 'בצע',
          actionId: r.action.id,
        })),
      },
      {
        id: `act_card_tools_${gapAct.id}`,
        titleHe: 'דורש השלמה וכלים',
        valueHe:
          gaps.length === 1
            ? 'משימה אחת פתוחה'
            : gaps.length > 1
              ? `${gaps.length} משימות פתוחות`
              : 'בדיקות · אשראי · שגיאות',
        hasDot: gaps.length > 0,
        accentHex: '#fb7185',
        actionId:
          gaps[0]?.gapId === 'missing_business_profile' ? '__business_profile__' : gapAct.id,
        detailRows: [
          ...gaps.slice(0, 3).map((g, idx) => {
            const isBusinessProfileGap = g.gapId === 'missing_business_profile';
            const matched = g.targetToolType
              ? actions.find((a) => a.toolType === g.targetToolType)
              : undefined;
            return {
              id: isBusinessProfileGap ? 'gap_missing_business_profile' : `gap_${g.gapId}_${idx}`,
              titleHe: g.titleHe,
              metaHe: 'זוהה כפער לשיפור במשרד',
              badgeHe: 'השלם',
              actionId: isBusinessProfileGap ? '__business_profile__' : (matched || gapAct).id,
            };
          }),
          ...otherActs.slice(0, 4).map((a) => ({
            id: `tool_${a.id}`,
            titleHe: getCompactLabel(a),
            metaHe: a.promptHint?.slice(0, 55),
            badgeHe: 'פתח',
            actionId: a.id,
          })),
        ].slice(0, 5),
      },
    ];
  }

  // Generic 6-card layout for non-finance workers
  const ranked = resolveDynamicOfficeCards({ worker, actions, usageMap, gaps, maxCards: 6 });
  return ranked.map((r, idx) => ({
    id: `gen_act_${r.action.id}_${idx}`,
    titleHe: getCompactLabel(r.action),
    valueHe: r.badgeHe || 'מהיר · חכם · שמור',
    accentHex: r.action.borderHex || accent,
    hasDot: r.badgeTone === 'gap',
    actionId: r.action.id,
    detailRows: [
      {
        id: `run_${r.action.id}`,
        titleHe: r.action.labelHe,
        metaHe: r.reasonHe || r.action.promptHint?.slice(0, 60),
        badgeHe: 'בצע עכשיו',
        actionId: r.action.id,
      },
    ],
  }));
}

interface IntentRule {
  keywords: string[];
  toolTypes: string[];
}

const INTENT_RULES: IntentRule[] = [
  {
    keywords: ['קבלה', 'חשבונית'],
    toolTypes: ['receipt_issue'],
  },
  {
    keywords: ['תשלום', 'סליקה', 'גבייה', 'נדרים'],
    toolTypes: ['payment_request'],
  },
  {
    keywords: ['הוצאה', 'הוצאות'],
    toolTypes: ['expenses_tracker'],
  },
  {
    keywords: ['ליד', 'לידים', 'לקוח', 'לקוחות', 'crm'],
    toolTypes: ['crm_pipeline'],
  },
  {
    keywords: ['וואטסאפ', 'קהילה'],
    toolTypes: ['whatsapp_automation'],
  },
  {
    keywords: ['נחיתה', 'דף'],
    toolTypes: ['landing_page'],
  },
  {
    keywords: ['מחקר', 'מתחרים'],
    toolTypes: ['market_research'],
  },
  {
    keywords: ['מותג', 'עיצוב', 'נכסים'],
    toolTypes: ['visual_upgrade'],
  },
];

export function matchIntentToWorkerAction(
  queryOrReply: string,
  actions: WorkerQuickActionDTO[]
): WorkerQuickActionDTO | null {
  if (!queryOrReply || !Array.isArray(actions) || actions.length === 0) {
    return null;
  }

  const normalizedQuery = queryOrReply.trim().toLowerCase();
  if (!normalizedQuery) return null;

  let bestAction: WorkerQuickActionDTO | null = null;
  let bestScore = 0;

  for (const action of actions) {
    let score = 0;
    const toolTypeLower = String(action.toolType || '').toLowerCase();
    const labelLower = String(action.labelHe || '').toLowerCase();
    const hintLower = String(action.promptHint || '').toLowerCase();
    const combinedActionText = `${toolTypeLower} ${labelLower} ${hintLower}`;

    for (const rule of INTENT_RULES) {
      const matchedKeywords = rule.keywords.filter((kw) => normalizedQuery.includes(kw));
      if (matchedKeywords.length === 0) continue;

      if (rule.toolTypes.includes(toolTypeLower)) {
        score += matchedKeywords.length * 10;
      }

      for (const kw of matchedKeywords) {
        if (labelLower.includes(kw)) score += 4;
        if (hintLower.includes(kw)) score += 2;
      }
    }

    // Direct token overlap against action labelHe / promptHint / toolType
    const tokens = normalizedQuery.split(/[\s,.;:!?()\-_/]+/).filter((t) => t.length >= 2);
    for (const token of tokens) {
      if (labelLower.includes(token)) score += 3;
      if (hintLower.includes(token)) score += 1;
      if (combinedActionText.includes(token)) score += 1;
    }

    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }

  return bestScore > 0 ? bestAction : null;
}

const NEXT_STEP_TOOL_MAP: Record<string, string[]> = {
  payment_request: ['receipt_issue', 'crm_pipeline'],
  receipt_issue: ['expenses_tracker', 'crm_pipeline'],
  landing_page: ['whatsapp_automation', 'crm_pipeline'],
  market_research: ['landing_page', 'visual_upgrade'],
  visual_upgrade: ['landing_page', 'whatsapp_automation'],
  crm_pipeline: ['whatsapp_automation', 'payment_request'],
  whatsapp_automation: ['crm_pipeline', 'landing_page'],
  expenses_tracker: ['receipt_issue', 'payment_request'],
};

export function getNextSuggestedAction(
  completedAction: WorkerQuickActionDTO,
  actions: WorkerQuickActionDTO[]
): WorkerQuickActionDTO | null {
  if (!completedAction || !Array.isArray(actions) || actions.length === 0) {
    return null;
  }

  const candidateToolTypes = NEXT_STEP_TOOL_MAP[completedAction.toolType] || [];
  for (const nextToolType of candidateToolTypes) {
    const match = actions.find(
      (a) => a.toolType === nextToolType && a.id !== completedAction.id
    );
    if (match) {
      return match;
    }
  }

  return null;
}

/**
 * Fetches real tenant analytics cards for authenticated users (never shown to guests).
 * Returns 4 smart non-clickable metric cards matching the worker's domain.
 */
export async function fetchTenantWorkerAnalyticsCards(params: {
  db?: Firestore;
  tenantId: string;
  worker: WorkerBundleDTO;
  userProfile?: WorkerUserProfile | null;
  usageMap?: Record<string, WorkerActionUsageRecord>;
}): Promise<OfficeDeckCardItem[]> {
  const { db, tenantId, worker, userProfile, usageMap } = params;
  const secondary = worker.theme?.secondaryHex || '#38bdf8';
  const accent = worker.theme?.accentHex || '#fbbf24';
  const primary = worker.theme?.primaryHex || '#10b981';

  const completedCount =
    Object.values(userProfile?.actionStats || {}).reduce(
      (sum, s) => sum + (s?.completedCount || s?.startedCount || 0),
      0
    ) || Object.values(usageMap || {}).reduce((sum, u) => sum + (u?.usageCount || 0), 0);

  const isFinanceWorker =
    worker.workerId.includes('sarit') ||
    worker.commercial?.agentId === 'accounting_agent' ||
    worker.quickServerActions.some((a) => a.toolType === 'expenses_tracker');

  let mediaCount = 0;
  let expensesTotal = 0;
  let expensesCount = 0;
  let unpaidCount = 0;
  let contactsCount = 0;
  let pagesCount = 0;

  let mediaRows: OfficeDeckDetailRow[] = [];
  let expenseRows: OfficeDeckDetailRow[] = [];
  let unpaidRows: OfficeDeckDetailRow[] = [];
  let contactRows: OfficeDeckDetailRow[] = [];
  let pageRows: OfficeDeckDetailRow[] = [];

  let formDocs: any[] = [];
  let formSubmissionRows: OfficeDeckDetailRow[] = [];
  let accountingDocs: any[] = [];
  let paymentRequestDocs: any[] = [];
  let kesherTxDocs: any[] = [];
  let liveKesherTxList: any[] = [];
  let checkReminderDocs: any[] = [];

  if (db && tenantId) {
    const safeCount = async (collName: string) => {
      try {
        const snap = await getDocs(query(collection(db, 'tenants', tenantId, collName), limit(100)));
        return snap.docs;
      } catch {
        return [];
      }
    };

    const safeRootContacts = async () => {
      if (tenantId !== '_master') return [];
      try {
        const snap = await getDocs(query(collection(db, 'contacts'), limit(100)));
        return snap.docs;
      } catch {
        return [];
      }
    };

    const [mediaDocs, businessExpenseDocs, legacyExpenseDocs, loadedAccountingDocs, loadedPaymentRequestDocs, loadedKesherTxDocs, tenantContactDocs, rootContactDocs, pageDocs, loadedFormDocs, loadedCheckReminderDocs] = await Promise.all([
      safeCount('media_items'),
      isFinanceWorker ? safeCount('business_expenses') : Promise.resolve([]),
      isFinanceWorker ? safeCount('expenses') : Promise.resolve([]),
      isFinanceWorker ? safeCount('accounting_documents') : Promise.resolve([]),
      isFinanceWorker ? safeCount('payment_requests') : Promise.resolve([]),
      isFinanceWorker ? safeCount('kesher_transactions') : Promise.resolve([]),
      safeCount('contacts'),
      safeRootContacts(),
      !isFinanceWorker ? safeCount('pages') : Promise.resolve([]),
      !isFinanceWorker ? safeCount('mod_forms') : Promise.resolve([]),
      isFinanceWorker ? safeCount('check_deposit_reminders') : Promise.resolve([]),
    ]);
    accountingDocs = loadedAccountingDocs;
    paymentRequestDocs = loadedPaymentRequestDocs;
    kesherTxDocs = loadedKesherTxDocs;
    checkReminderDocs = loadedCheckReminderDocs;

    if (isFinanceWorker) {
      try {
        const now = new Date();
        const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
        const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
        const fmt = (d: Date) =>
          `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
        let idToken = '';
        try {
          const auth = getAuth();
          if (auth.currentUser) idToken = await auth.currentUser.getIdToken();
        } catch {}
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (idToken) headers.Authorization = `Bearer ${idToken}`;
        const kResp = await fetch(
          `/api/kesher-proxy?target=connect&tenantId=${encodeURIComponent(tenantId)}`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              Json: {
                func: 'GetTrans',
                format: 'json',
                fromDate: fmt(sixtyDaysAgo),
                toDate: fmt(tomorrow),
              },
              format: 'json',
            }),
          }
        );
        if (kResp.ok) {
          const kData = await kResp.json();
          const extractList = (obj: any): any[] => {
            if (!obj) return [];
            if (typeof obj === 'string') {
              const t = obj.trim();
              if (t.startsWith('[') || t.startsWith('{')) {
                try { return extractList(JSON.parse(t)); } catch { return []; }
              }
              return [];
            }
            if (Array.isArray(obj)) return obj.filter((x) => x && typeof x === 'object');
            for (const f of ['Data', 'data', 'GetTransResult', 'Result', 'd']) {
              if (typeof obj[f] === 'string' && obj[f].trim().length > 1) {
                const res = extractList(obj[f]);
                if (res.length > 0) return res;
              }
            }
            for (const cand of [obj.GetTransResult, obj.Result, obj.d, obj.Transaction, obj.Transactions, obj.Table, obj.Rows, obj.data, obj.Data]) {
              if (Array.isArray(cand) && cand.length > 0) return cand;
              if (cand && typeof cand === 'object' && (cand.DocNumber || cand.TransactionId || cand.Total || cand.Amount)) return [cand];
            }
            return [];
          };
          liveKesherTxList = extractList(kData);
        }
      } catch {}
    }
    const seenExpenseIds = new Set<string>();
    const expenseDocs = [...businessExpenseDocs, ...legacyExpenseDocs].filter((d) => {
      if (seenExpenseIds.has(d.id)) return false;
      seenExpenseIds.add(d.id);
      return true;
    });
    formDocs = loadedFormDocs;

    if (!isFinanceWorker && formDocs.length > 0) {
      const subFetches = await Promise.all(
        formDocs.slice(0, 8).map(async (fDoc) => {
          try {
            const fData = fDoc.data() as Record<string, any>;
            const fTitle = String(fData?.title || fDoc.id);
            const subSnap = await getDocs(
              query(collection(db, 'tenants', tenantId, 'mod_forms', fDoc.id, 'submissions'), limit(10))
            );
            return subSnap.docs.map((sDoc) => {
              const sData = sDoc.data() as Record<string, any>;
              const answers = (sData?.answers || sData || {}) as Record<string, any>;
              const submitter =
                answers.conta_name ||
                answers.name ||
                answers.fullName ||
                Object.values(answers).find((v) => typeof v === 'string' && v.trim().length > 1) ||
                'גולש';
              const phone = answers.conta_phone || answers.phone || '';
              return {
                id: `sub_${fDoc.id}_${sDoc.id}`,
                titleHe: `מילוי טופס: ${String(submitter)}`,
                metaHe: [fTitle, phone ? String(phone) : undefined].filter(Boolean).join(' · '),
                badgeHe: 'הגשת טופס',
                progressPct: 100,
                url: `/?formId=${encodeURIComponent(fDoc.id)}`,
                _ts: String(sData?.submittedAt || sData?.createdAt || ''),
              };
            });
          } catch {
            return [];
          }
        })
      );
      formSubmissionRows = subFetches
        .flat()
        .sort((a, b) => (b._ts || '').localeCompare(a._ts || ''))
        .map(({ _ts, ...row }) => row);
    }

    const seenContactIds = new Set<string>();
    const contactDocs = [...tenantContactDocs, ...rootContactDocs].filter((d) => {
      if (seenContactIds.has(d.id)) return false;
      seenContactIds.add(d.id);
      return true;
    });

    mediaCount = mediaDocs.length;
    mediaRows = mediaDocs.slice(0, 12).map((d) => {
      const data = d.data() as Record<string, any>;
      return {
        id: d.id,
        titleHe: String(data?.name || 'קובץ במאגר'),
        metaHe: data?.folderId === 'expenses' ? 'תיקיית הוצאות' : data?.type ? String(data.type) : undefined,
        url: data?.url ? String(data.url) : undefined,
      };
    });

    expensesCount = expenseDocs.length;
    for (const d of expenseDocs) {
      const data = d.data() as Record<string, any>;
      const amt = Number(data?.amountILS || data?.amount || 0);
      if (Number.isFinite(amt)) expensesTotal += amt;
      const supplier = String(data?.supplierName || data?.categoryHe || 'הוצאה עסקית');
      const paidLabel =
        data?.isPaid === false
          ? 'לא שולם'
          : data?.paymentMethod
            ? `שולם (${data.paymentMethod}${data?.cardLast4 ? ` ••••${data.cardLast4}` : ''})`
            : undefined;
      const row: OfficeDeckDetailRow = {
        id: d.id,
        titleHe: supplier,
        metaHe: [data?.categoryHe, paidLabel, data?.invoiceDate || (data?.createdAtIso ? String(data.createdAtIso).slice(0, 10) : undefined)].filter(Boolean).join(' · ') || undefined,
        badgeHe: Number.isFinite(amt) && amt > 0 ? `₪${amt.toLocaleString('he-IL')}` : undefined,
        url: data?.invoiceFileUrl ? String(data.invoiceFileUrl) : undefined,
      };
      expenseRows.push(row);
      if (data?.isPaid === false) {
        unpaidCount += 1;
        unpaidRows.push(row);
      }
    }

    contactsCount = contactDocs.length;
    contactRows = contactDocs.slice(0, 12).map((d) => {
      const data = d.data() as Record<string, any>;
      const phone = data?.conta_phone || data?.phone || data?.kosun_crm_phone;
      const name = data?.conta_name || data?.name || data?.fullName || phone || 'איש קשר';
      return {
        id: d.id,
        titleHe: String(name),
        metaHe: [phone, data?.email, data?.lead_source || data?.community || data?.city]
          .filter(Boolean)
          .join(' · ') || undefined,
        badgeHe: data?.stage ? String(data.stage) : data?.contact_type ? String(data.contact_type) : undefined,
      };
    });

    const formRows: OfficeDeckDetailRow[] = formDocs.slice(0, 12).map((d) => {
      const data = d.data() as Record<string, any>;
      const views = Number(data?.viewsCount || 0);
      const subs = Number(data?.submissionsCount || 0);
      return {
        id: d.id,
        titleHe: String(data?.title || d.id),
        metaHe: `טופס · ${views} צפיות · ${subs} הגשות`,
        badgeHe: data?.status === 'published' || data?.status === 'active' ? 'טופס חי' : 'טיוטה',
        url: `/?formId=${encodeURIComponent(d.id)}`,
      };
    });

    pagesCount = pageDocs.length + formDocs.length;
    pageRows = [
      ...formRows,
      ...pageDocs.slice(0, 12).map((d) => {
        const data = d.data() as Record<string, any>;
        return {
          id: d.id,
          titleHe: String(data?.title || data?.name || d.id),
          metaHe: data?.slug ? `/${data.slug}` : undefined,
          badgeHe: data?.published ? 'פעיל' : 'טיוטה',
        };
      }),
    ].slice(0, 14);
  }

  // Collect ALL real worker conversations (newest first) so badge & list match reality
  const convList: Array<Record<string, any> & { docId: string }> = [];
  const convMap = new Map<string, Record<string, any>>();
  if (db && tenantId) {
    try {
      const convSnap = await getDocs(
        query(collection(db, 'tenants', tenantId, 'worker_conversations'), limit(100))
      );
      for (const d of convSnap.docs) {
        const data = d.data() as Record<string, any>;
        if (data?.workerId !== worker.workerId || !data?.actionId) continue;
        convList.push({ ...data, docId: d.id });
        const prev = convMap.get(String(data.actionId));
        if (!prev || String(data.updatedAtIso || '') > String(prev.updatedAtIso || '')) {
          convMap.set(String(data.actionId), data);
        }
      }
      convList.sort((a, b) => String(b.updatedAtIso || '').localeCompare(String(a.updatedAtIso || '')));
    } catch {}
  }

  const actionById = new Map((worker.quickServerActions || []).map((a) => [a.id, a]));

  const createdFormActionRows: OfficeDeckDetailRow[] = !isFinanceWorker
    ? formDocs.map((d) => {
        const data = d.data() as Record<string, any>;
        const views = Number(data?.viewsCount || 0);
        const subs = Number(data?.submissionsCount || 0);
        return {
          id: `form_created_${d.id}`,
          titleHe: `טופס שנוצר: ${String(data?.title || d.id)}`,
          metaHe: `${views} צפיות · ${subs} הגשות`,
          badgeHe: 'טופס חי · פתח',
          progressPct: 100,
          url: `/?formId=${encodeURIComponent(d.id)}`,
        };
      })
    : [];

  const convActionRows: OfficeDeckDetailRow[] = convList.map((conv) => {
    const act = actionById.get(String(conv.actionId));
    const pct = Number(conv.progressPercent || 0);
    const progressPct = conv.completed ? 100 : Math.max(10, Math.min(99, pct));
    const stepNum = Number(conv.stepIndex || 0) + 1;
    const total = Number(conv.totalSteps || 1);
    return {
      id: `conv_${conv.docId}`,
      actionId: String(conv.actionId),
      titleHe: act?.labelHe || String(conv.actionLabelHe || conv.actionId),
      metaHe: conv.outputSummary ? String(conv.outputSummary).slice(0, 68) : act?.promptHint?.slice(0, 58),
      badgeHe: conv.completed ? 'הושלם · פתח' : `שלב ${stepNum}/${total} · המשך`,
      progressPct,
    };
  });

  const financeDocRows: OfficeDeckDetailRow[] = isFinanceWorker
    ? [
        ...accountingDocs
          .filter((d) => {
            const data = d.data();
            return data?.status !== 'issued_draft' && !String(data?.docNumber || '').startsWith('KOS-');
          })
          .slice(0, 10)
          .map((d) => {
          const data = d.data();
          const url =
            typeof data?.docUrl === 'string' && data.docUrl
              ? data.docUrl
              : typeof data?.receiptUrl === 'string' && data.receiptUrl
                ? data.receiptUrl
                : undefined;
          return {
            id: `acct_${d.id}`,
            actionId: 'qa_sarit_receipt_issue',
            titleHe: `${String(data?.docTypeHe || 'קבלה')} #${String(data?.docNumber || d.id)} — ${String(data?.clientNameHe || 'לקוח')}`,
            metaHe: `₪${Number(data?.amountILS || 0).toLocaleString('he-IL')} · ${String(data?.paymentMethodHe || '')} · ${String(data?.descriptionHe || '')}`,
            badgeHe: 'הושלם · פתח',
            progressPct: 100,
            ...(url ? { url } : {}),
          };
        }),
        ...paymentRequestDocs.slice(0, 10).map((d) => {
          const data = d.data();
          return {
            id: `pr_${d.id}`,
            actionId: 'qa_sarit_payment_request',
            titleHe: `דרישת תשלום: ${String(data?.serviceTitleHe || d.id)} — ${String(data?.clientNameHe || 'כללי')}`,
            metaHe: `₪${Number(data?.amountILS || 0).toLocaleString('he-IL')}`,
            badgeHe: 'הושלם · פתח',
            progressPct: 100,
            url: typeof data?.paymentUrl === 'string' ? data.paymentUrl : undefined,
          };
        }),
        ...kesherTxDocs.slice(0, 10).map((d) => {
          const data = d.data();
          return {
            id: `kesher_${d.id}`,
            actionId: 'qa_sarit_kesher_funnel',
            titleHe: `קבלה / עסקה #${String(data?.transactionId || d.id)} — ${String(data?.clientName || 'לקוח')}`,
            metaHe: `₪${Number(data?.amount || 0).toLocaleString('he-IL')} · ${String(data?.paymentMethod || '')}`,
            badgeHe: 'הושלם · פתח',
            progressPct: 100,
            url: typeof data?.receiptUrl === 'string' && data.receiptUrl ? data.receiptUrl : undefined,
          };
        }),
      ]
    : [];

  const realCompletedRows: OfficeDeckDetailRow[] = [
    ...financeDocRows,
    ...formSubmissionRows,
    ...createdFormActionRows,
    ...convActionRows,
  ];

  const unstartedActionRows: OfficeDeckDetailRow[] = (worker.quickServerActions || [])
    .filter((act) => !convMap.has(act.id))
    .map((act) => ({
      id: act.id,
      actionId: act.id,
      titleHe: act.labelHe,
      metaHe: act.promptHint ? act.promptHint.slice(0, 58) : undefined,
      badgeHe: 'התחל תהליך',
      progressPct: 0,
    }));

  const actionRows: OfficeDeckDetailRow[] = [...realCompletedRows, ...unstartedActionRows];
  const realCompletedCount = realCompletedRows.length || completedCount;

  if (isFinanceWorker) {
    // 1. Income (הכנסות) — deduplicated across accounting_documents + kesher_transactions
    let incomeTotal = 0;
    const seenIncomeKeys = new Set<string>();
    const incomeRows: OfficeDeckDetailRow[] = [];

    for (const d of accountingDocs) {
      const data = d.data() as Record<string, any>;
      // Skip legacy dummy draft receipts (KOS-2026-...)
      if (data?.status === 'issued_draft' || String(data?.docNumber || '').startsWith('KOS-')) {
        continue;
      }
      const amt = Number(data?.amountILS || 0);
      const docNum = String(data?.docNumber || data?.kesherTransactionId || d.id).trim();
      if (docNum) seenIncomeKeys.add(docNum);
      if (Number.isFinite(amt) && amt > 0) incomeTotal += amt;
      let url =
        typeof data?.docUrl === 'string' && data.docUrl
          ? data.docUrl
          : typeof data?.receiptUrl === 'string' && data.receiptUrl
            ? data.receiptUrl
            : undefined;
      if (!url && docNum && liveKesherTxList.length > 0) {
        const matchedLive = liveKesherTxList.find((tx) => {
          const ids = [tx?.DocNumber, tx?.ReceiptNumber, tx?.TransactionId, tx?.NumTransaction, tx?.Id].map((v) =>
            String(v || '').trim()
          );
          return ids.includes(docNum);
        });
        if (matchedLive) {
          url =
            String(
              matchedLive?.DocumentsDetails?.DocumentDetails?.[0]?.PdfLink ||
                matchedLive?.DocumentsDetails?.DocumentDetails?.[0]?.PdfLinkCopy ||
                matchedLive?.CopyDoc ||
                matchedLive?.DocUrl ||
                matchedLive?.Url ||
                matchedLive?.PdfLink ||
                ''
            ).trim() || undefined;
        }
      }
      incomeRows.push({
        id: `inc_acct_${d.id}`,
        actionId: 'qa_sarit_receipt_issue',
        titleHe: `${String(data?.docTypeHe || 'קבלה')} #${docNum} — ${String(data?.clientNameHe || 'לקוח')}`,
        metaHe: [data?.paymentMethodHe, data?.descriptionHe].filter(Boolean).join(' · ') || undefined,
        badgeHe: `₪${amt.toLocaleString('he-IL')}`,
        ...(url ? { url } : {}),
      });
    }

    for (const d of kesherTxDocs) {
      const data = d.data() as Record<string, any>;
      const txKey = String(data?.transactionId || d.id).trim();
      if (txKey && seenIncomeKeys.has(txKey)) continue;
      if (txKey) seenIncomeKeys.add(txKey);
      const amt = Number(data?.amount || 0);
      if (Number.isFinite(amt) && amt > 0) incomeTotal += amt;
      const url = typeof data?.receiptUrl === 'string' && data.receiptUrl ? data.receiptUrl : undefined;
      incomeRows.push({
        id: `inc_kesher_${d.id}`,
        actionId: 'qa_sarit_kesher_funnel',
        titleHe: `עסקה #${txKey} — ${String(data?.clientName || 'לקוח')}`,
        metaHe: String(data?.paymentMethod || 'קשר'),
        badgeHe: `₪${amt.toLocaleString('he-IL')}`,
        ...(url ? { url } : {}),
      });
    }

    for (const tx of liveKesherTxList) {
      const txKey = String(tx?.DocNumber || tx?.ReceiptNumber || tx?.TransactionId || tx?.NumTransaction || tx?.Id || '').trim();
      if (!txKey || seenIncomeKeys.has(txKey)) continue;
      seenIncomeKeys.add(txKey);
      const rawTotal = Number(tx?.Total || tx?.Amount || 0);
      const amt = rawTotal > 0 ? (rawTotal >= 100 && !tx?.Amount ? rawTotal / 100 : rawTotal) : 0;
      if (Number.isFinite(amt) && amt > 0) incomeTotal += amt;
      const client =
        [tx?.FirstName, tx?.LastName].filter(Boolean).join(' ').trim() ||
        String(tx?.ClientName || tx?.CompanyName || 'לקוח');
      const url =
        String(
          tx?.DocumentsDetails?.DocumentDetails?.[0]?.PdfLink ||
            tx?.DocumentsDetails?.DocumentDetails?.[0]?.PdfLinkCopy ||
            tx?.CopyDoc ||
            tx?.DocUrl ||
            tx?.Url ||
            tx?.PdfLink ||
            ''
        ).trim() || undefined;
      incomeRows.push({
        id: `inc_live_${txKey}`,
        actionId: 'qa_sarit_kesher_funnel',
        titleHe: `קשר #${txKey} — ${client}`,
        metaHe: [tx?.ChargeOptionType || 'קשר חי', tx?.Comment].filter(Boolean).join(' · '),
        badgeHe: `₪${amt.toLocaleString('he-IL')}`,
        ...(url ? { url } : {}),
      });
    }

    // 2. Suppliers (ספקים) — aggregated from expenses
    const supplierMap = new Map<string, { name: string; total: number; count: number; latestUrl?: string }>();
    for (const row of expenseRows) {
      const sName = row.titleHe || 'ספק כללי';
      const amtMatch = Number(String(row.badgeHe || '').replace(/[^\d.]/g, '')) || 0;
      const prev = supplierMap.get(sName) || { name: sName, total: 0, count: 0 };
      prev.total += amtMatch;
      prev.count += 1;
      if (!prev.latestUrl && row.url) prev.latestUrl = row.url;
      supplierMap.set(sName, prev);
    }
    const supplierRows: OfficeDeckDetailRow[] = Array.from(supplierMap.values())
      .sort((a, b) => b.total - a.total)
      .map((s, idx) => ({
        id: `sup_${idx}_${s.name}`,
        actionId: 'qa_sarit_expenses_suppliers',
        titleHe: s.name,
        metaHe: `${s.count} חשבוניות / תנועות`,
        badgeHe: s.total > 0 ? `₪${s.total.toLocaleString('he-IL')}` : `${s.count}×`,
        ...(s.latestUrl ? { url: s.latestUrl } : {}),
      }));

    // 3. Growth & Positive Progress (נתון חיובי: אינטראקציות חיוביות, לידים, הכנסות)
    const leadsCount = contactRows.filter((c) => {
      const b = String(c.badgeHe || '').toLowerCase();
      return b.includes('ליד') || b.includes('lead') || b.includes('חדש') || b.includes('פעיל');
    }).length;
    const positiveCount = incomeRows.length + contactsCount + realCompletedCount;
    const growthRows: OfficeDeckDetailRow[] = [
      {
        id: 'growth_income',
        actionId: 'qa_sarit_receipt_issue',
        titleHe: `הכנסות מתועדות (${incomeRows.length} מסמכים)`,
        metaHe: 'קבלות ועסקאות שאושרו',
        badgeHe: `₪${incomeTotal.toLocaleString('he-IL')}`,
        progressPct: incomeRows.length > 0 ? 100 : 15,
      },
      {
        id: 'growth_contacts',
        titleHe: `אנשי קשר ולידים ב-CRM (${contactsCount})`,
        metaHe: leadsCount > 0 ? `${leadsCount} לידים פעילים במעקב` : 'מאגר לקוחות פעיל',
        badgeHe: `${contactsCount} אנשי קשר`,
        progressPct: contactsCount > 0 ? 100 : 20,
      },
      {
        id: 'growth_actions',
        titleHe: `פעולות שהושלמו אצל שרית (${realCompletedCount})`,
        metaHe: 'אינטראקציות והפקות מוצלחות',
        badgeHe: `${realCompletedCount} הושלמו`,
        progressPct: realCompletedCount > 0 ? 100 : 10,
      },
      {
        id: 'growth_cloud',
        titleHe: `מסמכים שמורים ב-KosCloud (${mediaCount})`,
        metaHe: 'ארכיון חשבוניות וקבלות',
        badgeHe: `${mediaCount} קבצים`,
        progressPct: mediaCount > 0 ? 100 : 15,
      },
      ...incomeRows.slice(0, 3),
    ];

    // 4. Needs Strengthening (מה שדורש התחזקות)
    const pendingCheckRows: OfficeDeckDetailRow[] = (checkReminderDocs || [])
      .filter((d) => (d.data() as Record<string, any>)?.status === 'pending')
      .map((d) => {
        const data = d.data() as Record<string, any>;
        return {
          id: `chk_${d.id}`,
          actionId: 'qa_sarit_receipt_issue',
          titleHe: `הפקדת צ׳ק #${String(data?.checkNumber || '')} — ${String(data?.clientName || 'לקוח')}`,
          metaHe: data?.dueDate ? `פירעון: ${data.dueDate}` : 'ממתין להפקדה',
          badgeHe: `₪${Number(data?.amountILS || 0).toLocaleString('he-IL')}`,
        };
      });

    const attentionRows: OfficeDeckDetailRow[] = [
      ...unpaidRows,
      ...pendingCheckRows,
      ...unstartedActionRows,
    ];
    const attentionCount = unpaidCount + pendingCheckRows.length + unstartedActionRows.length;

    // Exact 2x3 RTL layout:
    // Row 1: Right = הכנסות | Left = הוצאות
    // Row 2: Right = אנשי קשר | Left = ספקים
    // Row 3: Right = התקדמות וצמיחה | Left = דורש התחזקות
    return [
      {
        id: 'stat_income_total',
        titleHe: `הכנסות (${incomeRows.length})`,
        valueHe: `₪${incomeTotal.toLocaleString('he-IL')}`,
        accentHex: '#10b981',
        detailRows: incomeRows,
      },
      {
        id: 'stat_expenses_total',
        titleHe: `הוצאות (${expensesCount})`,
        valueHe: `₪${expensesTotal.toLocaleString('he-IL')}`,
        accentHex: '#f59e0b',
        detailRows: expenseRows,
      },
      {
        id: 'stat_crm_contacts',
        titleHe: 'אנשי קשר',
        valueHe: String(contactsCount),
        accentHex: secondary,
        detailRows: contactRows,
      },
      {
        id: 'stat_suppliers',
        titleHe: 'ספקים',
        valueHe: String(supplierRows.length),
        accentHex: primary,
        detailRows: supplierRows,
      },
      {
        id: 'stat_growth_positive',
        titleHe: 'התקדמות וצמיחה',
        valueHe: String(positiveCount),
        accentHex: '#34d399',
        detailRows: growthRows,
      },
      {
        id: 'stat_needs_attention',
        titleHe: 'דורש התחזקות',
        valueHe: String(attentionCount),
        hasDot: attentionCount > 0,
        accentHex: '#fb7185',
        detailRows: attentionRows,
      },
    ];
  }

  return [
    {
      id: 'stat_crm_contacts',
      titleHe: 'אנשי קשר ב-CRM',
      valueHe: String(contactsCount),
      accentHex: secondary,
      detailRows: contactRows,
    },
    {
      id: 'stat_pages',
      titleHe: 'עמודים ונכסים',
      valueHe: String(pagesCount),
      accentHex: accent,
      detailRows: pageRows,
    },
    {
      id: 'stat_cloud_assets',
      titleHe: 'קבצים ב-KosCloud',
      valueHe: String(mediaCount),
      accentHex: primary,
      detailRows: mediaRows,
    },
    {
      id: 'stat_completed',
      titleHe: 'פעולות שבוצעו',
      valueHe: String(realCompletedCount),
      accentHex: secondary,
      detailRows: actionRows,
    },
  ];
}
