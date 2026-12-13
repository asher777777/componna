import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Copy,
  Database,
  ExternalLink,
  FileText,
  HardDrive,
  HelpCircle,
  Layers,
  Loader2,
  MessageCircle,
  Palette,
  Phone,
  Play,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useSystemConnection } from '../../../core/connection/SystemConnectionContext';
import { useHostCapabilities } from '../../../core/bridge/HostCapabilitiesContext';
import type {
  BrandDnaContract,
  CrmGroupsContract,
  CrmGroupSummary,
  FormBuilderContract,
  FormItemSummary,
  LeadCaptureContract,
  PageBuilderContract,
  TenantRecord,
  WhatsAppContract,
} from '../../../core/contracts';
import { askWorkerViaServer } from '../api/kosWorkersApi';
import {
  getWorkerGuestQaCollection,
  loadGuestSessionMemory,
  matchGuestQuestion,
  resolveGuestQuestionById,
  saveGuestSessionMemory,
} from '../services/guestQaCollectionService';
import { saveWorkerConversationStep } from '../services/workerConversationService';
import { CyberHudCard, CyberSkipButton } from './CyberHudCard';
import type {
  GuestFollowUpCard,
  GuestSessionMemory,
} from '../types/guestQa.types';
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
  action?: WorkerQuickActionDTO | null
): string {
  const collections = worker.knowledgeCollections || {};
  const entries = Object.entries(collections);
  if (entries.length === 0) return '';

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
      const keyMatch = hints && (hints.includes(keyLower) || keyLower.includes(action?.toolType || '__none__'));
      if (keyMatch || tagsMatch) {
        prioritized.push(formatted);
      } else {
        general.push(formatted);
      }
    }
  }

  const combined = [...prioritized, ...general].slice(0, 8).join('\n');
  return combined.length > 1600 ? `${combined.slice(0, 1590).trim()}…` : combined;
}

