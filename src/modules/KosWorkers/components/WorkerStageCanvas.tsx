import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, getDoc, limit, onSnapshot, query, setDoc, type Firestore } from 'firebase/firestore';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  ChevronDown,
  ExternalLink,
  Headphones,
  LayoutGrid,
  Lightbulb,
  Loader2,
  LogIn,
  LogOut,
  Play,
  Send,
  Shield,
  Smartphone,
  Sparkles,
  Square,
  UserCheck,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { enrichSaritQuickActions } from '../services/saritSprintFunnels';
import { enrichYonyQuickActions } from '../services/yonySprintFunnels';
import { WorkerTopCapsule } from './WorkerTopCapsule';
import { WorkerVerticalFeed } from './WorkerVerticalFeed';
import {
  WorkerOfficeCardDeck,
  type OfficeDeckCardItem,
} from './WorkerOfficeCardDeck';
import {
  isBrowserTtsSupported,
  speakWorkerGuide,
  stopWorkerGuide,
} from '../services/workerVoiceGuideService';
import {
  inspectTenantWorkerGaps,
  loadWorkerActionUsageMap,
  recordWorkerActionUsage,
  type TenantDataGapItem,
  type WorkerActionUsageRecord,
} from '../services/workerUsageAndGapsService';
import {
  buildDynamicActionDeckCards,
  fetchTenantWorkerAnalyticsCards,
  getNextSuggestedAction,
  matchIntentToWorkerAction,
  resolveDynamicOfficeCards,
} from '../services/dynamicOfficeCardsService';
import {
  appendUserLearnedInsight,
  buildPersonalGreeting,
  buildPersonalizedSystemContext,
  loadWorkerUserProfile,
  recordWorkerUserActionEvent,
  recordWorkerVisitAndBehavior,
  saveWorkerUserProfilePatch,
  type UserPreferredGender,
  type WorkerUserProfile,
} from '../services/workerUserProfileService';
import { useSystemConnection } from '../../../core/connection/SystemConnectionContext';
import { resolveActivePaymentProvider } from '../../../core/connection/paymentProviderResolver';
import type {
  OfficeBillingOverview,
  WorkerBundleDTO,
  WorkerQuickActionDTO,
  WorkerSegmentDTO,
} from '../types/kosWorkers.types';

export interface WorkerStageCanvasProps {
  officeScope: 'main_office' | 'worker_office';
  mainOfficeTitle?: string;
  tenantId?: string;
  db?: Firestore;
  overview?: OfficeBillingOverview | null;
  profileKey?: string;
  worker: WorkerBundleDTO;
  allWorkers?: WorkerBundleDTO[];
  mainOfficeEntryLoopUrl?: string;
  mainOfficeVideoUrl?: string;
  isAuthenticatedUser?: boolean;
  userDisplayName?: string;
  onOpenAuthModal?: () => void;
  onLogout?: () => void;
  onSelectOfficeWorker?: (workerId: string) => void;
  onBackToMainOffice?: () => void;
  onExecuteQuickAction?: (action: WorkerQuickActionDTO) => void;
  onAskQuestion?: (question: string, personalizedContext?: string) => Promise<string>;
  onOpenHireCeremony?: () => void;
  onBackToRoster?: () => void;
  onEnterBackoffice?: () => void;
  onSwitchToClassicView?: () => void;
  onOverviewUpdated?: () => void;
  isHired?: boolean;
}

function getExpressionImageForAction(
  worker: WorkerBundleDTO,
  act: WorkerQuickActionDTO,
  idx: number
): string {
  const shots = worker.media?.shots;
  if (shots) {
    if (act.toolType === 'visual_upgrade' && shots.enthusiastic) return shots.enthusiastic;
    if (act.toolType === 'market_research' && shots.explaining) return shots.explaining;
    if (act.toolType === 'landing_page' && (shots.closing || shots.enthusiastic)) {
      return shots.closing || shots.enthusiastic || '';
    }
    if (act.toolType === 'asset_review' && (shots.empathy || shots.greeting)) {
      return shots.empathy || shots.greeting || '';
    }
    if (act.toolType === 'whatsapp_automation' && (shots.enthusiastic || shots.greeting)) {
      return shots.enthusiastic || shots.greeting || '';
    }
    if (act.toolType === 'crm_pipeline' && (shots.explaining || shots.greeting)) {
      return shots.explaining || shots.greeting || '';
    }
    if (act.toolType === 'community_hub' && (shots.closing || shots.empathy || shots.greeting)) {
      return shots.closing || shots.empathy || shots.greeting || '';
    }
    if (act.toolType === 'payment_request' && (shots.enthusiastic || shots.closing || shots.greeting)) {
      return shots.enthusiastic || shots.closing || shots.greeting || '';
    }
    if (act.toolType === 'receipt_issue' && (shots.explaining || shots.greeting)) {
      return shots.explaining || shots.greeting || '';
    }
    if ((act.toolType === 'expenses_tracker' || act.toolType === 'expense_tracker') && (shots.empathy || shots.explaining || shots.greeting)) {
      return shots.empathy || shots.explaining || shots.greeting || '';
    }
    const pool = [
      shots.enthusiastic,
      shots.explaining,
      shots.closing,
      shots.empathy,
      shots.greeting,
    ].filter(Boolean) as string[];
    if (pool.length > 0) return pool[idx % pool.length];
  }
  return worker.media?.avatarImageUrl || '';
}

function getCompactActionLabel(act: WorkerQuickActionDTO): string {
  const raw = (act.labelHe || '').trim();
  if (raw) {
    return raw.length > 26 ? `${raw.slice(0, 24).trim()}…` : raw;
  }
  switch (act.toolType) {
    case 'visual_upgrade':
      return 'שדרוג זהות מותג';
    case 'market_research':
      return 'מחקר שוק ומתחרים';
    case 'landing_page':
      return 'בניית עמוד נחיתה';
    case 'asset_review':
      return 'סקירת נכסי המשרד';
    case 'whatsapp_automation':
      return 'אוטומציית וואטסאפ';
    case 'crm_pipeline':
      return 'ניהול לידים ו-CRM';
    case 'community_hub':
      return 'ניהול קהילות ושימור';
    case 'payment_request':
      return 'שליחת דרישת תשלום';
    case 'receipt_issue':
      return 'הפקת קבלה מהירה';
    case 'expenses_tracker':
      return 'תיעוד וסיווג הוצאה';
    default:
      return raw;
  }
}

/**
 * 100% Data-Driven Living Office Entry Screen:
 * - Main Office mode ("קושאן משרד ראשי"): shows Main Office video (or production placeholder),
 *   and dropdown with Auth (Login / User + Logout) + links to all Smart Worker Offices (visible to guests & users).
 * - Worker Office mode ("הפעולות של {שם הסוכן}"): shows the worker's 9:16 video,
 *   and dropdown with back-to-Main-Office + all quick actions of that worker.
 */
