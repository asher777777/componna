import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, query } from 'firebase/firestore';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  ExternalLink,
  FileText,
  HardDrive,
  Layers,
  Loader2,
  Phone,
  Play,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Upload,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useSystemConnection } from '../../../core/connection/SystemConnectionContext';
import { resolveActivePaymentProvider } from '../../../core/connection/paymentProviderResolver';
import { useHostCapabilities } from '../../../core/bridge/HostCapabilitiesContext';
import { SYSTEM_COLLECTIONS } from '../../../core/contracts/collections';
import type {
  BrandDna,
  BrandDnaContract,
  CrmGroupsContract,
  CrmGroupSummary,
  FormBuilderContract,
  FormItemSummary,
  LeadCaptureContract,
  PageBuilderContract,
  TenantRecord,
} from '../../../core/contracts';
import {
  askWorkerViaServer,
  extractCheckDetailsFromImage,
  extractInvoiceDetailsFromImage,
  generateWorkerReportPdf,
  type GenerateWorkerReportPdfResponse,
} from '../api/kosWorkersApi';
import {
  speakWorkerGuide,
  stopWorkerGuide,
} from '../services/workerVoiceGuideService';
import {
  loadExpenseGlossary,
  saveExpenseGlossaryEntry,
  uploadExpenseInvoiceToKosCloud,
  type ExpenseGlossaryData,
} from '../services/expenseGlossaryService';
import { WorkerTopCapsule } from './WorkerTopCapsule';
import { WorkerVoiceTextCapsule } from './WorkerVoiceTextCapsule';
import {
  buildMarkdownFromKobyResult,
  buildMarkdownFromLiveResult,
  WorkerDocumentResultCard,
} from './WorkerDocumentResultCard';
import { saveWorkerConversationStep } from '../services/workerConversationService';
import {
  executeCommunityHubAction,
  executeCrmPipelineAction,
  executeWhatsappAutomationAction,
  type KobyActionExecutionResult,
} from '../services/kobyActionExecutor';
import {
  buildKobyCommunityUserMessage,
  buildKobyCrmUserMessage,
  buildKobyWhatsappUserMessage,
  getKobyCommunityStep,
  getKobyCrmStep,
  getKobyWhatsappStep,
  type CapsuleSuggestionItem,
  type KobyJourneyAnswers,
  type KobyTenantAssets,
  type KobyTenantMediaSummary,
  type KobyTenantPageSummary,
} from '../services/kobyJourneys';
import {
  executeExpensesTrackerAction,
  executeMarketResearchAction,
  executePaymentRequestAction,
  executeReceiptIssueAction,
  executeVisualBrandAction,
  type WorkerLiveExecutionResult,
} from '../services/workerLiveActionExecutor';
import { KobyLiveAssetCard } from './KobyLiveAssetCard';
import { WorkerLiveAssetCard } from './WorkerLiveAssetCard';
import { SaritSprintResultCard } from './SaritSprintResultCard';
import {
  applySaritFunnelStepAnswer,
  enrichSaritQuickActions,
  executeSaritSprintFunnel,
  getFunnelsByModule,
  getVisibleStepsForFunnel,
  SARIT_FUNNEL_ACTIONS,
  type SaritFunnelModule,
  type SaritSprintResult,
} from '../services/saritSprintFunnels';
import {
  loadSaritTenantAssets,
  type SaritTenantAssets,
} from '../services/saritTenantAssetsService';
import {
  attachPageToHomePage,
  generateYonyHomePage,
  getYonyPageViewsReport,
  type GenerateYonyHomePageResult,
  type YonyPageViewsReport,
  type YonyPrimaryFocus,
} from '../../KosWebAi/services/yonyHomePageGenerator';
import {
  enrichYonyQuickActions,
  YONY_CATEGORY_SUGGESTIONS,
  YONY_MONTHLY_PAGE_LIMIT,
  YONY_PRIMARY_FOCUS_OPTIONS,
} from '../services/yonySprintFunnels';
import type {
  DealCeremonySelection,
  OfficeBillingOverview,
  WorkerAgentKey,
  WorkerBundleDTO,
  WorkerQuickActionDTO,
  WorkerSegmentDTO,
} from '../types/kosWorkers.types';

function buildKnowledgeContext(
  worker: WorkerBundleDTO,
  action?: WorkerQuickActionDTO | null,
  dnaContext?: string
): string {
  const collections = worker.knowledgeCollections || {};
  const entries = Object.entries(collections);
  const dnaPrefix = dnaContext?.trim() ? `[DNA של העסק]\n${dnaContext.trim()}\n\n` : '';
  if (entries.length === 0) return dnaPrefix.trim();

  const hints = [action?.toolType || '', action?.functionCallName || '', action?.labelHe || '']
    .join(' ')
    .toLowerCase();

  const prioritized: string[] = [];
  const general: string[] = [];

  for (const [colKey, items] of entries) {
    if (!Array.isArray(items)) continue;
    const keyLower = colKey.toLowerCase();
    for (const item of items) {
      if (!item?.titleHe && !item?.contentHe) continue;
      const formatted = `• ${item.titleHe}: ${item.contentHe}`;
      const tagsMatch = (item.tags || []).some((t) => hints.includes(String(t).toLowerCase()));
      const keyMatch =
        hints && (hints.includes(keyLower) || keyLower.includes(action?.toolType || '__none__'));
      if (keyMatch || tagsMatch) {
        prioritized.push(formatted);
      } else {
        general.push(formatted);
      }
    }
  }

  const combined = `${dnaPrefix}${[...prioritized, ...general].slice(0, 8).join('\n')}`.trim();
  return combined.length > 2200 ? `${combined.slice(0, 2190).trim()}…` : combined;
}

const WHATSAPP_FLOW_OPTIONS = [
  'מענה לליד חדש',
  'תזכורת פגישה',
  'בוט שאלות נפוצות',
  'שידור לקהילה',
] as const;

const VISUAL_STYLE_PRESETS = [
  'יוקרתי, חד וסמכותי',
  'חם, אישי ומשפחתי',
  'חדשני, טכנולוגי ומהיר',
] as const;

const COMMUNITY_GOAL_PRESETS = [
  'שימור לקוחות ומכירות חוזרות',
  'הפניות וקהילה פעילה',
  'השקות ומבצעים ללקוחות VIP',
] as const;

export type WorkerViewerMode = 'kosun_guest' | 'warm_lead' | 'tenant_owner' | 'master_admin';

export interface WorkerActionViewProps {
  worker: WorkerBundleDTO;
  action: WorkerQuickActionDTO;
  tenantId: string;
  overview: OfficeBillingOverview | null;
  overviewLoading?: boolean;
  viewerMode: WorkerViewerMode;
  isRealMasterAdmin?: boolean;
  availableTenants?: TenantRecord[];
  allWorkers?: WorkerBundleDTO[];
  onSelectTenant?: (tenantId: string | null) => void;
  onSelectAction: (action: WorkerQuickActionDTO) => void;
  onBackToVideo: () => void;
  onBackToMainOffice?: () => void;
  onOpenCeremony: (selection: DealCeremonySelection) => void;
  onSwitchWorkerByAgentId?: (agentId: WorkerAgentKey) => void;
  onOpenManagement?: () => void;
}

interface SingleStepConfig {
  stepNumber: number;
  totalSteps: number;
  questionHe: string;
  subtitleHe?: string;
  inputMode: 'choice' | 'text' | 'number' | 'choice_or_text' | 'confirm' | 'check_upload';
  placeholderHe?: string;
  options?: Array<{ value: string; label: string; subtitle?: string }>;
  capsuleSuggestions?: CapsuleSuggestionItem[];
  capsuleHeaderHe?: string;
  autoOpenCapsule?: boolean;
  optional?: boolean;
  skipLabel?: string;
  ctaLabel?: string;
  summaryPairs?: Array<{ label: string; value: string }>;
  onSelectOption?: (value: string) => void;
  onSubmitText?: (value: string) => void;
  onSkip?: () => void;
  onConfirm?: () => void;
  onUploadCheckFile?: (file: File) => void;
  onUploadInvoiceFile?: (file: File) => void;
  showCheckReminder?: boolean;
  checkReminderChecked?: boolean;
  onToggleCheckReminder?: (checked: boolean) => void;
}

/**
 * Unified 9:16 Studio Frame Action View:
 * - Always preserves the fullscreen silent waiting-loop video in the background,
 *   the top worker pill, and the bottom microphone + expandable text capsule.
 * - Stage 1: Intro text capsule + mic CTA ("להתחלת התהליך לחץ כאן").
 * - Stage 2: Strictly ONE question per step inside the clean capsule, answered by tap
 *   or via the microphone-opened text capsule. No cluttered multi-field forms or sidebars.
 */
