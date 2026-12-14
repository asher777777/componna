import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, query } from 'firebase/firestore';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Coins,
  Copy,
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
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useSystemConnection } from '../../../core/connection/SystemConnectionContext';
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
import { askWorkerViaServer } from '../api/kosWorkersApi';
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
  type KobyJourneyAnswers,
  type KobyTenantAssets,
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
  enrichSaritQuickActions,
  executeSaritSprintFunnel,
  getFunnelsByModule,
  getVisibleStepsForFunnel,
  SARIT_FUNNEL_ACTIONS,
  type SaritFunnelModule,
  type SaritSprintResult,
} from '../services/saritSprintFunnels';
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
  inputMode: 'choice' | 'text' | 'number' | 'choice_or_text' | 'confirm';
  placeholderHe?: string;
  options?: Array<{ value: string; label: string; subtitle?: string }>;
  optional?: boolean;
  skipLabel?: string;
  ctaLabel?: string;
  summaryPairs?: Array<{ label: string; value: string }>;
  onSelectOption?: (value: string) => void;
  onSubmitText?: (value: string) => void;
  onSkip?: () => void;
  onConfirm?: () => void;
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
  allWorkers: _allWorkers,
  onSelectTenant,
  onSelectAction,
  onBackToVideo,
  onBackToMainOffice,
  onOpenCeremony,
  onSwitchWorkerByAgentId: _onSwitchWorkerByAgentId,
  onOpenManagement,
}) => {
  const { db } = useSystemConnection();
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
  const [aiError, setAiError] = useState<string | null>(null);
  const [copiedAiResult, setCopiedAiResult] = useState(false);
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

  // Sarit Dynamic Sprint Funnels (CRM / Kesher / Nedarim)
  const [saritFunnelId, setSaritFunnelId] = useState<string | null>(null);
  const [saritFunnelAnswers, setSaritFunnelAnswers] = useState<Record<string, string>>({});
  const [saritSprintResult, setSaritSprintResult] = useState<SaritSprintResult | null>(null);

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
      crmGroupNames: crmGroups.map((g) => g.name).filter(Boolean),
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

        if (!cancelled) {
          setFormsList(Array.isArray(loadedForms) ? loadedForms : []);
          setCrmGroups(Array.isArray(loadedGroups) ? loadedGroups : []);
          setTenantPages(loadedPages);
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
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  const replaySegmentAudio = () => {
    stopAudio();
    if (!activeSegment?.audioUrl) return;
    setIsMuted(false);
    try {
      const audio = new Audio(activeSegment.audioUrl);
      audioRef.current = audio;
      audio.play().catch(() => {});
    } catch {}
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
    setLeadSubmitFeedback(null);
    setCreatedPageUrl(null);
    setCreatedPageId(null);
    setAiError(null);
    setJourneyIdx(0);
    setConvStep(0);
    setCrmBranch('pipeline');
    setKobyAnswers({});
    setSessionId(`conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (activeSegment?.audioUrl && !isMuted) {
      try {
        const audio = new Audio(activeSegment.audioUrl);
        audioRef.current = audio;
        audio.play().catch(() => {});
      } catch {}
    }
    return () => {
      if (audioRef.current) audioRef.current.pause();
      stopVoiceRecognition();
    };
  }, [action.id, activeSegment?.audioUrl, isMuted]);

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
    setCreatedPageUrl(null);
    setCreatedPageId(null);
    setAiError(null);
    setSessionId(`conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  };

  const avatarUrl = worker.media.avatarImageUrl || worker.media.shots.greeting || '';
  const fullBodyCutout =
    worker.media.shots.closing ||
    worker.media.shots.greeting ||
    worker.media.avatarImageUrl ||
    '';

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
      const execResult = await executeVisualBrandAction({
        tenantId,
        isGuest: isGuestViewer,
        worker,
        businessName: businessName.trim() || 'המותג שלי',
        businessStyle: finalFocus.trim(),
        knowledgeContext: buildKnowledgeContext(worker, action, dnaKnowledgeBlock) || undefined,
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

  const runPaymentRequest = async (clientNameOverride?: string) => {
    const parsedAmount = Number(payAmountILS);
    const finalClient = clientNameOverride !== undefined ? clientNameOverride : payClientName;
    if (!payServiceTitle.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0 || runningAi) {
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
        serviceTitle: payServiceTitle.trim(),
        amountILS: parsedAmount,
        clientName: finalClient.trim() || undefined,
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
      const execResult = await executeExpensesTrackerAction({
        tenantId,
        isGuest: isGuestViewer,
        worker,
        expenseText: expenseText.trim(),
        amountILS: validAmount,
        supplierName: expenseSupplierName.trim() || undefined,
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

      if (pageBuilder?.createPageFromService) {
        const resPage = await pageBuilder.createPageFromService({
          service: {
            id: `srv_${Date.now()}`,
            name: `${businessTitle} — ${firstGoal}`.slice(0, 60),
            description:
              summary || action.promptHint || 'עמוד נחיתה עסקי ממיר שנבנה במשרד הדיגיטלי',
            painPoints: worker.painPoints?.slice(0, 3) || ['לקוחות לא מקבלים מענה מיידי'],
            benefits: [
              'מענה אוטומטי מהיר וחיבור ל-CRM',
              'טופס השארת פרטים מסונכרן לוואטסאפ',
              'התאמה מלאה לנייד ולמיתוג העסק',
            ],
            ctaText: 'השאר פרטים עכשיו',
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

        if (resPage?.success) {
          setCreatedPageUrl(resPage.publicUrl);
          setCreatedPageId(resPage.pageId);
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
    try {
      const result = await executeSaritSprintFunnel({
        funnelId,
        answers,
        tenantId,
        isGuest: isGuestViewer,
        worker,
        firebaseApp: db?.app,
      });
      setSaritSprintResult(result);
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בהרצת הפעולה.');
    } finally {
      setRunningAi(false);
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
            label: visibleJourneySteps.find((s) => s.id === k)?.titleHe || k,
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

    // 7. PAYMENT REQUEST (3 single questions)
    if (action.toolType === 'payment_request') {
      if (convStep === 0) {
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
          runPaymentRequest(clean);
        },
        onSkip: () => {
          setPayClientName('');
          setCapsuleInput('');
          runPaymentRequest('');
        },
      };
    }

    // 8. RECEIPT ISSUE (5 single questions)
    if (action.toolType === 'receipt_issue') {
      if (convStep === 0) {
        return {
          stepNumber: 1,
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
            setConvStep(1);
          },
          onSubmitText: (val) => {
            const clean = val.trim();
            if (!clean) return;
            setReceiptDocType(clean.includes('חשבונית') ? 'חשבונית מס קבלה' : 'קבלה');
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
          questionHe: 'מה שם הלקוח או החברה?',
          inputMode: 'text',
          placeholderHe: 'שם מלא או שם חברה...',
          onSubmitText: (val) => {
            const clean = val.trim();
            if (!clean) return;
            setReceiptClientName(clean);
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

    // 9. EXPENSES TRACKER (3 single questions)
    if (action.toolType === 'expenses_tracker') {
      if (convStep === 0) {
        return {
          stepNumber: 1,
          totalSteps: 3,
          questionHe: 'ספר לי מה נקנה (תיאור ההוצאה)?',
          inputMode: 'text',
          placeholderHe: 'למשל: דלק לפגישה 250 ש״ח / מנוי קנבה...',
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
          totalSteps: 3,
          questionHe: 'מה שם הספק? (אופציונלי)',
          inputMode: 'text',
          placeholderHe: 'לדוגמה: גוגל / פז / אופיס דיפו...',
          optional: true,
          skipLabel: 'דלג',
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
      return {
        stepNumber: 3,
        totalSteps: 3,
        questionHe: 'מה הסכום ב-₪? (אופציונלי)',
        inputMode: 'number',
        placeholderHe: 'לדוגמה: 280',
        optional: true,
        skipLabel: 'דלג וסווג עכשיו',
        onSubmitText: (val) => {
          const clean = val.replace(/[^\d.]/g, '');
          setExpenseAmountILS(clean);
          setCapsuleInput('');
          runExpensesTracker(clean);
        },
        onSkip: () => {
          setExpenseAmountILS('');
          setCapsuleInput('');
          runExpensesTracker('');
        },
      };
    }

    // 10. SARIT DYNAMIC SPRINT FUNNELS (CRM / KESHER / NEDARIM)
    if (
      action.toolType === 'sarit_crm_funnel' ||
      action.toolType === 'sarit_kesher_funnel' ||
      action.toolType === 'sarit_nedarim_funnel'
    ) {
      const moduleKey: SaritFunnelModule =
        action.toolType === 'sarit_crm_funnel'
          ? 'crm'
          : action.toolType === 'sarit_kesher_funnel'
            ? 'kesher'
            : 'nedarim';
      const moduleFunnels = getFunnelsByModule(moduleKey);

      if (convStep === 0 || !saritFunnelId) {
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

      const activeFunnel = SARIT_FUNNEL_ACTIONS.find((f) => f.id === saritFunnelId);
      if (activeFunnel) {
        const visibleSteps = getVisibleStepsForFunnel(activeFunnel, saritFunnelAnswers);
        const stepIdx = convStep - 1;
        const totalSteps = visibleSteps.length + 1;

        if (stepIdx < visibleSteps.length) {
          const stepDef = visibleSteps[stepIdx];
          const advanceStep = (val: string) => {
            const nextAnswers = { ...saritFunnelAnswers, [stepDef.key]: val };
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

        return {
          stepNumber: totalSteps,
          totalSteps,
          questionHe: `אישור נתונים לביצוע: ${activeFunnel.titleHe}`,
          subtitleHe: 'בדוק שהפרטים מדויקים לפני ששרית מבצעת את הפעולה:',
          inputMode: 'confirm',
          summaryPairs,
          ctaLabel: 'בצע פעולה והצג כרטיסיות ◀',
          onConfirm: () => {
            void runSaritSprintFunnel(activeFunnel.id, saritFunnelAnswers);
          },
        };
      }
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
    hasDnaNiche,
    hasDnaCompany,
    dnaCompanyName,
    dnaNiche,
    kobyAnswers,
    kobyTenantAssets,
  ]);

  const hasResult = Boolean(
    kobyExecutionResult || workerLiveResult || saritSprintResult || aiResult || leadSubmitFeedback
  );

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
        {/* Fullscreen Silent Waiting Loop Video Background */}
        {waitingVideoUrl ? (
          <video
            key={waitingVideoUrl}
            src={waitingVideoUrl}
            poster={fullBodyCutout}
            autoPlay
            loop
            muted
            playsInline
            className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center"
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

        {/* Bottom Scrim for Face-Safe Contrast */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-t from-black/92 via-black/45 to-transparent"
        />

        {/* Backdrop inside stage when actions dropdown is open */}
        {menuOpen && (
          <div
            className="absolute inset-0 z-20 bg-slate-950/45 backdrop-blur-[2px]"
            onClick={() => setMenuOpen(false)}
          />
        )}

        {/* TOP BLACK PILL */}
        <div className="relative z-40 px-3 pt-4 shrink-0 flex flex-col items-center">
          <button
            type="button"
            onClick={() => setMenuOpen((p) => !p)}
            className="relative z-40 w-full max-w-[400px] h-[58px] rounded-full bg-black text-[#ffd400] shadow-[0_12px_30px_rgba(0,0,0,0.55)] flex items-center justify-between pr-1.5 pl-5 transition hover:brightness-110"
          >
            <div className="relative -my-2.5 w-[68px] h-[68px] rounded-full bg-[#ffd400] overflow-hidden shadow-xl shrink-0 border-2 border-[#ffd400] flex items-end justify-center">
              {avatarUrl && (
                <img
                  src={avatarUrl}
                  alt={worker.identity.nameHe}
                  className="w-full h-full object-cover object-top scale-105"
                />
              )}
            </div>
            <span className="flex-1 text-center text-base sm:text-lg font-bold tracking-tight px-2 whitespace-nowrap">
              הפעולות של {worker.identity.nameHe}
            </span>
            <span
              aria-hidden="true"
              className={`w-0 h-0 border-l-[11px] border-l-transparent border-r-[11px] border-r-transparent border-t-[17px] border-t-[#ffd400] transition-transform duration-200 shrink-0 ${
                menuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {menuOpen && (
            <div className="absolute top-[calc(100%+8px)] inset-x-3 z-40 mx-auto max-w-[400px] rounded-2xl bg-[#071c1e]/95 border border-white/10 shadow-2xl p-3 space-y-2 max-h-[68dvh] overflow-y-auto">
              {onBackToMainOffice && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    stopAudio();
                    onBackToMainOffice();
                  }}
                  className="w-full text-right rounded-xl px-3.5 py-2.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-bold text-amber-200 flex items-center justify-between"
                >
                  <span>חזרה לקושאן משרד ראשי</span>
                  <Building2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  stopAudio();
                  onBackToVideo();
                }}
                className="w-full text-right rounded-xl px-3.5 py-2.5 bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-xs font-bold text-cyan-200 flex items-center justify-between"
              >
                <span>חזרה לווידאו הכניסה למשרד</span>
                <Play className="w-3.5 h-3.5" />
              </button>
              {enrichSaritQuickActions(worker).map((act) => {
                const isCurrent = act.id === action.id;
                const borderColor = act.borderHex || '#10b981';
                return (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => onSelectAction(act)}
                    className={`w-full text-right rounded-2xl px-3.5 py-2.5 transition flex items-start gap-3 ${
                      isCurrent ? 'bg-emerald-950/90' : 'bg-[#0d1f2d]/90 hover:bg-[#11293b]'
                    }`}
                    style={{ border: `1.5px solid ${borderColor}` }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold text-white">{act.labelHe}</div>
                      {act.promptHint && (
                        <div className="text-[11px] text-slate-300/85 line-clamp-1 mt-0.5">
                          {act.promptHint}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* FACE-SAFE BOTTOM CONTENT AREA */}
        <div className="relative z-10 flex-1 flex flex-col justify-end px-3 pb-2 min-h-0 overflow-hidden">
          {/* STAGE 1: INTRO CAPSULE */}
          {!processStarted && (
            <div className="w-full rounded-2xl bg-[#071726]/[0.84] border border-cyan-300/25 shadow-[0_14px_35px_rgba(0,0,0,0.6)] px-3.5 py-2.5 space-y-1 text-right backdrop-blur-md">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs sm:text-sm font-black text-white leading-snug truncate">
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
                  className="p-1.5 rounded-lg bg-slate-900/90 border border-cyan-400/25 text-cyan-300 hover:bg-slate-800 shrink-0 transition"
                >
                  {isMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-amber-300" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-200 leading-relaxed line-clamp-3">
                {activeSegment?.spokenText || action.promptHint}
              </p>
            </div>
          )}

          {/* STAGE 2: LOADING STATE */}
          {processStarted && (runningAi || submittingLead) && (
            <div className="w-full rounded-2xl bg-[#071726]/[0.88] border border-cyan-300/35 shadow-[0_14px_35px_rgba(0,0,0,0.65)] px-4 py-4 text-center backdrop-blur-md flex items-center justify-center gap-2.5">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-300 shrink-0" />
              <span className="text-xs sm:text-sm font-bold text-white">
                {worker.identity.nameHe} מכין עבורך את התוצאה...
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
                <KobyLiveAssetCard
                  result={kobyExecutionResult}
                  displayRoute={worker.displayMode?.displayRoute}
                  displayPageTitleHe={worker.displayMode?.displayPageTitleHe}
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
                    if (onBackToMainOffice) {
                      onBackToMainOffice();
                    } else {
                      onBackToVideo();
                    }
                  }}
                  onReset={handleRestartProcess}
                />
              )}

              {workerLiveResult && (
                <WorkerLiveAssetCard
                  result={workerLiveResult}
                  displayRoute={worker.displayMode?.displayRoute}
                  displayPageTitleHe={worker.displayMode?.displayPageTitleHe}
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

              {aiResult && !kobyExecutionResult && !workerLiveResult && (
                <div className="rounded-2xl bg-[#06221e]/92 border border-emerald-400/55 p-4 space-y-2.5 shadow-2xl backdrop-blur-md">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>מוכן עבורך</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleRestartProcess}
                      className="text-[11px] text-cyan-200 underline"
                    >
                      התחל מחדש
                    </button>
                  </div>
                  <div className="text-xs sm:text-sm text-slate-100 leading-relaxed whitespace-pre-line">
                    {aiResult}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleCopyAiResult}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-cyan-200 border border-cyan-400/35 text-xs font-bold transition"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedAiResult ? 'הועתק!' : 'העתק'}</span>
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
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs border border-white/15 transition"
                      >
                        <span>ערוך</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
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
                        {b.titleHe} • ₪{b.monthlyPriceILS}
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

          {/* STAGE 2: SINGLE-QUESTION CAPSULE (STRICTLY ONE QUESTION PER STEP) */}
          {processStarted &&
            !runningAi &&
            !submittingLead &&
            !hasResult &&
            currentStepConfig && (
              <div className="w-full rounded-2xl bg-[#071726]/[0.86] border border-cyan-300/30 shadow-[0_14px_35px_rgba(0,0,0,0.65)] px-4 py-3.5 space-y-3 text-right backdrop-blur-md">
                {/* Minimal Top Row: Back arrow + Step Counter */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-cyan-300/90">
                      שלב {currentStepConfig.stepNumber} מתוך {currentStepConfig.totalSteps}
                    </span>
                    <button
                      type="button"
                      onClick={handleStepBack}
                      title="חזרה לשלב הקודם"
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white transition"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-l from-cyan-400 to-emerald-400 transition-all duration-300"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round((currentStepConfig.stepNumber / Math.max(1, currentStepConfig.totalSteps)) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                {/* The Single Question */}
                <div className="space-y-1">
                  <h2 className="text-sm sm:text-base font-black text-white leading-snug">
                    {currentStepConfig.questionHe}
                  </h2>
                  {currentStepConfig.subtitleHe && (
                    <p className="text-[11px] sm:text-xs text-slate-300 leading-relaxed">
                      {currentStepConfig.subtitleHe}
                    </p>
                  )}
                </div>

                {/* Selectable Choice Cards (כרטסיות לבחירה) */}
                {currentStepConfig.options && currentStepConfig.options.length > 0 && (
                  <div
                    className={`grid gap-2 max-h-[38dvh] overflow-y-auto pl-0.5 ${
                      currentStepConfig.options.length === 2 ||
                      currentStepConfig.options.length === 4
                        ? 'grid-cols-2'
                        : 'grid-cols-1'
                    }`}
                  >
                    {currentStepConfig.options.map((opt, optIdx) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => currentStepConfig.onSelectOption?.(opt.value)}
                        className="group rounded-2xl px-3.5 py-3 bg-gradient-to-l from-slate-900/95 to-slate-950/90 hover:from-cyan-950/80 hover:to-slate-900/95 border border-cyan-400/30 hover:border-cyan-300/80 shadow-[0_6px_18px_rgba(0,0,0,0.35)] text-white text-right transition-all cursor-pointer flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5 group-hover:bg-cyan-400 group-hover:text-slate-950 transition-colors">
                            {optIdx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-[13px] font-black leading-snug text-white group-hover:text-cyan-100">
                              {opt.label}
                            </div>
                            {opt.subtitle && (
                              <div className="text-[10px] sm:text-[11px] font-normal text-slate-300/90 mt-0.5 leading-snug">
                                {opt.subtitle}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="text-cyan-300/70 group-hover:text-cyan-200 text-xs font-black shrink-0">
                          ◀
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Confirm / Summary View (for proposal/entry steps) */}
                {currentStepConfig.inputMode === 'confirm' && (
                  <div className="space-y-2.5">
                    {currentStepConfig.summaryPairs && currentStepConfig.summaryPairs.length > 0 && (
                      <div className="rounded-xl bg-slate-950/75 border border-white/10 p-2.5 space-y-1 text-[11px] max-h-28 overflow-y-auto">
                        {currentStepConfig.summaryPairs.map((p, idx) => (
                          <div key={idx} className="flex justify-between gap-2">
                            <span className="text-slate-400 truncate max-w-[55%]">{p.label}:</span>
                            <span className="text-white font-bold text-left">{p.value}</span>
                          </div>
                        ))}
                      </div>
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
                      className="text-[11px] font-bold text-slate-300 hover:text-cyan-200 underline transition cursor-pointer"
                    >
                      {currentStepConfig.skipLabel || 'דלג'}
                    </button>
                  </div>
                )}
              </div>
            )}
        </div>

        {/* BOTTOM GLOWING MIC + EXPANDABLE TEXT CAPSULE */}
        {!saritSprintResult && (
        <div className="relative z-20 px-4 pb-5 pt-1 flex flex-col items-center shrink-0">
          {!processStarted ? (
            /* Stage 1 Mic CTA */
            <button
              type="button"
              onClick={() => {
                stopAudio();
                setProcessStarted(true);
              }}
              className="group flex flex-col items-center focus:outline-none cursor-pointer"
            >
              <div className="relative z-10 w-[74px] h-[74px] -mb-3 rounded-full shadow-[0_12px_28px_rgba(6,24,42,0.65)] transition-transform duration-200 group-hover:scale-105">
                <img
                  src="/kosworkers/mic.png"
                  alt="התחלת תהליך"
                  className="w-full h-full object-contain rounded-full"
                />
              </div>
              <div className="px-7 py-2 rounded-full bg-[#0e1a24]/95 border border-cyan-400/30 text-[#58c4ea] text-sm sm:text-base font-semibold shadow-2xl group-hover:border-cyan-300/70 transition">
                להתחלת התהליך לחץ כאן
              </div>
            </button>
          ) : !runningAi &&
            !submittingLead &&
            !hasResult &&
            currentStepConfig &&
            Boolean(currentStepConfig.onSubmitText) ? (
            /* Stage 2 Mic that opens the Text Capsule for the active single question */
            !voiceCapsuleOpen ? (
              <button
                type="button"
                onClick={handleOpenMicCapsule}
                className="group flex flex-col items-center focus:outline-none cursor-pointer"
              >
                <div className="relative z-10 w-[74px] h-[74px] -mb-3 rounded-full shadow-[0_12px_28px_rgba(6,24,42,0.65)] transition-transform duration-200 group-hover:scale-105">
                  <img
                    src="/kosworkers/mic.png"
                    alt="פתח מיקרופון וכתיבה"
                    className="w-full h-full object-contain rounded-full"
                  />
                </div>
                <div className="px-7 py-2 rounded-full bg-[#0e1a24]/95 border border-cyan-400/30 text-[#58c4ea] text-xs sm:text-sm font-semibold shadow-2xl group-hover:border-cyan-300/70 transition">
                  לחץ לדבר או להקליד תשובה
                </div>
              </button>
            ) : (
              <form
                onSubmit={handleCapsuleSubmit}
                className="w-full max-w-[400px] rounded-2xl bg-[#0b1824]/95 border border-cyan-400/45 backdrop-blur-xl px-3 py-2 shadow-2xl flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (isListening) {
                      stopVoiceRecognition();
                    } else {
                      startVoiceRecognition();
                    }
                  }}
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
                    isListening
                      ? 'bg-cyan-500/25 ring-2 ring-cyan-400 animate-pulse'
                      : 'bg-slate-800 hover:bg-slate-700'
                  }`}
                  title={isListening ? 'עצור הקלטה' : 'הפעל מיקרופון'}
                >
                  <img
                    src="/kosworkers/mic-nobg.png"
                    alt="מיקרופון פעיל"
                    className="w-6 h-6 object-contain"
                  />
                </button>
                <input
                  ref={capsuleInputRef}
                  type={currentStepConfig.inputMode === 'number' ? 'number' : 'text'}
                  inputMode={currentStepConfig.inputMode === 'number' ? 'decimal' : 'text'}
                  value={capsuleInput}
                  onChange={(e) => setCapsuleInput(e.target.value)}
                  placeholder={
                    isListening
                      ? 'מקשיב לך בעברית...'
                      : currentStepConfig.placeholderHe || 'דבר או הקלד תשובה...'
                  }
                  className="flex-1 bg-transparent border-0 focus:outline-none text-sm text-white placeholder:text-slate-400 min-w-0 select-text"
                />
                <button
                  type="submit"
                  disabled={!capsuleInput.trim() && !currentStepConfig.optional}
                  className="p-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 transition disabled:opacity-40 shrink-0 cursor-pointer"
                  title="המשך"
                >
                  <Send className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopVoiceRecognition();
                    setVoiceCapsuleOpen(false);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white shrink-0 cursor-pointer"
                  title="סגור"
                >
                  <X className="w-4 h-4" />
                </button>
              </form>
            )
          ) : (
            <div className="h-2" />
          )}
        </div>
        )}
      </div>
    </section>
  );
};
