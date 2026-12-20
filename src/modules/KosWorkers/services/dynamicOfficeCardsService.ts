import { collection, getDocs, limit, query, type Firestore } from 'firebase/firestore';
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
    const count = usageMap[candidate.id]?.usageCount ?? 0;
    usedActionIds.add(candidate.id);
    selected.push({
      action: candidate,
      badgeHe: 'בשימוש קבוע',
      badgeTone: 'habit',
      reasonHe: `הופעל ${count} פעמים`,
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

    const [mediaDocs, businessExpenseDocs, legacyExpenseDocs, loadedAccountingDocs, loadedPaymentRequestDocs, loadedKesherTxDocs, tenantContactDocs, rootContactDocs, pageDocs, loadedFormDocs] = await Promise.all([
      safeCount('media_items'),
      isFinanceWorker ? safeCount('business_expenses') : Promise.resolve([]),
      isFinanceWorker ? safeCount('expenses') : Promise.resolve([]),
      isFinanceWorker ? safeCount('accounting_documents') : Promise.resolve([]),
      isFinanceWorker ? safeCount('payment_requests') : Promise.resolve([]),
      isFinanceWorker ? safeCount('kesher_transactions') : Promise.resolve([]),
      !isFinanceWorker ? safeCount('contacts') : Promise.resolve([]),
      !isFinanceWorker ? safeRootContacts() : Promise.resolve([]),
      !isFinanceWorker ? safeCount('pages') : Promise.resolve([]),
      !isFinanceWorker ? safeCount('mod_forms') : Promise.resolve([]),
    ]);
    accountingDocs = loadedAccountingDocs;
    paymentRequestDocs = loadedPaymentRequestDocs;
    kesherTxDocs = loadedKesherTxDocs;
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
        ...accountingDocs.slice(0, 10).map((d) => {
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
    return [
      {
        id: 'stat_expenses_total',
        titleHe: `הוצאות (${expensesCount})`,
        valueHe: `₪${expensesTotal.toLocaleString('he-IL')}`,
        accentHex: secondary,
        detailRows: expenseRows.slice(0, 12),
      },
      {
        id: 'stat_unpaid',
        titleHe: 'ממתינות לתשלום',
        valueHe: String(unpaidCount),
        accentHex: accent,
        detailRows: unpaidRows.slice(0, 12),
      },
      {
        id: 'stat_cloud_docs',
        titleHe: 'מסמכים ב-KosCloud',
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