const WHATSAPP_FLOW_OPTIONS = [
  'מענה לליד חדש',
  'תזכורת פגישה',
  'בוט שאלות נפוצות',
  'שידור לקהילה',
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

/**
 * 100% Data-Driven Action View matching the 9:16 Presentation + Start CTA Mockup:
 * - Stage 1 (Default): Full-body worker cutout standing beside the dark speech card + speaker icon,
 *   and bottom mic capsule "להתחלת התהליך לחץ כאן".
 * - Stage 2 (After clicking Start): Interactive workspace inside the exact same 9:16 frame,
 *   including Master Tenant Switcher inside the business data view (asset_review).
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
  onSwitchWorkerByAgentId,
  onOpenManagement,
}) => {
  const { db } = useSystemConnection();
  const { getCapability } = useHostCapabilities();
  const [menuOpen, setMenuOpen] = useState(false);
  const [processStarted, setProcessStarted] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Conversational session persistence state (saves every step to tenants/{tenantId}/worker_conversations)
  const [sessionId, setSessionId] = useState(
    () => `conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  );
  const [convStep, setConvStep] = useState(0);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Market Research / Visual Upgrade conversational state
  const [businessName, setBusinessName] = useState(overview?.clientName || '');
  const [businessFocus, setBusinessFocus] = useState('');
  const [competitorHint, setCompetitorHint] = useState('');
  const [runningAi, setRunningAi] = useState(false);
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [createdPageUrl, setCreatedPageUrl] = useState<string | null>(null);
  const [createdPageId, setCreatedPageId] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Landing Page Journey state
  const [journeyIdx, setJourneyIdx] = useState(0);
  const [journeyAnswers, setJourneyAnswers] = useState<Record<string, string>>({});
  const [journeyTextInput, setJourneyTextInput] = useState('');

  // Koby CRM / WhatsApp / Community Host Capabilities & Workspace state
  const [capabilitiesLoading, setCapabilitiesLoading] = useState(false);
  const [waConnected, setWaConnected] = useState(false);
  const [hasLeadCapture, setHasLeadCapture] = useState(false);
  const [formsList, setFormsList] = useState<FormItemSummary[]>([]);
  const [crmGroups, setCrmGroups] = useState<CrmGroupSummary[]>([]);

  const [waFlowType, setWaFlowType] = useState<string>(WHATSAPP_FLOW_OPTIONS[0]);
  const [waBusinessNiche, setWaBusinessNiche] = useState('');
  const [waTriggerKeyword, setWaTriggerKeyword] = useState('');
  const [copiedAiResult, setCopiedAiResult] = useState(false);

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

  // Interactive Guest Q&A Panel state (works for any worker with a Guest Q&A collection)
  const qaCollection = useMemo(
    () => getWorkerGuestQaCollection(worker.workerId),
    [worker.workerId]
  );
  const [qaOpen, setQaOpen] = useState(false);
  const [qaInput, setQaInput] = useState('');
  const [qaLoading, setQaLoading] = useState(false);
  const [qaMemory, setQaMemory] = useState<GuestSessionMemory>(() =>
    loadGuestSessionMemory(worker.workerId)
  );
  const [qaActiveQuestionText, setQaActiveQuestionText] = useState<string | null>(null);
  const [qaAnswerText, setQaAnswerText] = useState<string | null>(null);
  const [qaFollowUps, setQaFollowUps] = useState<GuestFollowUpCard[]>([]);

  useEffect(() => {
    setQaMemory(loadGuestSessionMemory(worker.workerId));
    setQaActiveQuestionText(null);
    setQaAnswerText(null);
    setQaFollowUps([]);
    setQaInput('');
  }, [worker.workerId]);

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
      setCapabilitiesLoading(true);
      try {
        const waCap = getCapability<WhatsAppContract>('whatsapp-service');
        const leadCap = getCapability<LeadCaptureContract>('lead-capture');
        const formsCap = getCapability<FormBuilderContract>('form-builder');
        const groupsCap = getCapability<CrmGroupsContract>('crm-groups');

        let isWaReady = false;
        try {
          isWaReady = Boolean(waCap?.isConfigured?.());
        } catch {}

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

        if (!cancelled) {
          setWaConnected(isWaReady);
          setHasLeadCapture(Boolean(leadCap?.captureLead));
          setFormsList(Array.isArray(loadedForms) ? loadedForms : []);
          setCrmGroups(Array.isArray(loadedGroups) ? loadedGroups : []);
        }
      } finally {
        if (!cancelled) setCapabilitiesLoading(false);
      }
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

  // Reset to Stage 1 presentation when switching action pages and play matching segment audio
  useEffect(() => {
    setMenuOpen(false);
    setProcessStarted(false);
    setAiResult(null);
    setCreatedPageUrl(null);
    setCreatedPageId(null);
    setAiError(null);
    setJourneyIdx(0);
    setConvStep(0);
    setSavedNotice(null);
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
    };
  }, [action.id, activeSegment?.audioUrl, isMuted]);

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
    setSavedNotice('נשמר בשיחה...');
    await saveWorkerConversationStep({
      db,
      tenantId: tenantId || '_public',
      sessionId,
      workerId: worker.workerId,
      actionId: action.id,
      toolType: action.toolType,
      ...params,
    });
    setSavedNotice('השלב נשמר בתיק הטננט');
  };

  const handleRestartProcess = () => {
    setJourneyIdx(0);
    setJourneyAnswers({});
    setJourneyTextInput('');
    setConvStep(0);
    setBusinessFocus('');
    setCompetitorHint('');
    setAiResult(null);
    setCreatedPageUrl(null);
    setCreatedPageId(null);
    setAiError(null);
    setSavedNotice(null);
    setSessionId(`conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    replaySegmentAudio();
  };

  const avatarUrl = worker.media.avatarImageUrl || worker.media.shots.greeting || '';
  const fullBodyCutout =
    worker.media.shots.closing ||
    worker.media.shots.greeting ||
    worker.media.avatarImageUrl ||
    '';

  const runMarketResearch = async (e?: React.FormEvent, hintOverride?: string) => {
    if (e) e.preventDefault();
    if (!businessFocus.trim() || runningAi) return;
    const finalHint = hintOverride !== undefined ? hintOverride : competitorHint;
    setRunningAi(true);
    setAiError(null);
    try {
      const res = await askWorkerViaServer({
        tenantId,
        workerId: worker.workerId,
        functionCallName: action.functionCallName,
        toolType: action.toolType,
        knowledgeContext: buildKnowledgeContext(worker, action) || undefined,
        systemPrompt: `${worker.systemPrompts.corePersonaPrompt}\nהפק דוח מחקר שוק מובנה בעברית: 1) מי קהל היעד המדויק וכאבו המרכזי, 2) 3 פערי שוק מול מתחרים, 3) 3 מסרי המרה חדים. כתוב בנקודות קצרות וברורות.`,
        userMessage: `שם העסק: ${businessName || 'העסק שלי'}\nתחום וקהל יעד: ${businessFocus}\nמתחרים או אתר קיים: ${finalHint || 'לא צוין'}`,
      });
      setAiResult(res);
      await persistConversationStep({
        stepId: 'market_research_report',
        stepIndex: 3,
        totalSteps: 3,
        stepTitle: 'הפקת דוח מחקר שוק',
        value: finalHint || 'הושלם',
        answers: {
          businessName: businessName || 'העסק שלי',
          businessFocus,
          competitorHint: finalHint || 'לא צוין',
        },
        completed: true,
        outputSummary: res,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בהפקת מחקר השוק.');
    } finally {
      setRunningAi(false);
    }
  };

  const runVisualUpgrade = async (e?: React.FormEvent, focusOverride?: string) => {
    if (e) e.preventDefault();
    const finalFocus = focusOverride !== undefined ? focusOverride : businessFocus;
    if (!finalFocus.trim() || runningAi) return;
    setRunningAi(true);
    setAiError(null);
    try {
      const res = await askWorkerViaServer({
        tenantId,
        workerId: worker.workerId,
        functionCallName: action.functionCallName,
        toolType: action.toolType,
        knowledgeContext: buildKnowledgeContext(worker, action) || undefined,
        systemPrompt: `${worker.systemPrompts.corePersonaPrompt}\nהפק שדרוג שפה חזותית ומותג בעברית: 1) סלוגן מבדל אחד, 2) הצעת ערך חדה לשורת Hero, 3) פלטת צבעים ואווירה מומלצת, 4) טיפ עיצובי מרכזי להמרות.`,
        userMessage: `שם המותג: ${businessName || 'המותג שלי'}\nמה אנחנו מוכרים ומה התחושה הרצויה: ${finalFocus}`,
      });
      setAiResult(res);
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
        outputSummary: res,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בהפקת שדרוג המותג.');
    } finally {
      setRunningAi(false);
    }
  };

  const runLandingPageProposal = async (answersOverride?: Record<string, string>) => {
    if (runningAi) return;
    setRunningAi(true);
    setAiError(null);
    setCreatedPageUrl(null);
    setCreatedPageId(null);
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
            description: summary || action.promptHint || 'עמוד נחיתה עסקי ממיר שנבנה במשרד הדיגיטלי',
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
        knowledgeContext: buildKnowledgeContext(worker, action) || undefined,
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

  const runWhatsappAutomation = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (runningAi) return;
    setRunningAi(true);
    setAiError(null);
    setCopiedAiResult(false);
    try {
      const res = await askWorkerViaServer({
        tenantId,
        workerId: worker.workerId,
        functionCallName: action.functionCallName,
        toolType: action.toolType,
        knowledgeContext: buildKnowledgeContext(worker, action) || undefined,
        systemPrompt: `${worker.systemPrompts.corePersonaPrompt}\nבנה תסריט אוטומציית וואטסאפ פרקטי ומובנה בעברית: 1) טריגר הפעלה מדויק, 2) הודעת פתיחה מיידית ללקוח (מוכנה להעתקה), 3) הודעת המשך/תזכורת חכמה ותיוג אוטומטי ב-CRM.`,
        userMessage: `סוג אוטומציה: ${waFlowType}\nתחום העסק: ${waBusinessNiche.trim() || businessName || 'עסק שירותים'}\nמילת טריגר / כפתור: ${waTriggerKeyword.trim() || 'התחל'}\nסטטוס חיבור וואטסאפ: ${waConnected ? 'מחובר' : 'סימולציית הדגמה'}`,
      });
      setAiResult(res);
      await persistConversationStep({
        stepId: 'whatsapp_automation_blueprint',
        stepIndex: 1,
        totalSteps: 1,
        stepTitle: `אוטומציית וואטסאפ: ${waFlowType}`,
        value: waTriggerKeyword.trim() || waFlowType,
        answers: {
          flowType: waFlowType,
          businessNiche: waBusinessNiche.trim() || businessName || 'כללי',
          triggerKeyword: waTriggerKeyword.trim() || 'התחל',
        },
        completed: true,
        outputSummary: res,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בבניית תסריט האוטומציה.');
    } finally {
      setRunningAi(false);
    }
  };

  const handleSubmitTestLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testLeadName.trim() || !testLeadPhone.trim() || submittingLead) return;
    setSubmittingLead(true);
    setLeadSubmitFeedback(null);
    try {
      const leadCap = getCapability<LeadCaptureContract>('lead-capture');
      if (leadCap?.captureLead) {
        const result = await leadCap.captureLead({
          kosun_crm_name: testLeadName.trim(),
          kosun_crm_phone: testLeadPhone.trim(),
          kosun_crm_notes:
            testLeadNote.trim() || `ליד בדיקה מהמשרד של ${worker.identity.nameHe}`,
          kosun_crm_source: 'koby_crm_workspace',
          kosun_crm_tags: ['ליד_בדיקה', 'קובי_CRM'],
          conta_name: testLeadName.trim(),
          conta_phone: testLeadPhone.trim(),
          source: 'koby_crm_workspace',
          tags: ['ליד_בדיקה', 'קובי_CRM'],
        });
        if (result) {
          setLeadSubmitFeedback({
            ok: true,
            message: `הליד "${testLeadName.trim()}" נקלט בהצלחה ב-CRM והועבר לטיפול!`,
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
          message: `מצב הדגמה לאורח: הליד "${testLeadName.trim()}" (${testLeadPhone.trim()}) הודמה לקליטה. במשרד פעיל הוא נשמר ישירות ב-CRM ומפעיל וואטסאפ אוטומטי.`,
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

  const runCrmPipelineBlueprint = async () => {
    if (runningAi) return;
    setRunningAi(true);
    setAiError(null);
    setCopiedAiResult(false);
    try {
      const res = await askWorkerViaServer({
        tenantId,
        workerId: worker.workerId,
        functionCallName: action.functionCallName,
        toolType: action.toolType,
        knowledgeContext: buildKnowledgeContext(worker, action) || undefined,
        systemPrompt: `${worker.systemPrompts.corePersonaPrompt}\nתכנן משפך CRM ורצף פולואפ מובנה בעברית: 1) שלבי סטטוס מומלצים לליד, 2) תגיות אוטומטיות לפי מקור הגעה, 3) רצף 3 הודעות פולואפ (מיידי, אחרי 24 שעות, אחרי 72 שעות).`,
        userMessage: `שם העסק: ${businessName || overview?.clientName || 'העסק שלי'}\nטפסים קיימים במערכת: ${formsList.length}\nקבוצות CRM קיימות: ${crmGroups.length}\nהערה נוספת: ${testLeadNote.trim() || 'סגירת לידים מהירה ללא נפילות'}`,
      });
      setAiResult(res);
      await persistConversationStep({
        stepId: 'crm_pipeline_blueprint',
        stepIndex: 1,
        totalSteps: 1,
        stepTitle: 'בניית משפך CRM ורצף פולואפ',
        value: `${formsList.length} טפסים · ${crmGroups.length} קבוצות`,
        answers: {
          businessName: businessName || 'העסק שלי',
          formsCount: String(formsList.length),
          groupsCount: String(crmGroups.length),
        },
        completed: true,
        outputSummary: res,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בבניית משפך ה-CRM.');
    } finally {
      setRunningAi(false);
    }
  };

  const runCommunityHubPlan = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (runningAi) return;
    setRunningAi(true);
    setAiError(null);
    setCopiedAiResult(false);
    try {
      const existingGroupNames = crmGroups
        .slice(0, 5)
        .map((g) => g.name)
        .join(', ');
      const res = await askWorkerViaServer({
        tenantId,
        workerId: worker.workerId,
        functionCallName: action.functionCallName,
        toolType: action.toolType,
        knowledgeContext: buildKnowledgeContext(worker, action) || undefined,
        systemPrompt: `${worker.systemPrompts.corePersonaPrompt}\nבנה תכנית הפעלה ושימור לקהילה עסקית בעברית: 1) מבנה הקהילה וקהל היעד, 2) קצב תוכן ושידורים שבועי בוואטסאפ, 3) מנגנון המרת חברי קהילה ללקוחות חוזרים.`,
        userMessage: `נושא הקהילה: ${communityTopic.trim() || businessName || 'קהילת הלקוחות שלנו'}\nמטרת הקהילה: ${communityGoal.trim() || 'שימור, ערך ומכירות חוזרות'}\nקבוצות קיימות ב-CRM: ${existingGroupNames || 'טרם נוצרו קבוצות'}`,
      });
      setAiResult(res);
      await persistConversationStep({
        stepId: 'community_hub_plan',
        stepIndex: 1,
        totalSteps: 1,
        stepTitle: 'תכנית קהילה ושימור לקוחות',
        value: communityTopic.trim() || 'תכנית קהילה',
        answers: {
          communityTopic: communityTopic.trim() || businessName || 'קהילה',
          communityGoal: communityGoal.trim() || 'שימור ומכירות',
        },
        completed: true,
        outputSummary: res,
      });
    } catch (err: any) {
      setAiError(err?.message || 'שגיאה בבניית תכנית הקהילה.');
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

  const handleAskQaQuestion = async (rawQuestion: string, directQuestionId?: string) => {
    if (!qaCollection || qaLoading) return;
    const clean = rawQuestion.trim();
    if (!clean && !directQuestionId) return;

    setQaOpen(true);
    setQaActiveQuestionText(clean || null);

    if (directQuestionId) {
      const res = resolveGuestQuestionById(qaCollection, directQuestionId, qaMemory, worker);
      setQaMemory(res.updatedMemory);
      saveGuestSessionMemory(worker.workerId, res.updatedMemory);
      setQaActiveQuestionText(res.question?.canonicalQuestionHe || clean);
      setQaAnswerText(res.selectedVariant.textHe);
      setQaFollowUps(res.followUpCards || []);
      setQaInput('');
      return;
    }

    const res = matchGuestQuestion(qaCollection, clean, qaMemory, worker);
    if (res.matched) {
      setQaMemory(res.updatedMemory);
      saveGuestSessionMemory(worker.workerId, res.updatedMemory);
      setQaAnswerText(res.selectedVariant.textHe);
      setQaFollowUps(res.followUpCards || []);
      setQaInput('');
      return;
    }

    setQaLoading(true);
    try {
      const aiReply = await askWorkerViaServer({
        tenantId,
        workerId: worker.workerId,
        functionCallName: action.functionCallName,
        toolType: action.toolType,
        knowledgeContext: buildKnowledgeContext(worker, action) || undefined,
        systemPrompt: [
          worker.systemPrompts.corePersonaPrompt,
          worker.systemPrompts.userQaPrompt,
          worker.systemPrompts.objectionPrompt,
        ].join('\n'),
        userMessage: clean,
      });
      setQaAnswerText(aiReply);
      setQaFollowUps(res.followUpCards || []);
      setQaInput('');
    } catch (err: any) {
      setQaAnswerText(
        res.selectedVariant?.textHe ||
          err?.message ||
          'קיבלתי את השאלה שלך. אפשר לבחור אחת מהפעולות למעלה או לנסח שאלה נוספת.'
      );
      setQaFollowUps(res.followUpCards || []);
    } finally {
      setQaLoading(false);
    }
  };

  const handleQaFollowUpClick = (card: GuestFollowUpCard) => {
    if (card.cardType === 'question' && card.nextQuestionId) {
      handleAskQaQuestion(card.labelHe, card.nextQuestionId);
      return;
    }
    if (card.cardType === 'quick_action' && card.quickActionId) {
      const targetAct = worker.quickServerActions.find((a) => a.id === card.quickActionId);
      if (targetAct) {
        onSelectAction(targetAct);
        return;
      }
    }
    if (card.cardType === 'action_ceremony') {
      const bundleMatch =
        card.ceremonyItemId && overview?.catalog?.bundles
          ? overview.catalog.bundles[card.ceremonyItemId]
          : undefined;
      if (bundleMatch) {
        onOpenCeremony({
          kind: 'bundle',
          itemId: bundleMatch.id,
          titleHe: bundleMatch.titleHe,
          amountILS: bundleMatch.monthlyPriceILS,
          highlightsHe: bundleMatch.highlightsHe,
        });
      } else {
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
      }
      return;
    }
    if (card.cardType === 'action_auth') {
      onBackToMainOffice?.();
    }
  };

  const visibleJourneySteps = useMemo(() => {
    const raw = worker.journeySteps || [];
    return raw.filter((s) => !s.condition && s.widgetType !== 'upload');
  }, [worker.journeySteps]);

  const currentJourneyStep = visibleJourneySteps[journeyIdx] || null;
  const bundlesList = overview?.catalog?.bundles ? Object.values(overview.catalog.bundles) : [];
  const hiredAgents = Object.values(overview?.staffRoster?.hiredAgents || {}).filter(
    (a) => a?.status === 'active'
  );

  const handleStepBack = () => {
    if (action.toolType === 'landing_page' && journeyIdx > 0) {
      setJourneyIdx((i) => i - 1);
      return;
    }
    if ((action.toolType === 'market_research' || action.toolType === 'visual_upgrade') && convStep > 0) {
      setConvStep((s) => s - 1);
      return;
    }
    setProcessStarted(false);
  };

  // STAGE 2: FULL-SCREEN ppc-studio-live.web.app JOURNEY STAGE SHELL
  if (processStarted) {
    return (
      <section
        dir="rtl"
        className="relative w-full min-h-[100dvh] overflow-x-hidden bg-gradient-to-b from-[#0E4D64] via-[#082E4C] to-[#051636] text-white flex flex-col select-text"
      >
        {/* Subtle Architectural Grid Overlay */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 opacity-15"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(0,216,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,216,255,0.22) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        {/* Backdrop when dropdown menu is open */}
        {menuOpen && (
          <div
            className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => setMenuOpen(false)}
          />
        )}

        {/* Top Bar: Black/Gold Worker Pill (RTL Start) + 4 Circular Controls (RTL End, ppc-studio-live style) */}
        <header className="relative z-40 w-full max-w-6xl mx-auto px-4 md:px-8 pt-4 pb-2 flex flex-wrap items-center justify-between gap-3">
          {/* Worker Actions Dropdown Pill */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((p) => !p)}
              className="h-[52px] rounded-full bg-black text-[#ffd400] shadow-[0_12px_30px_rgba(0,0,0,0.55)] flex items-center gap-3 pr-1.5 pl-4 transition hover:brightness-110"
            >
              <div className="w-[44px] h-[44px] rounded-full bg-[#ffd400] overflow-hidden border-2 border-[#ffd400] shrink-0 flex items-end justify-center">
                {avatarUrl && (
                  <img
                    src={avatarUrl}
                    alt={worker.identity.nameHe}
                    className="w-full h-full object-cover object-top scale-105"
                  />
                )}
              </div>
              <span className="text-sm sm:text-base font-bold whitespace-nowrap">
                הפעולות של {worker.identity.nameHe}
              </span>
              <span
                aria-hidden="true"
                className={`w-0 h-0 border-l-[8px] border-l-transparent border-r-[8px] border-r-transparent border-t-[13px] border-t-[#ffd400] transition-transform duration-200 ${
                  menuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {menuOpen && (
              <div className="absolute top-[calc(100%+8px)] right-0 z-50 w-[300px] sm:w-[340px] rounded-2xl bg-[#071c1e]/95 border border-white/15 shadow-2xl p-3 space-y-2 max-h-[70dvh] overflow-y-auto">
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
                {worker.quickServerActions.map((act) => {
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

          {/* 4 Circular Controls (Back, Replay, Mute/Unmute, Restart) */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleStepBack}
              title="חזרה לשלב הקודם"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 flex items-center justify-center text-white transition shadow-md"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={replaySegmentAudio}
              title="השמע שוב"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 flex items-center justify-center text-cyan-300 transition shadow-md"
            >
              <Play className="w-4 h-4" />
            </button>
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
              title={isMuted ? 'בטל השתקה' : 'השתק'}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 flex items-center justify-center text-white transition shadow-md"
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-amber-300" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleRestartProcess}
              title="התחל מחדש"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 flex items-center justify-center text-white transition shadow-md"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main 2-Column Journey Stage */}
        <div className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-4 md:px-8 pb-6 pt-2 flex flex-col md:flex-row items-center md:items-end justify-between gap-6">
          {/* Right Column (RTL Start): Dark Navy #09154A Prompt Box + CyberHudCards */}
          <div className="w-full md:w-[470px] lg:w-[510px] my-auto space-y-4 z-20">
            {/* Saved Conversation Step Badge */}
            {savedNotice && (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 px-3 py-1 text-[11px] font-bold text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{savedNotice}</span>
              </div>
            )}

            {/* 1. CONVERSATIONAL MARKET RESEARCH */}
            {action.toolType === 'market_research' && (
              <div className="rounded-2xl bg-[#09154A]/95 border border-[#00D8FF]/35 shadow-[0_20px_55px_rgba(0,0,0,0.6)] p-5 md:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-black text-[#00D8FF]">
                    <Target className="w-4 h-4" />
                    <span>{action.labelHe}</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-300">
                    שיחה • שלב {Math.min(convStep + 1, 3)} מתוך 3
                  </span>
                </div>

                {convStep === 0 && (
                  <div className="space-y-3">
                    <h3 className="text-lg font-black text-white">איך נקרא העסק או המותג שלך?</h3>
                    <input
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="לדוגמה: סטודיו לייזר וטיפוח / משרד עו״ד כהן"
                      className="w-full rounded-xl bg-slate-900/90 border border-cyan-400/35 focus:border-[#00D8FF] focus:outline-none px-4 py-3 text-sm text-white"
                    />
                    <CyberHudCard
                      title="המשך לשאלה הבאה"
                      subtitle={businessName ? `שמור "${businessName}" בתיק הטננט` : 'המשך עם שם העסק'}
                      onClick={() => {
                        const val = businessName.trim() || 'העסק שלי';
                        setBusinessName(val);
                        persistConversationStep({
                          stepId: 'business_name',
                          stepIndex: 0,
                          totalSteps: 3,
                          stepTitle: 'שם העסק',
                          value: val,
                          answers: { businessName: val },
                        });
                        setConvStep(1);
                      }}
                    />
                  </div>
                )}

                {convStep === 1 && (
                  <div className="space-y-3">
                    <h3 className="text-lg font-black text-white">
                      מה השירות או המוצר המרכזי, ומי קהל היעד?
                    </h3>
                    <textarea
                      rows={3}
                      value={businessFocus}
                      onChange={(e) => setBusinessFocus(e.target.value)}
                      placeholder="ספר לי בקצרה מה אנחנו מוכרים ולמי..."
                      className="w-full rounded-xl bg-slate-900/90 border border-cyan-400/35 focus:border-[#00D8FF] focus:outline-none px-4 py-3 text-sm text-white resize-none"
                    />
                    <CyberHudCard
                      title="המשך לשלב המתחרים"
                      subtitle="שמור תשובה והתקדם"
                      onClick={() => {
                        if (!businessFocus.trim()) return;
                        persistConversationStep({
                          stepId: 'business_focus',
                          stepIndex: 1,
                          totalSteps: 3,
                          stepTitle: 'שירות וקהל יעד',
                          value: businessFocus,
                          answers: { businessName, businessFocus },
                        });
                        setConvStep(2);
                      }}
                    />
                  </div>
                )}

                {convStep === 2 && (
                  <div className="space-y-3">
                    <h3 className="text-lg font-black text-white">
                      האם יש מתחרים עיקריים או אתר קיים שכדאי לסרוק?
                    </h3>
                    <input
                      type="text"
                      value={competitorHint}
                      onChange={(e) => setCompetitorHint(e.target.value)}
                      placeholder="שם מתחרה או כתובת אתר (אופציונלי)"
                      className="w-full rounded-xl bg-slate-900/90 border border-cyan-400/35 focus:border-[#00D8FF] focus:outline-none px-4 py-3 text-sm text-white"
                    />
                    <CyberHudCard
                      title={runningAi ? 'סורק שוק ומפיק דוח נכס...' : 'הפק דוח מחקר שוק עכשיו'}
                      subtitle="ישמר אוטומטית בקולקציית הטננט"
                      onClick={() => !runningAi && runMarketResearch()}
                    />
                    <CyberSkipButton
                      label="דלג והפק דוח ללא מתחרים"
                      avatarUrl={avatarUrl}
                      onClick={() => !runningAi && runMarketResearch(undefined, '')}
                    />
                  </div>
                )}
              </div>
            )}

            {/* 2. CONVERSATIONAL VISUAL UPGRADE */}
            {action.toolType === 'visual_upgrade' && (
              <div className="rounded-2xl bg-[#09154A]/95 border border-[#00D8FF]/35 shadow-[0_20px_55px_rgba(0,0,0,0.6)] p-5 md:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-black text-[#00D8FF]">
                    <Palette className="w-4 h-4" />
                    <span>{action.labelHe}</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-300">
                    שיחה • שלב {Math.min(convStep + 1, 2)} מתוך 2
                  </span>
                </div>

                {convStep === 0 && (
                  <div className="space-y-3">
                    <h3 className="text-lg font-black text-white">איזה מותג אנחנו משדרגים היום?</h3>
                    <input
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="שם המותג / העסק"
                      className="w-full rounded-xl bg-slate-900/90 border border-cyan-400/35 focus:border-[#00D8FF] focus:outline-none px-4 py-3 text-sm text-white"
                    />
                    <CyberHudCard
                      title="המשך לשלב הסגנון והערך"
                      onClick={() => {
                        const val = businessName.trim() || 'המותג שלי';
                        setBusinessName(val);
                        persistConversationStep({
                          stepId: 'brand_name',
                          stepIndex: 0,
                          totalSteps: 2,
                          stepTitle: 'שם המותג',
                          value: val,
                          answers: { businessName: val },
                        });
                        setConvStep(1);
                      }}
                    />
                  </div>
                )}

                {convStep === 1 && (
                  <div className="space-y-3">
                    <h3 className="text-lg font-black text-white">
                      מה אנחנו מוכרים ואיזו תחושה המותג צריך לשדר?
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {['יוקרתי, חד וסמכותי', 'חם, אישי ומשפחתי', 'חדשני, טכנולוגי ומהיר'].map((preset) => (
                        <CyberHudCard
                          key={preset}
                          title={preset}
                          selected={businessFocus === preset}
                          onClick={() => {
                            setBusinessFocus(preset);
                            runVisualUpgrade(undefined, preset);
                          }}
                        />
                      ))}
                    </div>
                    <textarea
                      rows={2}
                      value={businessFocus}
                      onChange={(e) => setBusinessFocus(e.target.value)}
                      placeholder="או כתוב במילים שלך את הסגנון הרצוי..."
                      className="w-full rounded-xl bg-slate-900/90 border border-cyan-400/35 focus:border-[#00D8FF] focus:outline-none px-4 py-3 text-sm text-white resize-none"
                    />
                    <CyberHudCard
                      title={runningAi ? 'מייצר שפה חזותית...' : 'שדרג שפה חזותית והצעת ערך'}
                      onClick={() => !runningAi && runVisualUpgrade()}
                    />
                  </div>
                )}
              </div>
            )}

            {/* 3. CONVERSATIONAL LANDING PAGE JOURNEY */}
            {action.toolType === 'landing_page' && (
              <div className="rounded-2xl bg-[#09154A]/95 border border-[#00D8FF]/35 shadow-[0_20px_55px_rgba(0,0,0,0.6)] p-5 md:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-black text-[#00D8FF]">
                    <Sparkles className="w-4 h-4" />
                    <span>{action.labelHe}</span>
                  </span>
                  {visibleJourneySteps.length > 0 && (
                    <span className="text-[11px] font-bold text-slate-300">
                      שלב {Math.min(journeyIdx + 1, visibleJourneySteps.length)} מתוך {visibleJourneySteps.length}
                    </span>
                  )}
                </div>

                {currentJourneyStep ? (
                  <>
                    <div>
                      <h3 className="text-lg font-black text-white leading-snug">
                        {currentJourneyStep.titleHe}
                      </h3>
                      {currentJourneyStep.descriptionHe && (
                        <p className="text-xs sm:text-sm text-slate-200 leading-relaxed mt-1.5">
                          {currentJourneyStep.descriptionHe}
                        </p>
                      )}
                    </div>

                    {currentJourneyStep.widgetType === 'entry' &&
                      !(currentJourneyStep.options && currentJourneyStep.options.length > 0) && (
                      <CyberHudCard
                        title={currentJourneyStep.ctaLabel || 'בוא נתחיל'}
                        subtitle="מתחילים שיחה ושומרים בתיק הטננט"
                        onClick={() => {
                          persistConversationStep({
                            stepId: currentJourneyStep.id,
                            stepIndex: journeyIdx,
                            totalSteps: visibleJourneySteps.length,
                            stepTitle: currentJourneyStep.titleHe,
                            value: 'התחלה',
                            answers: journeyAnswers,
                          });
                          if (journeyIdx + 1 < visibleJourneySteps.length) {
                            setJourneyIdx(journeyIdx + 1);
                          } else {
                            runLandingPageProposal(journeyAnswers);
                          }
                        }}
                      />
                    )}

                    {(currentJourneyStep.widgetType === 'cards' ||
                      currentJourneyStep.widgetType === 'upsells' ||
                      currentJourneyStep.widgetType === 'capsule' ||
                      (currentJourneyStep.widgetType === 'entry' &&
                        currentJourneyStep.options &&
                        currentJourneyStep.options.length > 0)) &&
                      (currentJourneyStep.options && currentJourneyStep.options.length > 0 ? (
                        <div className="space-y-2.5">
                          {currentJourneyStep.options.map((opt) => {
                            const stepKey = currentJourneyStep.saveKey || currentJourneyStep.id;
                            return (
                              <CyberHudCard
                                key={opt.value}
                                title={opt.title}
                                subtitle={opt.subtitle}
                                selected={journeyAnswers[stepKey] === opt.title}
                                onClick={() => {
                                  const nextAnswers = {
                                    ...journeyAnswers,
                                    [stepKey]: opt.title,
                                  };
                                  setJourneyAnswers(nextAnswers);
                                  persistConversationStep({
                                    stepId: currentJourneyStep.id,
                                    stepIndex: journeyIdx,
                                    totalSteps: visibleJourneySteps.length,
                                    stepTitle: currentJourneyStep.titleHe,
                                    value: opt.title,
                                    answers: nextAnswers,
                                  });
                                  if (journeyIdx + 1 < visibleJourneySteps.length) {
                                    setJourneyIdx(journeyIdx + 1);
                                  } else {
                                    runLandingPageProposal(nextAnswers);
                                  }
                                }}
                              />
                            );
                          })}
                          {currentJourneyStep.skipLabel && (
                            <CyberSkipButton
                              label={currentJourneyStep.skipLabel}
                              avatarUrl={avatarUrl}
                              onClick={() => {
                                persistConversationStep({
                                  stepId: currentJourneyStep.id,
                                  stepIndex: journeyIdx,
                                  totalSteps: visibleJourneySteps.length,
                                  stepTitle: currentJourneyStep.titleHe,
                                  value: 'דילוג',
                                  answers: journeyAnswers,
                                });
                                if (journeyIdx + 1 < visibleJourneySteps.length) {
                                  setJourneyIdx(journeyIdx + 1);
                                } else {
                                  runLandingPageProposal(journeyAnswers);
                                }
                              }}
                            />
                          )}
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <textarea
                            rows={3}
                            value={journeyTextInput}
                            onChange={(e) => setJourneyTextInput(e.target.value)}
                            placeholder={currentJourneyStep.placeholderHe || 'כתוב כאן...'}
                            className="w-full rounded-xl bg-slate-900/90 border border-cyan-400/35 focus:border-[#00D8FF] focus:outline-none px-4 py-3 text-sm text-white resize-none"
                          />
                          <CyberHudCard
                            title={currentJourneyStep.ctaLabel || 'המשך לשלב הבא'}
                            subtitle="ישמר אוטומטית בתיק הטננט"
                            onClick={() => {
                              const stepKey = currentJourneyStep.saveKey || currentJourneyStep.id;
                              const val = journeyTextInput.trim();
                              const nextAnswers = val
                                ? { ...journeyAnswers, [stepKey]: val }
                                : journeyAnswers;
                              setJourneyAnswers(nextAnswers);
                              persistConversationStep({
                                stepId: currentJourneyStep.id,
                                stepIndex: journeyIdx,
                                totalSteps: visibleJourneySteps.length,
                                stepTitle: currentJourneyStep.titleHe,
                                value: val || 'דולג',
                                answers: nextAnswers,
                              });
                              setJourneyTextInput('');
                              if (journeyIdx + 1 < visibleJourneySteps.length) {
                                setJourneyIdx(journeyIdx + 1);
                              } else {
                                runLandingPageProposal(nextAnswers);
                              }
                            }}
                          />
                          {currentJourneyStep.skipLabel && (
                            <CyberSkipButton
                              label={currentJourneyStep.skipLabel}
                              avatarUrl={avatarUrl}
                              onClick={() => {
                                setJourneyTextInput('');
                                persistConversationStep({
                                  stepId: currentJourneyStep.id,
                                  stepIndex: journeyIdx,
                                  totalSteps: visibleJourneySteps.length,
                                  stepTitle: currentJourneyStep.titleHe,
                                  value: 'דילוג',
                                  answers: journeyAnswers,
                                });
                                if (journeyIdx + 1 < visibleJourneySteps.length) {
                                  setJourneyIdx(journeyIdx + 1);
                                } else {
                                  runLandingPageProposal(journeyAnswers);
                                }
                              }}
                            />
                          )}
                        </div>
                      ))}

                    {currentJourneyStep.widgetType === 'proposal' && (
                      <div className="space-y-3">
                        <div className="rounded-xl bg-slate-900/90 border border-cyan-400/25 p-3.5 space-y-1.5 text-xs">
                          {Object.entries(journeyAnswers).map(([k, v]) => {
                            const label = visibleJourneySteps.find((s) => s.id === k)?.titleHe || k;
                            return (
                              <div key={k} className="flex justify-between gap-2">
                                <span className="text-slate-400 truncate max-w-[55%]">{label}:</span>
                                <span className="text-white font-bold text-left">{v}</span>
                              </div>
                            );
                          })}
                        </div>
                        <CyberHudCard
                          title={runningAi ? 'מפיק שלד עמוד נחיתה ממיר...' : 'אשר והפק עמוד נחיתה'}
                          subtitle="שמור כנכס בתיק העסק"
                          onClick={() => !runningAi && runLandingPageProposal()}
                        />
                      </div>
                    )}
                  </>
                ) : (
                  !aiResult && (
                    <CyberHudCard
                      title="הפק הצעת עמוד נחיתה"
                      onClick={() => runLandingPageProposal()}
                    />
                  )
                )}
              </div>
            )}

            {/* 4. ASSET REVIEW & BUSINESS DATA VIEW (With Master Tenant Switcher) */}
            {action.toolType === 'asset_review' && (
              <div className="rounded-2xl bg-[#09154A]/95 border border-[#00D8FF]/35 shadow-[0_20px_55px_rgba(0,0,0,0.6)] p-5 space-y-3">
                {isRealMasterAdmin && onSelectTenant && (
                  <div className="rounded-xl bg-slate-950/75 border border-amber-400/50 p-3 space-y-2">
                    <label className="flex items-center gap-1.5 text-xs font-black text-amber-300">
                      <Building2 className="w-4 h-4" />
                      <span>מצב מנג׳ר: בחר טננט לחשיפת נתונים עסקיים</span>
                    </label>
                    <select
                      value={tenantId}
                      onChange={(e) => onSelectTenant(e.target.value || null)}
                      className="w-full rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-400 focus:outline-none px-3 py-2 text-xs text-white font-semibold"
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
                  <div className="p-4 space-y-3 text-center">
                    <ShieldCheck className="w-8 h-8 text-amber-400 mx-auto" />
                    <h3 className="text-base font-black text-white">סקירת הנכסים האישית זמינה לבעלי משרד</h3>
                    <p className="text-xs text-slate-300">
                      פתח את המשרד הדיגיטלי שלך (עם מענק היכרות של 100 מטבעות בוואטסאפ) כדי לראות את כל הנתונים העסקיים, החוזים והיתרה שלך.
                    </p>
                  </div>
                ) : overviewLoading ? (
                  <div className="p-8 text-center text-xs text-slate-300 flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                    <span>טוען נתונים עסקיים של {tenantId}...</span>
                  </div>
                ) : (
                  <>
                    <div className="rounded-xl bg-slate-900/90 border border-cyan-400/30 p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-black text-white">
                          {overview?.clientName || tenantId}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            overview?.wallet?.officeStatus === 'suspended'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {overview?.wallet?.officeStatus === 'suspended' ? 'מוקפא' : 'משרד פעיל'}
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
                      <div className="rounded-xl bg-slate-900/90 border border-amber-400/35 p-3">
                        <div className="flex items-center gap-1 text-[10px] text-slate-400">
                          <Coins className="w-3 h-3 text-amber-400" />
                          <span>יתרה</span>
                        </div>
                        <div className="text-lg font-black text-amber-300 mt-0.5">
                          ₪{Number(overview?.wallet?.balanceCoins || 0)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-slate-900/90 border border-emerald-400/35 p-3">
                        <div className="flex items-center gap-1 text-[10px] text-slate-400">
                          <Users className="w-3 h-3 text-emerald-400" />
                          <span>צוות</span>
                        </div>
                        <div className="text-lg font-black text-white mt-0.5">
                          {hiredAgents.length + 1}
                        </div>
                      </div>
                      <div className="rounded-xl bg-slate-900/90 border border-cyan-400/35 p-3">
                        <div className="flex items-center gap-1 text-[10px] text-slate-400">
                          <HardDrive className="w-3 h-3 text-cyan-400" />
                          <span>אחסון</span>
                        </div>
                        <div className="text-lg font-black text-white mt-0.5">
                          {overview?.staffRoster?.storageQuotaGB || 1}GB
                        </div>
                      </div>
                    </div>

                    {hiredAgents.length > 0 && (
                      <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 space-y-2">
                        <div className="text-xs font-bold text-white">עובדים מגויסים וניצול עבודה:</div>
                        {hiredAgents.map((ag) => (
                          <div key={ag.agentId} className="space-y-1 text-[11px]">
                            <div className="flex justify-between text-slate-200">
                              <span>{ag.titleHe}</span>
                              <span className="font-bold text-amber-300">{ag.workUsedPct || 0}%</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className="h-full bg-emerald-400 rounded-full"
                                style={{ width: `${Math.min(100, ag.workUsedPct || 0)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                        <FileText className="w-4 h-4 text-cyan-400" />
                        <span>חוזים חתומים ({overview?.contracts?.length || 0})</span>
                      </div>
                      {!overview?.contracts?.length ? (
                        <p className="text-[11px] text-slate-400">טרם נחתמו הסכמים לטננט זה.</p>
                      ) : (
                        overview.contracts.slice(0, 4).map((c) => (
                          <a
                            key={c.contractId}
                            href={c.pdfUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-between rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs hover:border-amber-400/50 transition"
                          >
                            <span className="text-slate-200 truncate">{c.purchaseTitleHe}</span>
                            <ExternalLink className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          </a>
                        ))
                      )}
                    </div>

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
                        className="py-2.5 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>טעינה בקשר</span>
                      </button>
                      {onOpenManagement && (
                        <button
                          type="button"
                          onClick={onOpenManagement}
                          className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5"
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

            {/* 5. DIALOGUE / METHODOLOGY / PACKAGES */}
            {action.toolType === 'dialogue' && (
              <div className="rounded-2xl bg-[#09154A]/95 border border-[#00D8FF]/35 shadow-[0_20px_55px_rgba(0,0,0,0.6)] p-5 space-y-4">
                <div className="space-y-2.5">
                  <h3 className="text-base font-black text-[#00D8FF]">הדרך הייחודית של KOSUN</h3>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                    {worker.uniqueMechanism}
                  </p>
                  <div className="pt-2 border-t border-white/10 space-y-1.5">
                    {worker.painPoints.map((pt, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs text-slate-200">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {bundlesList.length > 0 && (
                  <div className="space-y-2.5">
                    {bundlesList.map((b) => (
                      <CyberHudCard
                        key={b.id}
                        title={`${b.titleHe} • ₪${b.monthlyPriceILS}`}
                        subtitle={b.subtitleHe}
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
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 6. WHATSAPP AUTOMATION WORKSPACE (Koby CRM) */}
            {action.toolType === 'whatsapp_automation' && (
              <div className="rounded-2xl bg-[#09154A]/95 border border-[#00D8FF]/35 shadow-[0_20px_55px_rgba(0,0,0,0.6)] p-5 md:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-sm font-black text-[#00D8FF]">
                    <MessageCircle className="w-4 h-4 text-emerald-400" />
                    <span>{action.labelHe}</span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                      waConnected
                        ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                        : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        waConnected ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    <span>
                      {capabilitiesLoading
                        ? 'בודק חיבור וואטסאפ...'
                        : waConnected
                          ? 'וואטסאפ עסקי מחובר'
                          : 'מצב הדגמה (וואטסאפ טרם חובר)'}
                    </span>
                  </span>
                </div>

                <form onSubmit={runWhatsappAutomation} className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-200">
                      בחר סוג תהליך אוטומציה:
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {WHATSAPP_FLOW_OPTIONS.map((flowOpt) => (
                        <button
                          key={flowOpt}
                          type="button"
                          onClick={() => setWaFlowType(flowOpt)}
                          className={`rounded-xl px-3 py-2 text-xs font-bold border text-right transition cursor-pointer ${
                            waFlowType === flowOpt
                              ? 'bg-emerald-500/20 border-emerald-400 text-white shadow-md'
                              : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-cyan-400/50'
                          }`}
                        >
                          {flowOpt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={waBusinessNiche}
                      onChange={(e) => setWaBusinessNiche(e.target.value)}
                      placeholder="תחום העסק (למשל: קליניקה / עריכת דין)"
                      className="w-full rounded-xl bg-slate-900/90 border border-cyan-400/35 focus:border-[#00D8FF] focus:outline-none px-3.5 py-2.5 text-xs sm:text-sm text-white"
                    />
                    <input
                      type="text"
                      value={waTriggerKeyword}
                      onChange={(e) => setWaTriggerKeyword(e.target.value)}
                      placeholder="מילת טריגר (למשל: פרטים / תור)"
                      className="w-full rounded-xl bg-slate-900/90 border border-cyan-400/35 focus:border-[#00D8FF] focus:outline-none px-3.5 py-2.5 text-xs sm:text-sm text-white"
                    />
                  </div>

                  <CyberHudCard
                    title={
                      runningAi
                        ? 'בונה תסריט אוטומציית וואטסאפ...'
                        : 'הפק תסריט אוטומציית וואטסאפ'
                    }
                    subtitle={`מבוסס על הידע של ${worker.identity.nameHe} · מוכן להפעלה`}
                    onClick={() => !runningAi && runWhatsappAutomation()}
                  />
                </form>

                {worker.displayMode?.displayRoute && (
                  <div className="pt-1 flex justify-end">
                    <a
                      href={worker.displayMode.displayRoute}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-300 hover:text-cyan-200 underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>פתח את מרכז הקבוצות והאוטומציות</span>
                    </a>
                  </div>
                )}
              </div>
            )}

            {/* 7. CRM PIPELINE & LIVE LEAD CAPTURE WORKSPACE (Koby CRM) */}
            {action.toolType === 'crm_pipeline' && (
              <div className="rounded-2xl bg-[#09154A]/95 border border-[#00D8FF]/35 shadow-[0_20px_55px_rgba(0,0,0,0.6)] p-5 md:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-black text-[#00D8FF]">
                    <Database className="w-4 h-4 text-cyan-300" />
                    <span>{action.labelHe}</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-300">
                    {capabilitiesLoading
                      ? 'טוען נתוני CRM...'
                      : hasLeadCapture
                        ? 'CRM מחובר בזמן אמת'
                        : 'מצב הדגמה לאורח'}
                  </span>
                </div>

                {/* Live Host Capabilities Stats */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-slate-900/90 border border-cyan-400/30 p-2.5">
                    <div className="text-[10px] text-slate-400">טפסים פעילים</div>
                    <div className="text-base font-black text-white mt-0.5">{formsList.length}</div>
                  </div>
                  <div className="rounded-xl bg-slate-900/90 border border-emerald-400/30 p-2.5">
                    <div className="text-[10px] text-slate-400">קבוצות וקהילות</div>
                    <div className="text-base font-black text-emerald-300 mt-0.5">
                      {crmGroups.length}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-900/90 border border-amber-400/30 p-2.5">
                    <div className="text-[10px] text-slate-400">קליטת לידים</div>
                    <div className="text-xs font-black text-amber-300 mt-1">
                      {hasLeadCapture ? 'פעיל' : 'הדגמה'}
                    </div>
                  </div>
                </div>

                {/* Live Test Lead Creation Form */}
                <form
                  onSubmit={handleSubmitTestLead}
                  className="rounded-xl bg-slate-950/75 border border-white/10 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-300">
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>יצירת ליד בדיקה ב-CRM</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={testLeadName}
                      onChange={(e) => setTestLeadName(e.target.value)}
                      placeholder="שם מלא של הליד"
                      className="w-full rounded-xl bg-slate-900 border border-slate-700 focus:border-emerald-400 focus:outline-none px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="tel"
                      required
                      value={testLeadPhone}
                      onChange={(e) => setTestLeadPhone(e.target.value)}
                      placeholder="טלפון (050-0000000)"
                      dir="ltr"
                      className="w-full rounded-xl bg-slate-900 border border-slate-700 focus:border-emerald-400 focus:outline-none px-3 py-2 text-xs text-white text-right"
                    />
                  </div>
                  <input
                    type="text"
                    value={testLeadNote}
                    onChange={(e) => setTestLeadNote(e.target.value)}
                    placeholder="הערה / תחום עניין (אופציונלי)"
                    className="w-full rounded-xl bg-slate-900 border border-slate-700 focus:border-emerald-400 focus:outline-none px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={submittingLead || !testLeadName.trim() || !testLeadPhone.trim()}
                    className="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {submittingLead ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UserPlus className="w-3.5 h-3.5" />
                    )}
                    <span>{submittingLead ? 'שומר ב-CRM...' : 'שלח ליד בדיקה ל-CRM'}</span>
                  </button>
                  {leadSubmitFeedback && (
                    <div
                      className={`rounded-lg px-3 py-2 text-[11px] font-semibold ${
                        leadSubmitFeedback.ok
                          ? 'bg-emerald-500/15 border border-emerald-400/40 text-emerald-200'
                          : 'bg-rose-500/15 border border-rose-400/40 text-rose-200'
                      }`}
                    >
                      {leadSubmitFeedback.message}
                    </div>
                  )}
                </form>

                <CyberHudCard
                  title={
                    runningAi
                      ? 'בונה משפך CRM ורצף פולואפ...'
                      : 'הפק משפך CRM ורצף פולואפ מותאם'
                  }
                  subtitle="תיוגים, סטטוסים ו-3 הודעות מעקב מוכנות"
                  onClick={() => !runningAi && runCrmPipelineBlueprint()}
                />
              </div>
            )}

            {/* 8. COMMUNITY HUB WORKSPACE (Koby CRM) */}
            {action.toolType === 'community_hub' && (
              <div className="rounded-2xl bg-[#09154A]/95 border border-[#00D8FF]/35 shadow-[0_20px_55px_rgba(0,0,0,0.6)] p-5 md:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-black text-[#00D8FF]">
                    <Users className="w-4 h-4 text-cyan-300" />
                    <span>{action.labelHe}</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-300">
                    {capabilitiesLoading ? 'טוען קהילות...' : `${crmGroups.length} קבוצות פעילות`}
                  </span>
                </div>

                {/* Existing CRM Community Groups */}
                <div className="rounded-xl bg-slate-950/75 border border-white/10 p-3 space-y-2">
                  <div className="text-[11px] font-bold text-cyan-300">קבוצות וקהילות מחוברות:</div>
                  {crmGroups.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {crmGroups.slice(0, 6).map((g) => (
                        <span
                          key={g.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-cyan-400/30 text-[11px] text-slate-100"
                        >
                          <span className="font-bold">{g.name}</span>
                          {typeof g.count === 'number' && (
                            <span className="text-cyan-300 font-mono">({g.count})</span>
                          )}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      עדיין אין קבוצות קהילה טעונות במצב זה. אפשר לבנות תכנית קהילה חדשה כאן למטה או לפתוח את מרכז הקהילות.
                    </p>
                  )}
                </div>

                <form onSubmit={runCommunityHubPlan} className="space-y-2.5">
                  <input
                    type="text"
                    value={communityTopic}
                    onChange={(e) => setCommunityTopic(e.target.value)}
                    placeholder="נושא הקהילה (למשל: מועדון לקוחות VIP / הורים צעירים)"
                    className="w-full rounded-xl bg-slate-900/90 border border-cyan-400/35 focus:border-[#00D8FF] focus:outline-none px-3.5 py-2.5 text-xs sm:text-sm text-white"
                  />
                  <input
                    type="text"
                    value={communityGoal}
                    onChange={(e) => setCommunityGoal(e.target.value)}
                    placeholder="מטרה מרכזית (שימור, הפניות, השקות, מכירות חוזרות)"
                    className="w-full rounded-xl bg-slate-900/90 border border-cyan-400/35 focus:border-[#00D8FF] focus:outline-none px-3.5 py-2.5 text-xs sm:text-sm text-white"
                  />
                  <CyberHudCard
                    title={
                      runningAi
                        ? 'בונה תכנית קהילה ושימור...'
                        : 'הפק תכנית קהילה ושימור לקוחות'
                    }
                    subtitle="תוכן שבועי, אוטומציות וואטסאפ ומנגנון המרה"
                    onClick={() => !runningAi && runCommunityHubPlan()}
                  />
                </form>

                {worker.displayMode?.displayRoute && (
                  <a
                    href={worker.displayMode.displayRoute}
                    className="w-full py-2.5 px-4 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-200 font-bold text-xs inline-flex items-center justify-center gap-2 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>
                      {worker.displayMode.displayPageTitleHe || 'פתח את מרכז הקהילות והקבוצות'}
                    </span>
                  </a>
                )}
              </div>
            )}

            {/* Shared AI Output Asset Card */}
            {aiError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3.5 text-xs text-rose-200">
                {aiError}
              </div>
            )}
            {aiResult && (
              <div className="rounded-2xl bg-emerald-950/80 border border-emerald-400/60 p-5 space-y-2.5 shadow-2xl">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-300">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>נכס חדש הופק ונשמר במשרד שלך</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAiResult(null);
                      setCreatedPageUrl(null);
                      setCreatedPageId(null);
                      setConvStep(0);
                    }}
                    className="text-[11px] text-cyan-200 underline"
                  >
                    שיחה חדשה
                  </button>
                </div>
                <div className="text-xs sm:text-sm text-slate-100 leading-relaxed whitespace-pre-line">
                  {aiResult}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCopyAiResult}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-cyan-200 border border-cyan-400/35 text-xs font-bold transition cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedAiResult ? 'הועתק!' : 'העתק תסריט'}</span>
                  </button>
                  {worker.displayMode?.displayRoute &&
                    (action.toolType === 'whatsapp_automation' ||
                      action.toolType === 'community_hub' ||
                      action.toolType === 'crm_pipeline') && (
                      <a
                        href={worker.displayMode.displayRoute}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>פתח {worker.displayMode.displayPageTitleHe || 'מרכז הקבוצות'}</span>
                      </a>
                    )}
                </div>
                {createdPageUrl && (
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <a
                      href={createdPageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>צפה בעמוד הנחיתה החי</span>
                    </a>
                    {createdPageId && (
                      <button
                        type="button"
                        onClick={() => {
                          const pb = getCapability<PageBuilderContract>('page-builder');
                          pb?.openPageBuilder?.(createdPageId);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs border border-white/15 transition"
                      >
                        <span>ערוך בבונה האתרים</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Interactive Guest Q&A Panel (Works for Koby, Itay, and any worker with a Q&A collection) */}
            {qaCollection && (
              <div className="rounded-2xl bg-[#071726]/92 border border-cyan-400/30 shadow-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setQaOpen((p) => !p)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-right hover:bg-white/5 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-black text-cyan-200">
                    <HelpCircle className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>שאל את {worker.identity.nameHe}</span>
                  </span>
                  {qaOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-300" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-300" />
                  )}
                </button>

                {qaOpen && (
                  <div className="px-4 pb-4 pt-1 space-y-3 border-t border-white/10">
                    {/* Initial Suggested Questions */}
                    {!qaAnswerText && qaCollection.questions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {qaCollection.questions.slice(0, 4).map((q) => (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => handleAskQaQuestion(q.canonicalQuestionHe, q.id)}
                            className="text-right text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/30 hover:border-cyan-300 text-slate-100 transition cursor-pointer"
                          >
                            {q.canonicalQuestionHe}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Active Answer + Follow-Up Cards */}
                    {(qaAnswerText || qaLoading) && (
                      <div className="rounded-xl bg-slate-950/85 border border-cyan-400/25 p-3 space-y-2.5">
                        {qaActiveQuestionText && (
                          <div className="text-[11px] font-bold text-amber-300">
                            שאלה: {qaActiveQuestionText}
                          </div>
                        )}
                        <div className="text-xs text-slate-100 leading-relaxed whitespace-pre-line">
                          {qaLoading ? (
                            <span className="inline-flex items-center gap-1.5 text-cyan-300">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>{worker.identity.nameHe} מנסח תשובה...</span>
                            </span>
                          ) : (
                            qaAnswerText
                          )}
                        </div>
                        {!qaLoading && qaFollowUps.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/10">
                            {qaFollowUps.slice(0, 4).map((card) => (
                              <button
                                key={card.id}
                                type="button"
                                onClick={() => handleQaFollowUpClick(card)}
                                className={`text-[11px] font-bold px-2.5 py-1.5 rounded-lg border transition cursor-pointer ${
                                  card.cardType === 'action_ceremony'
                                    ? 'bg-amber-400/20 hover:bg-amber-400/30 border-amber-400/50 text-amber-200'
                                    : card.cardType === 'quick_action'
                                      ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-200'
                                      : 'bg-slate-900 hover:bg-slate-800 border-cyan-400/30 text-cyan-100'
                                }`}
                              >
                                {card.labelHe}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Free-Text Question Input */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleAskQaQuestion(qaInput);
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={qaInput}
                        onChange={(e) => setQaInput(e.target.value)}
                        placeholder={`שאל את ${worker.identity.nameHe} כל שאלה בעברית...`}
                        className="flex-1 rounded-xl bg-slate-900/90 border border-cyan-400/30 focus:border-[#00D8FF] focus:outline-none px-3 py-2 text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={qaLoading || !qaInput.trim()}
                        className="p-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 text-slate-950 transition shrink-0 cursor-pointer"
                        title="שלח שאלה"
                      >
                        {qaLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}

            {/* Compact Inter-Agent Handoff Bar */}
            {worker.interAgentHandoffs.length > 0 && onSwitchWorkerByAgentId && (
              <div className="rounded-2xl bg-slate-950/75 border border-white/10 px-3.5 py-2.5 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
                  <ArrowLeftRight className="w-3.5 h-3.5 text-cyan-300" />
                  <span>העברה לעובד אחר בצוות:</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {worker.interAgentHandoffs.map((h, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        stopAudio();
                        onSwitchWorkerByAgentId(h.targetAgentId);
                      }}
                      title={h.handoffMessageHe}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-400/30 hover:border-cyan-300 text-[11px] text-slate-100 transition cursor-pointer"
                    >
                      <span className="font-extrabold text-cyan-300">{h.targetWorkerNameHe}</span>
                      <span className="text-slate-400">·</span>
                      <span className="truncate max-w-[160px]">{h.triggerScenarioHe}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Left Column (RTL End): Full-Height Presenter Cutout */}
          <div className="relative flex-1 w-full h-[300px] md:h-[78dvh] flex items-end justify-center pointer-events-none select-none">
            <div
              aria-hidden="true"
              className="absolute bottom-4 w-72 h-72 rounded-full bg-cyan-400/20 blur-3xl"
            />
            {fullBodyCutout && (
              <img
                src={fullBodyCutout}
                alt={worker.identity.nameHe}
                className="relative z-10 h-full max-h-[680px] w-auto object-contain object-bottom drop-shadow-[0_24px_38px_rgba(0,0,0,0.65)]"
              />
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      dir="rtl"
      className="relative w-full h-[100dvh] overflow-hidden bg-black flex items-center justify-center select-none"
    >
      {/* Desktop Ambient Background */}
      <div aria-hidden="true" className="hidden md:block absolute inset-0 overflow-hidden pointer-events-none">
        {worker.media.officeBackgroundUrl ? (
          <img
            src={worker.media.officeBackgroundUrl}
            alt=""
            className="w-full h-full object-cover scale-110 blur-xl opacity-45"
          />
        ) : (
          <div
            className="w-full h-full"
            style={{ background: 'linear-gradient(180deg, #0b2442 0%, #0d4b6e 50%, #0b2b38 100%)' }}
          />
        )}
        <div className="absolute inset-0 bg-slate-950/55" />
      </div>

      {/* 9:16 Blueprint Studio Frame (Full screen mobile, centered 9:16 desktop) */}
      <div
        className="relative z-10 w-full h-full md:w-auto md:h-[96dvh] md:aspect-[9/16] md:rounded-3xl md:overflow-hidden md:shadow-[0_28px_80px_rgba(0,0,0,0.8)] md:border md:border-white/15 flex flex-col justify-between"
        style={{
          background: 'linear-gradient(180deg, #1258ad 0%, #1c85b8 48%, #2bb8c2 100%)',
        }}
      >
        {/* Fullscreen Silent Waiting Loop Video Background */}
        {(() => {
          const waitingSeg =
            worker.segments.find(
              (s) =>
                s.segmentId === 'seg_waiting_loop' ||
                s.sceneRole === 'waiting_loop' ||
                (s.videoUrl && s.videoUrl.includes('waiting_loop'))
            ) || null;
          const waitingVideoUrl =
            waitingSeg?.videoUrl ||
            (worker.workerId === 'itay_reception' ? '/kosworkers/waiting_loop.mp4' : '') ||
            activeSegment?.videoUrl ||
            '';
          return waitingVideoUrl ? (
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
          );
        })()}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black/90 via-black/45 to-transparent"
        />

        {/* Backdrop inside stage when actions dropdown is open */}
        {menuOpen && (
          <div
            className="absolute inset-0 z-20 bg-slate-950/45 backdrop-blur-[2px]"
            onClick={() => setMenuOpen(false)}
          />
        )}

        {/* TOP BLACK PILL (Matches mockup 1:1) */}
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
              {worker.quickServerActions.map((act) => {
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

        {/* STAGE 1: PRESENTATION VIEW — Face-Safe Bottom Subtitles over Fullscreen Silent Waiting Loop */}
        <div className="relative z-10 flex-1 flex flex-col justify-end px-3 pb-2 min-h-0 overflow-hidden">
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
                {isMuted ? <VolumeX className="w-3.5 h-3.5 text-amber-300" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-200 leading-relaxed line-clamp-3">
              {activeSegment?.spokenText || action.promptHint}
            </p>
          </div>
        </div>

            {/* Bottom Glowing Mic + "להתחלת התהליך לחץ כאן" CTA */}
            <div className="relative z-20 px-4 pb-5 pt-1 flex flex-col items-center shrink-0">
              <button
                type="button"
                onClick={() => {
                  stopAudio();
                  setProcessStarted(true);
                }}
                className="group flex flex-col items-center focus:outline-none"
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
            </div>
      </div>
    </section>
  );
};