export const WorkerActionView: React.FC<WorkerActionViewProps> = ({
  worker,
  action,
  tenantId,
  overview,
  overviewLoading = false,
  viewerMode,
  isRealMasterAdmin = false,
  availableTenants = [],
  allWorkers = [],
  onSelectTenant,
  onSelectAction,
  onBackToVideo,
  onBackToMainOffice,
  onOpenCeremony,
  onSwitchWorkerByAgentId,
  onOpenManagement,
}) => {
  const { db, firebaseApp, apiKeys, purchasedModules } = useSystemConnection();
  const activePaymentProvider = useMemo(
    () => resolveActivePaymentProvider(apiKeys, purchasedModules),
    [apiKeys, purchasedModules]
  );
  const { getCapability } = useHostCapabilities();

  const [menuOpen, setMenuOpen] = useState(false);
  const [processStarted, setProcessStarted] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Microphone + Expandable Text Capsule state
  const [voiceCapsuleOpen, setVoiceCapsuleOpen] = useState(false);
  const [capsuleInput, setCapsuleInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const capsuleInputRef = useRef<HTMLInputElement | null>(null);

  // Conversational session persistence state
  const [sessionId, setSessionId] = useState(
    () => `conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  );
  const [convStep, setConvStep] = useState(0);

  // Shared execution & result state
  const [runningAi, setRunningAi] = useState(false);
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [createdPageUrl, setCreatedPageUrl] = useState<string | null>(null);
  const [createdPageId, setCreatedPageId] = useState<string | null>(null);
  const [createdPageTitle, setCreatedPageTitle] = useState<string>('');
  const [createdPageSlug, setCreatedPageSlug] = useState<string>('');
  const [monthlyPagesUsed, setMonthlyPagesUsed] = useState<number>(0);
  const [attachingToHome, setAttachingToHome] = useState(false);
  const [attachHomeResult, setAttachHomeResult] = useState<{
    updated: boolean;
    sectionId: string | null;
  } | null>(null);
  const [attachHomeError, setAttachHomeError] = useState<string | null>(null);

  // Yoni Home Page Generator & Page Views Report state
  const [yonyHomeCategory, setYonyHomeCategory] = useState('');
  const [yonyHomeFocus, setYonyHomeFocus] = useState<YonyPrimaryFocus>('balanced');
  const [yonyHomeResult, setYonyHomeResult] = useState<GenerateYonyHomePageResult | null>(null);
  const [yonyViewsReport, setYonyViewsReport] = useState<YonyPageViewsReport | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [copiedAiResult, setCopiedAiResult] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [exportedPdfResult, setExportedPdfResult] = useState<GenerateWorkerReportPdfResponse | null>(null);
  const [pdfExportError, setPdfExportError] = useState<string | null>(null);
  const [showFullCleanText, setShowFullCleanText] = useState(false);
  const [kobyExecutionResult, setKobyExecutionResult] =
    useState<KobyActionExecutionResult | null>(null);
  const [workerLiveResult, setWorkerLiveResult] = useState<WorkerLiveExecutionResult | null>(null);

  // Market Research / Visual Upgrade state
  const [businessName, setBusinessName] = useState(overview?.clientName || '');
  const [businessFocus, setBusinessFocus] = useState('');
  const [competitorHint, setCompetitorHint] = useState('');

  // Landing Page Journey state
  const [journeyIdx, setJourneyIdx] = useState(0);
  const [journeyAnswers, setJourneyAnswers] = useState<Record<string, string>>({});

  // Koby CRM / WhatsApp / Community state
  const [formsList, setFormsList] = useState<FormItemSummary[]>([]);
  const [crmGroups, setCrmGroups] = useState<CrmGroupSummary[]>([]);
  const [tenantPages, setTenantPages] = useState<KobyTenantPageSummary[]>([]);
  const [tenantMediaItems, setTenantMediaItems] = useState<KobyTenantMediaSummary[]>([]);
  const [existingWaTriggers, setExistingWaTriggers] = useState<string[]>([]);
  const [kobyAnswers, setKobyAnswers] = useState<KobyJourneyAnswers>({});
  const [waFlowType, setWaFlowType] = useState<string>(WHATSAPP_FLOW_OPTIONS[0]);
  const [waBusinessNiche, setWaBusinessNiche] = useState('');
  const [waTriggerKeyword, setWaTriggerKeyword] = useState('');

  const [crmBranch, setCrmBranch] = useState<'pipeline' | 'test_lead'>('pipeline');
  const [testLeadName, setTestLeadName] = useState('');
  const [testLeadPhone, setTestLeadPhone] = useState('');
  const [testLeadNote, setTestLeadNote] = useState('');
  const [submittingLead, setSubmittingLead] = useState(false);
  const [leadSubmitFeedback, setLeadSubmitFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [communityTopic, setCommunityTopic] = useState('');
  const [communityGoal, setCommunityGoal] = useState('');

  // Sarit Finance / Accounting state
  const [payServiceTitle, setPayServiceTitle] = useState('');
  const [payAmountILS, setPayAmountILS] = useState('');
  const [payClientName, setPayClientName] = useState('');
  const [payManualServiceMode, setPayManualServiceMode] = useState(false);
  const [payManualClientMode, setPayManualClientMode] = useState(false);
  const [receiptManualClientMode, setReceiptManualClientMode] = useState(false);

  const [receiptClientName, setReceiptClientName] = useState('');
  const [receiptAmountILS, setReceiptAmountILS] = useState('');
  const [receiptDocType, setReceiptDocType] = useState<'קבלה' | 'חשבונית מס קבלה'>('קבלה');
  const [receiptPaymentMethod, setReceiptPaymentMethod] = useState<'אשראי' | 'ביט' | 'העברה'>(
    'אשראי'
  );
  const [receiptDescription, setReceiptDescription] = useState('');

  const [expenseSupplierName, setExpenseSupplierName] = useState('');
  const [expenseAmountILS, setExpenseAmountILS] = useState('');
  const [expenseText, setExpenseText] = useState('');
  const [expenseCategoryHe, setExpenseCategoryHe] = useState('');
  const [expenseDate, setExpenseDate] = useState('');
  const [pendingInvoiceFile, setPendingInvoiceFile] = useState<File | null>(null);
  const [expenseIsPaid, setExpenseIsPaid] = useState<boolean | null>(null);
  const [expensePaymentMethod, setExpensePaymentMethod] = useState('');
  const [expenseCardLast4, setExpenseCardLast4] = useState('');
  const [expenseBankAccount, setExpenseBankAccount] = useState('');
  const [expenseGlossary, setExpenseGlossary] = useState<ExpenseGlossaryData | null>(null);
  const [scanningInvoiceImage, setScanningInvoiceImage] = useState(false);
  const [invoiceScanError, setInvoiceScanError] = useState<string | null>(null);

  // Sarit Dynamic Sprint Funnels (CRM / Kesher / Nedarim)
  const [saritFunnelId, setSaritFunnelId] = useState<string | null>(null);
  const [saritFunnelAnswers, setSaritFunnelAnswers] = useState<Record<string, string>>({});
  const [saritSprintResult, setSaritSprintResult] = useState<SaritSprintResult | null>(null);
  const [saritAssets, setSaritAssets] = useState<SaritTenantAssets | undefined>(undefined);
  const [scanningCheckImage, setScanningCheckImage] = useState(false);
  const [checkScanStatusHe, setCheckScanStatusHe] = useState<string | null>(null);

  useEffect(() => {
    const isSaritFunnel =
      action.toolType === 'sarit_crm_funnel' ||
      action.toolType === 'sarit_kesher_funnel' ||
      action.toolType === 'sarit_nedarim_funnel' ||
      action.toolType === 'payment_request' ||
      action.toolType === 'receipt_issue' ||
      action.toolType === 'expenses_tracker' ||
      action.toolType === 'expense_tracker';
    if (!isSaritFunnel) return;
    let cancelled = false;
    loadSaritTenantAssets(db, tenantId)
      .then((loaded) => {
        if (!cancelled) setSaritAssets(loaded);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [action.toolType, db, tenantId]);

  const isGuestViewer =
    !isRealMasterAdmin &&
    (viewerMode === 'kosun_guest' ||
      viewerMode === 'warm_lead' ||
      !tenantId ||
      tenantId === '_public' ||
      tenantId === 'guest');

  // --- Tenant Brand DNA Connection (Capability + Firestore fallback) ---
  const [brandDna, setBrandDna] = useState<BrandDna | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadTenantBrandDna = async () => {
      // 1. Try Host Capability first
      try {
        const brandCap = getCapability<BrandDnaContract>('brand-dna');
        const capDna = brandCap?.getBrandDna?.();
        if (
          capDna &&
          (capDna.identity?.companyName?.trim() ||
            capDna.identity?.organizationPurpose?.trim() ||
            capDna.brandSummaryParagraph?.trim())
        ) {
          if (!cancelled) setBrandDna(capDna);
        }
      } catch {}

      // 2. Load directly from Firestore tenant settings/kos_branding_dna (with legacy brand_dna fallback)
      if (!db || !tenantId || tenantId === '_public' || tenantId === 'guest') return;
      try {
        const primaryRef = doc(
          db,
          'tenants',
          tenantId,
          SYSTEM_COLLECTIONS.SETTINGS,
          SYSTEM_COLLECTIONS.BRAND_DNA_DOC
        );
        const primarySnap = await getDoc(primaryRef);
        if (primarySnap.exists()) {
          if (!cancelled) setBrandDna(primarySnap.data() as BrandDna);
          return;
        }
        const legacyRef = doc(db, 'tenants', tenantId, SYSTEM_COLLECTIONS.SETTINGS, 'brand_dna');
        const legacySnap = await getDoc(legacyRef);
        if (legacySnap.exists() && !cancelled) {
          setBrandDna(legacySnap.data() as BrandDna);
        }
      } catch {}
    };

    void loadTenantBrandDna();
    return () => {
      cancelled = true;
    };
  }, [db, tenantId, getCapability]);

  const dnaCompanyName = useMemo(
    () => (brandDna?.identity?.companyName || '').trim(),
    [brandDna]
  );

  const dnaServices = useMemo(() => {
    const services = (brandDna?.ecosystem?.services || [])
      .map((s: any) => (typeof s === 'string' ? s : s?.name || s?.title || ''))
      .filter(Boolean);
    const products = (brandDna?.ecosystem?.products || [])
      .map((p: any) => (typeof p === 'string' ? p : p?.name || p?.title || ''))
      .filter(Boolean);
    return [...services, ...products].slice(0, 5);
  }, [brandDna]);

  const dnaAudiences = useMemo(
    () =>
      (brandDna?.audience?.targetAudiences || [])
        .map((a: any) => (typeof a === 'string' ? a : a?.name || a?.title || ''))
        .filter(Boolean)
        .slice(0, 4),
    [brandDna]
  );

  const dnaNiche = useMemo(() => {
    const parts = [
      brandDna?.identity?.organizationPurpose?.trim(),
      brandDna?.identity?.shortVision?.trim(),
      brandDna?.identity?.slogan?.trim(),
      dnaServices.length > 0 ? dnaServices.slice(0, 3).join(', ') : '',
    ].filter(Boolean) as string[];
    if (parts.length > 0) return parts.join(' · ').slice(0, 180);
    if (brandDna?.brandSummaryParagraph?.trim()) {
      return brandDna.brandSummaryParagraph.trim().slice(0, 180);
    }
    return '';
  }, [brandDna, dnaServices]);

  const dnaKnowledgeBlock = useMemo(() => {
    if (!brandDna) return '';
    const lines = [
      dnaCompanyName ? `שם העסק: ${dnaCompanyName}` : '',
      brandDna.identity?.organizationPurpose ? `תחום ומטרה: ${brandDna.identity.organizationPurpose}` : '',
      brandDna.identity?.slogan ? `סלוגן: ${brandDna.identity.slogan}` : '',
      dnaServices.length > 0 ? `שירותים ומוצרים: ${dnaServices.join(', ')}` : '',
      dnaAudiences.length > 0 ? `קהל יעד: ${dnaAudiences.join(', ')}` : '',
      brandDna.audience?.mainUvp ? `הצעת ערך: ${brandDna.audience.mainUvp}` : '',
      brandDna.brandSummaryParagraph ? `תקציר מותג: ${brandDna.brandSummaryParagraph.slice(0, 300)}` : '',
    ].filter(Boolean);
    return lines.join('\n');
  }, [brandDna, dnaCompanyName, dnaServices, dnaAudiences]);

  const hasDnaNiche = Boolean(dnaNiche);
  const hasDnaCompany = Boolean(dnaCompanyName);

  const kobyTenantAssets: KobyTenantAssets = useMemo(
    () => ({
      dnaCompanyName: dnaCompanyName || businessName || overview?.clientName || '',
      dnaNiche,
      dnaServices,
      dnaAudiences,
      pages: tenantPages,
      crmGroups: crmGroups.map((g) => ({ id: g.id, name: g.name, count: g.count })),
      mediaItems: tenantMediaItems,
      existingTriggers: existingWaTriggers,
      crmGroupsCount: crmGroups.length,
      formsCount: formsList.length,
    }),
    [
      dnaCompanyName,
      businessName,
      overview?.clientName,
      dnaNiche,
      dnaServices,
      dnaAudiences,
      tenantPages,
      crmGroups,
      tenantMediaItems,
      existingWaTriggers,
      formsList.length,
    ]
  );

  useEffect(() => {
    if (dnaCompanyName) {
      setBusinessName(dnaCompanyName);
    }
  }, [dnaCompanyName]);

  useEffect(() => {
    if (dnaNiche && !waBusinessNiche) {
      setWaBusinessNiche(dnaNiche);
    }
  }, [dnaNiche]);

  // Load CRM capabilities silently in the background when needed
  useEffect(() => {
    if (
      !processStarted ||
      (action.toolType !== 'whatsapp_automation' &&
        action.toolType !== 'crm_pipeline' &&
        action.toolType !== 'community_hub')
    ) {
      return;
    }

    let cancelled = false;
    const loadCapabilities = async () => {
      try {
        const formsCap = getCapability<FormBuilderContract>('form-builder');
        const groupsCap = getCapability<CrmGroupsContract>('crm-groups');

        let loadedForms: FormItemSummary[] = [];
        try {
          if (formsCap?.getForms) {
            loadedForms = (await formsCap.getForms()) || [];
          } else if (formsCap?.getActiveFormsList) {
            loadedForms = formsCap.getActiveFormsList() || [];
          }
        } catch {}

        let loadedGroups: CrmGroupSummary[] = [];
        try {
          if (groupsCap?.getGroups) {
            loadedGroups = (await groupsCap.getGroups()) || [];
          }
        } catch {}

        const effTenant =
          !tenantId || tenantId === 'default' || tenantId === 'master' ? '_master' : tenantId;

        if (loadedGroups.length === 0 && db && effTenant !== '_public' && effTenant !== 'guest') {
          try {
            const grpSnap = await getDocs(
              query(collection(db, 'tenants', effTenant, SYSTEM_COLLECTIONS.GROUPS), limit(15))
            );
            loadedGroups = grpSnap.docs
              .map((d) => {
                const data = d.data() as any;
                return {
                  id: d.id,
                  name: String(data?.name || data?.title || '').trim(),
                  type: (data?.type || data?.category || 'group') as CrmGroupSummary['type'],
                  count: typeof data?.memberCount === 'number' ? data.memberCount : data?.count,
                };
              })
              .filter((g) => Boolean(g.name));
          } catch {}
        }

        let loadedPages: KobyTenantPageSummary[] = [];
        if (db && effTenant !== '_public' && effTenant !== 'guest') {
          const mapPageDoc = (d: any): KobyTenantPageSummary => {
            const data = d.data() as any;
            const title = String(
              data?.pageTitle ||
                data?.metaTitle ||
                data?.seoTitle ||
                data?.title ||
                data?.name ||
                data?.globalSettings?.siteTitle ||
                data?.slug ||
                ''
            ).trim();
            const slug = String(data?.slug || '').trim();
            return { id: d.id, title, slug };
          };
          try {
            const pagesSnap = await getDocs(
              query(collection(db, 'tenants', effTenant, SYSTEM_COLLECTIONS.PAGES), limit(20))
            );
            loadedPages = pagesSnap.docs.map(mapPageDoc).filter((p) => Boolean(p.title));
            if (loadedPages.length === 0) {
              const legacySnap = await getDocs(
                query(collection(db, 'tenants', effTenant, 'mod_pages_documents'), limit(20))
              );
              loadedPages = legacySnap.docs.map(mapPageDoc).filter((p) => Boolean(p.title));
            }
          } catch {}
        }

        let loadedMedia: KobyTenantMediaSummary[] = [];
        if (db && effTenant !== '_public' && effTenant !== 'guest') {
          const mapMediaDoc = (d: any): KobyTenantMediaSummary => {
            const data = d.data() as any;
            return {
              id: d.id,
              name: String(data?.name || data?.title || '').trim(),
              type: String(data?.type || 'image').toLowerCase(),
              url: String(data?.url || '').trim(),
              thumbnailUrl: String(data?.thumbnailUrl || '').trim() || undefined,
            };
          };
          try {
            const mediaSnap = await getDocs(
              query(collection(db, 'tenants', effTenant, SYSTEM_COLLECTIONS.MEDIA_ITEMS), limit(15))
            );
            loadedMedia = mediaSnap.docs
              .map(mapMediaDoc)
              .filter((m) => Boolean(m.name && m.url));
            if (loadedMedia.length === 0 && effTenant === '_master') {
              const rootMediaSnap = await getDocs(
                query(collection(db, SYSTEM_COLLECTIONS.MEDIA_ITEMS), limit(15))
              );
              loadedMedia = rootMediaSnap.docs
                .map(mapMediaDoc)
                .filter((m) => Boolean(m.name && m.url));
            }
          } catch {}
        }

        let loadedTriggers: string[] = [];
        if (db && action.toolType === 'whatsapp_automation') {
          try {
            const kwSnap = await getDocs(
              query(
                collection(db, 'tenants', '_master', SYSTEM_COLLECTIONS.WHATSAPP_KEYWORD_ROUTING),
                limit(30)
              )
            );
            loadedTriggers = kwSnap.docs
              .map((d) => {
                const data = d.data() as any;
                if (data?.isActive === false) return '';
                return String(data?.keyword || d.id || '').trim();
              })
              .filter(Boolean);
          } catch {}
        }

        if (!cancelled) {
          setFormsList(Array.isArray(loadedForms) ? loadedForms : []);
          setCrmGroups(Array.isArray(loadedGroups) ? loadedGroups : []);
          setTenantPages(loadedPages);
          setTenantMediaItems(loadedMedia);
          setExistingWaTriggers(loadedTriggers);
        }
      } catch {}
    };

    loadCapabilities();
    return () => {
      cancelled = true;
    };
  }, [processStarted, action.toolType, getCapability]);

  useEffect(() => {
    if (overview?.clientName) {
      setBusinessName(overview.clientName);
    }
  }, [overview?.clientName]);

  const activeSegment: WorkerSegmentDTO | null = useMemo(
    () =>
      worker.segments.find((s) => s.segmentId === action.targetSegmentId) ||
      worker.segments[0] ||
      null,
    [worker.segments, action.targetSegmentId]
  );

  const stopVoiceRecognition = () => {
    try {
      recognitionRef.current?.stop();
    } catch {}
    setIsListening(false);
  };

  const startVoiceRecognition = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;
    try {
      const rec = new SpeechRec();
      rec.lang = 'he-IL';
      rec.continuous = false;
      rec.interimResults = true;
      rec.onstart = () => setIsListening(true);
      rec.onresult = (event: any) => {
        let txt = '';
        for (let i = 0; i < event.results.length; i++) {
          txt += event.results[i][0].transcript;
        }
        setCapsuleInput(txt.trim());
      };
      rec.onend = () => setIsListening(false);
      rec.onerror = () => setIsListening(false);
      recognitionRef.current = rec;
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const stopAudio = () => {
    stopWorkerGuide();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  const replaySegmentAudio = () => {
    stopAudio();
    setIsMuted(false);
    if (activeSegment?.audioUrl) {
      try {
        const audio = new Audio(activeSegment.audioUrl);
        audioRef.current = audio;
        audio.play().catch(() => {});
        return;
      } catch {}
    }
    const textToSpeak = (activeSegment?.spokenText || action.promptHint || action.labelHe || '').trim();
    if (textToSpeak) {
      speakWorkerGuide({
        text: textToSpeak,
        gender: worker.identity.gender || 'female',
        voicePitch: worker.theme?.voicePitch,
        voiceRate: worker.theme?.voiceRate,
      });
    }
  };

  // Reset to Stage 1 when switching action pages
  useEffect(() => {
    setMenuOpen(false);
    setProcessStarted(false);
    setVoiceCapsuleOpen(false);
    setCapsuleInput('');
    stopVoiceRecognition();
    setAiResult(null);
    setKobyExecutionResult(null);
    setWorkerLiveResult(null);
    setSaritFunnelId(null);
    setSaritFunnelAnswers({});
    setSaritSprintResult(null);
    setPendingInvoiceFile(null);
    setExpenseIsPaid(null);
    setExpensePaymentMethod('');
    setExpenseCardLast4('');
    setExpenseBankAccount('');
    setExpenseCategoryHe('');
    setExpenseDate('');
    setInvoiceScanError(null);
    setLeadSubmitFeedback(null);
    setCreatedPageUrl(null);
    setCreatedPageId(null);
    setCreatedPageTitle('');
    setCreatedPageSlug('');
    setAttachHomeResult(null);
    setAttachHomeError(null);
    setYonyHomeResult(null);
    setYonyViewsReport(null);
    setAiError(null);
    setJourneyIdx(0);
    setConvStep(0);
    setCrmBranch('pipeline');
    setKobyAnswers({});
    setSessionId(`conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

    stopAudio();
    return () => {
      stopAudio();
      stopVoiceRecognition();
    };
  }, [action.id]);

  // Focus text input whenever the mic opens the text capsule
  useEffect(() => {
    if (voiceCapsuleOpen) {
      window.setTimeout(() => {
        capsuleInputRef.current?.focus();
      }, 60);
    }
  }, [voiceCapsuleOpen, convStep, journeyIdx]);

  const persistConversationStep = async (params: {
    stepId: string;
    stepIndex: number;
    totalSteps: number;
    stepTitle: string;
    value: string;
    answers: Record<string, string>;
    completed?: boolean;
    outputSummary?: string;
  }) => {
    await saveWorkerConversationStep({
      db,
      tenantId: tenantId || '_public',
      sessionId,
      workerId: worker.workerId,
      actionId: action.id,
      toolType: action.toolType,
      ...params,
    });
  };

  const handleRestartProcess = () => {
    stopVoiceRecognition();
    setVoiceCapsuleOpen(false);
    setCapsuleInput('');
    setJourneyIdx(0);
    setJourneyAnswers({});
    setConvStep(0);
    setCrmBranch('pipeline');
    setKobyAnswers({});
    setBusinessFocus('');
    setCompetitorHint('');
    setWaBusinessNiche('');
    setWaTriggerKeyword('');
    setTestLeadName('');
    setTestLeadPhone('');
    setTestLeadNote('');
    setLeadSubmitFeedback(null);
    setCommunityTopic('');
    setCommunityGoal('');
    setPayServiceTitle('');
    setPayAmountILS('');
    setPayClientName('');
    setPayManualServiceMode(false);
    setPayManualClientMode(false);
    setReceiptManualClientMode(false);
    setReceiptClientName('');
    setReceiptAmountILS('');
    setReceiptDescription('');
    setExpenseSupplierName('');
    setExpenseAmountILS('');
    setExpenseText('');
    setAiResult(null);
    setKobyExecutionResult(null);
    setWorkerLiveResult(null);
    setSaritFunnelId(null);
    setSaritFunnelAnswers({});
    setSaritSprintResult(null);
    setPendingInvoiceFile(null);
    setExpenseIsPaid(null);
    setExpensePaymentMethod('');
    setExpenseCardLast4('');
    setExpenseBankAccount('');
    setExpenseCategoryHe('');
    setExpenseDate('');
    setInvoiceScanError(null);
    setCreatedPageUrl(null);
    setCreatedPageId(null);
    setCreatedPageTitle('');
    setCreatedPageSlug('');
    setAttachHomeResult(null);
    setAttachHomeError(null);
    setYonyHomeResult(null);
    setYonyViewsReport(null);
    setAiError(null);
    setSessionId(`conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  };

  const avatarUrl = worker.media.avatarImageUrl || worker.media.shots.greeting || '';
  const fullBodyCutout =
    worker.media.shots.closing ||
    worker.media.shots.greeting ||
    worker.media.avatarImageUrl ||
    '';

  const isIntroAction = useMemo(() => {
    const idLower = (action.id || '').toLowerCase();
    return (
      action.targetSegmentId === 'seg_intro' ||
      action.toolType === 'intro' ||
      idLower.includes('intro') ||
      (action.labelHe || '').includes('היכרות')
    );
  }, [action]);

  const introVideoUrl = useMemo(() => {
    const introSeg =
      worker.segments.find((s) => s.segmentId === 'seg_intro' && s.videoUrl) ||
      worker.segments.find((s) => Boolean(s.videoUrl)) ||
      null;
    return introSeg?.videoUrl || activeSegment?.videoUrl || '';
  }, [worker.segments, activeSegment?.videoUrl]);

  const waitingVideoUrl = useMemo(() => {
    const waitingSeg =
      worker.segments.find(
        (s) =>
          s.segmentId === 'seg_waiting_loop' ||
          s.sceneRole === 'waiting_loop' ||
          (s.videoUrl && s.videoUrl.includes('waiting_loop'))
      ) || null;
    return (
      waitingSeg?.videoUrl ||
      (worker.workerId === 'itay_reception' ? '/kosworkers/waiting_loop.mp4' : '') ||
      activeSegment?.videoUrl ||
      ''
    );
  }, [worker.segments, worker.workerId, activeSegment?.videoUrl]);

  const stageVideoUrl = isIntroAction ? introVideoUrl || waitingVideoUrl : waitingVideoUrl;

  const { hiredOtherWorkers, unhiredOtherWorkers } = useMemo(() => {
    const hiredMap = overview?.staffRoster?.hiredAgents || {};
    const candidates = (allWorkers || []).filter(
      (w) =>
        w.workerId !== worker.workerId &&
        w.commercial?.agentId !== 'office_base' &&
        w.workerId !== 'itay_reception'
    );
    const hired: WorkerBundleDTO[] = [];
    const unhired: WorkerBundleDTO[] = [];
    for (const w of candidates) {
      if (hiredMap[w.commercial?.agentId]?.status === 'active') hired.push(w);
      else unhired.push(w);
    }
    return { hiredOtherWorkers: hired, unhiredOtherWorkers: unhired };
  }, [allWorkers, worker.workerId, overview?.staffRoster?.hiredAgents]);

  const remainingActionMenuItems = useMemo(
    () =>
      enrichYonyQuickActions(
        worker,
        enrichSaritQuickActions(worker, activePaymentProvider)
      ).filter((a) => a.id !== action.id),
    [worker, activePaymentProvider, action.id]
  );

  // Load Yoni monthly page quota (X / 5 עמודים החודש) from staff_roster
  useEffect(() => {
    if (!db || isGuestViewer || worker.workerId !== 'yony_branding') return;
    let cancelled = false;
    const effTenant =
      !tenantId || tenantId === 'default' || tenantId === 'master' ? '_master' : tenantId;
    getDoc(doc(db, 'tenants', effTenant, 'settings', 'staff_roster'))
      .then((snap) => {
        if (!cancelled && snap.exists()) {
          const data = snap.data() || {};
          const used = Number(data.monthlyPagesUsed || 0);
          if (Number.isFinite(used) && used >= 0) {
            setMonthlyPagesUsed(used);
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [db, isGuestViewer, tenantId, worker.workerId]);

  useEffect(() => {
    if (action.toolType !== 'expenses_tracker' && action.toolType !== 'expense_tracker') return;
    let cancelled = false;
    loadExpenseGlossary({ db, tenantId })
      .then((g) => {
        if (!cancelled) setExpenseGlossary(g);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [action.toolType, db, tenantId]);

  const handleInvoiceFileUpload = async (file: File) => {
    setScanningInvoiceImage(true);
    setInvoiceScanError(null);
    setPendingInvoiceFile(file);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = () => reject(new Error('שגיאה בקריאת הקובץ'));
        reader.readAsDataURL(file);
      });
      const mimeType =
        file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
      const extracted = await extractInvoiceDetailsFromImage({
        tenantId,
        workerId: worker.workerId,
        base64Data,
        mimeType,
      });
      setExpenseSupplierName(extracted.supplierName || '');
      setExpenseText(extracted.description || extracted.supplierName || 'הוצאה מחשבונית סרוקה');
      setExpenseAmountILS(extracted.amountILS ? String(extracted.amountILS) : '');
      setExpenseCategoryHe(extracted.categoryHe || '');
      setExpenseDate(extracted.invoiceDate || new Date().toISOString().slice(0, 10));
      setConvStep(3);
    } catch (err: any) {
      setInvoiceScanError(err?.message || 'לא הצלחתי לסרוק את החשבונית כרגע.');
    } finally {
      setScanningInvoiceImage(false);
    }
  };

  // --- Action Executors (supporting direct overrides from the single-step capsule) ---

  const runMarketResearch = async (hintOverride?: string) => {
    const effectiveFocus = businessFocus.trim() || dnaNiche;
    if (!effectiveFocus || runningAi) return;
    const finalHint = hintOverride !== undefined ? hintOverride : competitorHint;
    const effectiveName = businessName.trim() || dnaCompanyName || 'העסק שלי';
    setRunningAi(true);
    setAiError(null);
    setAiResult(null);
    setWorkerLiveResult(null);
    setVoiceCapsuleOpen(false);
    stopVoiceRecognition();
    try {
      const execResult = await executeMarketResearchAction({
        tenantId,
        isGuest: isGuestViewer,
        worker,
        businessName: effectiveName,
        businessNiche: effectiveFocus,
        businessGoal: finalHint.trim() || undefined,
        knowledgeContext: buildKnowledgeContext(worker, action, dnaKnowledgeBlock) || undefined,
      });
      setWorkerLiveResult(execResult);
      await persistConversationStep({
        stepId: 'market_research_report',
        stepIndex: 3,
        totalSteps: 3,
        stepTitle: 'הפקת דוח מחקר שוק',
        value: finalHint || 'הושלם',
        answers: {
          businessName: effectiveName,
          businessFocus: effectiveFocus,
          competitorHint: finalHint || 'לא צוין',
        },
        completed: true,
        outputSummary: execResult.summaryHe,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בהפקת מחקר השוק.');
    } finally {
      setRunningAi(false);
    }
  };

  const runVisualUpgrade = async (focusOverride?: string) => {
    const finalFocus = focusOverride !== undefined ? focusOverride : businessFocus;
    if (!finalFocus.trim() || runningAi) return;
    setRunningAi(true);
    setAiError(null);
    setAiResult(null);
    setWorkerLiveResult(null);
    setVoiceCapsuleOpen(false);
    stopVoiceRecognition();
    try {
      const brandContract = getCapability<BrandDnaContract>('brand-dna');
      const liveBrandDna = brandContract?.getBrandDna?.() || null;
      const execResult = await executeVisualBrandAction({
        tenantId,
        isGuest: isGuestViewer,
        worker,
        businessName: businessName.trim() || 'המותג שלי',
        businessStyle: finalFocus.trim(),
        knowledgeContext: buildKnowledgeContext(worker, action, dnaKnowledgeBlock) || undefined,
        db,
        existingBrandDna: liveBrandDna,
      });
      setWorkerLiveResult(execResult);
      await persistConversationStep({
        stepId: 'visual_upgrade_report',
        stepIndex: 2,
        totalSteps: 2,
        stepTitle: 'הפקת שדרוג שפה חזותית ומותג',
        value: finalFocus,
        answers: {
          businessName: businessName || 'המותג שלי',
          businessFocus: finalFocus,
        },
        completed: true,
        outputSummary: execResult.summaryHe,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בהפקת שדרוג המותג.');
    } finally {
      setRunningAi(false);
    }
  };

  const runYonyHomePage = async (categoryOverride?: string, focusOverride?: YonyPrimaryFocus) => {
    if (runningAi) return;
    const category = (categoryOverride ?? yonyHomeCategory).trim() || dnaNiche || dnaCompanyName || 'עסק ושירותים';
    const focus = focusOverride ?? yonyHomeFocus;
    setRunningAi(true);
    setAiError(null);
    setYonyHomeResult(null);
    setVoiceCapsuleOpen(false);
    stopVoiceRecognition();
    try {
      const brandContract = getCapability<BrandDnaContract>('brand-dna');
      const liveBrandDna = brandContract?.getBrandDna?.() || null;
      const effTenant =
        isGuestViewer || !tenantId || tenantId === 'default' || tenantId === 'master'
          ? '_master'
          : tenantId;
      const res = await generateYonyHomePage({
        db: isGuestViewer ? null : db,
        tenantId: effTenant,
        businessCategory: category,
        primaryFocus: focus,
        brandDna: liveBrandDna,
      });
      setYonyHomeResult(res);
      if (!isGuestViewer) {
        setMonthlyPagesUsed((prev) => prev + 1);
      }
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בבניית עמוד הבית.');
    } finally {
      setRunningAi(false);
    }
  };

  const runYonyPageViewsReport = async () => {
    if (runningAi) return;
    setRunningAi(true);
    setAiError(null);
    setYonyViewsReport(null);
    setVoiceCapsuleOpen(false);
    stopVoiceRecognition();
    try {
      const effTenant =
        isGuestViewer || !tenantId || tenantId === 'default' || tenantId === 'master'
          ? '_master'
          : tenantId;
      const report = await getYonyPageViewsReport({
        db: isGuestViewer ? null : db,
        tenantId: effTenant,
      });
      setYonyViewsReport(report);
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בטעינת דוח הצפיות.');
    } finally {
      setRunningAi(false);
    }
  };

  const handleAttachCreatedPageToHome = async () => {
    if (!createdPageId || attachingToHome) return;
    setAttachingToHome(true);
    setAttachHomeError(null);
    try {
      const effTenant =
        isGuestViewer || !tenantId || tenantId === 'default' || tenantId === 'master'
          ? '_master'
          : tenantId;
      const res = await attachPageToHomePage({
        db: isGuestViewer ? null : db,
        tenantId: effTenant,
        pageId: createdPageId,
        pageTitle: createdPageTitle || 'עמוד נחיתה חדש',
        pageSlug: createdPageSlug || createdPageId,
        pageKind: 'landing',
      });
      setAttachHomeResult(res);
      if (!res.updated) {
        setAttachHomeError('לא נמצא עמוד בית פעיל לשיוך. ניתן ליצור עמוד בית בלחיצה על מחולל עמוד הבית.');
      }
    } catch (err: any) {
      setAttachHomeError(err?.message || 'שגיאה בצירוף העמוד לעמוד הבית.');
    } finally {
      setAttachingToHome(false);
    }
  };

  const runPaymentRequest = async (
    clientNameOverride?: string,
    meta?: {
      amountOverride?: number;
      serviceOverride?: string;
      contactId?: string;
      phone?: string;
      email?: string;
      communityName?: string;
    }
  ) => {
    const parsedAmount = meta?.amountOverride ?? Number(payAmountILS);
    const finalService = (meta?.serviceOverride ?? payServiceTitle).trim();
    const finalClient = clientNameOverride !== undefined ? clientNameOverride : payClientName;
    if (!finalService || !Number.isFinite(parsedAmount) || parsedAmount <= 0 || runningAi) {
      return;
    }
    setRunningAi(true);
    setAiError(null);
    setAiResult(null);
    setWorkerLiveResult(null);
    setVoiceCapsuleOpen(false);
    stopVoiceRecognition();
    try {
      const execResult = await executePaymentRequestAction({
        tenantId,
        isGuest: isGuestViewer,
        worker,
        serviceTitle: finalService,
        amountILS: parsedAmount,
        clientName: finalClient.trim() || undefined,
        contactId: meta?.contactId,
        phone: meta?.phone,
        email: meta?.email,
        communityName: meta?.communityName,
        knowledgeContext: buildKnowledgeContext(worker, action, dnaKnowledgeBlock) || undefined,
      });
      setWorkerLiveResult(execResult);
      await persistConversationStep({
        stepId: 'payment_request_live',
        stepIndex: 3,
        totalSteps: 3,
        stepTitle: 'הפקת דרישת תשלום וקישור סליקה',
        value: `${payServiceTitle.trim()} · ₪${parsedAmount}`,
        answers: {
          serviceTitle: payServiceTitle.trim(),
          amountILS: String(parsedAmount),
          clientName: finalClient.trim() || 'לא צוין',
        },
        completed: true,
        outputSummary: execResult.summaryHe,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה ביצירת דרישת התשלום.');
    } finally {
      setRunningAi(false);
    }
  };

  const runReceiptIssue = async (descriptionOverride?: string) => {
    const parsedAmount = Number(receiptAmountILS);
    const finalDesc = descriptionOverride !== undefined ? descriptionOverride : receiptDescription;
    if (
      !receiptClientName.trim() ||
      !finalDesc.trim() ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      runningAi
    ) {
      return;
    }
    setRunningAi(true);
    setAiError(null);
    setAiResult(null);
    setWorkerLiveResult(null);
    setVoiceCapsuleOpen(false);
    stopVoiceRecognition();
    try {
      const execResult = await executeReceiptIssueAction({
        tenantId,
        isGuest: isGuestViewer,
        worker,
        clientName: receiptClientName.trim(),
        amountILS: parsedAmount,
        description: finalDesc.trim(),
        docType: receiptDocType,
        paymentMethod: receiptPaymentMethod,
        knowledgeContext: buildKnowledgeContext(worker, action, dnaKnowledgeBlock) || undefined,
      });
      setWorkerLiveResult(execResult);
      await persistConversationStep({
        stepId: 'receipt_issue_live',
        stepIndex: 5,
        totalSteps: 5,
        stepTitle: `הפקת ${receiptDocType}`,
        value: `${receiptClientName.trim()} · ₪${parsedAmount}`,
        answers: {
          clientName: receiptClientName.trim(),
          amountILS: String(parsedAmount),
          docType: receiptDocType,
          paymentMethod: receiptPaymentMethod,
          description: finalDesc.trim(),
        },
        completed: true,
        outputSummary: execResult.summaryHe,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בהפקת המסמך החשבונאי.');
    } finally {
      setRunningAi(false);
    }
  };

  const runExpensesTracker = async (amountOverride?: string) => {
    if (!expenseText.trim() || runningAi) return;
    const rawAmountStr = amountOverride !== undefined ? amountOverride : expenseAmountILS;
    const rawAmount = rawAmountStr.trim() ? Number(rawAmountStr) : undefined;
    const validAmount =
      rawAmount !== undefined && Number.isFinite(rawAmount) && rawAmount > 0
        ? rawAmount
        : undefined;
    setRunningAi(true);
    setAiError(null);
    setAiResult(null);
    setWorkerLiveResult(null);
    setVoiceCapsuleOpen(false);
    stopVoiceRecognition();
    try {
      let invoiceFileUrl: string | undefined;
      if (pendingInvoiceFile && firebaseApp && !isGuestViewer) {
        try {
          const uploaded = await uploadExpenseInvoiceToKosCloud({
            firebaseApp,
            db,
            tenantId,
            file: pendingInvoiceFile,
            supplierName: expenseSupplierName.trim() || 'ספק_כללי',
            expenseDate: expenseDate.trim() || new Date().toISOString().slice(0, 10),
          });
          invoiceFileUrl = uploaded.fileUrl;
        } catch (uploadErr) {
          console.warn('[WorkerActionView] KosCloud invoice upload warning:', uploadErr);
        }
      }

      await saveExpenseGlossaryEntry({
        db: isGuestViewer ? undefined : db,
        tenantId,
        supplierName: expenseSupplierName.trim() || undefined,
        cardLast4: expensePaymentMethod === 'אשראי' ? expenseCardLast4.trim() : undefined,
        bankAccountNumber:
          expensePaymentMethod === 'העברה בנקאית' ? expenseBankAccount.trim() : undefined,
      })
        .then(setExpenseGlossary)
        .catch(() => {});

      const execResult = await executeExpensesTrackerAction({
        tenantId,
        isGuest: isGuestViewer,
        worker,
        expenseText: expenseText.trim(),
        amountILS: validAmount,
        supplierName: expenseSupplierName.trim() || undefined,
        isPaid: expenseIsPaid ?? undefined,
        paymentMethod: expenseIsPaid ? expensePaymentMethod || undefined : undefined,
        cardLast4:
          expenseIsPaid && expensePaymentMethod === 'אשראי'
            ? expenseCardLast4.trim() || undefined
            : undefined,
        bankAccountNumber:
          expenseIsPaid && expensePaymentMethod === 'העברה בנקאית'
            ? expenseBankAccount.trim() || undefined
            : undefined,
        invoiceFileUrl,
        invoiceDate: expenseDate.trim() || undefined,
        knowledgeContext: buildKnowledgeContext(worker, action, dnaKnowledgeBlock) || undefined,
      });
      setWorkerLiveResult(execResult);
      await persistConversationStep({
        stepId: 'expenses_tracker_live',
        stepIndex: 3,
        totalSteps: 3,
        stepTitle: 'קליטה וסיווג הוצאה עסקית',
        value: expenseSupplierName.trim() || expenseText.trim().slice(0, 40),
        answers: {
          supplierName: expenseSupplierName.trim() || 'זיהוי אוטומטי',
          amountILS: validAmount ? String(validAmount) : 'זיהוי אוטומטי',
          expenseText: expenseText.trim(),
        },
        completed: true,
        outputSummary: execResult.summaryHe,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בקליטת ההוצאה.');
    } finally {
      setRunningAi(false);
    }
  };

  const visibleJourneySteps = useMemo(() => {
    const raw = worker.journeySteps || [];
    return raw.filter((s) => !s.condition && s.widgetType !== 'upload');
  }, [worker.journeySteps]);

  const currentJourneyStep = visibleJourneySteps[journeyIdx] || null;

  const runLandingPageProposal = async (answersOverride?: Record<string, string>) => {
    if (runningAi) return;
    setRunningAi(true);
    setAiError(null);
    setCreatedPageUrl(null);
    setCreatedPageId(null);
    setVoiceCapsuleOpen(false);
    stopVoiceRecognition();
    try {
      const finalAnswers = answersOverride || journeyAnswers;
      const summary = Object.entries(finalAnswers)
        .map(([k, v]) => {
          const stepTitle = visibleJourneySteps.find((s) => s.id === k)?.titleHe || k;
          return `${stepTitle}: ${v}`;
        })
        .join('\n');

      const pageBuilder = getCapability<PageBuilderContract>('page-builder');
      const brandContract = getCapability<BrandDnaContract>('brand-dna');
      const liveBrandDna = brandContract?.getBrandDna?.() as any;

      const businessTitle =
        businessName ||
        liveBrandDna?.identity?.companyName ||
        overview?.clientName ||
        'העסק שלי';
      const firstGoal = Object.values(finalAnswers).filter(Boolean).join(' · ') || action.labelHe;

      if (!isGuestViewer && pageBuilder?.createPageFromService) {
        const painPointTexts = worker.painPoints?.slice(0, 3) || ['לקוחות לא מקבלים מענה מיידי'];
        const benefitTexts = [
          'מענה אוטומטי מהיר וחיבור ל-CRM',
          'טופס השארת פרטים מסונכרן לוואטסאפ',
          'התאמה מלאה לנייד ולמיתוג העסק',
        ];
        const resPage = await pageBuilder.createPageFromService({
          service: {
            id: `srv_${Date.now()}`,
            nameAndSlogan: `${businessTitle} — ${firstGoal}`.slice(0, 60),
            shortDescription:
              summary || action.promptHint || 'עמוד נחיתה עסקי ממיר שנבנה במשרד הדיגיטלי',
            longDescription:
              summary || action.promptHint || 'עמוד נחיתה עסקי ממיר שנבנה במשרד הדיגיטלי',
            painPoints: painPointTexts.map((txt, idx) => ({
              id: `pain_${idx + 1}`,
              title: `אתגר ${idx + 1}`,
              text: txt,
            })),
            competitiveAdvantages: benefitTexts.map((txt, idx) => ({
              id: `adv_${idx + 1}`,
              title: txt,
              text: txt,
            })),
            callToAction: 'השאר פרטים עכשיו',
          } as any,
          brandDna: liveBrandDna || {
            identity: {
              companyName: businessTitle,
              slogan: firstGoal,
              shortVision: summary,
            },
            designTokens: {
              primaryColor: worker.theme?.primaryHex || '#2563eb',
              secondaryColor: worker.theme?.secondaryHex || '#06b6d4',
            },
            trust: {
              contactPhone: overview?.ownerPhone || '',
            },
          },
        });

        let persistedInFirestore = false;
        if (resPage?.success && resPage.pageId && db) {
          try {
            const effTenant =
              !tenantId || tenantId === 'default' || tenantId === 'master' ? '_master' : tenantId;
            const snap = await getDoc(
              doc(db, 'tenants', effTenant, SYSTEM_COLLECTIONS.PAGES, resPage.pageId)
            );
            persistedInFirestore = snap.exists();
          } catch {
            persistedInFirestore = false;
          }
        }

        if (resPage?.success && persistedInFirestore) {
          const derivedTitle = `${businessTitle} — ${firstGoal}`.slice(0, 60);
          const derivedSlug = resPage.publicUrl
            ? resPage.publicUrl.split('/').filter(Boolean).pop() || resPage.pageId
            : resPage.pageId;
          setCreatedPageUrl(resPage.publicUrl);
          setCreatedPageId(resPage.pageId);
          setCreatedPageTitle(derivedTitle);
          setCreatedPageSlug(derivedSlug);
          setMonthlyPagesUsed((prev) => prev + 1);
          const successMsg = `עמוד הנחיתה נוצר ונשמר כנכס אמיתי בבונה האתרים!\nקישור לעמוד: ${resPage.publicUrl}`;
          setAiResult(successMsg);
          await persistConversationStep({
            stepId: 'landing_page_proposal',
            stepIndex: visibleJourneySteps.length,
            totalSteps: visibleJourneySteps.length,
            stepTitle: 'הפקת ושמירת עמוד נחיתה',
            value: resPage.publicUrl,
            answers: finalAnswers,
            completed: true,
            outputSummary: successMsg,
          });
          return;
        }
      }

      const res = await askWorkerViaServer({
        tenantId,
        workerId: worker.workerId,
        functionCallName: action.functionCallName,
        toolType: action.toolType,
        knowledgeContext: buildKnowledgeContext(worker, action, dnaKnowledgeBlock) || undefined,
        systemPrompt: `${worker.systemPrompts.corePersonaPrompt}\nבנה הצעת שלד ממירה לדף נחיתה בעברית: כותרת Hero חדה, תת-כותרת, 3 נקודות כאב, 3 יתרונות מרכזיים, וקריאה לפעולה (CTA).`,
        userMessage: `נתוני דף הנחיתה מהשיחה:\n${summary || businessFocus || 'עמוד נחיתה עסקי ממיר'}`,
      });
      setAiResult(res);
      await persistConversationStep({
        stepId: 'landing_page_proposal',
        stepIndex: visibleJourneySteps.length,
        totalSteps: visibleJourneySteps.length,
        stepTitle: 'הפקת שלד דף נחיתה',
        value: 'הופק בהצלחה',
        answers: finalAnswers,
        completed: true,
        outputSummary: res,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בבניית עמוד הנחיתה.');
    } finally {
      setRunningAi(false);
    }
  };

  const runWhatsappAutomation = async (overrides?: {
    flowType?: string;
    niche?: string;
    trigger?: string;
    journeyAnswers?: KobyJourneyAnswers;
  }) => {
    if (runningAi) return;
    const mergedAnswers: KobyJourneyAnswers = overrides?.journeyAnswers || kobyAnswers;
    const finalFlow = overrides?.flowType ?? mergedAnswers.waGoal ?? waFlowType;
    const finalNiche =
      (overrides?.niche ?? mergedAnswers.waCustomNiche ?? waBusinessNiche).trim() ||
      dnaNiche ||
      dnaCompanyName ||
      businessName ||
      'עסק שירותים';
    const finalTrigger = (overrides?.trigger ?? mergedAnswers.waTrigger ?? waTriggerKeyword).trim();
    const richUserMessage = buildKobyWhatsappUserMessage(
      { ...mergedAnswers, waGoal: finalFlow, waCustomNiche: finalNiche, waTrigger: finalTrigger },
      kobyTenantAssets
    );

    setRunningAi(true);
    setAiError(null);
    setAiResult(null);
    setKobyExecutionResult(null);
    setCopiedAiResult(false);
    setVoiceCapsuleOpen(false);
    stopVoiceRecognition();
    try {
      const execResult = await executeWhatsappAutomationAction({
        tenantId,
        isGuest: isGuestViewer,
        worker,
        companyName: dnaCompanyName || businessName || undefined,
        flowType: finalFlow,
        businessNiche: finalNiche,
        triggerKeyword: finalTrigger || undefined,
        userMessage: richUserMessage,
        knowledgeContext: buildKnowledgeContext(worker, action, dnaKnowledgeBlock) || undefined,
      });
      setKobyExecutionResult(execResult);
      await persistConversationStep({
        stepId: 'whatsapp_automation_blueprint',
        stepIndex: 6,
        totalSteps: 6,
        stepTitle: `אוטומציית וואטסאפ: ${finalFlow}`,
        value: execResult.triggerKeyword || finalTrigger || finalFlow,
        answers: {
          flowType: finalFlow,
          audience: mergedAnswers.waAudience || '',
          linkedAsset: mergedAnswers.waLinkedAsset || '',
          botStyle: mergedAnswers.waBotStyle || '',
          endOutcome: mergedAnswers.waEndOutcome || '',
          businessNiche: finalNiche,
          triggerKeyword: execResult.triggerKeyword || finalTrigger || 'התחל',
        },
        completed: true,
        outputSummary: execResult.summaryHe,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בבניית והפעלת אוטומציית הוואטסאפ.');
    } finally {
      setRunningAi(false);
    }
  };

  const submitTestLead = async (phoneOverride?: string) => {
    const finalName = testLeadName.trim();
    const finalPhone = (phoneOverride ?? testLeadPhone).trim();
    if (!finalName || !finalPhone || submittingLead) return;
    setSubmittingLead(true);
    setLeadSubmitFeedback(null);
    setVoiceCapsuleOpen(false);
    stopVoiceRecognition();
    try {
      const leadCap = getCapability<LeadCaptureContract>('lead-capture');
      if (leadCap?.captureLead) {
        const result = await leadCap.captureLead({
          kosun_crm_name: finalName,
          kosun_crm_phone: finalPhone,
          kosun_crm_notes:
            testLeadNote.trim() || `ליד בדיקה מהמשרד של ${worker.identity.nameHe}`,
          kosun_crm_source: 'koby_crm_workspace',
          kosun_crm_tags: ['ליד_בדיקה', 'קובי_CRM'],
          conta_name: finalName,
          conta_phone: finalPhone,
          source: 'koby_crm_workspace',
          tags: ['ליד_בדיקה', 'קובי_CRM'],
        });
        if (result) {
          setLeadSubmitFeedback({
            ok: true,
            message: `הליד "${finalName}" נקלט בהצלחה ב-CRM והועבר לטיפול!`,
          });
          setTestLeadName('');
          setTestLeadPhone('');
          setTestLeadNote('');
        } else {
          setLeadSubmitFeedback({
            ok: false,
            message: 'ה-CRM החזיר תשובה חלקית — נסה שוב או בדוק חיבור.',
          });
        }
      } else {
        setLeadSubmitFeedback({
          ok: true,
          message: `מצב הדגמה לאורח: הליד "${finalName}" (${finalPhone}) הודמה לקליטה. במשרד פעיל הוא נשמר ישירות ב-CRM ומפעיל וואטסאפ אוטומטי.`,
        });
      }
    } catch (err: any) {
      setLeadSubmitFeedback({
        ok: false,
        message: err?.message || 'לא ניתן היה לשמור את ליד הבדיקה כרגע.',
      });
    } finally {
      setSubmittingLead(false);
    }
  };

  const runCrmPipelineBlueprint = async (answersOverride?: KobyJourneyAnswers) => {
    if (runningAi) return;
    const mergedAnswers = answersOverride || kobyAnswers;
    setRunningAi(true);
    setAiError(null);
    setAiResult(null);
    setKobyExecutionResult(null);
    setCopiedAiResult(false);
    setVoiceCapsuleOpen(false);
    stopVoiceRecognition();
    try {
      const crmGroupsCap = getCapability<CrmGroupsContract>('crm-groups');
      const formBuilderCap = getCapability<FormBuilderContract>('form-builder');
      const businessSummary = buildKobyCrmUserMessage(mergedAnswers, kobyTenantAssets);

      const execResult = await executeCrmPipelineAction({
        tenantId,
        isGuest: isGuestViewer,
        worker,
        companyName: dnaCompanyName || businessName || undefined,
        businessSummary,
        userMessage: businessSummary,
        knowledgeContext: buildKnowledgeContext(worker, action, dnaKnowledgeBlock) || undefined,
        crmGroupsCap,
        formBuilderCap,
      });
      setKobyExecutionResult(execResult);

      if (execResult.mode === 'executed') {
        try {
          if (formBuilderCap?.getForms) {
            const refreshedForms = await formBuilderCap.getForms();
            if (Array.isArray(refreshedForms)) setFormsList(refreshedForms);
          }
          if (crmGroupsCap?.getGroups) {
            const refreshedGroups = await crmGroupsCap.getGroups();
            if (Array.isArray(refreshedGroups)) setCrmGroups(refreshedGroups);
          }
        } catch {}
      }

      await persistConversationStep({
        stepId: 'crm_pipeline_blueprint',
        stepIndex: 5,
        totalSteps: 5,
        stepTitle: 'בניית משפך CRM וטופס לידים',
        value: `${execResult.createdAssets.length} נכסים · ${execResult.mode}`,
        answers: {
          businessName: dnaCompanyName || businessName || 'העסק שלי',
          crmTrack: mergedAnswers.crmTrack || 'new_leads',
          crmSource: mergedAnswers.crmSource || '',
          crmLinkedAsset: mergedAnswers.crmLinkedAsset || '',
          crmFieldsPref: mergedAnswers.crmFieldsPref || '',
          crmFollowUpGoal: mergedAnswers.crmFollowUpGoal || '',
        },
        completed: true,
        outputSummary: execResult.summaryHe,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בבניית משפך ה-CRM.');
    } finally {
      setRunningAi(false);
    }
  };

  const runCommunityHubPlan = async (answersOverride?: KobyJourneyAnswers) => {
    if (runningAi) return;
    const mergedAnswers = answersOverride || kobyAnswers;
    const finalTopic =
      mergedAnswers.communityType?.trim() ||
      communityTopic.trim() ||
      dnaCompanyName ||
      businessName ||
      'קהילת הלקוחות שלנו';
    const finalGoal =
      mergedAnswers.communityGoal?.trim() ||
      communityGoal.trim() ||
      'שימור, ערך ומכירות חוזרות';
    const richUserMessage = buildKobyCommunityUserMessage(mergedAnswers, kobyTenantAssets);
    setRunningAi(true);
    setAiError(null);
    setAiResult(null);
    setKobyExecutionResult(null);
    setCopiedAiResult(false);
    setVoiceCapsuleOpen(false);
    stopVoiceRecognition();
    try {
      const crmGroupsCap = getCapability<CrmGroupsContract>('crm-groups');
      const execResult = await executeCommunityHubAction({
        tenantId,
        isGuest: isGuestViewer,
        worker,
        companyName: dnaCompanyName || businessName || undefined,
        communityTopic: finalTopic,
        communityGoal: finalGoal,
        userMessage: richUserMessage,
        knowledgeContext: buildKnowledgeContext(worker, action, dnaKnowledgeBlock) || undefined,
        crmGroupsCap,
      });
      setKobyExecutionResult(execResult);

      if (execResult.mode === 'executed') {
        try {
          if (crmGroupsCap?.getGroups) {
            const refreshedGroups = await crmGroupsCap.getGroups();
            if (Array.isArray(refreshedGroups)) setCrmGroups(refreshedGroups);
          }
        } catch {}
      }

      await persistConversationStep({
        stepId: 'community_hub_plan',
        stepIndex: 4,
        totalSteps: 4,
        stepTitle: 'הקמת קהילה ותבניות שידור',
        value: finalTopic,
        answers: {
          communityType: finalTopic,
          communityGoal: finalGoal,
          communityContentStyle: mergedAnswers.communityContentStyle || '',
          communityCadence: mergedAnswers.communityCadence || '',
        },
        completed: true,
        outputSummary: execResult.summaryHe,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בבניית תכנית הקהילה.');
    } finally {
      setRunningAi(false);
    }
  };

  const runSaritSprintFunnel = async (funnelId: string, answers: Record<string, string>) => {
    setRunningAi(true);
    setAiError(null);
    setSaritSprintResult(null);
    setPendingInvoiceFile(null);
    setExpenseIsPaid(null);
    setExpensePaymentMethod('');
    setExpenseCardLast4('');
    setExpenseBankAccount('');
    setExpenseCategoryHe('');
    setExpenseDate('');
    setInvoiceScanError(null);
    try {
      const result = await executeSaritSprintFunnel({
        funnelId,
        answers,
        tenantId,
        isGuest: isGuestViewer,
        worker,
        firebaseApp: db?.app,
        activePaymentProvider,
        ownerPhone: overview?.ownerPhone,
      });
      setSaritSprintResult(result);
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בהרצת הפעולה.');
    } finally {
      setRunningAi(false);
    }
  };

  const handleCheckFileUploadForFunnel = async (file: File) => {
    if (!file || scanningCheckImage) return;
    setScanningCheckImage(true);
    setCheckScanStatusHe(null);
    setAiError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('שגיאה בקריאת קובץ הצ׳ק.'));
        reader.readAsDataURL(file);
      });
      const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const extracted = await extractCheckDetailsFromImage({
        tenantId: isGuestViewer ? '_master' : tenantId,
        workerId: worker.workerId || 'sarit_accounting',
        base64Data,
        mimeType: file.type || 'image/jpeg',
      });

      setSaritFunnelAnswers((prev) => ({
        ...prev,
        checkImageScan: file.name,
        ...(extracted.checkNumber ? { checkNumber: String(extracted.checkNumber).trim() } : {}),
        ...(extracted.bankName ? { bankName: String(extracted.bankName).trim() } : {}),
        ...(extracted.branchNumber ? { branchNumber: String(extracted.branchNumber).trim() } : {}),
        ...(extracted.accountNumber ? { accountNumber: String(extracted.accountNumber).trim() } : {}),
        ...(extracted.accountOwner ? { accountOwner: String(extracted.accountOwner).trim() } : {}),
        ...(extracted.dueDate ? { checkDueDate: String(extracted.dueDate).trim() } : {}),
        ...(extracted.amount && Number(extracted.amount) > 0 && !prev.amount
          ? { amount: String(extracted.amount) }
          : {}),
      }));
      setCheckScanStatusHe('פרטי הצ׳ק חולצו בהצלחה ויתווספו לקבלה ולכרטיס הלקוח!');
      setConvStep((s) => s + 1);
    } catch (err: any) {
      setAiError(err?.message || 'לא הצלחתי לפענח את צילום הצ׳ק. אפשר להמשיך בהקלדה ידנית.');
    } finally {
      setScanningCheckImage(false);
    }
  };

  const handleCopyAiResult = async () => {
    if (!aiResult) return;
    try {
      await navigator.clipboard.writeText(aiResult);
      setCopiedAiResult(true);
      window.setTimeout(() => setCopiedAiResult(false), 2200);
    } catch {}
  };

  const bundlesList = overview?.catalog?.bundles ? Object.values(overview.catalog.bundles) : [];
  const hiredAgents = Object.values(overview?.staffRoster?.hiredAgents || {}).filter(
    (a) => a?.status === 'active'
  );

  const handleStepBack = () => {
    stopVoiceRecognition();
    setVoiceCapsuleOpen(false);
    setCapsuleInput('');
    if (action.toolType === 'landing_page' && journeyIdx > 0) {
      setJourneyIdx((i) => i - 1);
      return;
    }
    if (
      (action.toolType === 'sarit_crm_funnel' ||
        action.toolType === 'sarit_kesher_funnel' ||
        action.toolType === 'sarit_nedarim_funnel') &&
      convStep > 0
    ) {
      if (convStep === 1) {
        setSaritFunnelId(null);
        setSaritFunnelAnswers({});
      }
      setConvStep((s) => Math.max(0, s - 1));
      return;
    }
    if (convStep > 0) {
      setConvStep((s) => s - 1);
      return;
    }
    setProcessStarted(false);
  };

  // --- Single-Question-Per-Step Resolver ---
  const currentStepConfig: SingleStepConfig | null = useMemo(() => {
    if (!processStarted) return null;

    // 1. WHATSAPP AUTOMATION (Deep 6-step guided journey connected to Brand DNA & Tenant Pages)
    if (action.toolType === 'whatsapp_automation') {
      const stepDef = getKobyWhatsappStep(convStep, kobyTenantAssets);
      const commitWaAnswer = (val: string) => {
        const clean = val.trim();
        const nextAnswers: KobyJourneyAnswers = {
          ...kobyAnswers,
          [stepDef.id]: clean,
        };
        setKobyAnswers(nextAnswers);
        if (stepDef.id === 'waGoal') setWaFlowType(clean);
        if (stepDef.id === 'waCustomNiche') setWaBusinessNiche(clean);
        if (stepDef.id === 'waTrigger') setWaTriggerKeyword(clean);
        setCapsuleInput('');
        setVoiceCapsuleOpen(false);
        if (stepDef.isFinal) {
          void runWhatsappAutomation({
            flowType: nextAnswers.waGoal || waFlowType,
            niche: nextAnswers.waCustomNiche || dnaNiche || undefined,
            trigger: nextAnswers.waTrigger || '',
            journeyAnswers: nextAnswers,
          });
        } else {
          setConvStep((s) => s + 1);
        }
      };

      return {
        stepNumber: stepDef.stepNumber,
        totalSteps: stepDef.totalSteps,
        questionHe: stepDef.questionHe,
        subtitleHe: stepDef.subtitleHe,
        inputMode: stepDef.inputMode,
        placeholderHe: stepDef.placeholderHe,
        options: stepDef.options,
        capsuleSuggestions: stepDef.capsuleSuggestions,
        capsuleHeaderHe: stepDef.capsuleHeaderHe,
        autoOpenCapsule: stepDef.autoOpenCapsule,
        optional: stepDef.optional,
        skipLabel: stepDef.skipLabel,
        onSelectOption: commitWaAnswer,
        onSubmitText: (val) => {
          if (!val.trim() && !stepDef.optional) return;
          commitWaAnswer(val);
        },
        onSkip: stepDef.optional ? () => commitWaAnswer('') : undefined,
      };
    }

    // 2. CRM PIPELINE (Deep 5-step guided journey + Quick Test Lead branch)
    if (action.toolType === 'crm_pipeline') {
      const stepDef = getKobyCrmStep(convStep, kobyAnswers, kobyTenantAssets);
      const commitCrmAnswer = (val: string) => {
        const clean = val.trim();
        if (stepDef.id === 'crmTrack') {
          const track: 'new_leads' | 'existing_clients' | 'test_lead' =
            clean === 'test_lead' || clean.includes('בדיקה')
              ? 'test_lead'
              : clean === 'existing_clients' || clean.includes('קיימים') || clean.includes('שימור')
                ? 'existing_clients'
                : 'new_leads';
          setCrmBranch(track === 'test_lead' ? 'test_lead' : 'pipeline');
          setKobyAnswers((prev) => ({ ...prev, crmTrack: track }));
          setCapsuleInput('');
          setVoiceCapsuleOpen(false);
          setConvStep(1);
          return;
        }
        if (stepDef.id === 'testLeadName') {
          if (!clean) return;
          setTestLeadName(clean);
          setCapsuleInput('');
          setVoiceCapsuleOpen(false);
          setConvStep(2);
          return;
        }
        if (stepDef.id === 'testLeadPhone') {
          if (!clean) return;
          setTestLeadPhone(clean);
          setCapsuleInput('');
          void submitTestLead(clean);
          return;
        }

        const nextAnswers: KobyJourneyAnswers = {
          ...kobyAnswers,
          [stepDef.id]: clean,
        };
        setKobyAnswers(nextAnswers);
        setCapsuleInput('');
        setVoiceCapsuleOpen(false);
        if (stepDef.isFinal) {
          void runCrmPipelineBlueprint(nextAnswers);
        } else {
          setConvStep((s) => s + 1);
        }
      };

      return {
        stepNumber: stepDef.stepNumber,
        totalSteps: stepDef.totalSteps,
        questionHe: stepDef.questionHe,
        subtitleHe: stepDef.subtitleHe,
        inputMode: stepDef.inputMode,
        placeholderHe: stepDef.placeholderHe,
        options: stepDef.options,
        capsuleSuggestions: stepDef.capsuleSuggestions,
        capsuleHeaderHe: stepDef.capsuleHeaderHe,
        autoOpenCapsule: stepDef.autoOpenCapsule,
        optional: stepDef.optional,
        skipLabel: stepDef.skipLabel,
        onSelectOption: commitCrmAnswer,
        onSubmitText: (val) => {
          if (!val.trim() && !stepDef.optional) return;
          commitCrmAnswer(val);
        },
        onSkip: stepDef.optional ? () => commitCrmAnswer('') : undefined,
      };
    }

    // 3. COMMUNITY HUB (Deep 4-step guided journey)
    if (action.toolType === 'community_hub') {
      const stepDef = getKobyCommunityStep(convStep, kobyTenantAssets);
      const commitCommunityAnswer = (val: string) => {
        const clean = val.trim();
        const nextAnswers: KobyJourneyAnswers = {
          ...kobyAnswers,
          [stepDef.id]: clean,
        };
        setKobyAnswers(nextAnswers);
        if (stepDef.id === 'communityType') setCommunityTopic(clean);
        if (stepDef.id === 'communityGoal') setCommunityGoal(clean);
        setCapsuleInput('');
        setVoiceCapsuleOpen(false);
        if (stepDef.isFinal) {
          void runCommunityHubPlan(nextAnswers);
        } else {
          setConvStep((s) => s + 1);
        }
      };

      return {
        stepNumber: stepDef.stepNumber,
        totalSteps: stepDef.totalSteps,
        questionHe: stepDef.questionHe,
        subtitleHe: stepDef.subtitleHe,
        inputMode: stepDef.inputMode,
        placeholderHe: stepDef.placeholderHe,
        options: stepDef.options,
        capsuleSuggestions: stepDef.capsuleSuggestions,
        capsuleHeaderHe: stepDef.capsuleHeaderHe,
        autoOpenCapsule: stepDef.autoOpenCapsule,
        optional: stepDef.optional,
        skipLabel: stepDef.skipLabel,
        onSelectOption: commitCommunityAnswer,
        onSubmitText: (val) => {
          if (!val.trim() && !stepDef.optional) return;
          commitCommunityAnswer(val);
        },
        onSkip: stepDef.optional ? () => commitCommunityAnswer('') : undefined,
      };
    }

    // 4. MARKET RESEARCH (DNA-aware: skips company name & niche when already in Brand DNA)
    if (action.toolType === 'market_research') {
      const mrSteps: Array<'name' | 'focus' | 'competitor'> = [
        ...(!hasDnaCompany ? (['name'] as const) : []),
        ...(!hasDnaNiche ? (['focus'] as const) : []),
        'competitor',
      ];
      const activeMrStep = mrSteps[Math.min(convStep, mrSteps.length - 1)];
      const stepNum = Math.min(convStep + 1, mrSteps.length);

      if (activeMrStep === 'name') {
        return {
          stepNumber: stepNum,
          totalSteps: mrSteps.length,
          questionHe: 'איך נקרא העסק או המותג שלך?',
          inputMode: 'text',
          placeholderHe: 'לדוגמה: סטודיו לייזר / משרד עו״ד כהן...',
          onSubmitText: (val) => {
            const clean = val.trim() || businessName || 'העסק שלי';
            setBusinessName(clean);
            persistConversationStep({
              stepId: 'business_name',
              stepIndex: convStep,
              totalSteps: mrSteps.length,
              stepTitle: 'שם העסק',
              value: clean,
              answers: { businessName: clean },
            });
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep((s) => s + 1);
          },
        };
      }
      if (activeMrStep === 'focus') {
        return {
          stepNumber: stepNum,
          totalSteps: mrSteps.length,
          questionHe: 'מה השירות או המוצר המרכזי, ומי קהל היעד?',
          subtitleHe: dnaCompanyName ? `עבור ${dnaCompanyName}` : undefined,
          inputMode: 'text',
          placeholderHe: 'ספר בקצרה מה אנחנו מוכרים ולמי...',
          onSubmitText: (val) => {
            const clean = val.trim();
            if (!clean) return;
            setBusinessFocus(clean);
            persistConversationStep({
              stepId: 'business_focus',
              stepIndex: convStep,
              totalSteps: mrSteps.length,
              stepTitle: 'שירות וקהל יעד',
              value: clean,
              answers: { businessName: dnaCompanyName || businessName, businessFocus: clean },
            });
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep((s) => s + 1);
          },
        };
      }
      return {
        stepNumber: stepNum,
        totalSteps: mrSteps.length,
        questionHe: 'יש מתחרים עיקריים או אתר שכדאי לסרוק?',
        subtitleHe: dnaCompanyName ? `מחקר מותאם ל-DNA של ${dnaCompanyName}` : undefined,
        inputMode: 'text',
        placeholderHe: 'שם מתחרה או כתובת אתר (אופציונלי)',
        optional: true,
        skipLabel: 'דלג והפק דוח עכשיו',
        onSubmitText: (val) => {
          const clean = val.trim();
          setCompetitorHint(clean);
          setCapsuleInput('');
          runMarketResearch(clean);
        },
        onSkip: () => {
          setCompetitorHint('');
          setCapsuleInput('');
          runMarketResearch('');
        },
      };
    }

    // 5. VISUAL UPGRADE (DNA-aware: skips brand name step when already in Brand DNA)
    if (action.toolType === 'visual_upgrade') {
      const totalVuSteps = hasDnaCompany ? 1 : 2;
      if (!hasDnaCompany && convStep === 0) {
        return {
          stepNumber: 1,
          totalSteps: 2,
          questionHe: 'איזה מותג אנחנו משדרגים היום?',
          inputMode: 'text',
          placeholderHe: 'שם המותג או העסק...',
          onSubmitText: (val) => {
            const clean = val.trim() || businessName || 'המותג שלי';
            setBusinessName(clean);
            persistConversationStep({
              stepId: 'brand_name',
              stepIndex: 0,
              totalSteps: 2,
              stepTitle: 'שם המותג',
              value: clean,
              answers: { businessName: clean },
            });
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(1);
          },
        };
      }
      return {
        stepNumber: totalVuSteps,
        totalSteps: totalVuSteps,
        questionHe: 'איזו תחושה המותג צריך לשדר?',
        subtitleHe: dnaCompanyName ? `מחובר ל-DNA של ${dnaCompanyName}` : undefined,
        inputMode: 'choice_or_text',
        placeholderHe: 'או כתוב / אמור במילים שלך את הסגנון...',
        options: VISUAL_STYLE_PRESETS.map((p) => ({ value: p, label: p })),
        onSelectOption: (val) => {
          setBusinessFocus(val);
          setCapsuleInput('');
          runVisualUpgrade(val);
        },
        onSubmitText: (val) => {
          const clean = val.trim();
          if (!clean) return;
          setBusinessFocus(clean);
          setCapsuleInput('');
          runVisualUpgrade(clean);
        },
      };
    }

    // 6. LANDING PAGE JOURNEY (1 step at a time from worker.journeySteps)
    if (action.toolType === 'landing_page') {
      if (!currentJourneyStep) {
        return {
          stepNumber: 1,
          totalSteps: 1,
          questionHe: 'מוכן להפיק את הצעת עמוד הנחיתה?',
          inputMode: 'confirm',
          ctaLabel: 'הפק הצעת עמוד נחיתה',
          onConfirm: () => runLandingPageProposal(),
        };
      }
      const stepKey = currentJourneyStep.saveKey || currentJourneyStep.id;
      const total = Math.max(visibleJourneySteps.length, 1);

      const advanceJourney = (nextAnswers: Record<string, string>, valLabel: string) => {
        setJourneyAnswers(nextAnswers);
        persistConversationStep({
          stepId: currentJourneyStep.id,
          stepIndex: journeyIdx,
          totalSteps: total,
          stepTitle: currentJourneyStep.titleHe,
          value: valLabel,
          answers: nextAnswers,
        });
        setCapsuleInput('');
        setVoiceCapsuleOpen(false);
        if (journeyIdx + 1 < visibleJourneySteps.length) {
          setJourneyIdx(journeyIdx + 1);
        } else {
          runLandingPageProposal(nextAnswers);
        }
      };

      if (currentJourneyStep.widgetType === 'proposal') {
        return {
          stepNumber: journeyIdx + 1,
          totalSteps: total,
          questionHe: currentJourneyStep.titleHe,
          subtitleHe: currentJourneyStep.descriptionHe,
          inputMode: 'confirm',
          ctaLabel: 'אשר והפק עמוד נחיתה',
          summaryPairs: Object.entries(journeyAnswers).map(([k, v]) => ({
            label: visibleJourneySteps.find((s) => (s.saveKey || s.id) === k)?.titleHe || k,
            value: v,
          })),
          onConfirm: () => runLandingPageProposal(),
        };
      }

      if (currentJourneyStep.options && currentJourneyStep.options.length > 0) {
        return {
          stepNumber: journeyIdx + 1,
          totalSteps: total,
          questionHe: currentJourneyStep.titleHe,
          subtitleHe: currentJourneyStep.descriptionHe,
          inputMode: 'choice_or_text',
          placeholderHe: currentJourneyStep.placeholderHe || 'או כתוב / אמור תשובה משלך...',
          options: currentJourneyStep.options.map((opt) => ({
            value: opt.title,
            label: opt.title,
            subtitle: opt.subtitle,
          })),
          optional: Boolean(currentJourneyStep.skipLabel),
          skipLabel: currentJourneyStep.skipLabel,
          onSelectOption: (val) => advanceJourney({ ...journeyAnswers, [stepKey]: val }, val),
          onSubmitText: (val) => {
            const clean = val.trim();
            if (!clean) return;
            advanceJourney({ ...journeyAnswers, [stepKey]: clean }, clean);
          },
          onSkip: currentJourneyStep.skipLabel
            ? () => advanceJourney(journeyAnswers, 'דילוג')
            : undefined,
        };
      }

      if (currentJourneyStep.widgetType === 'entry') {
        return {
          stepNumber: journeyIdx + 1,
          totalSteps: total,
          questionHe: currentJourneyStep.titleHe,
          subtitleHe: currentJourneyStep.descriptionHe,
          inputMode: 'confirm',
          ctaLabel: currentJourneyStep.ctaLabel || 'בוא נתחיל',
          onConfirm: () => advanceJourney(journeyAnswers, 'התחלה'),
        };
      }

      return {
        stepNumber: journeyIdx + 1,
        totalSteps: total,
        questionHe: currentJourneyStep.titleHe,
        subtitleHe: currentJourneyStep.descriptionHe,
        inputMode: 'text',
        placeholderHe: currentJourneyStep.placeholderHe || 'כתוב או דבר את התשובה...',
        optional: Boolean(currentJourneyStep.skipLabel),
        skipLabel: currentJourneyStep.skipLabel,
        onSubmitText: (val) => {
          const clean = val.trim();
          const nextAnswers = clean ? { ...journeyAnswers, [stepKey]: clean } : journeyAnswers;
          advanceJourney(nextAnswers, clean || 'דולג');
        },
        onSkip: currentJourneyStep.skipLabel
          ? () => advanceJourney(journeyAnswers, 'דילוג')
          : undefined,
      };
    }

    // 7. PAYMENT REQUEST (Zero-Typing with Glossary + CRM Contacts + Community URL Params)
    if (action.toolType === 'payment_request') {
      if (convStep === 0) {
        if (saritAssets?.glossaryItems?.length && !payManualServiceMode) {
          return {
            stepNumber: 1,
            totalSteps: 3,
            questionHe: 'עבור איזה שירות או מוצר דרישת התשלום?',
            subtitleHe: 'בחר מהגלוסרי למילוי אוטומטי של השירות והסכום, או הקלד ידנית:',
            inputMode: 'choice',
            options: [
              ...saritAssets.glossaryItems.slice(0, 8).map((g) => ({
                value: `glossary:${g.id}`,
                label: g.name,
                subtitle: `${g.defaultPrice.toLocaleString('he-IL')} ₪${g.category ? ` · ${g.category}` : ''}`,
              })),
              {
                value: '__manual_service__',
                label: '+ שירות / מוצר אחר (הקלדה ידנית)',
                subtitle: 'הזנת שם שירות וסכום חופשי',
              },
            ],
            onSelectOption: (val) => {
              if (val === '__manual_service__') {
                setPayManualServiceMode(true);
                return;
              }
              const gid = val.replace(/^glossary:/, '');
              const item = saritAssets.glossaryItems.find((g) => g.id === gid);
              if (item) {
                setPayServiceTitle(item.name);
                if (item.defaultPrice > 0) {
                  setPayAmountILS(String(item.defaultPrice));
                  setConvStep(2);
                } else {
                  setConvStep(1);
                }
              }
            },
          };
        }
        return {
          stepNumber: 1,
          totalSteps: 3,
          questionHe: 'עבור איזה שירות או מוצר דרישת התשלום?',
          inputMode: 'text',
          placeholderHe: 'לדוגמה: פגישת ייעוץ / חבילת ליווי...',
          onSubmitText: (val) => {
            const clean = val.trim();
            if (!clean) return;
            setPayServiceTitle(clean);
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(1);
          },
        };
      }
      if (convStep === 1) {
        return {
          stepNumber: 2,
          totalSteps: 3,
          questionHe: 'מה הסכום לתשלום (₪)?',
          inputMode: 'number',
          placeholderHe: 'לדוגמה: 450',
          onSubmitText: (val) => {
            const num = Number(val.replace(/[^\d.]/g, ''));
            if (!Number.isFinite(num) || num <= 0) return;
            setPayAmountILS(String(num));
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(2);
          },
        };
      }
      const hasContactsOrCommunities =
        Boolean(saritAssets?.contacts?.length) || Boolean(saritAssets?.communities?.length);
      if (hasContactsOrCommunities && !payManualClientMode) {
        const communityOpts = (saritAssets?.communities || []).slice(0, 4).map((g) => ({
          value: `community:${g.name}`,
          label: `קהילה: ${g.name}`,
          subtitle: `${g.count} חברים · קישור עם פרמטרים מותאמים ב-URL`,
        }));
        const contactOpts = (saritAssets?.contacts || []).slice(0, 8).map((c) => ({
          value: `contact:${c.id}`,
          label: c.name,
          subtitle: [c.phone, c.city].filter(Boolean).join(' · ') || 'לקוח מה-CRM',
        }));
        return {
          stepNumber: 3,
          totalSteps: 3,
          questionHe: 'למי לשלוח את דרישת התשלום?',
          subtitleHe: 'בחר לקוח או קהילה ליצירת קישור עם פרמטרים אישיים ב-URL:',
          inputMode: 'choice',
          options: [
            ...contactOpts,
            ...communityOpts,
            {
              value: '__manual_client__',
              label: '+ הקלד שם לקוח ידנית',
              subtitle: 'הזנת שם חופשי',
            },
            {
              value: '__skip_client__',
              label: 'הפק קישור כללי (ללא שם)',
              subtitle: 'קישור פתוח לכולם',
            },
          ],
          onSelectOption: (val) => {
            if (val === '__manual_client__') {
              setPayManualClientMode(true);
              return;
            }
            if (val === '__skip_client__') {
              setPayClientName('');
              void runPaymentRequest('');
              return;
            }
            if (val.startsWith('community:')) {
              const communityName = val.replace(/^community:/, '');
              setPayClientName(`קהילת ${communityName}`);
              void runPaymentRequest('', { communityName });
              return;
            }
            if (val.startsWith('contact:')) {
              const cid = val.replace(/^contact:/, '');
              const c = saritAssets?.contacts.find((x) => x.id === cid);
              if (c) {
                setPayClientName(c.name);
                void runPaymentRequest(c.name, {
                  contactId: c.id,
                  phone: c.phone,
                  email: c.email,
                });
              }
            }
          },
        };
      }
      return {
        stepNumber: 3,
        totalSteps: 3,
        questionHe: 'מה שם הלקוח? (אופציונלי)',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: דניאל לוי',
        optional: true,
        skipLabel: 'דלג והפק דרישת תשלום',
        onSubmitText: (val) => {
          const clean = val.trim();
          setPayClientName(clean);
          setCapsuleInput('');
          void runPaymentRequest(clean);
        },
        onSkip: () => {
          setPayClientName('');
          setCapsuleInput('');
          void runPaymentRequest('');
        },
      };
    }

    // 8. RECEIPT ISSUE (5 single questions, client selection first with CRM contact cards)
    if (action.toolType === 'receipt_issue' && activePaymentProvider !== 'kesher') {
      if (convStep === 0) {
        if (saritAssets?.contacts?.length && !receiptManualClientMode) {
          return {
            stepNumber: 1,
            totalSteps: 5,
            questionHe: 'למי יוצאת הקבלה / החשבונית?',
            subtitleHe: 'בחר לקוח ממאגר אנשי הקשר של הטננט או לקוח חדש:',
            inputMode: 'choice',
            options: [
              ...saritAssets.contacts.slice(0, 10).map((c) => ({
                value: c.id,
                label: c.name,
                subtitle: [c.phone, c.city].filter(Boolean).join(' · ') || 'לקוח CRM',
              })),
              {
                value: '__manual_receipt_client__',
                label: '+ לקוח חדש (הקלדה ידנית)',
              },
            ],
            onSelectOption: (val) => {
              if (val === '__manual_receipt_client__') {
                setReceiptManualClientMode(true);
                return;
              }
              const c = saritAssets.contacts.find((x) => x.id === val);
              if (c) {
                setReceiptClientName(c.name);
                setConvStep(1);
              }
            },
          };
        }
        return {
          stepNumber: 1,
          totalSteps: 5,
          questionHe: 'מה שם הלקוח או החברה?',
          inputMode: 'text',
          placeholderHe: 'שם מלא או שם חברה...',
          onSubmitText: (val) => {
            const clean = val.trim();
            if (!clean) return;
            setReceiptClientName(clean);
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(1);
          },
        };
      }
      if (convStep === 1) {
        return {
          stepNumber: 2,
          totalSteps: 5,
          questionHe: 'איזה מסמך להפיק?',
          inputMode: 'choice_or_text',
          placeholderHe: 'אמור או כתוב: קבלה או חשבונית מס קבלה...',
          options: [
            { value: 'קבלה', label: 'קבלה' },
            { value: 'חשבונית מס קבלה', label: 'חשבונית מס קבלה' },
          ],
          onSelectOption: (val) => {
            setReceiptDocType(val === 'חשבונית מס קבלה' ? 'חשבונית מס קבלה' : 'קבלה');
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(2);
          },
          onSubmitText: (val) => {
            const clean = val.trim();
            if (!clean) return;
            setReceiptDocType(clean.includes('חשבונית') ? 'חשבונית מס קבלה' : 'קבלה');
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(2);
          },
        };
      }
      if (convStep === 2) {
        return {
          stepNumber: 3,
          totalSteps: 5,
          questionHe: 'מה הסכום (₪)?',
          inputMode: 'number',
          placeholderHe: 'לדוגמה: 1200',
          onSubmitText: (val) => {
            const num = Number(val.replace(/[^\d.]/g, ''));
            if (!Number.isFinite(num) || num <= 0) return;
            setReceiptAmountILS(String(num));
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(3);
          },
        };
      }
      if (convStep === 3) {
        return {
          stepNumber: 4,
          totalSteps: 5,
          questionHe: 'מה אמצעי התשלום?',
          inputMode: 'choice_or_text',
          placeholderHe: 'אמור או כתוב: אשראי / ביט / העברה...',
          options: [
            { value: 'אשראי', label: 'אשראי' },
            { value: 'ביט', label: 'ביט' },
            { value: 'העברה', label: 'העברה' },
          ],
          onSelectOption: (val) => {
            setReceiptPaymentMethod(val as 'אשראי' | 'ביט' | 'העברה');
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(4);
          },
          onSubmitText: (val) => {
            const clean = val.trim();
            if (!clean) return;
            const method = clean.includes('ביט')
              ? 'ביט'
              : clean.includes('העברה')
                ? 'העברה'
                : 'אשראי';
            setReceiptPaymentMethod(method);
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(4);
          },
        };
      }
      return {
        stepNumber: 5,
        totalSteps: 5,
        questionHe: 'מה תיאור השירות או העסקה?',
        inputMode: 'text',
        placeholderHe: 'לדוגמה: שירותי עיצוב ומיתוג לחודש נוכחי...',
        onSubmitText: (val) => {
          const clean = val.trim();
          if (!clean) return;
          setReceiptDescription(clean);
          setCapsuleInput('');
          runReceiptIssue(clean);
        },
      };
    }

    // 9. EXPENSES TRACKER (Image/PDF Invoice Scan via Gemini + Payment Status + Glossary + KosCloud Archive)
    if (action.toolType === 'expenses_tracker' || action.toolType === 'expense_tracker') {
      if (convStep === 0) {
        return {
          stepNumber: 1,
          totalSteps: 6,
          questionHe: 'העלה חשבונית (תמונה או PDF) או הקלד תיאור:',
          inputMode: 'text',
          placeholderHe: 'למשל: דלק לפגישה 250 ש״ח / מנוי קנבה...',
          onUploadInvoiceFile: (file) => void handleInvoiceFileUpload(file),
          onSubmitText: (val) => {
            const clean = val.trim();
            if (!clean) return;
            setExpenseText(clean);
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(1);
          },
        };
      }
      if (convStep === 1) {
        return {
          stepNumber: 2,
          totalSteps: 6,
          questionHe: 'מה שם הספק? (אופציונלי)',
          inputMode: expenseGlossary?.suppliers.length ? 'choice_or_text' : 'text',
          placeholderHe: 'לדוגמה: גוגל / פז / אופיס דיפו...',
          options: (expenseGlossary?.suppliers || []).slice(0, 4).map((s) => ({
            value: s,
            label: s,
          })),
          optional: true,
          skipLabel: 'דלג',
          onSelectOption: (val) => {
            setExpenseSupplierName(val);
            setConvStep(2);
          },
          onSubmitText: (val) => {
            setExpenseSupplierName(val.trim());
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(2);
          },
          onSkip: () => {
            setExpenseSupplierName('');
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(2);
          },
        };
      }
      if (convStep === 2) {
        return {
          stepNumber: 3,
          totalSteps: 6,
          questionHe: 'מה הסכום ב-₪? (אופציונלי)',
          inputMode: 'number',
          placeholderHe: 'לדוגמה: 280',
          optional: true,
          skipLabel: 'המשך',
          onSubmitText: (val) => {
            const clean = val.replace(/[^\d.]/g, '');
            setExpenseAmountILS(clean);
            setCapsuleInput('');
            setConvStep(3);
          },
          onSkip: () => {
            setExpenseAmountILS('');
            setCapsuleInput('');
            setConvStep(3);
          },
        };
      }
      if (convStep === 3) {
        return {
          stepNumber: 4,
          totalSteps: 6,
          questionHe: 'האם החשבונית כבר שולמה?',
          inputMode: 'choice',
          options: [
            { value: 'paid', label: 'כן, שולם' },
            { value: 'unpaid', label: 'טרם שולם' },
          ],
          onSelectOption: (val) => {
            const paid = val === 'paid';
            setExpenseIsPaid(paid);
            if (!paid) {
              setExpensePaymentMethod('');
              setExpenseCardLast4('');
              setExpenseBankAccount('');
              setConvStep(6);
            } else {
              setConvStep(4);
            }
          },
        };
      }
      if (convStep === 4) {
        return {
          stepNumber: 5,
          totalSteps: 6,
          questionHe: 'באיזה אופן שולמה ההוצאה?',
          inputMode: 'choice',
          options: [
            { value: 'אשראי', label: 'כרטיס אשראי' },
            { value: 'העברה בנקאית', label: 'העברה בנקאית' },
            { value: 'ביט', label: 'ביט / אפליקציה' },
            { value: 'מזומן', label: 'מזומן' },
            { value: 'צ׳ק', label: 'צ׳ק' },
          ],
          onSelectOption: (val) => {
            setExpensePaymentMethod(val);
            if (val === 'אשראי' || val === 'העברה בנקאית') {
              setConvStep(5);
            } else {
              setExpenseCardLast4('');
              setExpenseBankAccount('');
              setConvStep(6);
            }
          },
        };
      }
      if (convStep === 5) {
        const isCard = expensePaymentMethod === 'אשראי';
        const glossaryList = isCard
          ? expenseGlossary?.cardsLast4 || []
          : expenseGlossary?.bankAccounts || [];
        return {
          stepNumber: 5,
          totalSteps: 6,
          questionHe: isCard
            ? 'מהן 4 הספרות האחרונות של הכרטיס?'
            : 'מה מספר חשבון הבנק ממנו הועבר?',
          inputMode: glossaryList.length ? 'choice_or_text' : 'text',
          placeholderHe: isCard ? 'לדוגמה: 4821' : 'לדוגמה: 12-650-123456',
          options: glossaryList.slice(0, 4).map((item) => ({
            value: item,
            label: isCard ? `כרטיס •••• ${item}` : `חשבון ${item}`,
          })),
          onSelectOption: (val) => {
            if (isCard) setExpenseCardLast4(val);
            else setExpenseBankAccount(val);
            setConvStep(6);
          },
          onSubmitText: (val) => {
            const clean = val.trim();
            if (!clean) return;
            if (isCard) setExpenseCardLast4(clean.replace(/\D/g, '').slice(-4) || clean);
            else setExpenseBankAccount(clean);
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(6);
          },
        };
      }
      return {
        stepNumber: 6,
        totalSteps: 6,
        questionHe: 'תיעוד חכם מוכן לאישור:',
        subtitleHe: pendingInvoiceFile
          ? 'הקובץ יישמר ב-KosCloud בתיקיית הוצאות'
          : 'בדוק את הפרטים ואשר לשמירה במשרד',
        inputMode: 'confirm',
        ctaLabel: 'אשר ותעד הוצאה',
        summaryPairs: [
          { label: 'תיאור', value: expenseText || 'הוצאה עסקית' },
          ...(expenseSupplierName ? [{ label: 'ספק', value: expenseSupplierName }] : []),
          ...(expenseCategoryHe ? [{ label: 'סיווג', value: expenseCategoryHe }] : []),
          ...(expenseAmountILS ? [{ label: 'סכום', value: `₪${expenseAmountILS}` }] : []),
          ...(expenseDate ? [{ label: 'תאריך', value: expenseDate }] : []),
          { label: 'סטטוס', value: expenseIsPaid ? 'שולם' : 'לא שולם' },
          ...(expenseIsPaid && expensePaymentMethod
            ? [{ label: 'אופן תשלום', value: expensePaymentMethod }]
            : []),
          ...(expenseIsPaid && expensePaymentMethod === 'אשראי' && expenseCardLast4
            ? [{ label: 'כרטיס', value: `•••• ${expenseCardLast4}` }]
            : []),
          ...(expenseIsPaid && expensePaymentMethod === 'העברה בנקאית' && expenseBankAccount
            ? [{ label: 'מספר חשבון', value: expenseBankAccount }]
            : []),
          ...(pendingInvoiceFile
            ? [
                {
                  label: 'קובץ ל-KosCloud',
                  value: `${expenseSupplierName || 'חשבונית'} - ${expenseDate || new Date().toISOString().slice(0, 10)}`,
                },
              ]
            : []),
        ],
        onConfirm: () => {
          void runExpensesTracker(expenseAmountILS);
        },
      };
    }

    // 10. SARIT DYNAMIC SPRINT FUNNELS (CRM / KESHER / NEDARIM)
    if (
      action.toolType === 'sarit_crm_funnel' ||
      action.toolType === 'sarit_kesher_funnel' ||
      action.toolType === 'sarit_nedarim_funnel' ||
      (action.toolType === 'receipt_issue' && activePaymentProvider === 'kesher')
    ) {
      const moduleKey: SaritFunnelModule =
        action.toolType === 'sarit_crm_funnel'
          ? 'crm'
          : action.toolType === 'sarit_kesher_funnel' || action.toolType === 'receipt_issue'
            ? 'kesher'
            : 'nedarim';
      const moduleFunnels = getFunnelsByModule(moduleKey);

      const preselectedFunnelId = (action as any).defaultFunnelId as string | undefined;
      const effectiveFunnelId =
        saritFunnelId ||
        preselectedFunnelId ||
        (action.toolType === 'receipt_issue' ? 'kesher_manual_receipt' : '');

      if ((convStep === 0 && action.toolType !== 'receipt_issue' && !preselectedFunnelId) || !effectiveFunnelId) {
        const moduleTitle =
          moduleKey === 'crm'
            ? 'איזו פעולת CRM תרצה ששרית תבצע?'
            : moduleKey === 'kesher'
              ? 'איזו פעולת סליקה או קבלות בקשר תרצה לבצע?'
              : 'איזו פעולה בנדרים פלוס תרצה לבצע?';
        return {
          stepNumber: 1,
          totalSteps: 2,
          questionHe: moduleTitle,
          subtitleHe: 'בחר פעולה לפתיחת ספרינט איסוף נתונים ממוקד:',
          inputMode: 'choice',
          options: moduleFunnels.map((f) => ({
            value: f.id,
            label: f.titleHe,
            subtitle: f.subtitleHe,
          })),
          onSelectOption: (val) => {
            setSaritFunnelId(val);
            setSaritFunnelAnswers({});
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(1);
          },
        };
      }

      const activeFunnel = SARIT_FUNNEL_ACTIONS.find((f) => f.id === effectiveFunnelId);
      if (activeFunnel) {
        const visibleSteps = getVisibleStepsForFunnel(
          activeFunnel,
          saritFunnelAnswers,
          saritAssets
        );
        const stepIdx =
          (action.toolType === 'receipt_issue' || Boolean(preselectedFunnelId)) && !saritFunnelId
            ? convStep
            : convStep - 1;
        const totalSteps = visibleSteps.length + 1;

        if (stepIdx < visibleSteps.length) {
          const stepDef = visibleSteps[stepIdx];
          const advanceStep = (val: string) => {
            const nextAnswers = applySaritFunnelStepAnswer(
              stepDef.key,
              val,
              saritFunnelAnswers,
              saritAssets
            );
            setSaritFunnelAnswers(nextAnswers);
            setCapsuleInput('');
            setVoiceCapsuleOpen(false);
            setConvStep(convStep + 1);
          };

          return {
            stepNumber: convStep + 1,
            totalSteps,
            questionHe: stepDef.questionHe,
            subtitleHe: stepDef.subtitleHe || activeFunnel.titleHe,
            inputMode: stepDef.inputMode,
            placeholderHe: stepDef.placeholderHe,
            options: stepDef.options,
            optional: stepDef.optional,
            skipLabel: stepDef.skipLabel || 'דלג',
            onSelectOption: (val) => advanceStep(val),
            onSubmitText: (val) => {
              const clean = val.trim();
              if (!clean && !stepDef.optional) return;
              advanceStep(clean);
            },
            onSkip: stepDef.optional ? () => advanceStep('') : undefined,
            onUploadCheckFile:
              stepDef.inputMode === 'check_upload'
                ? (file) => void handleCheckFileUploadForFunnel(file)
                : undefined,
          };
        }

        // Final confirmation step before execution
        const summaryPairs = visibleSteps
          .filter((s) => Boolean(saritFunnelAnswers[s.key]))
          .map((s) => {
            const raw = saritFunnelAnswers[s.key];
            let displayVal = raw;
            if (s.key === 'cardNumber' && raw.length >= 4) {
              displayVal = `•••• ${raw.slice(-4)}`;
            } else if (s.key === 'cvv') {
              displayVal = '•••';
            } else if (s.options) {
              const opt = s.options.find((o) => o.value === raw);
              if (opt) displayVal = opt.label;
            }
            return {
              label: s.questionHe.replace(/\?|:|\(אופציונלי\)/g, '').trim(),
              value: displayVal,
            };
          });

        const isCheckPayment = saritFunnelAnswers.paymentType === 'Check';

        return {
          stepNumber: totalSteps,
          totalSteps,
          questionHe: `אישור נתונים לביצוע: ${activeFunnel.titleHe}`,
          subtitleHe: 'בדוק שהפרטים מדויקים לפני ששרית מבצעת את הפעולה:',
          inputMode: 'confirm',
          summaryPairs,
          showCheckReminder: isCheckPayment,
          checkReminderChecked: saritFunnelAnswers.checkDepositReminder === 'yes',
          onToggleCheckReminder: (checked) => {
            setSaritFunnelAnswers((prev) => ({
              ...prev,
              checkDepositReminder: checked ? 'yes' : 'no',
            }));
          },
          ctaLabel: 'בצע פעולה והצג כרטיסיות ◀',
          onConfirm: () => {
            void runSaritSprintFunnel(activeFunnel.id, saritFunnelAnswers);
          },
        };
      }
    }

    // YONI: HOME PAGE GENERATOR FUNNEL
    if (action.toolType === 'yony_home_page_funnel') {
      if (convStep === 0) {
        return {
          stepNumber: 1,
          totalSteps: 2,
          questionHe: 'מה התחום או הקטגוריה המרכזית של העסק?',
          subtitleHe: dnaCompanyName ? `מחובר למותג: ${dnaCompanyName}` : undefined,
          inputMode: 'choice_or_text',
          placeholderHe: 'או כתוב את תחום העסק במילים שלך...',
          options: YONY_CATEGORY_SUGGESTIONS.map((cat) => ({ value: cat, label: cat })),
          onSelectOption: (val) => {
            setYonyHomeCategory(val);
            setCapsuleInput('');
            setConvStep(1);
          },
          onSubmitText: (val) => {
            const clean = val.trim();
            if (!clean) return;
            setYonyHomeCategory(clean);
            setCapsuleInput('');
            setConvStep(1);
          },
        };
      }
      return {
        stepNumber: 2,
        totalSteps: 2,
        questionHe: 'מה תרצה להדגיש בעמוד הבית החדש?',
        subtitleHe: `קטגוריה: ${yonyHomeCategory || dnaNiche || 'כללי'}`,
        inputMode: 'choice',
        options: YONY_PRIMARY_FOCUS_OPTIONS.map((opt) => ({
          value: opt.value,
          label: opt.label,
          subtitle: opt.subtitle,
        })),
        onSelectOption: (val) => {
          const focus = val as YonyPrimaryFocus;
          setYonyHomeFocus(focus);
          setCapsuleInput('');
          void runYonyHomePage(yonyHomeCategory, focus);
        },
      };
    }

    // YONI: PAGE VIEWS REPORT FUNNEL
    if (action.toolType === 'yony_page_views_funnel') {
      return {
        stepNumber: 1,
        totalSteps: 1,
        questionHe: 'להפיק דוח צפיות וביצועים לכל העמודים שלך?',
        subtitleHe: 'יוני יאסוף את נתוני הצפיות מעמוד הבית, דפי הנחיתה והמאמרים.',
        inputMode: 'confirm',
        ctaLabel: 'הצג דוח צפיות עכשיו ◀',
        onConfirm: () => {
          void runYonyPageViewsReport();
        },
      };
    }

    return null;
  }, [
    processStarted,
    action.toolType,
    convStep,
    crmBranch,
    journeyIdx,
    currentJourneyStep,
    visibleJourneySteps,
    journeyAnswers,
    businessName,
    businessFocus,
    waFlowType,
    waBusinessNiche,
    waTriggerKeyword,
    testLeadName,
    testLeadPhone,
    testLeadNote,
    communityTopic,
    communityGoal,
    payServiceTitle,
    payAmountILS,
    payClientName,
    receiptDocType,
    receiptClientName,
    receiptAmountILS,
    receiptPaymentMethod,
    receiptDescription,
    expenseText,
    expenseSupplierName,
    expenseAmountILS,
    saritFunnelId,
    saritFunnelAnswers,
    saritAssets,
    payManualServiceMode,
    payManualClientMode,
    receiptManualClientMode,
    hasDnaNiche,
    hasDnaCompany,
    dnaCompanyName,
    dnaNiche,
    kobyAnswers,
    kobyTenantAssets,
  ]);

  const hasResult = Boolean(
    kobyExecutionResult ||
      workerLiveResult ||
      saritSprintResult ||
      yonyHomeResult ||
      yonyViewsReport ||
      aiResult ||
      leadSubmitFeedback
  );

  // Auto-open the Smart Autocomplete Capsule on database-backed steps so user immediately sees live suggestions
  useEffect(() => {
    if (processStarted && !runningAi && !hasResult && currentStepConfig?.autoOpenCapsule) {
      setVoiceCapsuleOpen(true);
    }
  }, [
    processStarted,
    runningAi,
    hasResult,
    convStep,
    journeyIdx,
    currentStepConfig?.autoOpenCapsule,
  ]);

  const filteredCapsuleSuggestions = useMemo(() => {
    const list = currentStepConfig?.capsuleSuggestions || [];
    if (list.length === 0) return [];
    const q = capsuleInput.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.subtitle && item.subtitle.toLowerCase().includes(q)) ||
        (item.badge && item.badge.toLowerCase().includes(q)) ||
        item.value.toLowerCase().includes(q)
    );
  }, [currentStepConfig?.capsuleSuggestions, capsuleInput]);

  // Sync bottom input capsule automatically with active text/number question
  useEffect(() => {
    if (!processStarted || runningAi || submittingLead || hasResult || !currentStepConfig) {
      return;
    }
    const needsTextInput =
      Boolean(currentStepConfig.onSubmitText) &&
      currentStepConfig.inputMode !== 'choice' &&
      currentStepConfig.inputMode !== 'confirm';
    if (needsTextInput) {
      setVoiceCapsuleOpen(true);
      const timer = window.setTimeout(() => {
        capsuleInputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    } else {
      setVoiceCapsuleOpen(false);
    }
  }, [
    processStarted,
    runningAi,
    submittingLead,
    hasResult,
    currentStepConfig?.stepNumber,
    currentStepConfig?.inputMode,
  ]);

  const handleOpenMicCapsule = () => {
    stopAudio();
    setVoiceCapsuleOpen(true);
    if (!isListening) {
      startVoiceRecognition();
    }
  };

  const handleCapsuleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStepConfig?.onSubmitText) return;
    stopVoiceRecognition();
    currentStepConfig.onSubmitText(capsuleInput);
  };

  return (
    <section
      dir="rtl"
      className="relative w-full h-[100dvh] overflow-hidden bg-black flex items-center justify-center select-none"
    >
      {/* Desktop Ambient Background */}
      <div
        aria-hidden="true"
        className="hidden md:block absolute inset-0 overflow-hidden pointer-events-none"
      >
        {worker.media.officeBackgroundUrl ? (
          <img
            src={worker.media.officeBackgroundUrl}
            alt=""
            className="w-full h-full object-cover scale-110 blur-xl opacity-45"
          />
        ) : (
          <div
            className="w-full h-full"
            style={{
              background: 'linear-gradient(180deg, #0b2442 0%, #0d4b6e 50%, #0b2b38 100%)',
            }}
          />
        )}
        <div className="absolute inset-0 bg-slate-950/55" />
      </div>

      {/* Unified 9:16 Studio Frame (Always keeps waiting video behind + simple UI) */}
      <div
        className="relative z-10 w-full h-full md:w-auto md:h-[96dvh] md:aspect-[9/16] md:rounded-3xl md:overflow-hidden md:shadow-[0_28px_80px_rgba(0,0,0,0.8)] md:border md:border-white/15 flex flex-col justify-between"
        style={{
          background: 'linear-gradient(180deg, #1258ad 0%, #1c85b8 48%, #2bb8c2 100%)',
        }}
      >
        {/* Fullscreen Living Office Video Background (Plays Intro Video when Intro Action selected) */}
        {stageVideoUrl ? (
          <video
            key={`${isIntroAction ? 'intro' : 'wait'}-${stageVideoUrl}`}
            src={stageVideoUrl}
            poster={fullBodyCutout}
            autoPlay
            loop={!isIntroAction}
            muted={!isIntroAction || isMuted}
            playsInline
            onClick={isIntroAction ? () => setIsMuted((m) => !m) : undefined}
            className={`${isIntroAction ? 'cursor-pointer' : 'pointer-events-none'} absolute inset-0 w-full h-full object-cover object-center`}
          />
        ) : (
          fullBodyCutout && (
            <img
              src={fullBodyCutout}
              alt={worker.identity.nameHe}
              className="pointer-events-none absolute inset-0 w-full h-full object-cover object-top"
            />
          )
        )}

        {/* Bottom Scrim for Face-Safe Contrast (Lighter opacity so waiting video shines through) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black/60 via-black/20 to-transparent"
        />

        {/* Backdrop inside stage when actions dropdown is open */}
        {menuOpen && (
          <div
            className="absolute inset-0 z-20 bg-slate-950/45 backdrop-blur-[2px]"
            onClick={() => setMenuOpen(false)}
          />
        )}

        {/* UNIFIED TOP CAPSULE + DROPDOWN (Shared with WorkerStageCanvas) */}
        <div className="relative z-40 px-3 pt-4 shrink-0 flex flex-col items-center">
          <WorkerTopCapsule
            title={`המשרד של ${worker.identity.nameHe}`}
            avatarUrl={avatarUrl}
            menuOpen={menuOpen}
            onToggleMenu={() => setMenuOpen((p) => !p)}
            onBackToOffice={() => {
              stopAudio();
              onBackToVideo();
            }}
            backToOfficeLabel="חזרה למשרד"
            hiredOtherWorkers={hiredOtherWorkers}
            unhiredOtherWorkers={unhiredOtherWorkers}
            onSelectWorker={(wid) => {
              const target = (allWorkers || []).find((w) => w.workerId === wid);
              setMenuOpen(false);
              stopAudio();
              if (target?.commercial?.agentId && onSwitchWorkerByAgentId) {
                onSwitchWorkerByAgentId(target.commercial.agentId);
              } else {
                onBackToVideo();
              }
            }}
            remainingActions={remainingActionMenuItems}
            onSelectAction={(act) => {
              setMenuOpen(false);
              onSelectAction(act);
            }}
          />
        </div>

        {/* FACE-SAFE CONTENT AREA (Spread cleanly between top menu pill and bottom edge) */}
        <div className="relative z-10 flex-1 flex flex-col justify-end px-3 pt-2 pb-3 min-h-0 overflow-hidden">
          {/* INTRO VIDEO MODE: Direct Intro Video + Clear Back to Office CTA (No Waiting Text Box) */}
          {isIntroAction ? (
            <div className="w-full flex items-center justify-center gap-2 pb-2">
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                className="px-4 py-2 rounded-full bg-slate-950/80 hover:bg-slate-900 border border-white/20 text-xs font-bold text-white backdrop-blur-md shadow-lg transition cursor-pointer inline-flex items-center gap-1.5"
              >
                {isMuted ? <VolumeX className="w-4 h-4 text-amber-300" /> : <Volume2 className="w-4 h-4 text-emerald-300" />}
                <span>{isMuted ? 'הפעל קול' : 'השתק'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAudio();
                  onBackToVideo();
                }}
                className="px-5 py-2 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black shadow-lg transition cursor-pointer"
              >
                כניסה למשרד של {worker.identity.nameHe} ←
              </button>
            </div>
          ) : (
            <>
          {/* STAGE 1: INTRO CAPSULE */}
          {!processStarted && (
            <div className="w-full rounded-2xl bg-[#071726]/[0.88] border border-cyan-300/25 shadow-[0_14px_35px_rgba(0,0,0,0.6)] px-3.5 py-2.5 space-y-1 text-right backdrop-blur-md">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-xs font-extrabold text-white leading-snug">
                  {action.labelHe}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    if (isMuted) {
                      replaySegmentAudio();
                    } else {
                      setIsMuted(true);
                      stopAudio();
                    }
                  }}
                  title={isMuted ? 'הפעל שמע' : 'השמע / השתק'}
                  className="p-1.5 rounded-lg bg-slate-900/90 border border-cyan-400/25 text-cyan-300 hover:bg-slate-800 shrink-0 transition cursor-pointer"
                >
                  {isMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-amber-300" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <p className="text-[11px] text-slate-200/90 leading-relaxed line-clamp-3">
                {activeSegment?.spokenText || action.promptHint}
              </p>
            </div>
          )}

          {/* STAGE 2: LOADING STATE */}
          {processStarted && (runningAi || submittingLead) && (
            <div className="w-full rounded-2xl bg-[#071726]/[0.88] border border-cyan-300/35 shadow-[0_14px_35px_rgba(0,0,0,0.65)] px-4 py-4 text-center backdrop-blur-md flex items-center justify-center gap-2.5">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-300 shrink-0" />
              <span className="text-xs sm:text-sm font-bold text-white">
                {worker.identity.nameHe}{' '}
                {worker.identity.gender === 'female' ? 'מכינה' : 'מכין'} עבורך את התוצאה...
              </span>
            </div>
          )}

          {/* STAGE 2: ERROR BANNER */}
          {processStarted && aiError && !runningAi && (
            <div className="mb-2 rounded-xl border border-rose-500/45 bg-rose-950/85 backdrop-blur-md px-3.5 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-2">
              <span>{aiError}</span>
              <button
                type="button"
                onClick={() => setAiError(null)}
                className="text-rose-300 hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* STAGE 2: RESULT VIEW (Scrollable inside 9:16 frame over waiting video) */}
          {processStarted && !runningAi && !submittingLead && hasResult && (
            <div className="w-full max-h-[62dvh] overflow-y-auto space-y-2.5 pr-0.5 select-text">
              {leadSubmitFeedback && (
                <div
                  className={`rounded-2xl p-4 space-y-3 backdrop-blur-md border shadow-2xl ${
                    leadSubmitFeedback.ok
                      ? 'bg-[#06221e]/92 border-emerald-400/50 text-emerald-100'
                      : 'bg-rose-950/90 border-rose-400/50 text-rose-100'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-bold leading-relaxed">
                    {leadSubmitFeedback.message}
                  </div>
                  <button
                    type="button"
                    onClick={handleRestartProcess}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>התחל מחדש</span>
                  </button>
                </div>
              )}

              {kobyExecutionResult && (
                <WorkerDocumentResultCard
                  tenantId={tenantId}
                  worker={worker}
                  titleHe={action.labelHe || 'תוצר פעולת משרד'}
                  summaryHe={kobyExecutionResult.summaryHe || `${worker.identity.nameHe} השלים את הפעולה.`}
                  markdownBody={buildMarkdownFromKobyResult(kobyExecutionResult)}
                  clientName={overview?.clientName || tenantId}
                  recipientPhone={overview?.ownerPhone}
                  primaryUrl={kobyExecutionResult.formUrl || kobyExecutionResult.waMeTestUrl || kobyExecutionResult.createdAssets?.[0]?.liveUrl}
                  primaryUrlLabel={kobyExecutionResult.formUrl ? 'פתח טופס לידים' : kobyExecutionResult.waMeTestUrl ? 'פתח בדיקת וואטסאפ' : 'פתח נכס חי'}
                  isPreview={kobyExecutionResult.mode === 'preview'}
                  onReset={handleRestartProcess}
                  onActivateInOffice={() => {
                    const isOfficeBase = worker.commercial.agentId === 'office_base';
                    onOpenCeremony({
                      kind: isOfficeBase ? 'office_rent' : 'agent',
                      itemId: worker.commercial.agentId,
                      titleHe: isOfficeBase
                        ? `שכירות המשרד הדיגיטלי (${worker.identity.nameHe})`
                        : `גיוס ${worker.identity.nameHe} — ${worker.identity.roleTitleHe}`,
                      amountILS: worker.commercial.monthlyPriceILS,
                      highlightsHe: [
                        worker.commercial.includedActionsLabelHe,
                        worker.uniqueMechanism,
                        'ללא התחייבות מתמשכת וללא מינוס',
                      ].filter(Boolean),
                    });
                  }}
                />
              )}

              {saritSprintResult && (
                <SaritSprintResultCard
                  result={saritSprintResult}
                  onConfirmAndReturn={() => {
                    stopAudio();
                    onBackToVideo();
                  }}
                  onReset={handleRestartProcess}
                />
              )}

              {yonyHomeResult && (
                <div
                  dir="rtl"
                  className="rounded-2xl bg-[#071c2b]/95 border border-cyan-400/50 p-4 space-y-3 shadow-2xl backdrop-blur-md"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-xs font-black">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>עמוד הבית החכם נוצר ונשמר!</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleRestartProcess}
                      className="text-[11px] font-bold text-cyan-200 hover:text-white underline cursor-pointer"
                    >
                      התחל מחדש
                    </button>
                  </div>
                  <div className="rounded-xl bg-slate-950/75 border border-white/10 p-3 space-y-1">
                    <div className="text-sm font-black text-white">
                      {yonyHomeResult.pageConfig.pageTitle}
                    </div>
                    <div className="text-[11px] text-slate-300">
                      מיקוד נבחר:{' '}
                      {YONY_PRIMARY_FOCUS_OPTIONS.find((o) => o.value === yonyHomeFocus)?.label ||
                        'מאוזן'}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={yonyHomeResult.publicUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>צפה בעמוד הבית</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        const pb = getCapability<PageBuilderContract>('page-builder');
                        pb?.openPageBuilder?.(yonyHomeResult.pageId);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs border border-white/15 transition cursor-pointer"
                    >
                      <span>ערוך בבונה האתרים</span>
                    </button>
                  </div>
                </div>
              )}

              {yonyViewsReport && (
                <div
                  dir="rtl"
                  className="rounded-2xl bg-[#071c2b]/95 border border-emerald-400/50 p-4 space-y-3 shadow-2xl backdrop-blur-md"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-xs font-black">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>דוח צפיות וביצועי עמודים</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleRestartProcess}
                      className="text-[11px] font-bold text-cyan-200 hover:text-white underline cursor-pointer"
                    >
                      שיחה חדשה
                    </button>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-100 leading-relaxed font-medium">
                    {yonyViewsReport.summaryHe}
                  </p>
                  <div className="rounded-xl bg-slate-950/75 border border-white/10 p-3 space-y-2 max-h-56 overflow-y-auto">
                    {yonyViewsReport.pages.length === 0 ? (
                      <div className="text-xs text-slate-400">לא נמצאו עמודים פעילים עדיין.</div>
                    ) : (
                      yonyViewsReport.pages.map((pg) => (
                        <div
                          key={pg.pageId}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/80 border border-white/10 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-white truncate">
                              {pg.title}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {pg.category} • /{pg.slug}
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-cyan-200 text-xs font-mono font-black shrink-0">
                            {pg.views} צפיות
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {workerLiveResult && (
                <WorkerDocumentResultCard
                  tenantId={tenantId}
                  worker={worker}
                  titleHe={action.labelHe || 'דוח ותוצר משרד'}
                  summaryHe={workerLiveResult.summaryHe || `${worker.identity.nameHe} הכין עבורך את המסמך.`}
                  markdownBody={buildMarkdownFromLiveResult(workerLiveResult)}
                  clientName={overview?.clientName || tenantId}
                  recipientPhone={overview?.ownerPhone}
                  primaryUrl={
                    workerLiveResult.paymentUrl ||
                    workerLiveResult.whatsappShareUrl ||
                    workerLiveResult.tripleBrandBook?.docFileUrl ||
                    workerLiveResult.createdAssets?.[0]?.liveUrl
                  }
                  primaryUrlLabel={
                    workerLiveResult.paymentUrl
                      ? 'פתח קישור סליקה חי'
                      : workerLiveResult.whatsappShareUrl
                        ? 'שלח בוואטסאפ'
                        : 'פתח נכס חי'
                  }
                  isPreview={workerLiveResult.mode === 'preview'}
                  onReset={handleRestartProcess}
                  onActivateInOffice={() => {
                    const isOfficeBase = worker.commercial.agentId === 'office_base';
                    onOpenCeremony({
                      kind: isOfficeBase ? 'office_rent' : 'agent',
                      itemId: worker.commercial.agentId,
                      titleHe: isOfficeBase
                        ? `שכירות המשרד הדיגיטלי (${worker.identity.nameHe})`
                        : `גיוס ${worker.identity.nameHe} — ${worker.identity.roleTitleHe}`,
                      amountILS: worker.commercial.monthlyPriceILS,
                      highlightsHe: [
                        worker.commercial.includedActionsLabelHe,
                        worker.uniqueMechanism,
                        'ללא התחייבות מתמשכת וללא מינוס',
                      ].filter(Boolean),
                    });
                  }}
                />
              )}

              {aiResult && !kobyExecutionResult && !workerLiveResult && (() => {
                const cleanLines = aiResult
                  .split(/\r?\n/)
                  .map((l) =>
                    l
                      .replace(/^#{1,6}\s*/, '')
                      .replace(/\*\*(.+?)\*\*/g, '$1')
                      .replace(/__(.+?)__/g, '$1')
                      .replace(/^[-*_]{3,}$/, '')
                      .trim()
                  )
                  .filter(Boolean);
                const shortSummary = cleanLines.slice(0, 2).join(' ');

                const handleExportPdf = async (sendWhatsApp: boolean) => {
                  if (pdfExporting) return;
                  setPdfExporting(true);
                  setPdfExportError(null);
                  try {
                    const res = await generateWorkerReportPdf({
                      tenantId,
                      workerId: worker.workerId,
                      workerNameHe: worker.identity.nameHe,
                      workerRoleHe: worker.identity.roleTitleHe,
                      clientName: overview?.clientName || tenantId,
                      titleHe: action.labelHe || 'מסמך תוצאות מחקר',
                      markdownContent: aiResult,
                      accentHex: worker.theme?.accentHex || '#fbbf24',
                      recipientPhone: overview?.ownerPhone || undefined,
                      sendWhatsApp,
                    });
                    setExportedPdfResult(res);
                  } catch (err: any) {
                    setPdfExportError(err?.message || 'שגיאה בהפקת ה-PDF');
                  } finally {
                    setPdfExporting(false);
                  }
                };

                return (
                  <div className="rounded-2xl bg-[#071824]/92 border border-emerald-400/45 p-3.5 space-y-2.5 shadow-2xl backdrop-blur-xl">
                    {/* Compact Header + Short Human Summary (Keeps Worker Face Clear) */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-300">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>המסמך מוכן על השולחן</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowFullCleanText((v) => !v)}
                          className="text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
                        >
                          {showFullCleanText ? 'הסתר טקסט' : 'קרא תקציר'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setExportedPdfResult(null);
                            setPdfExportError(null);
                            setShowFullCleanText(false);
                            handleRestartProcess();
                          }}
                          className="text-[11px] text-cyan-200 underline cursor-pointer"
                        >
                          התחל מחדש
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-slate-200 leading-relaxed line-clamp-2">
                      {shortSummary}
                    </p>

                    {showFullCleanText && (
                      <div className="max-h-44 overflow-y-auto rounded-xl bg-black/35 border border-white/10 p-2.5 text-xs text-slate-100 leading-relaxed whitespace-pre-line">
                        {cleanLines.join('\n')}
                      </div>
                    )}

                    {/* Branded Document Artifact Actions (PDF + KosCloudStore + WhatsApp) */}
                    <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-300/40 flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4 text-amber-300" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-white truncate">
                            {action.labelHe || 'דוח משרד רשמי'}.pdf
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {exportedPdfResult
                              ? `נשמר ב-KosCloud (${exportedPdfResult.pageCount} עמ׳)`
                              : 'הפקה ושמירה בכספת KosCloud של הטננט'}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {!exportedPdfResult ? (
                          <button
                            type="button"
                            disabled={pdfExporting}
                            onClick={() => handleExportPdf(false)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-black text-xs transition cursor-pointer"
                          >
                            {pdfExporting ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <FileText className="w-3.5 h-3.5" />
                            )}
                            <span>{pdfExporting ? 'מפיק PDF...' : 'הפק ושמור ב-KosCloud'}</span>
                          </button>
                        ) : (
                          <>
                            <a
                              href={exportedPdfResult.pdfUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>פתח / הורד PDF</span>
                            </a>
                            <button
                              type="button"
                              disabled={pdfExporting}
                              onClick={() => handleExportPdf(true)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 font-bold text-xs transition cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>
                                {exportedPdfResult.whatsappSent ? 'נשלח לוואטסאפ ✓' : 'שלח לוואטסאפ'}
                              </span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {pdfExportError && (
                      <div className="text-[11px] text-rose-300 font-semibold">{pdfExportError}</div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopyAiResult}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-cyan-200 border border-cyan-400/35 text-xs font-bold transition cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedAiResult ? 'הועתק!' : 'העתק טקסט'}</span>
                      </button>
                      {createdPageUrl && (
                        <a
                          href={createdPageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>צפה בעמוד</span>
                        </a>
                      )}
                      {createdPageId && (
                        <button
                          type="button"
                          onClick={() => {
                            const pb = getCapability<PageBuilderContract>('page-builder');
                            pb?.openPageBuilder?.(createdPageId);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs border border-white/15 transition cursor-pointer"
                        >
                          <span>ערוך</span>
                        </button>
                      )}
                      {createdPageId && (
                        <button
                          type="button"
                          disabled={attachingToHome || Boolean(attachHomeResult?.updated)}
                          onClick={() => void handleAttachCreatedPageToHome()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 disabled:opacity-60 text-cyan-100 font-black text-xs border border-cyan-400/45 transition cursor-pointer"
                        >
                          {attachingToHome ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Layers className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {attachHomeResult?.updated
                              ? 'צורף לעמוד הבית ✓'
                              : attachingToHome
                                ? 'מצרף לעמוד הבית...'
                                : 'צרף לעמוד הבית'}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* 5-Page Monthly Quota + Attach Error + Koby Upsell Card (Yoni only) */}
                    {action.toolType === 'landing_page' && worker.workerId === 'yony_branding' && (
                      <div className="space-y-2.5 pt-1 border-t border-white/10">
                        {attachHomeError && (
                          <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-3 py-2 text-[11px] text-amber-100 flex items-center justify-between gap-2 flex-wrap">
                            <span>{attachHomeError}</span>
                            <button
                              type="button"
                              onClick={() => {
                                const homeAct = enrichYonyQuickActions(worker).find(
                                  (a) => a.toolType === 'yony_home_page_funnel'
                                );
                                if (homeAct) onSelectAction(homeAct);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[10px] cursor-pointer"
                            >
                              צור עמוד בית עכשיו
                            </button>
                          </div>
                        )}

                        <div className="rounded-xl bg-slate-950/70 border border-cyan-400/30 px-3 py-2 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-cyan-200">
                            מכסת עמודים חודשית של יוני:
                          </span>
                          <span
                            className={`text-xs font-black font-mono ${
                              monthlyPagesUsed >= YONY_MONTHLY_PAGE_LIMIT
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                            }`}
                          >
                            {monthlyPagesUsed} / {YONY_MONTHLY_PAGE_LIMIT} עמודים החודש
                          </span>
                        </div>
                        {monthlyPagesUsed >= YONY_MONTHLY_PAGE_LIMIT && (
                          <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-3 py-2 text-[11px] text-amber-100 font-semibold">
                            הגעת למכסה החודשית של {YONY_MONTHLY_PAGE_LIMIT} עמודים החודש. ניתן להמתין לחידוש החודשי או לשדרג חבילה.
                          </div>
                        )}

                        {/* Koby Upsell Card */}
                        <div className="rounded-xl bg-gradient-to-l from-slate-950/90 to-emerald-950/60 border border-emerald-400/35 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-emerald-300">
                              רוצה למנף את הלידים מהעמוד אוטומטית?
                            </span>
                            <span className="text-[10px] font-bold text-emerald-200/90 bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-400/30">
                              התראות לידים לוואטסאפ שלך כבר פעילות!
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenCeremony({
                                  kind: 'agent',
                                  itemId: 'crm_agent',
                                  titleHe: 'קובי — חיבור טפסים ואוטומציות וואטסאפ',
                                  amountILS: 100,
                                  highlightsHe: [
                                    'חיבור טפסים ל-CRM ותגובה אוטומטית',
                                    'אוטומציות וואטסאפ מתקדמות ללידים',
                                  ],
                                })
                              }
                              className="rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-emerald-400/35 p-2.5 text-right space-y-0.5 transition cursor-pointer"
                            >
                              <div className="text-xs font-black text-emerald-300">100 ₪/חודש</div>
                              <div className="text-[11px] text-slate-200 font-semibold">
                                חיבור טפסים ואוטומציות וואטסאפ
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenCeremony({
                                  kind: 'agent',
                                  itemId: 'crm_agent',
                                  titleHe: 'קובי — מספר וואטסאפ אישי + בוט שירות לקוחות',
                                  amountILS: 300,
                                  highlightsHe: [
                                    'מספר וואטסאפ עסקי אישי ייעודי',
                                    'בוט שירות לקוחות וסגירת פגישות 24/7',
                                  ],
                                })
                              }
                              className="rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-amber-400/45 p-2.5 text-right space-y-0.5 transition cursor-pointer"
                            >
                              <div className="text-xs font-black text-amber-300">300 ₪/חודש</div>
                              <div className="text-[11px] text-slate-200 font-semibold">
                                מספר וואטסאפ אישי + בוט שירות לקוחות
                              </div>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* STAGE 2: SPECIAL COMPACT VIEWS (asset_review / dialogue) INSIDE SAME 9:16 FRAME */}
          {processStarted && !runningAi && !hasResult && action.toolType === 'asset_review' && (
            <div className="w-full max-h-[62dvh] overflow-y-auto rounded-2xl bg-[#071726]/[0.9] border border-cyan-300/30 shadow-2xl p-4 space-y-3 text-right backdrop-blur-md select-text">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-cyan-300">{action.labelHe}</span>
                <button
                  type="button"
                  onClick={handleStepBack}
                  className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white transition"
                  title="חזרה"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {isRealMasterAdmin && onSelectTenant && (
                <div className="rounded-xl bg-slate-950/75 border border-amber-400/50 p-2.5 space-y-1.5">
                  <label className="flex items-center gap-1.5 text-[11px] font-black text-amber-300">
                    <Building2 className="w-3.5 h-3.5" />
                    <span>בחר טננט</span>
                  </label>
                  <select
                    value={tenantId}
                    onChange={(e) => onSelectTenant(e.target.value || null)}
                    className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white font-semibold"
                  >
                    <option value="_master">_master (ראשי)</option>
                    {availableTenants.map((t) => (
                      <option key={t.subdomain} value={t.subdomain}>
                        {t.clientName || t.subdomain} ({t.subdomain}.kosun.pro)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {viewerMode === 'kosun_guest' && !isRealMasterAdmin ? (
                <div className="p-3 space-y-2 text-center">
                  <ShieldCheck className="w-7 h-7 text-amber-400 mx-auto" />
                  <h3 className="text-sm font-black text-white">סקירת הנכסים זמינה לבעלי משרד</h3>
                  <p className="text-[11px] text-slate-300">
                    פתח את המשרד הדיגיטלי שלך כדי לצפות ביתרה, בצוות ובחוזים.
                  </p>
                </div>
              ) : overviewLoading ? (
                <div className="p-6 text-center text-xs text-slate-300 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                  <span>טוען נתונים...</span>
                </div>
              ) : (
                <>
                  <div className="rounded-xl bg-slate-900/85 border border-cyan-400/25 p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-white">
                        {overview?.clientName || tenantId}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                        {overview?.wallet?.officeStatus === 'suspended' ? 'מוקפא' : 'פעיל'}
                      </span>
                    </div>
                    <div className="text-[11px] text-cyan-300 font-mono" dir="ltr">
                      https://{overview?.fullDomain || `${tenantId}.kosun.pro`}
                    </div>
                    {overview?.ownerPhone && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                        <Phone className="w-3 h-3 text-emerald-400" />
                        <span dir="ltr">{overview.ownerPhone}</span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-slate-900/85 border border-amber-400/30 p-2.5">
                      <div className="flex items-center gap-1 text-[10px] text-slate-400">
                        <Coins className="w-3 h-3 text-amber-400" />
                        <span>יתרה</span>
                      </div>
                      <div className="text-base font-black text-amber-300 mt-0.5">
                        ₪{Number(overview?.wallet?.balanceCoins || 0)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-900/85 border border-emerald-400/30 p-2.5">
                      <div className="flex items-center gap-1 text-[10px] text-slate-400">
                        <Users className="w-3 h-3 text-emerald-400" />
                        <span>צוות</span>
                      </div>
                      <div className="text-base font-black text-white mt-0.5">
                        {hiredAgents.length + 1}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-900/85 border border-cyan-400/30 p-2.5">
                      <div className="flex items-center gap-1 text-[10px] text-slate-400">
                        <HardDrive className="w-3 h-3 text-cyan-400" />
                        <span>אחסון</span>
                      </div>
                      <div className="text-base font-black text-white mt-0.5">
                        {overview?.staffRoster?.storageQuotaGB || 1}GB
                      </div>
                    </div>
                  </div>

                  {overview?.contracts && overview.contracts.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
                        <FileText className="w-3.5 h-3.5 text-cyan-400" />
                        <span>חוזים ({overview.contracts.length})</span>
                      </div>
                      {overview.contracts.slice(0, 3).map((c) => (
                        <a
                          key={c.contractId}
                          href={c.pdfUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-between rounded-xl bg-slate-950/90 border border-slate-800 px-3 py-2 text-xs hover:border-amber-400/50 transition"
                        >
                          <span className="text-slate-200 truncate">{c.purchaseTitleHe}</span>
                          <ExternalLink className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenCeremony({
                          kind: 'wallet_topup',
                          itemId: 'wallet_topup',
                          titleHe: 'טעינת יתרת השבחה למשרד (קשר)',
                          amountILS: 249,
                          highlightsHe: [
                            'ללא התחייבות מתמשכת וללא מינוס',
                            'הפקת הסכם PDF חתום ישירות לוואטסאפ',
                          ],
                        })
                      }
                      className="py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>טעינה בקשר</span>
                    </button>
                    {onOpenManagement && (
                      <button
                        type="button"
                        onClick={onOpenManagement}
                        className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5"
                      >
                        <Layers className="w-3.5 h-3.5 text-emerald-400" />
                        <span>ניהול מלא</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {processStarted && !runningAi && !hasResult && action.toolType === 'dialogue' && (
            <div className="w-full max-h-[62dvh] overflow-y-auto rounded-2xl bg-[#071726]/[0.9] border border-cyan-300/30 shadow-2xl p-4 space-y-3 text-right backdrop-blur-md">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-cyan-300">הדרך הייחודית של KOSUN</span>
                <button
                  type="button"
                  onClick={handleStepBack}
                  className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white transition"
                  title="חזרה"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{worker.uniqueMechanism}</p>
              {bundlesList.length > 0 && (
                <div className="space-y-2 pt-1">
                  {bundlesList.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        persistConversationStep({
                          stepId: `bundle_${b.id}`,
                          stepIndex: 0,
                          totalSteps: 1,
                          stepTitle: 'בחירת חבילה',
                          value: b.titleHe,
                          answers: { selectedBundle: b.id },
                        });
                        onOpenCeremony({
                          kind: 'bundle',
                          itemId: b.id,
                          titleHe: b.titleHe,
                          amountILS: b.monthlyPriceILS,
                          highlightsHe: b.highlightsHe,
                        });
                      }}
                      className="w-full text-right rounded-xl px-3.5 py-2.5 bg-slate-900/90 hover:bg-cyan-500/20 border border-cyan-400/35 hover:border-cyan-300 transition"
                    >
                      <div className="text-xs font-black text-white">
                        {b.titleHe} • <span dir="ltr" className="inline-block">{b.monthlyPriceILS} ₪</span>
                      </div>
                      {b.subtitleHe && (
                        <div className="text-[11px] text-slate-300 mt-0.5">{b.subtitleHe}</div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* STAGE 2: UNIFIED SINGLE-QUESTION MODULE (ROWS ONLY + LIGHT GLASS + INTEGRATED CAPSULE) */}
          {processStarted &&
            !runningAi &&
            !submittingLead &&
            !hasResult &&
            currentStepConfig && (
              <div className="w-full my-auto max-h-full rounded-2xl bg-[#071726]/[0.58] border border-cyan-300/30 shadow-[0_14px_38px_rgba(0,0,0,0.45)] text-right backdrop-blur-md flex flex-col overflow-hidden">
                {/* Scrollable Question + Row Options Area */}
                <div className="px-4 pt-3.5 pb-3 space-y-3 overflow-y-auto min-h-0 flex-1">
                  {/* Minimal Top Row: Back arrow + Step Counter + Progress */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-cyan-200">
                        שלב {currentStepConfig.stepNumber} מתוך {currentStepConfig.totalSteps}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            stopAudio();
                            onBackToVideo();
                          }}
                          title="בטל פעולה וחזור למשרד"
                          className="px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/35 text-[11px] font-bold text-rose-200 transition cursor-pointer"
                        >
                          בטל
                        </button>
                        <button
                          type="button"
                          onClick={handleStepBack}
                          title="חזרה לשלב הקודם"
                          className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-100 hover:text-white transition cursor-pointer"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="w-full h-1 rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-l from-cyan-400 to-emerald-400 transition-all duration-300"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (currentStepConfig.stepNumber /
                                Math.max(1, currentStepConfig.totalSteps)) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* The Single Question */}
                  <div className="space-y-1">
                    <h2 className="text-sm sm:text-base font-black text-white leading-snug drop-shadow-sm">
                      {currentStepConfig.questionHe}
                    </h2>
                    {currentStepConfig.subtitleHe && (
                      <p className="text-[11px] sm:text-xs text-slate-200/90 leading-relaxed">
                        {currentStepConfig.subtitleHe}
                      </p>
                    )}
                  </div>

                  {/* Selectable Choice Rows (ALWAYS 1-column horizontal rows across all workers & processes) */}
                  {currentStepConfig.options && currentStepConfig.options.length > 0 && (
                    <div className="flex flex-col gap-2">
                      {currentStepConfig.options.map((opt, optIdx) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => currentStepConfig.onSelectOption?.(opt.value)}
                          className="group w-full rounded-xl px-3.5 py-2.5 bg-[#071726]/[0.48] hover:bg-cyan-500/20 border border-cyan-300/25 hover:border-cyan-300/75 text-white text-right transition-all cursor-pointer flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <span className="w-6 h-6 rounded-lg bg-cyan-400/15 border border-cyan-300/35 text-cyan-200 text-[11px] font-black flex items-center justify-center shrink-0 group-hover:bg-cyan-400 group-hover:text-slate-950 transition-colors">
                              {optIdx + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs sm:text-[13px] font-extrabold leading-snug text-white group-hover:text-cyan-100">
                                {opt.label}
                              </div>
                              {opt.subtitle && (
                                <div className="text-[10px] sm:text-[11px] font-normal text-slate-200/80 mt-0.5 leading-snug">
                                  {opt.subtitle}
                                </div>
                              )}
                            </div>
                          </div>
                          <span className="text-cyan-300/75 group-hover:text-cyan-200 text-xs font-black shrink-0">
                            ◀
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Smart Live Autocomplete Rows (Synced with Tenant DB & KosCloud — unified glass rows) */}
                  {currentStepConfig.capsuleSuggestions &&
                    currentStepConfig.capsuleSuggestions.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] font-black text-cyan-200/90 px-0.5">
                          <span>
                            {currentStepConfig.capsuleHeaderHe ||
                              `הצעות מהמערכת (${filteredCapsuleSuggestions.length})`}
                          </span>
                          <span className="text-slate-300/80 font-semibold">בחר או סנן למטה</span>
                        </div>
                        <div className="flex flex-col gap-1.5 max-h-[28dvh] overflow-y-auto pl-0.5">
                          {filteredCapsuleSuggestions.length > 0 ? (
                            filteredCapsuleSuggestions.map((item) => {
                              const badgeCls =
                                item.badgeTone === 'emerald'
                                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35'
                                  : item.badgeTone === 'amber'
                                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/35'
                                    : item.badgeTone === 'purple'
                                      ? 'bg-purple-500/20 text-purple-200 border-purple-400/35'
                                      : 'bg-cyan-500/20 text-cyan-200 border-cyan-400/35';
                              return (
                                <button
                                  key={`${item.kind || 's'}_${item.value}`}
                                  type="button"
                                  onClick={() => {
                                    stopVoiceRecognition();
                                    setCapsuleInput(item.value);
                                    if (currentStepConfig.onSelectOption) {
                                      currentStepConfig.onSelectOption(item.value);
                                    } else if (currentStepConfig.onSubmitText) {
                                      currentStepConfig.onSubmitText(item.value);
                                    }
                                  }}
                                  className="group w-full rounded-xl px-3 py-2 bg-[#071726]/[0.48] hover:bg-cyan-500/20 border border-cyan-300/25 hover:border-cyan-300/75 text-right transition flex items-center justify-between gap-2.5 cursor-pointer"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    {item.thumbnailUrl && (
                                      <img
                                        src={item.thumbnailUrl}
                                        alt={item.label}
                                        onError={(e) => {
                                          e.currentTarget.style.display = 'none';
                                        }}
                                        className="w-8 h-8 rounded-lg object-cover border border-white/15 shrink-0"
                                      />
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <div className="text-xs font-extrabold text-white group-hover:text-cyan-100 truncate">
                                        {item.label}
                                      </div>
                                      {item.subtitle && (
                                        <div
                                          dir={item.subtitle.startsWith('/') ? 'ltr' : undefined}
                                          className={`text-[10px] text-slate-300/85 truncate ${
                                            item.subtitle.startsWith('/') ? 'text-right' : ''
                                          }`}
                                        >
                                          {item.subtitle}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {item.badge && (
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[9px] font-black border ${badgeCls}`}
                                      >
                                        {item.badge}
                                      </span>
                                    )}
                                    <span className="text-cyan-300/75 group-hover:text-cyan-200 text-[10px] font-black">
                                      ◀
                                    </span>
                                  </div>
                                </button>
                              );
                            })
                          ) : (
                            <div className="rounded-xl px-3 py-2 bg-[#071726]/[0.45] border border-cyan-300/20 text-[11px] text-slate-200 text-right">
                              אין התאמה קיימת — לחץ שלח כדי להשתמש ב-
                              <span className="font-bold text-cyan-200">
                                "{capsuleInput.trim()}"
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                  {/* Optional Invoice Photo / PDF Scan via Gemini (for Expenses Tracker) */}
                  {currentStepConfig.onUploadInvoiceFile && (
                    <div className="space-y-1.5">
                      <label className="w-full rounded-xl px-3 py-2.5 bg-amber-400/12 hover:bg-amber-400/20 border border-amber-300/45 text-center transition cursor-pointer flex items-center justify-center gap-2">
                        <input
                          type="file"
                          accept="image/*,application/pdf,.pdf"
                          className="hidden"
                          disabled={scanningInvoiceImage}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) currentStepConfig.onUploadInvoiceFile?.(file);
                            e.target.value = '';
                          }}
                        />
                        {scanningInvoiceImage ? (
                          <>
                            <Loader2 className="w-4 h-4 text-amber-300 animate-spin" />
                            <span className="text-xs font-bold text-amber-200">
                              שרית סורקת את החשבונית בג׳מיני...
                            </span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-4 h-4 text-amber-300" />
                            <span className="text-xs font-bold text-amber-100">
                              העלה חשבונית (PDF או תמונה) לסריקה חכמה
                            </span>
                          </>
                        )}
                      </label>
                      {invoiceScanError && (
                        <p className="text-[11px] text-rose-300 text-center">{invoiceScanError}</p>
                      )}
                    </div>
                  )}

                  {/* Check Image Upload + AI Extraction */}
                  {currentStepConfig.inputMode === 'check_upload' && (
                    <div className="space-y-2.5">
                      <label className="w-full rounded-xl px-4 py-4 bg-[#071726]/[0.55] hover:bg-cyan-500/20 border-2 border-dashed border-cyan-300/45 hover:border-cyan-300 text-center transition cursor-pointer flex flex-col items-center justify-center gap-2">
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          disabled={scanningCheckImage}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              currentStepConfig.onUploadCheckFile?.(file);
                            }
                            e.target.value = '';
                          }}
                        />
                        {scanningCheckImage ? (
                          <>
                            <Loader2 className="w-6 h-6 text-cyan-300 animate-spin" />
                            <span className="text-xs font-black text-cyan-200">
                              שרית סורקת ומחלצת את פרטי הצ׳ק ב-AI...
                            </span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-6 h-6 text-cyan-300" />
                            <span className="text-xs sm:text-sm font-black text-white">
                              העלה / צלם תמונת צ׳ק לזיהוי אוטומטי ב-AI
                            </span>
                            <span className="text-[10px] text-slate-300">
                              מספר צ׳ק, בנק, סניף, חשבון, סכום ותאריך ימולאו אוטומטית ויישמרו בלקוח
                            </span>
                          </>
                        )}
                      </label>
                      {checkScanStatusHe && (
                        <p className="text-[11px] font-bold text-emerald-300 text-center">
                          {checkScanStatusHe}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Confirm / Summary View (for proposal/entry steps) */}
                  {currentStepConfig.inputMode === 'confirm' && (
                    <div className="space-y-2.5">
                      {currentStepConfig.summaryPairs &&
                        currentStepConfig.summaryPairs.length > 0 && (
                          <div className="rounded-xl bg-[#071726]/[0.48] border border-cyan-300/20 p-2.5 space-y-1 text-[11px] max-h-28 overflow-y-auto">
                            {currentStepConfig.summaryPairs.map((p, idx) => (
                              <div key={idx} className="flex justify-between gap-2">
                                <span className="text-slate-300 truncate max-w-[55%]">
                                  {p.label}:
                                </span>
                                <span className="text-white font-bold text-left">{p.value}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      {currentStepConfig.showCheckReminder && (
                        <label className="flex items-center gap-2.5 rounded-xl bg-amber-500/15 border border-amber-400/40 px-3 py-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(currentStepConfig.checkReminderChecked)}
                            onChange={(e) =>
                              currentStepConfig.onToggleCheckReminder?.(e.target.checked)
                            }
                            className="w-4 h-4 rounded border-amber-300 text-amber-400 focus:ring-amber-400 shrink-0"
                          />
                          <span className="text-[11px] sm:text-xs font-bold text-amber-100">
                            הזכר לי על הפקדת הצ׳ק (שמירת תזכורת במערכת)
                          </span>
                        </label>
                      )}
                      <button
                        type="button"
                        onClick={() => currentStepConfig.onConfirm?.()}
                        className="w-full py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs sm:text-sm transition cursor-pointer"
                      >
                        {currentStepConfig.ctaLabel || 'המשך'}
                      </button>
                    </div>
                  )}

                  {/* Optional Skip Link */}
                  {currentStepConfig.optional && currentStepConfig.onSkip && (
                    <div className="flex justify-end pt-0.5">
                      <button
                        type="button"
                        onClick={currentStepConfig.onSkip}
                        className="text-[11px] font-bold text-slate-200 hover:text-cyan-200 underline transition cursor-pointer"
                      >
                        {currentStepConfig.skipLabel || 'דלג'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Integrated Open Voice + Text Capsule (Shared Dumb Component) */}
                {Boolean(currentStepConfig.onSubmitText) && (
                  <WorkerVoiceTextCapsule
                    value={capsuleInput}
                    onChange={setCapsuleInput}
                    onSubmit={handleCapsuleSubmit}
                    isListening={isListening}
                    onToggleListening={() => {
                      if (isListening) {
                        stopVoiceRecognition();
                      } else {
                        startVoiceRecognition();
                      }
                    }}
                    inputType={currentStepConfig.inputMode === 'number' ? 'number' : 'text'}
                    inputMode={currentStepConfig.inputMode === 'number' ? 'decimal' : 'text'}
                    placeholderHe={currentStepConfig.placeholderHe || 'דבר או הקלד תשובה...'}
                    optional={Boolean(currentStepConfig.optional)}
                    inputRef={capsuleInputRef}
                  />
                )}
              </div>
            )}
            </>
          )}
        </div>

        {/* STAGE 1 BOTTOM PROPORTIONAL MIC CTA (Hidden in Intro Video mode) */}
        {!processStarted && !saritSprintResult && !isIntroAction && (
          <div className="relative z-20 px-4 pb-4 pt-1 flex flex-col items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                stopAudio();
                setProcessStarted(true);
              }}
              className="group inline-flex items-center gap-2.5 pl-5 pr-2 py-1.5 rounded-full bg-[#0a1826]/92 hover:bg-[#0e2236] border border-cyan-400/35 hover:border-cyan-300/70 text-[#58c4ea] shadow-[0_12px_28px_rgba(6,24,42,0.65)] transition-all cursor-pointer"
            >
              <span className="w-9 h-9 rounded-full overflow-hidden shrink-0 bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center transition-transform duration-200 group-hover:scale-105">
                <img
                  src="/kosworkers/mic.png"
                  alt="התחלת תהליך"
                  className="w-full h-full object-contain"
                />
              </span>
              <span className="text-xs sm:text-sm font-bold tracking-wide">
                להתחלת התהליך לחץ כאן
              </span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
