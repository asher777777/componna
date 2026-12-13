import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Briefcase,
  Building2,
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
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  WorkerBundleDTO,
  WorkerQuickActionDTO,
  WorkerSegmentDTO,
} from '../types/kosWorkers.types';

export interface WorkerStageCanvasProps {
  officeScope: 'main_office' | 'worker_office';
  mainOfficeTitle?: string;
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
  onAskQuestion?: (question: string) => Promise<string>;
  onOpenHireCeremony?: () => void;
  onBackToRoster?: () => void;
  onEnterBackoffice?: () => void;
  onSwitchToClassicView?: () => void;
  isHired?: boolean;
}

function renderActionIcon(iconKey: string) {
  switch (iconKey) {
    case 'briefcase':
      return <Briefcase className="w-5 h-5 shrink-0" />;
    case 'smartphone':
      return <Smartphone className="w-5 h-5 shrink-0" />;
    case 'shield':
      return <Shield className="w-5 h-5 shrink-0" />;
    case 'lightbulb':
      return <Lightbulb className="w-5 h-5 shrink-0" />;
    default:
      return <Sparkles className="w-5 h-5 shrink-0" />;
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
  const [hoveredActionId, setHoveredActionId] = useState<string | null>(null);
  const [unmutedListingWorkerId, setUnmutedListingWorkerId] = useState<string | null>(null);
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
  const listingScrollRef = useRef<HTMLDivElement | null>(null);
  const hoverSoundTimerRef = useRef<number | null>(null);

  const clearHoverSoundTimer = () => {
    if (hoverSoundTimerRef.current !== null) {
      window.clearTimeout(hoverSoundTimerRef.current);
      hoverSoundTimerRef.current = null;
    }
  };

  const handleListingCardEnter = (workerId: string) => {
    clearHoverSoundTimer();
    hoverSoundTimerRef.current = window.setTimeout(() => {
      setUnmutedListingWorkerId(workerId);
    }, 1000);
  };

  const handleListingCardLeave = (workerId: string) => {
    clearHoverSoundTimer();
    setUnmutedListingWorkerId((prev) => (prev === workerId ? null : prev));
  };

  const scrollListingBy = (direction: 'prev' | 'next') => {
    const el = listingScrollRef.current;
    if (!el) return;
    const step = Math.max(320, el.clientWidth * 0.65);
    // In RTL, 'prev' (right arrow) scrolls right (+step), 'next' (left arrow) scrolls left (-step)
    el.scrollBy({ left: direction === 'prev' ? step : -step, behavior: 'smooth' });
  };

  useEffect(() => {
    setMenuOpen(false);
    setVoiceInputOpen(false);
    setHoveredActionId(null);
    clearHoverSoundTimer();
    setUnmutedListingWorkerId(null);
    setActiveSegment(introSeg);
    setReplyText(null);
    setIsVideoPaused(false);
  }, [officeScope, worker.workerId, introSeg]);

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
      try {
        recognitionRef.current?.stop();
      } catch {}
    };
  }, []);

  const handleQuickActionClick = (action: WorkerQuickActionDTO) => {
    setMenuOpen(false);
    pauseVideo();
    stopAudio();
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
    if (!clean || !onAskQuestion || isProcessing) return;

    pauseVideo();
    stopAudio();
    try {
      recognitionRef.current?.stop();
    } catch {}
    setIsListening(false);
    setMenuOpen(false);
    setIsProcessing(true);
    try {
      const answer = await onAskQuestion(clean);
      setReplyText(answer);
      setQuestionText('');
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

  const workerExpressionImage = useMemo(() => {
    const hoveredAct = worker.quickServerActions.find((a) => a.id === hoveredActionId);
    if (hoveredAct) {
      if (hoveredAct.toolType === 'market_research') return worker.media.shots.explaining || worker.media.shots.greeting;
      if (hoveredAct.toolType === 'visual_upgrade') return worker.media.shots.enthusiastic || worker.media.shots.greeting;
      if (hoveredAct.toolType === 'landing_page') return worker.media.shots.closing || worker.media.shots.greeting;
      if (hoveredAct.toolType === 'asset_review') return worker.media.shots.empathy || worker.media.shots.greeting;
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

  return (
    <section
      dir="rtl"
      className="relative w-full h-[100dvh] overflow-hidden bg-black flex items-center justify-center select-none"
    >
      {/* DESKTOP AMBIENT BACKGROUND */}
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

      {/* 9:16 VIDEO STAGE */}
      <div className="relative z-10 w-full h-full md:w-auto md:h-[96dvh] md:aspect-[9/16] bg-black md:rounded-3xl md:overflow-hidden md:shadow-[0_28px_80px_rgba(0,0,0,0.75)] md:border md:border-white/15 flex items-center justify-center">
        {activeVideoUrl ? (
          <video
            key={`${officeScope}-${mainOfficePhase}-${activeVideoUrl}`}
            ref={videoRef}
            src={activeVideoUrl}
            poster={fallbackPoster}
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

        {/* TOP BLACK PILL + DROPDOWN (Shown in Welcome/Worker Office; hidden in Entry Loop for pure bell view) */}
        {!(isMainOffice && mainOfficePhase === 'entry_loop') && (
        <div className="absolute top-4 inset-x-3 z-40 flex flex-col items-center">
          <button
            type="button"
            onClick={() => {
              const next = !menuOpen;
              if (next) pauseVideo();
              setMenuOpen(next);
            }}
            className="relative z-40 w-full max-w-[400px] h-[58px] rounded-full bg-black text-[#ffd400] shadow-[0_12px_30px_rgba(0,0,0,0.55)] flex items-center justify-between pr-1.5 pl-5 transition hover:brightness-110"
          >
            {/* Avatar / Main Office Emblem */}
            <div className="relative -my-2.5 w-[68px] h-[68px] rounded-full bg-[#ffd400] overflow-hidden shadow-xl shrink-0 border-2 border-[#ffd400] flex items-center justify-center">
              {isMainOffice ? (
                <Building2 className="w-8 h-8 text-slate-950" />
              ) : (
                avatarUrl && (
                  <img
                    src={avatarUrl}
                    alt={worker.identity.nameHe}
                    className="w-full h-full object-cover object-top scale-105"
                  />
                )
              )}
            </div>

            <span className="flex-1 text-center text-base sm:text-lg font-bold tracking-tight px-2 whitespace-nowrap">
              {pillTitle}
            </span>

            <span
              aria-hidden="true"
              className={`w-0 h-0 border-l-[11px] border-l-transparent border-r-[11px] border-r-transparent border-t-[17px] border-t-[#ffd400] transition-transform duration-200 shrink-0 ${
                menuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* OPEN DROPDOWN MENU */}
          {menuOpen && (
            <div className="w-full max-w-[400px] mt-2.5 z-40 rounded-2xl bg-[#071c1e]/95 border border-white/10 shadow-[0_24px_60px_rgba(0,0,0,0.75)] p-3 space-y-2.5 max-h-[65dvh] overflow-y-auto">
              {/* Auth Strip inside Main Office Dropdown (Login in Guest mode; Username + Logout in Signed-In mode) */}
              {isMainOffice && (
                <div className="rounded-2xl bg-slate-950/90 border border-amber-400/35 p-3 flex items-center justify-between gap-2">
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
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-xs font-bold shrink-0 transition"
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
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black shrink-0 transition"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>התחברות</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* MAIN OFFICE MENU: List of all Smart Worker Offices (Available in Guest & Logged-In modes) */}
              {isMainOffice ? (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-cyan-300 px-1">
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
                      className="w-full text-right rounded-2xl px-3.5 py-3 bg-[#0d1f2d]/95 hover:bg-[#11293b] border border-cyan-400/45 hover:border-cyan-300 transition flex items-center gap-3 shadow-md"
                    >
                      <div
                        className="w-11 h-11 rounded-full overflow-hidden border-2 shrink-0 bg-slate-900"
                        style={{ borderColor: w.theme?.accentHex || '#34d399' }}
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
                        <div className="text-sm font-extrabold text-white">
                          המשרד של {w.identity.nameHe}
                        </div>
                        <div className="text-[11px] text-cyan-200/85 truncate">
                          {w.identity.roleTitleHe} · {w.quickServerActions.length} פעולות זמינות
                        </div>
                      </div>
                      <ArrowLeft className="w-4 h-4 text-cyan-300 shrink-0" />
                    </button>
                  ))}
                </div>
              ) : (
                /* WORKER OFFICE MENU: Back to Main Office + Worker's Actions */
                <div className="space-y-2">
                  {onBackToMainOffice && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        pauseVideo();
                        stopAudio();
                        onBackToMainOffice();
                      }}
                      className="w-full text-right rounded-xl px-3.5 py-2.5 bg-slate-900/95 hover:bg-slate-800 border border-amber-400/40 text-xs font-bold text-amber-300 flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5" />
                        <span>{mainOfficeTitle} (כל המשרדים)</span>
                      </span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {worker.quickServerActions.map((act) => {
                    const borderColor = act.borderHex || '#10b981';
                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => handleQuickActionClick(act)}
                        className="w-full text-right rounded-2xl px-3.5 py-2.5 bg-[#0d1f2d]/90 hover:bg-[#11293b] transition flex items-start gap-3 shadow-md"
                        style={{ border: `1.5px solid ${borderColor}` }}
                      >
                        <span className="mt-0.5" style={{ color: borderColor }}>
                          {renderActionIcon(act.iconKey)}
                        </span>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-sm font-extrabold text-white leading-snug">
                            {act.labelHe}
                          </div>
                          {act.promptHint && (
                            <div className="text-[11px] text-slate-300/90 leading-snug">
                              {act.promptHint}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Owner / Admin Navigation inside Office Actions Menu: Backoffice & Classic Site Switch */}
              {(onEnterBackoffice || onSwitchToClassicView) && (
                <div className="pt-2 mt-2 border-t border-white/10 space-y-2">
                  {onEnterBackoffice && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        pauseVideo();
                        stopAudio();
                        onEnterBackoffice();
                      }}
                      className="w-full text-right rounded-xl px-3.5 py-2.5 bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/45 text-xs font-bold text-indigo-200 flex items-center justify-between transition"
                    >
                      <span className="inline-flex items-center gap-2">
                        <LayoutGrid className="w-3.5 h-3.5 text-indigo-300" />
                        <span>מעבר לבאקאופיס</span>
                      </span>
                      <ArrowLeft className="w-3.5 h-3.5 text-indigo-300" />
                    </button>
                  )}
                  {onSwitchToClassicView && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        pauseVideo();
                        stopAudio();
                        onSwitchToClassicView();
                      }}
                      className="w-full text-right rounded-xl px-3.5 py-2.5 bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-xs font-semibold text-slate-300 flex items-center justify-between transition"
                    >
                      <span>חזרה לתצוגת האתר הקלאסית</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        )}

        {/* STAGE 4 (WORKER OFFICE): Action Cards + Matching Expression Image + Bottom Hire CTA */}
        {!isMainOffice && !menuOpen && (
          <div className="absolute inset-x-3 bottom-4 top-20 z-30 flex flex-col justify-end gap-2.5 pointer-events-none">
            {/* Expression Portrait + Worker Intro Badge */}
            {workerExpressionImage && (
              <div className="pointer-events-auto flex items-end gap-3 px-1">
                <div className="w-16 h-20 rounded-2xl overflow-hidden border-2 border-cyan-400/60 bg-slate-950 shadow-xl shrink-0">
                  <img
                    src={workerExpressionImage}
                    alt={worker.identity.nameHe}
                    className="w-full h-full object-cover object-top transition-all duration-300"
                  />
                </div>
                <div className="rounded-2xl bg-slate-950/80 border border-white/15 backdrop-blur-md px-3 py-2 text-right shadow-lg min-w-0 flex-1">
                  <div className="text-xs font-black text-white truncate">{worker.identity.nameHe}</div>
                  <div className="text-[11px] text-cyan-300 truncate">{worker.identity.roleTitleHe}</div>
                </div>
              </div>
            )}

            {/* Quick Action Cards */}
            <div className="pointer-events-auto space-y-1.5 max-h-[42dvh] overflow-y-auto pr-0.5">
              {worker.quickServerActions.slice(0, 4).map((act) => {
                const borderColor = act.borderHex || '#38bdf8';
                return (
                  <button
                    key={act.id}
                    type="button"
                    onMouseEnter={() => setHoveredActionId(act.id)}
                    onMouseLeave={() => setHoveredActionId(null)}
                    onClick={() => handleQuickActionClick(act)}
                    className="w-full text-right rounded-2xl px-3.5 py-2.5 bg-[#081523]/88 hover:bg-[#0d2236]/95 backdrop-blur-md transition flex items-center gap-3 shadow-lg cursor-pointer"
                    style={{ border: `1.5px solid ${borderColor}` }}
                  >
                    <span className="shrink-0" style={{ color: borderColor }}>
                      {renderActionIcon(act.iconKey)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs sm:text-sm font-extrabold text-white leading-snug truncate">
                        {act.labelHe}
                      </div>
                      {act.promptHint && (
                        <div className="text-[10px] text-slate-300/85 line-clamp-1">
                          {act.promptHint}
                        </div>
                      )}
                    </div>
                    <ArrowLeft className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>

            {/* Bottom Hire Worker Button */}
            {onOpenHireCeremony && !isHired && (
              <button
                type="button"
                onClick={() => {
                  pauseVideo();
                  stopAudio();
                  onOpenHireCeremony();
                }}
                className="pointer-events-auto w-full py-3 rounded-2xl bg-[#ffd400] hover:bg-amber-300 text-slate-950 font-black text-sm shadow-[0_10px_30px_rgba(255,212,0,0.35)] transition cursor-pointer flex items-center justify-center gap-2"
              >
                <span>להעסקת העובד לחץ</span>
                <span className="text-xs font-bold opacity-80">(₪{worker.commercial.monthlyPriceILS}/חודש)</span>
              </button>
            )}
          </div>
        )}

        {/* Floating Reply Toast */}
        {(replyText || isProcessing) && !menuOpen && (
          <div className="absolute bottom-36 inset-x-4 z-30 rounded-2xl bg-[#081624]/92 border border-cyan-400/40 backdrop-blur-xl px-4 py-3 shadow-2xl text-right">
            <button
              type="button"
              onClick={() => setReplyText(null)}
              className="absolute top-2.5 left-2.5 p-1 rounded-lg text-slate-400 hover:text-white"
              title="סגור"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            <p className="text-xs sm:text-sm text-slate-100 leading-relaxed pl-6 whitespace-pre-line">
              {isProcessing ? 'מעבד את בקשתך במשרד...' : replyText}
            </p>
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

      {/* STAGE 3 (FULLSCREEN HORIZONTAL CAROUSEL): Workers Intro Videos with Side Triangles & 1s Hover Sound */}
      {isMainOffice && mainOfficePhase === 'listing' && (
        <div className="fixed inset-0 z-40 bg-[#040710]/96 backdrop-blur-xl flex flex-col justify-between pt-16 pb-6">
          {/* Header */}
          <div className="px-6 sm:px-14 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="space-y-0.5">
              <h2 className="text-xl sm:text-2xl font-black text-white">{mainOfficeTitle} — הכירו את הצוות</h2>
              <p className="text-xs text-cyan-200/80">
                גלול לצדדים או לחץ על המשולשים · עמידה של שנייה על מסך מפעילה סאונד · לחיצה פותחת את המשרד
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                clearHoverSoundTimer();
                setUnmutedListingWorkerId(null);
                setMainOfficePhase('entry_loop');
              }}
              className="px-4 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-bold text-slate-200 transition cursor-pointer"
            >
              חזרה לכניסה למשרד
            </button>
          </div>

          {/* Horizontal Carousel + Triangular Side Buttons */}
          <div className="relative flex-1 flex items-center min-h-0 my-3">
            {/* Right Triangle Button (Previous in RTL) */}
            <button
              type="button"
              onClick={() => scrollListingBy('prev')}
              aria-label="הקודם"
              className="hidden sm:flex absolute right-4 z-50 w-12 h-12 rounded-full bg-black/75 hover:bg-sky-500/25 border border-sky-400/50 text-sky-300 items-center justify-center shadow-2xl backdrop-blur-md transition hover:scale-110 cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-6 h-6 fill-current">
                <polygon points="8,5 19,12 8,19" />
              </svg>
            </button>

            {/* Horizontal Snap Container */}
            <div
              ref={listingScrollRef}
              className="w-full h-full flex flex-nowrap items-center overflow-x-auto snap-x snap-mandatory gap-5 px-6 sm:px-20 no-scrollbar"
            >
              {allWorkers.map((w) => {
                const wIntroSeg =
                  w.segments.find((s) => s.segmentId === 'seg_intro' && s.videoUrl) ||
                  w.segments.find((s) => Boolean(s.videoUrl)) ||
                  null;
                const wIntroVideo = wIntroSeg?.videoUrl || '';
                const wPoster = w.media.avatarImageUrl || w.media.officeBackgroundUrl || '';
                const isCardUnmuted = unmutedListingWorkerId === w.workerId;
                return (
                  <button
                    key={w.workerId}
                    type="button"
                    onMouseEnter={() => handleListingCardEnter(w.workerId)}
                    onMouseLeave={() => handleListingCardLeave(w.workerId)}
                    onFocus={() => handleListingCardEnter(w.workerId)}
                    onBlur={() => handleListingCardLeave(w.workerId)}
                    onClick={() => {
                      clearHoverSoundTimer();
                      setUnmutedListingWorkerId(null);
                      pauseVideo();
                      stopAudio();
                      onSelectOfficeWorker?.(w.workerId);
                    }}
                    className={`group relative shrink-0 w-[78vw] sm:w-[320px] md:w-[360px] h-[72dvh] max-h-[620px] snap-center rounded-3xl overflow-hidden bg-slate-900 border-2 transition-all duration-300 text-right shadow-2xl cursor-pointer flex flex-col ${
                      isCardUnmuted
                        ? 'border-sky-400 scale-[1.02] shadow-[0_0_40px_rgba(56,189,248,0.35)]'
                        : 'border-white/15 hover:border-sky-400/70'
                    }`}
                  >
                    <div className="relative w-full flex-1 bg-black overflow-hidden">
                      {wIntroVideo ? (
                        <video
                          src={wIntroVideo}
                          poster={wPoster}
                          autoPlay
                          loop
                          muted={!isCardUnmuted}
                          playsInline
                          className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                        />
                      ) : (
                        wPoster && (
                          <img
                            src={wPoster}
                            alt={w.identity.nameHe}
                            className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                          />
                        )
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />

                      {/* Sound Active Pill */}
                      <div className="absolute top-3 left-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold backdrop-blur-md border transition ${
                            isCardUnmuted
                              ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                              : 'bg-black/60 border-white/15 text-slate-300'
                          }`}
                        >
                          {isCardUnmuted ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                          <span>{isCardUnmuted ? 'סאונד פעיל' : 'המתן שנייה לשמע'}</span>
                        </span>
                      </div>

                      <div className="absolute bottom-3 inset-x-4 space-y-1">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/40 text-[10px] font-bold text-sky-300">
                          <span>{w.identity.department || 'עובד דיגיטלי'}</span>
                        </div>
                        <h3 className="text-lg font-black text-white">{w.identity.nameHe}</h3>
                        <p className="text-xs text-slate-200/90 line-clamp-2">{w.identity.roleTitleHe}</p>
                      </div>
                    </div>
                    <div className="p-3 bg-slate-950/95 flex items-center justify-between text-xs font-bold text-sky-300 border-t border-white/10 shrink-0">
                      <span>כניסה למשרד של {w.identity.nameHe}</span>
                      <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Left Triangle Button (Next in RTL) */}
            <button
              type="button"
              onClick={() => scrollListingBy('next')}
              aria-label="הבא"
              className="hidden sm:flex absolute left-4 z-50 w-12 h-12 rounded-full bg-black/75 hover:bg-sky-500/25 border border-sky-400/50 text-sky-300 items-center justify-center shadow-2xl backdrop-blur-md transition hover:scale-110 cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-6 h-6 fill-current">
                <polygon points="16,5 5,12 16,19" />
              </svg>
            </button>
          </div>
        </div>
      )}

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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/70 hover:bg-slate-900 text-white text-xs font-bold border border-white/15 backdrop-blur-md transition"
            title="ניהול המשרד והצוות"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-amber-300" />
            <span>ניהול המשרד</span>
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
    </section>
  );
};