export const WorkerStageCanvas: React.FC<WorkerStageCanvasProps> = ({
  officeScope,
  mainOfficeTitle = 'קושאן משרד ראשי',
  tenantId = '_master',
  db,
  overview = null,
  profileKey = 'guest_local',
  worker,
  allWorkers = [],
  mainOfficeEntryLoopUrl = '',
  mainOfficeVideoUrl = '',
  isAuthenticatedUser = false,
  userDisplayName = '',
  onOpenAuthModal,
  onLogout,
  onSelectOfficeWorker,
  onBackToMainOffice,
  onExecuteQuickAction,
  onAskQuestion,
  onOpenHireCeremony,
  onBackToRoster,
  onEnterBackoffice,
  onSwitchToClassicView,
  onOverviewUpdated,
  isHired = false,
}) => {
  const introSeg = useMemo(
    () =>
      worker.segments.find((s) => s.segmentId === 'seg_intro' && s.videoUrl) ||
      worker.segments.find((s) => Boolean(s.videoUrl)) ||
      worker.segments[0] ||
      null,
    [worker.segments]
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const [voiceInputOpen, setVoiceInputOpen] = useState(false);
  const [mainOfficePhase, setMainOfficePhase] = useState<'entry_loop' | 'welcome' | 'listing'>(() =>
    mainOfficeEntryLoopUrl ? 'entry_loop' : mainOfficeVideoUrl ? 'welcome' : 'listing'
  );
  const listingWorkers = useMemo(
    () =>
      allWorkers.filter(
        (w) => w.commercial?.agentId !== 'office_base' && w.workerId !== 'itay_reception'
      ),
    [allWorkers]
  );

  const [hoveredActionId, setHoveredActionId] = useState<string | null>(null);
  const [activeListingIndex, setActiveListingIndex] = useState(0);
  const [doorOpeningWorkerId, setDoorOpeningWorkerId] = useState<string | null>(null);
  const [officeTrack, setOfficeTrack] = useState<'actions' | 'analytics'>('actions');
  const [isSpeakingGuide, setIsSpeakingGuide] = useState(false);
  const [usageMap, setUsageMap] = useState<Record<string, WorkerActionUsageRecord>>({});
  const [tenantGaps, setTenantGaps] = useState<TenantDataGapItem[]>([]);
  const [matchedReplyAction, setMatchedReplyAction] = useState<WorkerQuickActionDTO | null>(null);
  const [suggestedNextAction, setSuggestedNextAction] = useState<WorkerQuickActionDTO | null>(null);
  const [userProfile, setUserProfile] = useState<WorkerUserProfile | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftGender, setDraftGender] = useState<UserPreferredGender>('neutral');
  const [businessProfileModalOpen, setBusinessProfileModalOpen] = useState(false);
  const [draftBusinessName, setDraftBusinessName] = useState('');
  const [draftOwnerPhone, setDraftOwnerPhone] = useState('');
  const [draftOwnerEmail, setDraftOwnerEmail] = useState('');
  const [savingBusinessProfile, setSavingBusinessProfile] = useState(false);
  const [businessProfileError, setBusinessProfileError] = useState<string | null>(null);
  const [thankedReply, setThankedReply] = useState(false);
  const [tenantAnalyticsCards, setTenantAnalyticsCards] = useState<OfficeDeckCardItem[]>([]);
  const [selectedAnalyticsCard, setSelectedAnalyticsCard] = useState<OfficeDeckCardItem | null>(null);
  const [selectedDetailRow, setSelectedDetailRow] = useState<
    NonNullable<OfficeDeckCardItem['detailRows']>[number] | null
  >(null);
  const [analyticsQuestion, setAnalyticsQuestion] = useState('');
  const [analyticsAiAnswer, setAnalyticsAiAnswer] = useState<string | null>(null);
  const [analyticsAiLoading, setAnalyticsAiLoading] = useState(false);
  const [activeSegment, setActiveSegment] = useState<WorkerSegmentDTO | null>(introSeg);
  const [isMuted, setIsMuted] = useState(true);
  const [isVideoPaused, setIsVideoPaused] = useState(false);
  const [questionText, setQuestionText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [replyText, setReplyText] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const doorTimerRef = useRef<number | null>(null);

  const playDoorLatchSound = () => {
    if (isMuted || typeof window === 'undefined') return;
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
      osc.onended = () => {
        ctx.close().catch(() => {});
      };
    } catch {}
  };

  const timeAmbience = useMemo(() => {
    const hour = new Date().getHours();
    if (hour >= 6 && hour < 12) {
      return {
        glow: 'radial-gradient(circle at 50% 25%, rgba(56,189,248,0.16) 0%, rgba(15,23,42,0.55) 70%)',
        borderClass: 'border-sky-300/20',
      };
    }
    if (hour >= 12 && hour < 18) {
      return {
        glow: 'radial-gradient(circle at 50% 25%, rgba(251,191,36,0.14) 0%, rgba(15,23,42,0.55) 70%)',
        borderClass: 'border-amber-200/20',
      };
    }
    return {
      glow: 'radial-gradient(circle at 50% 35%, rgba(245,158,11,0.18) 0%, rgba(2,6,23,0.72) 72%)',
      borderClass: 'border-amber-400/25',
    };
  }, []);

  const triggerDoorOpen = (targetWorkerId: string) => {
    if (doorOpeningWorkerId) return;
    playDoorLatchSound();
    pauseVideo();
    stopAudio();
    setDoorOpeningWorkerId(targetWorkerId);
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const delayMs = prefersReduced ? 180 : 640;
    if (doorTimerRef.current) window.clearTimeout(doorTimerRef.current);
    doorTimerRef.current = window.setTimeout(() => {
      setDoorOpeningWorkerId(null);
      onSelectOfficeWorker?.(targetWorkerId);
    }, delayMs);
  };

  const stepListing = (direction: 'prev' | 'next') => {
    if (listingWorkers.length <= 1) return;
    setActiveListingIndex((idx) => {
      if (direction === 'prev') return (idx - 1 + listingWorkers.length) % listingWorkers.length;
      return (idx + 1) % listingWorkers.length;
    });
  };

  useEffect(() => {
    setMenuOpen(false);
    setVoiceInputOpen(false);
    setHoveredActionId(null);
    setOfficeTrack('actions');
    setMatchedReplyAction(null);
    setSuggestedNextAction(null);
    setSelectedAnalyticsCard(null);
    setSelectedDetailRow(null);
    setAnalyticsAiAnswer(null);
    setAnalyticsQuestion('');
    setActiveSegment(introSeg);
    setReplyText(null);
    setIsVideoPaused(false);
    stopWorkerGuide();
    setIsSpeakingGuide(false);
    if (officeScope === 'worker_office') {
      setIsMuted(true);
      stopAudio();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [officeScope, worker.workerId]);

  useEffect(() => {
    if (officeScope !== 'worker_office') return;
    let cancelled = false;
    loadWorkerActionUsageMap({ db, tenantId, workerId: worker.workerId })
      .then((map) => {
        if (!cancelled) setUsageMap(map);
      })
      .catch(() => {});
    inspectTenantWorkerGaps({ db, tenantId, overview, worker })
      .then((gaps) => {
        if (!cancelled) setTenantGaps(gaps);
      })
      .catch(() => {});

    const profileDb = isAuthenticatedUser && profileKey !== 'guest_local' ? db : undefined;
    const fallbackName =
      isAuthenticatedUser && userDisplayName && userDisplayName !== 'משתמש מחובר'
        ? userDisplayName
        : '';
    loadWorkerUserProfile({
      db: profileDb,
      tenantId,
      profileKey,
      fallbackName,
    })
      .then((loaded) => {
        if (cancelled) return;
        setUserProfile(loaded);
        setDraftName(loaded.preferredName || '');
        setDraftGender(loaded.preferredGender || 'neutral');
        return recordWorkerVisitAndBehavior({
          db: profileDb,
          tenantId,
          profileKey,
          workerId: worker.workerId,
        });
      })
      .then((recorded) => {
        if (!cancelled && recorded) setUserProfile(recorded);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [officeScope, db, tenantId, worker, overview, isAuthenticatedUser, profileKey, userDisplayName]);

  useEffect(() => {
    if (officeScope !== 'worker_office' || !isAuthenticatedUser) {
      setTenantAnalyticsCards([]);
      return;
    }
    let cancelled = false;
    const refreshCards = () => {
      fetchTenantWorkerAnalyticsCards({
        db,
        tenantId,
        worker,
        userProfile,
        usageMap,
      })
        .then((cards) => {
          if (!cancelled) setTenantAnalyticsCards(cards);
        })
        .catch(() => {});
    };

    refreshCards();

    const unsubs: Array<() => void> = [];
    if (db && tenantId) {
      const watchCollections = ['contacts', 'mod_forms', 'media_items', 'business_expenses', 'expenses', 'worker_conversations'];
      for (const collName of watchCollections) {
        try {
          const q = query(collection(db, 'tenants', tenantId, collName), limit(50));
          let first = true;
          unsubs.push(
            onSnapshot(
              q,
              () => {
                if (first) {
                  first = false;
                  return;
                }
                refreshCards();
              },
              () => {}
            )
          );
        } catch {}
      }
      if (tenantId === '_master') {
        try {
          const qRoot = query(collection(db, 'contacts'), limit(50));
          let firstRoot = true;
          unsubs.push(
            onSnapshot(
              qRoot,
              () => {
                if (firstRoot) {
                  firstRoot = false;
                  return;
                }
                refreshCards();
              },
              () => {}
            )
          );
        } catch {}
      }
    }

    const onWindowFocus = () => refreshCards();
    window.addEventListener('focus', onWindowFocus);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', onWindowFocus);
      unsubs.forEach((u) => {
        try {
          u();
        } catch {}
      });
    };
  }, [officeScope, isAuthenticatedUser, db, tenantId, worker, userProfile, usageMap]);

  const themeVars = useMemo(
    () =>
      ({
        '--w-primary': worker.theme?.primaryHex || '#fbbf24',
        '--w-secondary': worker.theme?.secondaryHex || '#38bdf8',
        '--w-accent': worker.theme?.accentHex || '#f59e0b',
        '--w-surface': worker.theme?.surfaceHex || '#0b1826',
        '--w-glow': worker.theme?.glowRgba || 'rgba(251,191,36,0.28)',
      }) as React.CSSProperties,
    [worker.theme]
  );

  const knowledgeItemsCount = useMemo(
    () => Object.values(worker.knowledgeCollections || {}).flat().length,
    [worker.knowledgeCollections]
  );

  const speakWorkerText = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || !isBrowserTtsSupported()) return;
    speakWorkerGuide({
      text: clean,
      gender: worker.identity.gender || 'female',
      voicePitch: worker.theme?.voicePitch,
      voiceRate: worker.theme?.voiceRate,
      onStart: () => setIsSpeakingGuide(true),
      onEnd: () => setIsSpeakingGuide(false),
      onError: () => setIsSpeakingGuide(false),
    });
  };

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  const pauseVideo = () => {
    if (videoRef.current) {
      videoRef.current.pause();
      setIsVideoPaused(true);
    }
  };

  const resumeVideo = () => {
    if (videoRef.current) {
      videoRef.current.play().catch(() => {});
      setIsVideoPaused(false);
    }
  };

  const playSegmentAudio = (seg: WorkerSegmentDTO | null) => {
    stopAudio();
    if (!seg?.audioUrl || isMuted) return;
    try {
      const audio = new Audio(seg.audioUrl);
      audioRef.current = audio;
      audio.play().catch(() => {});
    } catch {}
  };

  useEffect(() => {
    return () => {
      stopAudio();
      stopWorkerGuide();
      if (doorTimerRef.current) window.clearTimeout(doorTimerRef.current);
      try {
        recognitionRef.current?.stop();
      } catch {}
    };
  }, []);

  const handleQuickActionClick = (action: WorkerQuickActionDTO) => {
    setMenuOpen(false);
    pauseVideo();
    stopAudio();
    const actionTitle = getCompactActionLabel(action);
    recordWorkerActionUsage({
      db,
      tenantId,
      workerId: worker.workerId,
      actionId: action.id,
    })
      .then((updated) => setUsageMap(updated))
      .catch(() => {});
    const profileDb = isAuthenticatedUser && profileKey !== 'guest_local' ? db : undefined;
    recordWorkerUserActionEvent({
      db: profileDb,
      tenantId,
      profileKey,
      workerId: worker.workerId,
      actionId: action.id,
      actionTitleHe: actionTitle,
    })
      .then((updatedProfile) => setUserProfile(updatedProfile))
      .catch(() => {});
    const nextAction = getNextSuggestedAction(action, resolvedQuickActions);
    setSuggestedNextAction(nextAction);
    if (!isMuted) {
      const spokenLine = action.promptHint?.trim() || `פותח עבורך את ${actionTitle}`;
      speakWorkerText(spokenLine);
    }
    onExecuteQuickAction?.(action);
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
        setQuestionText(txt.trim());
      };
      rec.onend = () => setIsListening(false);
      rec.onerror = () => setIsListening(false);
      recognitionRef.current = rec;
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleMicCapsuleClick = () => {
    pauseVideo();
    stopAudio();
    setMenuOpen(true);
    setVoiceInputOpen(true);
    if (!isListening) {
      startVoiceRecognition();
    }
  };

  const handleAskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = questionText.trim();
    if (!clean || isProcessing) return;

    // Detect user intent to change their name / addressing gender
    const nameChangePattern =
      /(לא קוראים לי|קוראים לי|שמי\s+|השם שלי|שנה\s*(?:את\s*)?ה?שם|שני\s*(?:את\s*)?ה?שם|תשנה\s*(?:את\s*)?ה?שם|לשנות\s*(?:את\s*)?ה?שם|עדכן\s*(?:את\s*)?ה?שם|תקרא לי|קרא לי)/;
    if (nameChangePattern.test(clean)) {
      const extractedMatch = clean.match(/(?:לא\s+)?(?:קוראים לי|קרא לי|תקרא לי|שמי|השם שלי(?:\s+הוא)?)\s+([\u0590-\u05FFa-zA-Z'"\s]{2,24})$/);
      if (extractedMatch?.[1]) {
        setDraftName(extractedMatch[1].trim());
      }
      setEditingProfile(true);
      setMenuOpen(false);
      setVoiceInputOpen(false);
      setQuestionText('');
      return;
    }

    // Detect smart navigation / track-switching commands in the text capsule
    const lower = clean.toLowerCase();
    if (/^(נתונים|הצג נתונים|מצב נתונים|דוחות|אנליטיקה)$/.test(clean)) {
      setOfficeTrack('analytics');
      setSelectedAnalyticsCard(null);
      setSelectedDetailRow(null);
      setQuestionText('');
      return;
    }
    if (/^(פעולות|מצב פעולות|תפריט פעולות|עבודה)$/.test(clean)) {
      setOfficeTrack('actions');
      setSelectedAnalyticsCard(null);
      setSelectedDetailRow(null);
      setQuestionText('');
      return;
    }
    if (tenantAnalyticsCards.length > 0 && /(הראה|הצג|תראה|פתח|מה עם)?\s*(הכנסות|הוצאות|אנשי קשר|ספקים|התקדמות|צמיחה|התחזקות)/.test(clean)) {
      const targetCard = tenantAnalyticsCards.find((c) => {
        if (lower.includes('הכנסות')) return c.id === 'stat_income_total';
        if (lower.includes('הוצאות')) return c.id === 'stat_expenses_total';
        if (lower.includes('אנשי קשר')) return c.id === 'stat_crm_contacts';
        if (lower.includes('ספקים')) return c.id === 'stat_suppliers';
        if (lower.includes('התקדמות') || lower.includes('צמיחה')) return c.id === 'stat_growth_positive';
        if (lower.includes('התחזקות')) return c.id === 'stat_needs_attention';
        return false;
      });
      if (targetCard) {
        setOfficeTrack('analytics');
        setSelectedAnalyticsCard(targetCard);
        setSelectedDetailRow(null);
        setQuestionText('');
        return;
      }
    }

    if (!onAskQuestion) return;

    pauseVideo();
    stopAudio();
    try {
      recognitionRef.current?.stop();
    } catch {}
    setIsListening(false);
    setMenuOpen(false);
    setIsProcessing(true);
    setThankedReply(false);
    try {
      const personalizedContext = userProfile
        ? buildPersonalizedSystemContext(userProfile)
        : undefined;
      const answer = await onAskQuestion(clean, personalizedContext);
      setReplyText(answer);
      setQuestionText('');
      const matched = matchIntentToWorkerAction(`${clean} ${answer}`, resolvedQuickActions);
      setMatchedReplyAction(matched);
      if (clean.length >= 6) {
        const profileDb = isAuthenticatedUser && profileKey !== 'guest_local' ? db : undefined;
        appendUserLearnedInsight({
          db: profileDb,
          tenantId,
          profileKey,
          insight: `שאל את ${worker.identity.nameHe}: ${clean.slice(0, 60)}`,
        })
          .then((updatedProfile) => setUserProfile(updatedProfile))
          .catch(() => {});
      }
      if (!isMuted && answer) {
        speakWorkerText(answer);
      }
    } catch (err: any) {
      setReplyText(err?.message || 'לא הצלחתי להשלים את הבקשה כרגע.');
    } finally {
      setIsProcessing(false);
    }
  };

  const isMainOffice = officeScope === 'main_office';

  const waitingLoopVideoUrl = useMemo(() => {
    const waitingSeg =
      worker.segments.find(
        (s) =>
          s.segmentId === 'seg_waiting_loop' ||
          s.sceneRole === 'waiting_loop' ||
          (s.videoUrl && s.videoUrl.includes('waiting_loop'))
      ) || null;
    if (waitingSeg?.videoUrl) return waitingSeg.videoUrl;
    if (worker.workerId === 'itay_reception') return '/kosworkers/waiting_loop.mp4';
    return activeSegment?.videoUrl || introSeg?.videoUrl || '';
  }, [worker.segments, worker.workerId, activeSegment, introSeg]);

  const activeVideoUrl = isMainOffice
    ? mainOfficePhase === 'entry_loop'
      ? mainOfficeEntryLoopUrl || mainOfficeVideoUrl
      : mainOfficePhase === 'welcome'
        ? mainOfficeVideoUrl
        : ''
    : waitingLoopVideoUrl;

  const { apiKeys, purchasedModules, db: ctxDb } = useSystemConnection();
  const effectiveDb = db || ctxDb;

  const [yonyTenantProfile, setYonyTenantProfile] = useState<{
    nickname?: string;
    companyName?: string;
    gender?: 'male' | 'female';
  } | null>(null);
  const [yonyGreetingDismissed, setYonyGreetingDismissed] = useState(false);

  useEffect(() => {
    if (worker.workerId !== 'yony_branding') return;
    const cleanTenant = (tenantId || '').trim();
    if (!cleanTenant) return;

    try {
      const rawOnboarding = localStorage.getItem(`kosun_${cleanTenant}_onboarding_profile`);
      if (rawOnboarding) {
        const parsed = JSON.parse(rawOnboarding);
        if (parsed?.nickname || parsed?.companyName) {
          setYonyTenantProfile({
            nickname: parsed.nickname,
            companyName: parsed.companyName,
            gender: parsed.gender === 'female' ? 'female' : 'male',
          });
        }
      } else {
        const regRaw = localStorage.getItem('kosun_provisioned_tenants_registry_v1');
        if (regRaw) {
          const list = JSON.parse(regRaw) as Array<{
            subdomain?: string;
            nickname?: string;
            companyName?: string;
            gender?: 'male' | 'female';
          }>;
          const match = Array.isArray(list)
            ? list.find((t) => t.subdomain?.toLowerCase() === cleanTenant.toLowerCase())
            : undefined;
          if (match && (match.nickname || match.companyName)) {
            setYonyTenantProfile({
              nickname: match.nickname,
              companyName: match.companyName,
              gender: match.gender === 'female' ? 'female' : 'male',
            });
          }
        }
      }
    } catch {}

    if (!effectiveDb || cleanTenant === '_master') return;
    let cancelled = false;
    getDoc(doc(effectiveDb, 'tenants', cleanTenant))
      .then((snap) => {
        if (cancelled || !snap.exists()) return;
        const d = snap.data() as {
          nickname?: string;
          companyName?: string;
          gender?: 'male' | 'female';
        };
        if (d?.nickname || d?.companyName) {
          setYonyTenantProfile({
            nickname: d.nickname,
            companyName: d.companyName,
            gender: d.gender === 'female' ? 'female' : 'male',
          });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [worker.workerId, tenantId, effectiveDb]);
  const activePaymentProvider = useMemo(
    () => resolveActivePaymentProvider(apiKeys, purchasedModules),
    [apiKeys, purchasedModules]
  );

  const personalGreeting = useMemo(() => {
    if (!userProfile) return null;
    return buildPersonalGreeting({ profile: userProfile, worker });
  }, [userProfile, worker]);

  const handleSavePersonalProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const profileDb = isAuthenticatedUser && profileKey !== 'guest_local' ? db : undefined;
    try {
      const updated = await saveWorkerUserProfilePatch({
        db: profileDb,
        tenantId,
        profileKey,
        patch: {
          preferredName: draftName.trim(),
          preferredGender: draftGender,
        },
      });
      setUserProfile(updated);
      setEditingProfile(false);
    } catch {
      setEditingProfile(false);
    }
  };

  const resolvedQuickActions = useMemo(
    () => enrichYonyQuickActions(worker, enrichSaritQuickActions(worker, activePaymentProvider)),
    [worker, activePaymentProvider]
  );

  const dynamicOfficeCards = useMemo(
    () =>
      resolveDynamicOfficeCards({
        worker,
        actions: resolvedQuickActions,
        usageMap,
        gaps: tenantGaps,
        maxCards: 4,
      }),
    [worker, resolvedQuickActions, usageMap, tenantGaps]
  );

  const actionDeckCards = useMemo(
    () =>
      buildDynamicActionDeckCards({
        worker,
        actions: resolvedQuickActions,
        usageMap,
        gaps: tenantGaps,
        getCompactLabel: getCompactActionLabel,
      }),
    [worker, resolvedQuickActions, usageMap, tenantGaps, getCompactActionLabel]
  );

  const remainingMenuActions = useMemo(() => {
    const visibleIds = new Set(dynamicOfficeCards.map((c) => c.action.id));
    return resolvedQuickActions.filter((a) => !visibleIds.has(a.id));
  }, [resolvedQuickActions, dynamicOfficeCards]);

  const { hiredOtherWorkers, unhiredOtherWorkers } = useMemo(() => {
    const hiredMap = overview?.staffRoster?.hiredAgents || {};
    const candidates = allWorkers.filter(
      (w) =>
        w.workerId !== worker.workerId &&
        w.commercial?.agentId !== 'office_base' &&
        w.workerId !== 'itay_reception'
    );
    const hired: WorkerBundleDTO[] = [];
    const unhired: WorkerBundleDTO[] = [];
    for (const w of candidates) {
      const isActive = hiredMap[w.commercial?.agentId]?.status === 'active';
      if (isActive) hired.push(w);
      else unhired.push(w);
    }
    return { hiredOtherWorkers: hired, unhiredOtherWorkers: unhired };
  }, [allWorkers, worker.workerId, overview?.staffRoster?.hiredAgents]);

  const workerExpressionImage = useMemo(() => {
    const hoveredAct = resolvedQuickActions.find((a) => a.id === hoveredActionId);
    if (hoveredAct) {
      if (hoveredAct.toolType === 'market_research') return worker.media.shots.explaining || worker.media.shots.greeting;
      if (hoveredAct.toolType === 'visual_upgrade') return worker.media.shots.enthusiastic || worker.media.shots.greeting;
      if (hoveredAct.toolType === 'landing_page') return worker.media.shots.closing || worker.media.shots.greeting;
      if (hoveredAct.toolType === 'asset_review') return worker.media.shots.empathy || worker.media.shots.greeting;
      if (hoveredAct.toolType === 'whatsapp_automation') return worker.media.shots.enthusiastic || worker.media.shots.greeting;
      if (hoveredAct.toolType === 'crm_pipeline') return worker.media.shots.explaining || worker.media.shots.greeting;
      if (hoveredAct.toolType === 'community_hub') return worker.media.shots.closing || worker.media.shots.empathy || worker.media.shots.greeting;
      if (hoveredAct.toolType === 'payment_request') return worker.media.shots.enthusiastic || worker.media.shots.closing || worker.media.shots.greeting;
      if (hoveredAct.toolType === 'receipt_issue') return worker.media.shots.explaining || worker.media.shots.greeting;
      if (hoveredAct.toolType === 'expenses_tracker') return worker.media.shots.empathy || worker.media.shots.explaining || worker.media.shots.greeting;
      return worker.media.shots.explaining || worker.media.shots.greeting;
    }
    return (
      worker.media.shots.greeting ||
      worker.media.shots.enthusiastic ||
      worker.media.avatarImageUrl ||
      worker.media.officeBackgroundUrl ||
      ''
    );
  }, [hoveredActionId, worker]);

  const fallbackPoster = isMainOffice
    ? worker.media.officeBackgroundUrl || ''
    : activeSegment?.imageUrl ||
      worker.media.shots.closing ||
      worker.media.shots.greeting ||
      worker.media.officeBackgroundUrl ||
      '';
  const avatarUrl = worker.media.avatarImageUrl || worker.media.shots.greeting || '';
  const pillTitle = isMainOffice
    ? mainOfficeTitle
    : `הפעולות של ${worker.identity.nameHe}`;

  if (isMainOffice) {
    return (
      <section
        dir="rtl"
        style={themeVars}
        className="relative w-full h-[100dvh] overflow-hidden bg-black select-none"
      >
        <WorkerVerticalFeed
          mainOfficeTitle={mainOfficeTitle}
          mainOfficeEntryLoopUrl={mainOfficeEntryLoopUrl}
          mainOfficeVideoUrl={mainOfficeVideoUrl}
          mainOfficeBackgroundUrl={worker.media.officeBackgroundUrl || fallbackPoster}
          listingWorkers={listingWorkers}
          isMuted={isMuted}
          onToggleMute={(nextMuted) => {
            setIsMuted(nextMuted);
            if (nextMuted) stopAudio();
          }}
          doorOpeningWorkerId={doorOpeningWorkerId}
          onTriggerDoorOpen={triggerDoorOpen}
          timeAmbience={timeAmbience}
          suspendKeyboard={menuOpen || businessProfileModalOpen}
        />

        {menuOpen && (
          <div
            className="fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-[2px]"
            onClick={() => setMenuOpen(false)}
          />
        )}

        {/* TOP UNIFIED SMART CAPSULE FLOATING OVER VERTICAL FEED */}
        <div className="fixed top-4 inset-x-3 z-50 flex flex-col items-center pointer-events-none">
          <div className="pointer-events-auto w-full max-w-[420px]">
            <WorkerTopCapsule
              title={pillTitle}
              avatarUrl={avatarUrl}
              isMainOffice={true}
              menuOpen={menuOpen}
              onToggleMenu={() => setMenuOpen((v) => !v)}
              hasGapDot={tenantGaps.length > 0}
              officeTrack={officeTrack}
              onSelectTrack={(track) => {
                setMenuOpen(false);
                setOfficeTrack(track);
              }}
              hiredOtherWorkers={hiredOtherWorkers}
              unhiredOtherWorkers={unhiredOtherWorkers}
              onSelectWorker={(wid) => {
                setMenuOpen(false);
                stopAudio();
                onSelectOfficeWorker?.(wid);
              }}
              remainingActions={remainingMenuActions}
              onSelectAction={handleQuickActionClick}
              usageCounts={Object.fromEntries(
                Object.entries(usageMap).map(([k, v]) => [k, v.usageCount || 0])
              )}
              getActionLabel={getCompactActionLabel}
              onSwitchToClassicView={
                onSwitchToClassicView
                  ? () => {
                      setMenuOpen(false);
                      stopAudio();
                      onSwitchToClassicView();
                    }
                  : undefined
              }
              mainOfficeMenuContent={
                <>
                  <div className="rounded-xl bg-white/[0.04] border border-amber-300/25 p-3 flex items-center justify-between gap-2">
                    {isAuthenticatedUser ? (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
                            <UserCheck className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[10px] text-slate-400">מחובר כעת</div>
                            <div className="text-xs font-extrabold text-white truncate">
                              {userDisplayName || 'משתמש קושאן'}
                            </div>
                          </div>
                        </div>
                        {onLogout && (
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpen(false);
                              onLogout();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-xs font-bold shrink-0 transition cursor-pointer"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>התנתק</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="text-xs text-slate-200 font-semibold">
                          התחבר למשרד האישי שלך
                        </div>
                        {onOpenAuthModal && (
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpen(false);
                              onOpenAuthModal();
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-gradient-to-l from-amber-300 to-amber-200 hover:brightness-105 text-slate-950 text-xs font-extrabold shrink-0 transition shadow-md cursor-pointer"
                          >
                            <LogIn className="w-3.5 h-3.5" />
                            <span>התחברות</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold tracking-wider text-amber-200/85 px-1">
                      משרדי העובדים החכמים שלנו:
                    </div>
                    {allWorkers.map((w) => (
                      <button
                        key={w.workerId}
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onSelectOfficeWorker?.(w.workerId);
                        }}
                        className="w-full text-right rounded-xl px-3 py-2.5 bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 hover:border-amber-300/40 transition flex items-center gap-3 shadow-sm cursor-pointer"
                      >
                        <div
                          className="w-10 h-10 rounded-full overflow-hidden border shrink-0 bg-slate-900"
                          style={{ borderColor: w.theme?.accentHex || '#fcd34d' }}
                        >
                          {w.media.avatarImageUrl && (
                            <img
                              src={w.media.avatarImageUrl}
                              alt={w.identity.nameHe}
                              className="w-full h-full object-cover object-top"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-white truncate">
                            המשרד של {w.identity.nameHe}
                          </div>
                          <div className="text-[11px] text-slate-300/85 truncate">
                            {w.identity.roleTitleHe} · {w.quickServerActions.length} פעולות זמינות
                          </div>
                        </div>
                        <ArrowLeft className="w-4 h-4 text-amber-300/80 shrink-0" />
                      </button>
                    ))}
                  </div>
                </>
              }
            />
          </div>
        </div>

        {/* UNOBTRUSIVE CORNER CONTROLS */}
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2">
          {onBackToRoster && (
            <button
              type="button"
              onClick={() => {
                stopAudio();
                onBackToRoster();
              }}
              className="inline-flex items-center gap-1.5 p-2 md:px-3 md:py-1.5 rounded-full bg-slate-950/75 hover:bg-slate-900 text-white text-xs font-bold border border-white/15 backdrop-blur-md transition cursor-pointer"
              title="ניהול המשרד והצוות"
            >
              <LayoutGrid className="w-4 h-4 md:w-3.5 md:h-3.5 text-amber-300" />
              <span className="hidden md:inline">ניהול המשרד</span>
            </button>
          )}
        </div>

        <div className="fixed top-4 left-4 z-50 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const next = !isMuted;
              setIsMuted(next);
              if (next) stopAudio();
            }}
            title={isMuted ? 'הפעל שמע' : 'השתק'}
            aria-label={isMuted ? 'הפעל שמע' : 'השתק'}
            className="p-2 rounded-full bg-slate-950/70 hover:bg-slate-900 text-white border border-white/15 backdrop-blur-md transition cursor-pointer"
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4 text-amber-300" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-300" />
            )}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      dir="rtl"
      style={themeVars}
      className="relative w-full h-[100dvh] overflow-hidden bg-black flex items-center justify-center select-none"
    >
      {/* DESKTOP AMBIENT BACKGROUND (Time-of-Day Office Lighting) */}
      <div aria-hidden="true" className="hidden md:block absolute inset-0 overflow-hidden pointer-events-none">
        {worker.media.officeBackgroundUrl ? (
          <img
            src={worker.media.officeBackgroundUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover scale-110 blur-xl opacity-45"
          />
        ) : (
          <div
            className="w-full h-full"
            style={{ background: 'linear-gradient(180deg, #0b2442 0%, #0d4b6e 50%, #0b2b38 100%)' }}
          />
        )}
        <div className="absolute inset-0" style={{ background: timeAmbience.glow }} />
      </div>

      {/* FRAMELESS 9:16 LIVE VIDEO STAGE */}
      <div className={`relative z-10 w-full h-full md:w-auto md:h-[100dvh] md:aspect-[9/16] md:border-x ${timeAmbience.borderClass} bg-black flex items-center justify-center`}>
        {activeVideoUrl ? (
          <video
            key={`${officeScope}-${mainOfficePhase}-${activeVideoUrl}`}
            ref={videoRef}
            src={activeVideoUrl}
            poster={fallbackPoster}
            preload="metadata"
            autoPlay
            loop={!(isMainOffice && mainOfficePhase === 'welcome')}
            playsInline
            muted={isMuted}
            onPlay={() => setIsVideoPaused(false)}
            onPause={() => setIsVideoPaused(true)}
            onEnded={() => {
              if (isMainOffice && mainOfficePhase === 'welcome') {
                setMainOfficePhase('listing');
              }
            }}
            onClick={() => {
              if (isMainOffice && mainOfficePhase === 'entry_loop') {
                setIsMuted(false);
                setMainOfficePhase('welcome');
                return;
              }
              if (isMuted) {
                setIsMuted(false);
                if (videoRef.current) videoRef.current.muted = false;
              } else if (isVideoPaused) {
                resumeVideo();
              } else {
                pauseVideo();
              }
            }}
            className="w-full h-full object-cover object-center bg-black cursor-pointer"
          />
        ) : isMainOffice ? (
          <div
            className="relative w-full h-full flex flex-col items-center justify-center text-center px-6"
            style={{
              background: 'linear-gradient(180deg, #0E4D64 0%, #082E4C 55%, #051636 100%)',
            }}
          >
            {worker.media.officeBackgroundUrl && (
              <img
                src={worker.media.officeBackgroundUrl}
                alt={mainOfficeTitle}
                className="absolute inset-0 w-full h-full object-cover opacity-30"
              />
            )}
            <div className="relative z-10 rounded-3xl bg-[#071726]/[0.88] border border-cyan-400/30 p-6 space-y-3 shadow-2xl max-w-[320px]">
              <Building2 className="w-10 h-10 text-amber-400 mx-auto" />
              <h1 className="text-xl font-black text-white">{mainOfficeTitle}</h1>
              <p className="text-xs text-cyan-100/85 leading-relaxed">
                ברוך הבא אל {mainOfficeTitle}. פתח את התפריט למעלה כדי לבחור משרד של עובד חכם או להתחבר לחשבונך.
              </p>
              <span className="inline-block px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/35 text-[11px] font-bold text-amber-300">
                וידאו המשרד הראשי בהכנה
              </span>
            </div>
          </div>
        ) : (
          fallbackPoster && (
            <img
              src={fallbackPoster}
              alt={worker.identity.nameHe}
              className="w-full h-full object-cover object-center bg-black"
            />
          )
        )}

        {/* Top/Bottom Subtle Vignettes */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/60 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/75 via-black/35 to-transparent"
        />

        {menuOpen && (
          <div
            className="absolute inset-0 z-20 bg-slate-950/45 backdrop-blur-[2px]"
            onClick={() => setMenuOpen(false)}
          />
        )}

        {/* STAGE 1 (MAIN OFFICE ENTRY LOOP): ONLY Blinking Blue Bell on Black Background */}
        {isMainOffice && mainOfficePhase === 'entry_loop' && (
          <div className="absolute inset-x-0 bottom-10 z-40 flex items-center justify-center pointer-events-none">
            <button
              type="button"
              onClick={() => {
                setIsMuted(false);
                setMainOfficePhase('welcome');
              }}
              aria-label="היכנס למשרד"
              className="pointer-events-auto relative flex items-center justify-center w-20 h-20 rounded-full bg-black border-2 border-sky-400/80 shadow-[0_0_35px_rgba(56,189,248,0.65)] hover:scale-110 transition-transform cursor-pointer"
            >
              <span className="absolute inset-0 rounded-full bg-sky-400/25 animate-ping" />
              <Bell className="relative z-10 w-9 h-9 text-sky-400 animate-pulse" />
            </button>
          </div>
        )}

        {/* STAGE 2 (WELCOME VIDEO): Subtle Skip-to-Workers button */}
        {isMainOffice && mainOfficePhase === 'welcome' && (
          <div className="absolute bottom-6 inset-x-4 z-40 flex items-center justify-center">
            <button
              type="button"
              onClick={() => setMainOfficePhase('listing')}
              className="px-5 py-2 rounded-full bg-black/80 hover:bg-black text-sky-300 border border-sky-400/40 text-xs font-bold shadow-xl backdrop-blur-md transition cursor-pointer"
            >
              דלג להצגת העובדים ←
            </button>
          </div>
        )}

        {/* TOP UNIFIED SMART CAPSULE + DROPDOWN (Single shared component across Stage & Action views) */}
        {!(isMainOffice && mainOfficePhase === 'entry_loop') && (
          <div className="absolute top-4 inset-x-3 z-40 flex flex-col items-center">
            <WorkerTopCapsule
              title={
                isMainOffice
                  ? pillTitle
                  : userProfile?.preferredName
                    ? `${worker.identity.nameHe} · שלום ${userProfile.preferredName}`
                    : `המשרד של ${worker.identity.nameHe}`
              }
              avatarUrl={avatarUrl}
              isMainOffice={isMainOffice}
              menuOpen={menuOpen}
              onToggleMenu={() => {
                const next = !menuOpen;
                if (next) pauseVideo();
                setMenuOpen(next);
              }}
              hasGapDot={tenantGaps.length > 0}
              officeTrack={officeTrack}
              onSelectTrack={(track) => {
                setMenuOpen(false);
                setOfficeTrack(track);
                setSelectedAnalyticsCard(null);
                setSelectedDetailRow(null);
                setAnalyticsAiAnswer(null);
                setAnalyticsQuestion('');
                const profileDb = isAuthenticatedUser && profileKey !== 'guest_local' ? db : undefined;
                saveWorkerUserProfilePatch({
                  db: profileDb,
                  tenantId,
                  profileKey,
                  patch: { preferredTrack: track },
                })
                  .then(setUserProfile)
                  .catch(() => {});
              }}
              hiredOtherWorkers={hiredOtherWorkers}
              unhiredOtherWorkers={unhiredOtherWorkers}
              onSelectWorker={(wid) => {
                setMenuOpen(false);
                pauseVideo();
                stopAudio();
                onSelectOfficeWorker?.(wid);
              }}
              remainingActions={remainingMenuActions}
              onSelectAction={handleQuickActionClick}
              usageCounts={Object.fromEntries(
                Object.entries(usageMap).map(([k, v]) => [k, v.usageCount || 0])
              )}
              getActionLabel={getCompactActionLabel}
              onSwitchToClassicView={
                onSwitchToClassicView
                  ? () => {
                      setMenuOpen(false);
                      pauseVideo();
                      stopAudio();
                      onSwitchToClassicView();
                    }
                  : undefined
              }
              mainOfficeMenuContent={
                <>
                  <div className="rounded-xl bg-white/[0.04] border border-amber-300/25 p-3 flex items-center justify-between gap-2">
                    {isAuthenticatedUser ? (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
                            <UserCheck className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[10px] text-slate-400">מחובר כעת</div>
                            <div className="text-xs font-extrabold text-white truncate">
                              {userDisplayName || 'משתמש קושאן'}
                            </div>
                          </div>
                        </div>
                        {onLogout && (
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpen(false);
                              onLogout();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-xs font-bold shrink-0 transition cursor-pointer"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>התנתק</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="text-xs text-slate-200 font-semibold">
                          התחבר למשרד האישי שלך
                        </div>
                        {onOpenAuthModal && (
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpen(false);
                              onOpenAuthModal();
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-gradient-to-l from-amber-300 to-amber-200 hover:brightness-105 text-slate-950 text-xs font-extrabold shrink-0 transition shadow-md cursor-pointer"
                          >
                            <LogIn className="w-3.5 h-3.5" />
                            <span>התחברות</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {isMainOffice && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold tracking-wider text-amber-200/85 px-1">
                        משרדי העובדים החכמים שלנו:
                      </div>
                      {allWorkers.map((w) => (
                        <button
                          key={w.workerId}
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            pauseVideo();
                            onSelectOfficeWorker?.(w.workerId);
                          }}
                          className="w-full text-right rounded-xl px-3 py-2.5 bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 hover:border-amber-300/40 transition flex items-center gap-3 shadow-sm cursor-pointer"
                        >
                          <div
                            className="w-10 h-10 rounded-full overflow-hidden border shrink-0 bg-slate-900"
                            style={{ borderColor: w.theme?.accentHex || '#fcd34d' }}
                          >
                            {w.media.avatarImageUrl && (
                              <img
                                src={w.media.avatarImageUrl}
                                alt={w.identity.nameHe}
                                className="w-full h-full object-cover object-top"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold text-white truncate">
                              המשרד של {w.identity.nameHe}
                            </div>
                            <div className="text-[11px] text-slate-300/85 truncate">
                              {w.identity.roleTitleHe} · {w.quickServerActions.length} פעולות זמינות
                            </div>
                          </div>
                          <ArrowLeft className="w-4 h-4 text-amber-300/80 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </>
              }
            />
          </div>
        )}

        {/* PERSONALIZED YONI GREETING BANNER */}
        {!isMainOffice &&
          !menuOpen &&
          worker.workerId === 'yony_branding' &&
          !yonyGreetingDismissed &&
          (yonyTenantProfile?.nickname || yonyTenantProfile?.companyName) && (
            <div className="absolute top-20 inset-x-3 z-30 flex justify-center pointer-events-none">
              <div className="pointer-events-auto max-w-md w-full rounded-2xl bg-slate-950/88 backdrop-blur-xl border border-amber-300/40 px-4 py-3 shadow-2xl flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Sparkles className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <p className="text-xs text-slate-100 leading-relaxed font-medium">
                    <strong className="text-amber-200 font-extrabold">
                      היי {yonyTenantProfile?.nickname || (yonyTenantProfile?.gender === 'female' ? 'יקרה' : 'אלוף')}!
                    </strong>{' '}
                    איזה כיף שהצטרפת אלינו
                    {yonyTenantProfile?.companyName ? (
                      <>
                        {' '}
                        עם <strong className="text-white">{yonyTenantProfile.companyName}</strong>
                      </>
                    ) : null}
                    .{' '}
                    {yonyTenantProfile?.gender === 'female'
                      ? 'בואי נבנה יחד מותג שאי אפשר להתעלם ממנו!'
                      : 'בוא נבנה יחד מותג שאי אפשר להתעלם ממנו!'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setYonyGreetingDismissed(true)}
                  aria-label="סגור ברכה אישית"
                  className="text-slate-400 hover:text-white transition shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

        {/* STAGE 4 (WORKER OFFICE): Clean 2-Track Workspace + Always-Available Text/Nav Capsule */}
        {!isMainOffice && !menuOpen && (
          <div className="absolute inset-x-3 top-[72px] bottom-3 z-30 flex flex-col justify-end gap-2 pointer-events-none">
            <div className="min-h-0 flex flex-col justify-end gap-2 overflow-y-auto">
            {officeTrack === 'actions' ? (
              <>
                {/* Contextual Next-Step Chain Suggestion */}
                {suggestedNextAction && (
                  <div className="pointer-events-auto flex justify-start">
                    <button
                      type="button"
                      onClick={() => handleQuickActionClick(suggestedNextAction)}
                      className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-950/85 hover:bg-slate-900 border border-amber-300/50 text-[11px] font-bold text-amber-100 backdrop-blur-md shadow-lg transition cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
                      <span>המשך מומלץ: {getCompactActionLabel(suggestedNextAction)}</span>
                      <ArrowLeft className="w-3 h-3 text-amber-300 shrink-0" />
                    </button>
                  </div>
                )}

                {/* Clean 2x3 Frosted-Glass Expandable Action Card Deck */}
                <WorkerOfficeCardDeck
                  key={`actions-${worker.workerId}`}
                  expandable
                  fullListLabel="פתח את הפעולה המלאה"
                  items={actionDeckCards}
                  onOpenFullList={(card, row) => {
                    const targetId = row?.actionId || card.actionId;
                    if (
                      targetId === '__business_profile__' ||
                      row?.id === 'gap_missing_business_profile'
                    ) {
                      setDraftBusinessName(overview?.clientName || '');
                      setDraftOwnerPhone(overview?.ownerPhone || '');
                      setDraftOwnerEmail('');
                      setBusinessProfileError(null);
                      setBusinessProfileModalOpen(true);
                      return;
                    }
                    const targetAction =
                      (targetId &&
                        (resolvedQuickActions.find((a) => a.id === targetId) ||
                          worker.quickServerActions.find((a) => a.id === targetId))) ||
                      resolvedQuickActions[0];
                    if (targetAction) {
                      const rowFunnelMap: Record<string, string> = {
                        r_send: 'crm_send_receipt_or_doc',
                        c_send: 'crm_send_receipt_or_doc',
                        r_quote: 'sarit_quote_order',
                        c_email: 'sarit_send_email',
                      };
                      const mappedFunnelId = row?.id ? rowFunnelMap[row.id] : undefined;
                      handleQuickActionClick(
                        mappedFunnelId
                          ? ({ ...targetAction, defaultFunnelId: mappedFunnelId } as any)
                          : targetAction
                      );
                    }
                  }}
                />
              </>
            ) : isAuthenticatedUser ? (
              /* TRACK B (AUTHENTICATED USER): Clickable Real Tenant Data Cards + Styled Drill-Down & Gemini Analytics */
              <>
                {selectedAnalyticsCard ? (
                  <div
                    className="pointer-events-auto rounded-2xl bg-white/80 backdrop-blur-xl border p-3.5 shadow-[0_22px_55px_rgba(0,0,0,0.45)] space-y-2.5 max-h-[62dvh] flex flex-col"
                    style={{ borderColor: selectedAnalyticsCard.accentHex }}
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between gap-2 shrink-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-1.5 h-5 rounded-full shrink-0"
                          style={{ backgroundColor: selectedAnalyticsCard.accentHex }}
                        />
                        <span className="text-xs font-extrabold text-slate-950 truncate">
                          {selectedAnalyticsCard.titleHe}
                        </span>
                        {selectedAnalyticsCard.valueHe !== undefined && (
                          <span
                            className="px-2 py-0.5 rounded-full bg-slate-900/10 text-xs font-black text-slate-950 tabular-nums shrink-0"
                            style={{ border: `1px solid ${selectedAnalyticsCard.accentHex}88` }}
                          >
                            {selectedAnalyticsCard.valueHe}
                          </span>
                        )}
                        {selectedAnalyticsCard.id === 'stat_income_total' && (
                          <button
                            type="button"
                            disabled={analyticsAiLoading}
                            onClick={async () => {
                              setAnalyticsAiLoading(true);
                              try {
                                const reqUrl = `/api/sync-kesher-receipts?tenantId=${encodeURIComponent(tenantId)}`;
                                console.log('[KesherSync] Request:', { method: 'POST', url: reqUrl, tenantId });
                                const r = await fetch(reqUrl, { method: 'POST' });
                                const j = r.ok ? await r.json() : { ok: false, status: r.status, text: await r.text() };
                                console.log('[KesherSync] Response:', j);
                                if (j?.syncedCount > 0) {
                                  setAnalyticsAiAnswer(`סונכרנו ${j.syncedCount} קבלות מקשר בהצלחה!`);
                                } else {
                                  setAnalyticsAiAnswer('הנתונים מול קשר מעודכנים.');
                                }
                              } catch (err) {
                                console.error('[KesherSync] Error:', err);
                                setAnalyticsAiAnswer('לא הצלחתי לסנכרן מול קשר כרגע.');
                              } finally {
                                setAnalyticsAiLoading(false);
                              }
                            }}
                            className="px-2.5 py-1 rounded-full bg-slate-900/10 hover:bg-slate-900/20 border border-slate-900/20 text-[10px] font-extrabold text-slate-900 transition cursor-pointer shrink-0 disabled:opacity-50"
                            title="הפעל סנכרון קבלות מקשר"
                          >
                            {analyticsAiLoading ? 'מסנכרן...' : 'סנכרן מקשר'}
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAnalyticsCard(null);
                          setSelectedDetailRow(null);
                          setAnalyticsAiAnswer(null);
                          setAnalyticsQuestion('');
                        }}
                        className="p-1 rounded-lg text-slate-700 hover:text-slate-950 hover:bg-slate-900/10 cursor-pointer shrink-0"
                        title="סגור"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Summarized Data Rows OR Full Detail View for a Selected Completed Row */}
                    <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pl-0.5">
                      {selectedDetailRow ? (
                        <div className="rounded-xl bg-white/65 border border-slate-900/15 p-3 space-y-2.5 text-right">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-black text-slate-900">
                              פרטי הנתון שנשמר
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedDetailRow(null)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900/10 hover:bg-slate-900/20 text-[10px] font-bold text-slate-900 transition cursor-pointer"
                            >
                              <span>חזרה לרשימה</span>
                              <ArrowLeft className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="space-y-1">
                            <div className="text-xs sm:text-sm font-black text-slate-950 leading-snug">
                              {selectedDetailRow.titleHe}
                            </div>
                            {selectedDetailRow.badgeHe && (
                              <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-900/15 border border-emerald-800/30 text-emerald-950">
                                {selectedDetailRow.badgeHe}
                              </span>
                            )}
                          </div>

                          {selectedDetailRow.metaHe && (
                            <div className="rounded-lg bg-white/70 border border-slate-900/15 p-2.5 text-xs font-medium text-slate-800 leading-relaxed whitespace-pre-line">
                              {selectedDetailRow.metaHe}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {selectedDetailRow.url ? (
                              <a
                                href={selectedDetailRow.url}
                                target="_blank"
                                rel="noreferrer"
                                download
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-black transition"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>הורד / פתח קבלה (PDF)</span>
                              </a>
                            ) : (selectedAnalyticsCard.id === 'stat_income_total' || selectedDetailRow.titleHe.includes('קבלה') || selectedDetailRow.titleHe.includes('עסקה')) ? (
                              <button
                                type="button"
                                disabled={analyticsAiLoading}
                                onClick={async () => {
                                  setAnalyticsAiLoading(true);
                                  try {
                                    const numMatch = selectedDetailRow.titleHe.match(/#([^\s—]+)/);
                                    const targetNum = numMatch?.[1]?.trim() || '';
                                    const reqUrl = `/api/sync-kesher-receipts?tenantId=${encodeURIComponent(tenantId)}&docNumber=${encodeURIComponent(targetNum)}`;
                                    console.log('[KesherSync] Single Receipt Request:', { method: 'POST', url: reqUrl, tenantId, targetNum });
                                    const resp = await fetch(reqUrl, { method: 'POST' });
                                    const j = resp.ok ? await resp.json() : { ok: false, status: resp.status, text: await resp.text() };
                                    console.log('[KesherSync] Single Receipt Response:', j);
                                    const foundUrl = String(j?.docUrl || '').trim();
                                    if (foundUrl) {
                                      setSelectedDetailRow({ ...selectedDetailRow, url: foundUrl });
                                      window.open(foundUrl, '_blank', 'noreferrer');
                                    } else {
                                      setAnalyticsAiAnswer('קישור הקבלה עדיין לא זמין בשרתי קשר. ניתן לנסות שוב בעוד רגע.');
                                    }
                                  } catch (err) {
                                    console.error('[KesherSync] Single Receipt Error:', err);
                                    setAnalyticsAiAnswer('לא הצלחתי למשוך את הקבלה מקשר כרגע.');
                                  } finally {
                                    setAnalyticsAiLoading(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-black transition cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>{analyticsAiLoading ? 'מושך מקשר...' : 'משוך והורד קבלה מקשר'}</span>
                              </button>
                            ) : null}
                            {(() => {
                              const rerunAction = selectedDetailRow.actionId
                                ? resolvedQuickActions.find((a) => a.id === selectedDetailRow.actionId) ||
                                  worker.quickServerActions.find((a) => a.id === selectedDetailRow.actionId)
                                : undefined;
                              if (!rerunAction) return null;
                              return (
                                <button
                                  type="button"
                                  onClick={() => handleQuickActionClick(rerunAction)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/10 hover:bg-slate-900/20 border border-slate-900/20 text-[11px] font-bold text-slate-900 transition cursor-pointer"
                                >
                                  <span>הפעל פעולה חדשה מסוג זה</span>
                                </button>
                              );
                            })()}
                          </div>
                        </div>
                      ) : selectedAnalyticsCard.detailRows && selectedAnalyticsCard.detailRows.length > 0 ? (
                        selectedAnalyticsCard.detailRows.map((row) => {
                          const targetAction = row.actionId
                            ? resolvedQuickActions.find((a) => a.id === row.actionId) ||
                              worker.quickServerActions.find((a) => a.id === row.actionId)
                            : undefined;
                          const isCompletedOrDataRow =
                            selectedAnalyticsCard.id === 'completed_actions' ||
                            selectedAnalyticsCard.id.startsWith('stat_') ||
                            (typeof row.progressPct === 'number' && row.progressPct >= 100) ||
                            Boolean(row.badgeHe?.includes('הושלם')) ||
                            !targetAction;

                          const rowContent = (
                            <>
                              <div className="flex items-center justify-between gap-2 w-full">
                                <div className="min-w-0 flex-1 text-right">
                                  <div className="text-xs font-bold text-slate-950 truncate">{row.titleHe}</div>
                                  {row.metaHe && (
                                    <div className="text-[10px] font-medium text-slate-700 truncate mt-0.5">{row.metaHe}</div>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {row.badgeHe && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums inline-flex items-center gap-1 bg-slate-900/10 border border-slate-900/15 text-slate-900">
                                      <span>{row.badgeHe}</span>
                                      {(targetAction || isCompletedOrDataRow) && (
                                        <ArrowLeft className="w-2.5 h-2.5" />
                                      )}
                                    </span>
                                  )}
                                  {row.url && (
                                    <a
                                      href={row.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      className="p-1 rounded-lg bg-slate-900/10 hover:bg-slate-900/20 text-slate-900 transition"
                                      title="פתח מסמך"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  )}
                                </div>
                              </div>
                              {typeof row.progressPct === 'number' && (
                                <div className="w-full h-1 rounded-full bg-slate-900/15 overflow-hidden mt-1.5">
                                  <div
                                    className="h-full rounded-full transition-all"
                                    style={{
                                      width: `${row.progressPct}%`,
                                      backgroundColor:
                                        row.progressPct >= 100
                                          ? '#059669'
                                          : selectedAnalyticsCard.accentHex,
                                    }}
                                  />
                                </div>
                              )}
                            </>
                          );

                          if (isCompletedOrDataRow) {
                            return (
                              <button
                                key={row.id}
                                type="button"
                                onClick={() => setSelectedDetailRow(row)}
                                className="w-full text-right rounded-xl bg-white/60 hover:bg-white/85 border border-slate-900/15 px-3 py-2 flex flex-col transition cursor-pointer"
                              >
                                {rowContent}
                              </button>
                            );
                          }

                          if (targetAction) {
                            return (
                              <button
                                key={row.id}
                                type="button"
                                onClick={() => handleQuickActionClick(targetAction)}
                                className="w-full text-right rounded-xl bg-white/60 hover:bg-white/85 border border-slate-900/15 px-3 py-2 flex flex-col transition cursor-pointer"
                              >
                                {rowContent}
                              </button>
                            );
                          }

                          return (
                            <div
                              key={row.id}
                              className="rounded-xl bg-white/55 border border-slate-900/10 px-3 py-2 flex flex-col"
                            >
                              {rowContent}
                            </div>
                          );
                        })
                      ) : (
                        <div className="rounded-xl bg-white/55 border border-slate-900/15 p-3 text-center text-[11px] font-medium text-slate-700">
                          אין עדיין רשומות בקטגוריה זו — אפשר להתחיל מנתיב הפעולות במשרד.
                        </div>
                      )}

                      {/* Gemini Analytics Insight Box */}
                      {(analyticsAiLoading || analyticsAiAnswer) && (
                        <div className="rounded-xl bg-slate-900/10 border border-slate-900/20 p-2.5 text-xs font-medium text-slate-950 leading-relaxed whitespace-pre-line">
                          {analyticsAiLoading ? (
                            <span className="inline-flex items-center gap-2 text-slate-900 font-bold">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>{worker.identity.nameHe} מנתח את הנתונים בג׳מיני...</span>
                            </span>
                          ) : (
                            analyticsAiAnswer
                          )}
                        </div>
                      )}
                    </div>

                    {/* Interactive Gemini Q&A & Quick Analysis Bar */}
                    {onAskQuestion && (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const q = analyticsQuestion.trim();
                          if (!q || analyticsAiLoading) return;
                          setAnalyticsAiLoading(true);
                          try {
                            const rowsText = (selectedAnalyticsCard.detailRows || [])
                              .slice(0, 10)
                              .map((r) => `• ${r.titleHe}${r.metaHe ? ` (${r.metaHe})` : ''}${r.badgeHe ? ` [${r.badgeHe}]` : ''}`)
                              .join('\n');
                            const prompt = `המשתמש מסתכל על כרטיסיית הנתונים "${selectedAnalyticsCard.titleHe}" (ערך מסכם: ${selectedAnalyticsCard.valueHe || '0'}).\nפירוט:\n${rowsText || 'אין רשומות עדיין'}\n\nשאלת המשתמש: ${q}\nענה בצורה תמציתית, ברורה ומעשית בעברית ללא סימני Markdown.`;
                            const raw = await onAskQuestion(prompt, userProfile ? buildPersonalizedSystemContext(userProfile) : undefined);
                            const clean = raw.replace(/^#{1,6}\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').trim();
                            setAnalyticsAiAnswer(clean);
                            setAnalyticsQuestion('');
                            if (!isMuted && clean) speakWorkerText(clean);
                          } catch (err: any) {
                            setAnalyticsAiAnswer(err?.message || 'לא ניתן לנתח כרגע.');
                          } finally {
                            setAnalyticsAiLoading(false);
                          }
                        }}
                        className="shrink-0 space-y-1.5 pt-1 border-t border-slate-900/15"
                      >
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={analyticsAiLoading}
                            onClick={async () => {
                              if (analyticsAiLoading) return;
                              setAnalyticsAiLoading(true);
                              try {
                                const rowsText = (selectedAnalyticsCard.detailRows || [])
                                  .slice(0, 10)
                                  .map((r) => `• ${r.titleHe}${r.metaHe ? ` (${r.metaHe})` : ''}${r.badgeHe ? ` [${r.badgeHe}]` : ''}`)
                                  .join('\n');
                                const prompt = `נתח את כרטיסיית הנתונים "${selectedAnalyticsCard.titleHe}" (ערך מסכם: ${selectedAnalyticsCard.valueHe || '0'}).\nפירוט:\n${rowsText || 'אין רשומות עדיין'}\nתן 2 תובנות חכמות והמלצה מעשית אחת בעברית תמציתית ללא סימני Markdown.`;
                                const raw = await onAskQuestion(prompt, userProfile ? buildPersonalizedSystemContext(userProfile) : undefined);
                                const clean = raw.replace(/^#{1,6}\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').trim();
                                setAnalyticsAiAnswer(clean);
                                if (!isMuted && clean) speakWorkerText(clean);
                              } catch (err: any) {
                                setAnalyticsAiAnswer(err?.message || 'לא ניתן לנתח כרגע.');
                              } finally {
                                setAnalyticsAiLoading(false);
                              }
                            }}
                            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-900/15 hover:bg-amber-900/25 border border-amber-900/30 text-[11px] font-extrabold text-amber-950 transition cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>נתח בג׳מיני</span>
                          </button>
                          <input
                            type="text"
                            value={analyticsQuestion}
                            onChange={(e) => setAnalyticsQuestion(e.target.value)}
                            placeholder={`שאל את ${worker.identity.nameHe} על נתונים אלו...`}
                            className="flex-1 min-w-0 rounded-xl bg-white/70 border border-slate-900/20 px-2.5 py-1.5 text-xs text-slate-950 placeholder:text-slate-600 focus:outline-none focus:border-slate-900"
                          />
                          <button
                            type="submit"
                            disabled={!analyticsQuestion.trim() || analyticsAiLoading}
                            className="p-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white transition cursor-pointer shrink-0"
                            title="שלח שאלה"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                ) : (
                  <WorkerOfficeCardDeck
                    key={`${officeTrack}-${worker.workerId}`}
                    expandable
                    items={tenantAnalyticsCards}
                    onOpenFullList={(card, row) => {
                      setSelectedAnalyticsCard(card);
                      setSelectedDetailRow(row || null);
                      setAnalyticsAiAnswer(null);
                      setAnalyticsQuestion('');
                    }}
                  />
                )}
              </>
            ) : (
              /* TRACK B (GUEST ONLY): Preview Capabilities Bento HUD */
              <div
                className="pointer-events-auto rounded-2xl bg-slate-950/88 backdrop-blur-xl border border-white/15 p-3 shadow-[0_18px_45px_rgba(0,0,0,0.75)] space-y-2.5"
                style={{ borderTop: '2px solid var(--w-secondary)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <BarChart3 className="w-4 h-4 shrink-0" style={{ color: 'var(--w-secondary)' }} />
                    <span className="text-xs font-extrabold text-white">
                      יכולות {worker.identity.nameHe}
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[10px] font-semibold text-slate-300 cursor-default">
                    {worker.identity.availabilityLabel || 'פעיל 24/7'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 cursor-default select-none">
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-2">
                    <div className="text-[10px] text-slate-400">פעולות זמינות</div>
                    <div className="text-base font-black text-white tabular-nums mt-0.5">
                      {resolvedQuickActions.length}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-2">
                    <div className="text-[10px] text-slate-400">מאגר ידע</div>
                    <div className="text-base font-black text-white tabular-nums mt-0.5">
                      {knowledgeItemsCount}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-2">
                    <div className="text-[10px] text-slate-400">סגמנטים</div>
                    <div className="text-base font-black text-white tabular-nums mt-0.5">
                      {worker.segments.length}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Intent-Triggered Name & Gender Editor (Appears ONLY when user asks to change name) */}
            {editingProfile && (
              <form
                onSubmit={handleSavePersonalProfile}
                className="pointer-events-auto rounded-2xl bg-slate-950/92 backdrop-blur-xl border border-amber-300/45 p-3 space-y-2 shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-amber-200 leading-snug">
                    {personalGreeting
                      ? `${personalGreeting.headlineHe} — איך תרצה שאקרא לך?`
                      : 'איך לקרוא לך?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingProfile(false)}
                    className="text-[10px] text-slate-400 hover:text-white cursor-pointer shrink-0"
                  >
                    סגור
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="השם שלך..."
                    className="flex-1 min-w-0 rounded-lg bg-white/10 border border-white/15 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-300"
                  />
                  <button
                    type="submit"
                    disabled={!draftName.trim()}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-extrabold cursor-pointer shrink-0"
                  >
                    שמור
                  </button>
                </div>
                <div className="flex items-center gap-1 text-[10px]">
                  <span className="text-slate-400 ml-1">פנייה:</span>
                  {(
                    [
                      ['male', 'זכר'],
                      ['female', 'נקבה'],
                      ['neutral', 'ניטרלי'],
                    ] as Array<[UserPreferredGender, string]>
                  ).map(([gKey, gLabel]) => (
                    <button
                      key={gKey}
                      type="button"
                      onClick={() => setDraftGender(gKey)}
                      className={`px-2 py-0.5 rounded-full border transition cursor-pointer ${
                        draftGender === gKey
                          ? 'bg-amber-400/20 border-amber-300 text-amber-200 font-bold'
                          : 'border-white/10 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {gLabel}
                    </button>
                  ))}
                </div>
              </form>
            )}

            {/* Bottom Hire Worker Button */}
            {onOpenHireCeremony && !isHired && (
              <button
                type="button"
                onClick={() => {
                  pauseVideo();
                  stopAudio();
                  stopWorkerGuide();
                  onOpenHireCeremony();
                }}
                className="pointer-events-auto w-full py-2.5 rounded-xl bg-[#ffd400] hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm shadow-[0_10px_30px_rgba(255,212,0,0.35)] transition cursor-pointer flex items-center justify-center gap-2"
              >
                <span>להעסקת העובד לחץ</span>
                <span className="text-[11px] font-bold opacity-80">(₪{worker.commercial.monthlyPriceILS}/חודש)</span>
              </button>
            )}
            </div>

            {/* Always-Visible Smart Text & Navigation Capsule */}
            <form
              onSubmit={handleAskSubmit}
              className="pointer-events-auto shrink-0 w-full rounded-full bg-[#060e1a]/95 border border-amber-300/45 backdrop-blur-xl px-2.5 py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.75)] flex items-center gap-2"
            >
              <button
                type="button"
                onClick={() => {
                  if (isListening) {
                    try {
                      recognitionRef.current?.stop();
                    } catch {}
                    setIsListening(false);
                  } else {
                    startVoiceRecognition();
                  }
                }}
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
                  isListening
                    ? 'bg-cyan-500/25 ring-2 ring-cyan-400 animate-pulse'
                    : 'bg-white/10 hover:bg-white/20 text-amber-300'
                }`}
                title={isListening ? 'עצור הקלטה' : 'דיבור קולי'}
              >
                <img
                  src="/kosworkers/mic-nobg.png"
                  alt="מיקרופון"
                  className="w-4 h-4 object-contain"
                />
              </button>
              <input
                type="text"
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                placeholder={
                  isListening
                    ? 'מקשיב לך בעברית...'
                    : `שאל את ${worker.identity.nameHe} או נווט (נתונים / פעולות / הכנסות)...`
                }
                className="flex-1 bg-transparent border-0 focus:outline-none text-xs text-white placeholder:text-slate-400 min-w-0"
              />
              <button
                type="submit"
                disabled={isProcessing || !questionText.trim()}
                className="p-1.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 transition disabled:opacity-40 shrink-0 cursor-pointer"
                title="שלח"
              >
                {isProcessing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              </button>
            </form>
          </div>
        )}

        {/* Floating Reply Toast with Browser TTS Playback */}
        {(replyText || isProcessing) && !menuOpen && (
          <div className="absolute bottom-36 inset-x-4 z-30 rounded-2xl bg-[#081624]/92 border border-cyan-400/40 backdrop-blur-xl px-4 py-3 shadow-2xl text-right">
            <div className="absolute top-2.5 left-2.5 flex items-center gap-1">
              {replyText && !isProcessing && isBrowserTtsSupported() && (
                <button
                  type="button"
                  onClick={() => {
                    if (isSpeakingGuide) {
                      stopWorkerGuide();
                      setIsSpeakingGuide(false);
                    } else {
                      speakWorkerText(replyText);
                    }
                  }}
                  className="p-1 rounded-lg text-slate-300 hover:text-white transition cursor-pointer"
                  title={isSpeakingGuide ? 'עצור הקראה' : 'הקרא תשובה'}
                >
                  {isSpeakingGuide ? (
                    <Square className="w-3.5 h-3.5 fill-current" style={{ color: 'var(--w-accent)' }} />
                  ) : (
                    <Headphones className="w-3.5 h-3.5" style={{ color: 'var(--w-accent)' }} />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  stopWorkerGuide();
                  setIsSpeakingGuide(false);
                  setReplyText(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                title="סגור"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-100 leading-relaxed pl-14 whitespace-pre-line">
              {isProcessing
                ? worker.identity.gender === 'male'
                  ? `רק רגע${userProfile?.preferredName ? ` ${userProfile.preferredName}` : ''}, אני בודק לך את זה...`
                  : `רק שנייה${userProfile?.preferredName ? ` ${userProfile.preferredName}` : ''}, אני בודקת לך את זה...`
                : replyText}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {matchedReplyAction && !isProcessing && (
                <button
                  type="button"
                  onClick={() => handleQuickActionClick(matchedReplyAction)}
                  style={{ borderColor: 'var(--w-accent)' }}
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border text-xs font-extrabold text-white transition cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" style={{ color: 'var(--w-accent)' }} />
                  <span>בוא נעשה את זה: {getCompactActionLabel(matchedReplyAction)}</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
              )}
              {!isProcessing && replyText && (
                <button
                  type="button"
                  onClick={() => {
                    setThankedReply(true);
                    const warmReply = `בשמחה${userProfile?.preferredName ? ` ${userProfile.preferredName}` : ''}, תמיד כאן בשבילך!`;
                    if (!isMuted) speakWorkerText(warmReply);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    thankedReply
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                      : 'bg-white/[0.05] hover:bg-white/10 border-white/15 text-slate-300'
                  }`}
                >
                  <span>{thankedReply ? `בשמחה, ${worker.identity.gender === 'male' ? 'שמחתי' : 'שמחתי'} לעזור` : `👍 תודה ${worker.identity.nameHe}`}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* BOTTOM VOICE CAPSULE (Hidden in entry_loop, welcome, and worker_office hire layout) */}
        {false && (
        <div className="absolute bottom-4 inset-x-3 z-40 flex flex-col items-center">
          {!voiceInputOpen ? (
            <button
              type="button"
              onClick={handleMicCapsuleClick}
              className="group flex flex-col items-center focus:outline-none"
            >
              <div className="relative z-10 w-[76px] h-[76px] -mb-3 rounded-full shadow-[0_12px_28px_rgba(6,24,42,0.65)] transition-transform duration-200 group-hover:scale-105">
                <img
                  src="/kosworkers/mic.png"
                  alt="מיקרופון לדיבור"
                  className="w-full h-full object-contain rounded-full"
                />
              </div>
              <div className="px-8 py-2 rounded-full bg-[#0e1a24]/95 border border-cyan-400/30 text-[#58c4ea] text-sm sm:text-base font-semibold shadow-2xl group-hover:border-cyan-300/70 transition">
                לחץ כאן בכדי לדבר
              </div>
            </button>
          ) : (
            <form
              onSubmit={handleAskSubmit}
              className="w-full max-w-[400px] rounded-2xl bg-[#0b1824]/95 border border-cyan-400/40 backdrop-blur-xl px-3 py-2 shadow-2xl flex items-center gap-2"
            >
              <button
                type="button"
                onClick={() => {
                  if (isListening) {
                    try {
                      recognitionRef.current?.stop();
                    } catch {}
                    setIsListening(false);
                  } else {
                    startVoiceRecognition();
                  }
                }}
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition ${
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
                type="text"
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                placeholder={
                  isListening
                    ? 'מקשיב לך בעברית...'
                    : isMainOffice
                      ? `שאל את ${mainOfficeTitle}...`
                      : `דבר או כתוב אל ${worker.identity.nameHe}...`
                }
                className="flex-1 bg-transparent border-0 focus:outline-none text-sm text-white placeholder:text-slate-400 min-w-0"
              />
              <button
                type="submit"
                disabled={isProcessing || !questionText.trim()}
                className="p-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 transition disabled:opacity-40 shrink-0"
                title="שלח"
              >
                {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    recognitionRef.current?.stop();
                  } catch {}
                  setIsListening(false);
                  setVoiceInputOpen(false);
                  setMenuOpen(false);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white shrink-0"
                title="סגור"
              >
                <X className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
        )}
      </div>

      {/* STAGE 3 (SINGLE-WORKER SPATIAL STAGE): Matches Main Office Stage, Auto-Sound, Frameless & Luxury Typography */}
      {isMainOffice && mainOfficePhase === 'listing' && listingWorkers.length > 0 && (() => {
        const safeIdx = Math.min(activeListingIndex, listingWorkers.length - 1);
        const w = listingWorkers[safeIdx];
        const wIntroSeg =
          w.segments.find((s) => s.segmentId === 'seg_intro' && s.videoUrl) ||
          w.segments.find((s) => Boolean(s.videoUrl)) ||
          null;
        const wIntroVideo = wIntroSeg?.videoUrl || '';
        const wPoster = w.media.avatarImageUrl || w.media.officeBackgroundUrl || '';
        const wAmbientBg = w.media.officeBackgroundUrl || wPoster;
        const prevWorker =
          listingWorkers.length > 1
            ? listingWorkers[(safeIdx - 1 + listingWorkers.length) % listingWorkers.length]
            : null;
        const nextWorker =
          listingWorkers.length > 1
            ? listingWorkers[(safeIdx + 1) % listingWorkers.length]
            : null;

        return (
          <div className="fixed inset-0 z-40 bg-black flex items-center justify-center overflow-hidden kos-door-perspective">
            {/* Ambient Spatial Backdrop (Time-of-Day Office Lighting) */}
            <div aria-hidden="true" className="hidden md:block absolute inset-0 overflow-hidden pointer-events-none">
              {wAmbientBg ? (
                <img
                  src={wAmbientBg}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover scale-110 blur-2xl opacity-45"
                />
              ) : (
                <div
                  className="w-full h-full"
                  style={{ background: 'linear-gradient(180deg, #0b2442 0%, #0d4b6e 50%, #0b2b38 100%)' }}
                />
              )}
              <div className="absolute inset-0" style={{ background: timeAmbience.glow }} />
            </div>

            {/* Desktop Office Corridor Wings (Adjacent Frosted Glass Doors — Hidden on Mobile for Speed) */}
            {prevWorker && !doorOpeningWorkerId && (
              <button
                type="button"
                onClick={() => stepListing('prev')}
                aria-label={`עבור למשרד של ${prevWorker.identity.nameHe}`}
                className="hidden lg:flex fixed right-16 xl:right-24 top-1/2 -translate-y-1/2 z-10 h-[76dvh] aspect-[9/16] rounded-2xl overflow-hidden border border-white/10 bg-slate-950/60 opacity-30 hover:opacity-65 scale-95 hover:scale-[0.98] transition-all duration-300 cursor-pointer shadow-2xl"
              >
                {(prevWorker.media.avatarImageUrl || prevWorker.media.officeBackgroundUrl) && (
                  <img
                    src={prevWorker.media.avatarImageUrl || prevWorker.media.officeBackgroundUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover object-top blur-[2px] brightness-75"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                <div className="absolute bottom-5 inset-x-4 text-right">
                  <div className="inline-block px-2.5 py-1 rounded-lg bg-black/60 border border-amber-300/30 backdrop-blur-md text-xs font-bold text-amber-100">
                    {prevWorker.identity.nameHe}
                  </div>
                </div>
              </button>
            )}

            {nextWorker && nextWorker.workerId !== prevWorker?.workerId && !doorOpeningWorkerId && (
              <button
                type="button"
                onClick={() => stepListing('next')}
                aria-label={`עבור למשרד של ${nextWorker.identity.nameHe}`}
                className="hidden lg:flex fixed left-16 xl:left-24 top-1/2 -translate-y-1/2 z-10 h-[76dvh] aspect-[9/16] rounded-2xl overflow-hidden border border-white/10 bg-slate-950/60 opacity-30 hover:opacity-65 scale-95 hover:scale-[0.98] transition-all duration-300 cursor-pointer shadow-2xl"
              >
                {(nextWorker.media.avatarImageUrl || nextWorker.media.officeBackgroundUrl) && (
                  <img
                    src={nextWorker.media.avatarImageUrl || nextWorker.media.officeBackgroundUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover object-top blur-[2px] brightness-75"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                <div className="absolute bottom-5 inset-x-4 text-right">
                  <div className="inline-block px-2.5 py-1 rounded-lg bg-black/60 border border-amber-300/30 backdrop-blur-md text-xs font-bold text-amber-100">
                    {nextWorker.identity.nameHe}
                  </div>
                </div>
              </button>
            )}

            {/* Side Prev / Next Controls */}
            {listingWorkers.length > 1 && !doorOpeningWorkerId && (
              <button
                type="button"
                onClick={() => stepListing('prev')}
                aria-label="הקודם"
                className="fixed right-3 sm:right-8 top-1/2 -translate-y-1/2 z-50 w-12 h-12 rounded-full bg-black/55 hover:bg-white/15 border border-white/20 text-white flex items-center justify-center shadow-2xl backdrop-blur-xl transition hover:scale-110 cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-6 h-6 fill-current">
                  <polygon points="8,5 19,12 8,19" />
                </svg>
              </button>
            )}

            {/* Warm Lit Office Threshold Revealed Behind the Swinging Door */}
            {doorOpeningWorkerId === w.workerId && (
              <div
                aria-hidden="true"
                className="absolute z-10 w-full h-full md:w-auto md:h-[100dvh] md:aspect-[9/16] overflow-hidden kos-door-threshold-opening pointer-events-none"
              >
                {wPoster && (
                  <img
                    src={wPoster}
                    alt=""
                    className="w-full h-full object-cover object-top scale-105 brightness-110"
                  />
                )}
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(circle at 50% 45%, rgba(251,191,36,0.28) 0%, rgba(15,23,42,0.55) 70%, rgba(0,0,0,0.9) 100%)',
                  }}
                />
              </div>
            )}

            {/* Frameless 9:16 Live Video Stage (Swings Open Like an Office Door) */}
            <div
              className={`relative z-20 w-full h-full md:w-auto md:h-[100dvh] md:aspect-[9/16] bg-black flex items-center justify-center overflow-hidden kos-door-leaf ${
                doorOpeningWorkerId === w.workerId
                  ? 'kos-door-leaf-opening shadow-[0_0_80px_rgba(251,191,36,0.35)] border-l-2 border-amber-300/60'
                  : ''
              }`}
            >
              {wIntroVideo ? (
                <video
                  key={`${w.workerId}-${wIntroVideo}`}
                  src={wIntroVideo}
                  poster={wPoster}
                  preload="metadata"
                  autoPlay
                  loop
                  muted={isMuted}
                  playsInline
                  onClick={() => {
                    if (isMuted) {
                      setIsMuted(false);
                      return;
                    }
                    triggerDoorOpen(w.workerId);
                  }}
                  className="w-full h-full object-cover object-center cursor-pointer"
                />
              ) : (
                wPoster && (
                  <img
                    src={wPoster}
                    alt={w.identity.nameHe}
                    onClick={() => triggerDoorOpen(w.workerId)}
                    className="w-full h-full object-cover object-top cursor-pointer"
                  />
                )
              )}

              {/* Subtle Bottom Atmospheric Gradient for Luxury Readability */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />

              {/* Minimalist Architectural Glass Door Nameplate + Brass Handle CTA */}
              <div className="absolute inset-x-0 bottom-6 px-5 sm:px-6 z-20 flex flex-col items-start text-right space-y-3">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-slate-950/65 border border-white/15 border-r-2 border-r-amber-300/80 backdrop-blur-md shadow-md">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 motion-safe:animate-pulse" />
                  <span className="text-[11px] font-semibold tracking-wider text-amber-100/95">
                    {w.identity.department || 'מומחה דיגיטלי'}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)]">
                    {w.identity.nameHe}
                  </h3>
                  <div className="w-10 h-[2px] rounded-full bg-gradient-to-l from-amber-300 via-amber-200 to-sky-400" />
                </div>

                {/* Tactile Brass & Obsidian Door-Handle Entry Button */}
                <button
                  type="button"
                  onClick={() => triggerDoorOpen(w.workerId)}
                  aria-label={`כניסה למשרד של ${w.identity.nameHe}`}
                  className="group relative mt-1 inline-flex items-center gap-3.5 pl-5 pr-3.5 py-2.5 rounded-2xl bg-gradient-to-l from-slate-900/95 via-slate-950/95 to-stone-900/95 hover:from-stone-900 hover:to-slate-900 text-amber-100 border border-amber-300/45 hover:border-amber-200/80 shadow-[0_14px_34px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  {/* Door Escutcheon Plate + Animated Lever Handle */}
                  <span
                    aria-hidden="true"
                    className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-amber-200/20 to-amber-500/10 border border-amber-300/40 shadow-inner"
                  >
                    {/* Keyhole / Spindle Base */}
                    <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-amber-200 to-amber-500 shadow-[0_0_8px_rgba(251,191,36,0.5)]" />
                    {/* Lever Arm that tilts down on hover/press */}
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 origin-right w-5 h-1.5 rounded-full bg-gradient-to-l from-amber-200 via-amber-300 to-amber-500 shadow-md transition-transform duration-200 group-hover:-rotate-12 group-active:rotate-6" />
                  </span>

                  <span className="flex flex-col items-start leading-tight">
                    <span className="text-xs sm:text-sm font-extrabold tracking-wide text-white">
                      כניסה למשרד
                    </span>
                  </span>
                </button>
              </div>
            </div>

            {listingWorkers.length > 1 && !doorOpeningWorkerId && (
              <button
                type="button"
                onClick={() => stepListing('next')}
                aria-label="הבא"
                className="fixed left-3 sm:left-8 top-1/2 -translate-y-1/2 z-50 w-12 h-12 rounded-full bg-black/55 hover:bg-white/15 border border-white/20 text-white flex items-center justify-center shadow-2xl backdrop-blur-xl transition hover:scale-110 cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-6 h-6 fill-current">
                  <polygon points="16,5 5,12 16,19" />
                </svg>
              </button>
            )}
          </div>
        );
      })()}

      {/* UNOBTRUSIVE CORNER CONTROLS */}
      <div className="fixed top-4 right-4 z-50 flex items-center gap-2">
        {onBackToRoster && (
          <button
            type="button"
            onClick={() => {
              pauseVideo();
              stopAudio();
              onBackToRoster();
            }}
            className="inline-flex items-center gap-1.5 p-2 md:px-3 md:py-1.5 rounded-full bg-slate-950/75 hover:bg-slate-900 text-white text-xs font-bold border border-white/15 backdrop-blur-md transition cursor-pointer"
            title="ניהול המשרד והצוות"
          >
            <LayoutGrid className="w-4 h-4 md:w-3.5 md:h-3.5 text-amber-300" />
            <span className="hidden md:inline">ניהול המשרד</span>
          </button>
        )}
      </div>

      <div className="fixed top-4 left-4 z-50 flex items-center gap-1.5">
        {isVideoPaused && activeVideoUrl && (
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              resumeVideo();
            }}
            title="המשך ניגון"
            className="p-2 rounded-full bg-slate-950/70 hover:bg-slate-900 text-amber-300 border border-white/15 backdrop-blur-md transition"
          >
            <Play className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            const next = !isMuted;
            setIsMuted(next);
            if (videoRef.current) videoRef.current.muted = next;
            if (next) stopAudio();
          }}
          title={isMuted ? 'הפעל שמע' : 'השתק'}
          className="p-2 rounded-full bg-slate-950/70 hover:bg-slate-900 text-white border border-white/15 backdrop-blur-md transition"
        >
          {isMuted ? <VolumeX className="w-4 h-4 text-amber-300" /> : <Volume2 className="w-4 h-4 text-emerald-300" />}
        </button>
        {!isMainOffice && onOpenHireCeremony && !isHired && (
          <button
            type="button"
            onClick={() => {
              pauseVideo();
              onOpenHireCeremony();
            }}
            className="px-3.5 py-1.5 rounded-full bg-[#ffd400] hover:bg-amber-300 text-slate-950 text-xs font-black shadow-lg transition"
          >
            גייס (₪{worker.commercial.monthlyPriceILS})
          </button>
        )}
      </div>
      {/* BUSINESS PROFILE COMPLETION MODAL (השלמת פרטי העסק והבעלים) */}
      {businessProfileModalOpen && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-4"
          onClick={() => !savingBusinessProfile && setBusinessProfileModalOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              const cleanName = draftBusinessName.trim();
              const cleanPhone = draftOwnerPhone.trim();
              const cleanEmail = draftOwnerEmail.trim();
              if (!cleanName || !cleanPhone) {
                setBusinessProfileError('יש להזין שם עסק ומספר טלפון של הבעלים.');
                return;
              }
              if (!db || !tenantId) {
                setBusinessProfileError('לא ניתן לשמור כרגע — אין חיבור למסד הנתונים.');
                return;
              }
              setSavingBusinessProfile(true);
              setBusinessProfileError(null);
              try {
                await setDoc(
                  doc(db, 'tenants', tenantId),
                  {
                    clientName: cleanName,
                    name: cleanName,
                    ownerPhone: cleanPhone,
                    ...(cleanEmail ? { ownerEmail: cleanEmail } : {}),
                    updatedAt: new Date().toISOString(),
                  },
                  { merge: true }
                );
                setTenantGaps((prev) =>
                  prev.filter((g) => g.gapId !== 'missing_business_profile')
                );
                onOverviewUpdated?.();
                setBusinessProfileModalOpen(false);
              } catch (err: any) {
                setBusinessProfileError(
                  err?.message || 'שגיאה בשמירת פרטי העסק. נסה שוב.'
                );
              } finally {
                setSavingBusinessProfile(false);
              }
            }}
            className="w-full max-w-md rounded-3xl bg-slate-900 border border-white/15 shadow-2xl p-5 space-y-4 text-right text-white"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center">
                  <Building2 className="w-4 h-4 text-amber-300" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">השלמת פרטי העסק והבעלים</h3>
                  <p className="text-[11px] text-slate-400">
                    הפרטים משמשים להפקת מסמכים, קישורי תשלום והודעות וואטסאפ.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingBusinessProfile}
                onClick={() => setBusinessProfileModalOpen(false)}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 transition cursor-pointer"
                aria-label="סגור"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-300">שם העסק / הארגון *</label>
                <input
                  type="text"
                  required
                  value={draftBusinessName}
                  onChange={(e) => setDraftBusinessName(e.target.value)}
                  placeholder="לדוגמה: חב״ד אזור"
                  className="w-full rounded-xl bg-slate-950/90 border border-white/15 focus:border-amber-400 px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-300">טלפון הבעלים (וואטסאפ) *</label>
                <input
                  type="tel"
                  dir="ltr"
                  required
                  value={draftOwnerPhone}
                  onChange={(e) => setDraftOwnerPhone(e.target.value)}
                  placeholder="050-0000000"
                  className="w-full rounded-xl bg-slate-950/90 border border-white/15 focus:border-amber-400 px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none text-left"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-300">אימייל העסק (אופציונלי)</label>
                <input
                  type="email"
                  dir="ltr"
                  value={draftOwnerEmail}
                  onChange={(e) => setDraftOwnerEmail(e.target.value)}
                  placeholder="office@example.com"
                  className="w-full rounded-xl bg-slate-950/90 border border-white/15 focus:border-amber-400 px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none text-left"
                />
              </div>
            </div>

            {businessProfileError && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-3 py-2 text-xs text-rose-200 font-semibold">
                {businessProfileError}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={savingBusinessProfile}
                className="flex-1 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-black transition cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {savingBusinessProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{savingBusinessProfile ? 'שומר פרטים...' : 'שמור פרטי עסק'}</span>
              </button>
              <button
                type="button"
                disabled={savingBusinessProfile}
                onClick={() => setBusinessProfileModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-bold transition cursor-pointer"
              >
                ביטול
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
