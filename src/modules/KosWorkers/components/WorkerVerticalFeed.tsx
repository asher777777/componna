import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Building2, ChevronDown, ChevronUp, Play } from 'lucide-react';
import type { WorkerBundleDTO } from '../types/kosWorkers.types';

export interface WorkerVerticalFeedProps {
  mainOfficeTitle: string;
  mainOfficeEntryLoopUrl?: string;
  mainOfficeVideoUrl?: string;
  mainOfficeBackgroundUrl?: string;
  listingWorkers: WorkerBundleDTO[];
  isMuted: boolean;
  onToggleMute: (nextMuted: boolean) => void;
  doorOpeningWorkerId: string | null;
  onTriggerDoorOpen: (workerId: string) => void;
  timeAmbience: {
    glow: string;
    borderClass: string;
  };
  /** Optional index to scroll to programmatically (e.g. when user picks a worker from menu) */
  requestedWorkerId?: string | null;
  onRequestedWorkerHandled?: () => void;
  /** Disable keyboard shortcuts when a modal or menu is open */
  suspendKeyboard?: boolean;
  /** Report active slide change to parent if needed */
  onActiveSlideChange?: (slideIndex: number, workerId: string | null) => void;
}

type FeedSlide =
  | {
      kind: 'main_office';
      id: string;
      labelHe: string;
      ambientBg: string;
    }
  | {
      kind: 'worker';
      id: string;
      worker: WorkerBundleDTO;
      videoUrl: string;
      posterUrl: string;
      ambientBg: string;
      labelHe: string;
    };

export const WorkerVerticalFeed: React.FC<WorkerVerticalFeedProps> = ({
  mainOfficeTitle,
  mainOfficeEntryLoopUrl = '',
  mainOfficeVideoUrl = '',
  mainOfficeBackgroundUrl = '',
  listingWorkers,
  isMuted,
  onToggleMute,
  doorOpeningWorkerId,
  onTriggerDoorOpen,
  timeAmbience,
  requestedWorkerId,
  onRequestedWorkerHandled,
  suspendKeyboard = false,
  onActiveSlideChange,
}) => {
  const hasMainOfficeSlide = Boolean(mainOfficeEntryLoopUrl || mainOfficeVideoUrl);

  const slides = useMemo<FeedSlide[]>(() => {
    const list: FeedSlide[] = [];
    if (hasMainOfficeSlide) {
      list.push({
        kind: 'main_office',
        id: 'main_office_intro',
        labelHe: mainOfficeTitle,
        ambientBg: mainOfficeBackgroundUrl || '',
      });
    }
    for (const w of listingWorkers) {
      const introSeg =
        w.segments.find((s) => s.segmentId === 'seg_intro' && s.videoUrl) ||
        w.segments.find((s) => Boolean(s.videoUrl)) ||
        null;
      const posterUrl = w.media.avatarImageUrl || w.media.officeBackgroundUrl || '';
      list.push({
        kind: 'worker',
        id: w.workerId,
        worker: w,
        videoUrl: introSeg?.videoUrl || '',
        posterUrl,
        ambientBg: w.media.officeBackgroundUrl || posterUrl,
        labelHe: `${w.identity.nameHe} — ${w.identity.department || 'מומחה דיגיטלי'}`,
      });
    }
    return list;
  }, [hasMainOfficeSlide, mainOfficeTitle, mainOfficeBackgroundUrl, listingWorkers]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [mainOfficeSubPhase, setMainOfficeSubPhase] = useState<'entry_loop' | 'welcome'>(() =>
    mainOfficeEntryLoopUrl ? 'entry_loop' : 'welcome'
  );
  const [pausedSlideId, setPausedSlideId] = useState<string | null>(null);
  const [hasScrolledOnce, setHasScrolledOnce] = useState(false);
  const [statusAnnouncement, setStatusAnnouncement] = useState('');

  const trackRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const prevBtnRef = useRef<HTMLButtonElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastSettledIndexRef = useRef<number>(0);
  const userInitiatedRef = useRef<boolean>(false);

  const clampedActiveIndex = Math.min(activeIndex, Math.max(0, slides.length - 1));
  const activeSlide = slides[clampedActiveIndex] || null;

  useEffect(() => {
    const slide = slides[clampedActiveIndex];
    onActiveSlideChange?.(
      clampedActiveIndex,
      slide?.kind === 'worker' ? slide.worker.workerId : null
    );
  }, [clampedActiveIndex, slides, onActiveSlideChange]);

  const scrollToSlide = useCallback(
    (targetIndex: number) => {
      const track = trackRef.current;
      if (!track || slides.length === 0) return;
      const bounded = Math.max(0, Math.min(slides.length - 1, targetIndex));
      const targetEl = slideRefs.current[bounded];
      if (!targetEl) return;

      userInitiatedRef.current = true;
      setActiveIndex(bounded);
      setPausedSlideId(null);
      if (bounded > 0) setHasScrolledOnce(true);

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      track.scrollTo({
        top: targetEl.offsetTop,
        behavior: prefersReduced ? 'auto' : 'smooth',
      });
    },
    [slides.length]
  );

  // Programmatic jump to a specific worker if requested externally
  useEffect(() => {
    if (!requestedWorkerId) return;
    const idx = slides.findIndex((s) => s.kind === 'worker' && s.worker.workerId === requestedWorkerId);
    if (idx >= 0) {
      scrollToSlide(idx);
    }
    onRequestedWorkerHandled?.();
  }, [requestedWorkerId, slides, scrollToSlide, onRequestedWorkerHandled]);

  // Synchronize active slide via native scrollsnapchange (when supported) + IntersectionObserver fallback
  useEffect(() => {
    const track = trackRef.current;
    if (!track || slides.length === 0) return;

    const computeNearestIndex = () => {
      const trackHeight = track.clientHeight || window.innerHeight || 1;
      const idx = Math.round(track.scrollTop / trackHeight);
      return Math.max(0, Math.min(slides.length - 1, idx));
    };

    const announceSettled = (idx: number) => {
      if (idx === lastSettledIndexRef.current) return;
      lastSettledIndexRef.current = idx;
      if (!userInitiatedRef.current) return;
      const s = slides[idx];
      if (s) {
        setStatusAnnouncement(`עמוד ${idx + 1} מתוך ${slides.length}: ${s.labelHe}`);
      }
    };

    const supportsSnapChange = 'onscrollsnapchange' in HTMLElement.prototype;
    const supportsScrollEnd = 'onscrollend' in HTMLElement.prototype;

    const handleSnapChange = (ev: Event) => {
      const snapTarget = (ev as unknown as { snapTargetBlock?: HTMLElement | null }).snapTargetBlock;
      if (snapTarget) {
        const idxAttr = Number(snapTarget.dataset.slideIndex);
        if (!Number.isNaN(idxAttr)) {
          userInitiatedRef.current = true;
          setActiveIndex(idxAttr);
          setPausedSlideId(null);
          if (idxAttr > 0) setHasScrolledOnce(true);
          announceSettled(idxAttr);
          return;
        }
      }
      const fallbackIdx = computeNearestIndex();
      userInitiatedRef.current = true;
      setActiveIndex(fallbackIdx);
      setPausedSlideId(null);
      if (fallbackIdx > 0) setHasScrolledOnce(true);
      announceSettled(fallbackIdx);
    };

    let scrollEndTimer: number | null = null;
    const handleScrollEnd = () => {
      const idx = computeNearestIndex();
      setActiveIndex(idx);
      if (idx > 0) setHasScrolledOnce(true);
      announceSettled(idx);
    };

    const handleScroll = () => {
      userInitiatedRef.current = true;
      if (track.scrollTop > 24) {
        setHasScrolledOnce(true);
      }
      if (!supportsScrollEnd) {
        if (scrollEndTimer) window.clearTimeout(scrollEndTimer);
        scrollEndTimer = window.setTimeout(handleScrollEnd, 140);
      }
    };

    let observer: IntersectionObserver | null = null;
    if (!supportsSnapChange && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          let bestIdx: number | null = null;
          let bestRatio = 0;
          for (const entry of entries) {
            if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
              const idx = Number((entry.target as HTMLElement).dataset.slideIndex);
              if (!Number.isNaN(idx)) {
                bestRatio = entry.intersectionRatio;
                bestIdx = idx;
              }
            }
          }
          if (bestIdx !== null && bestRatio >= 0.55) {
            setActiveIndex(bestIdx);
            setPausedSlideId(null);
            if (bestIdx > 0) setHasScrolledOnce(true);
          }
        },
        {
          root: track,
          threshold: [0.55, 0.85],
        }
      );
      slideRefs.current.forEach((el) => {
        if (el) observer?.observe(el);
      });
    }

    if (supportsSnapChange) {
      track.addEventListener('scrollsnapchange', handleSnapChange);
    }
    if (supportsScrollEnd) {
      track.addEventListener('scrollend', handleScrollEnd);
    }
    track.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      if (supportsSnapChange) {
        track.removeEventListener('scrollsnapchange', handleSnapChange);
      }
      if (supportsScrollEnd) {
        track.removeEventListener('scrollend', handleScrollEnd);
      }
      track.removeEventListener('scroll', handleScroll);
      if (scrollEndTimer) window.clearTimeout(scrollEndTimer);
      observer?.disconnect();
    };
  }, [slides]);

  // Play ONLY the active slide's video; pause all off-screen videos cleanly (TikTok / Shorts behavior)
  useEffect(() => {
    slides.forEach((slide, idx) => {
      const video = videoRefs.current[slide.id];
      if (!video) return;
      const isCurrent = idx === clampedActiveIndex;
      const shouldPlay = isCurrent && !doorOpeningWorkerId && pausedSlideId !== slide.id;

      video.muted = isMuted;
      if (shouldPlay) {
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {});
        }
      } else {
        if (!video.paused) {
          video.pause();
        }
        if (!isCurrent && video.currentTime > 0) {
          try {
            video.currentTime = 0;
          } catch {}
        }
      }
    });
  }, [clampedActiveIndex, slides, isMuted, doorOpeningWorkerId, pausedSlideId, mainOfficeSubPhase]);

  // Keyboard navigation (ArrowUp / ArrowDown / PageUp / PageDown) without hijacking interactive fields
  useEffect(() => {
    if (suspendKeyboard || doorOpeningWorkerId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        if (clampedActiveIndex < slides.length - 1) {
          e.preventDefault();
          scrollToSlide(clampedActiveIndex + 1);
        }
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        if (clampedActiveIndex > 0) {
          e.preventDefault();
          scrollToSlide(clampedActiveIndex - 1);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clampedActiveIndex, slides.length, scrollToSlide, suspendKeyboard, doorOpeningWorkerId]);

  // Redirect focus if prev/next button becomes disabled while focused (WCAG / Modern Web Guidance)
  const isAtStart = clampedActiveIndex <= 0;
  const isAtEnd = clampedActiveIndex >= slides.length - 1;

  useEffect(() => {
    if (isAtStart && document.activeElement === prevBtnRef.current) {
      nextBtnRef.current?.focus();
    } else if (isAtEnd && document.activeElement === nextBtnRef.current) {
      prevBtnRef.current?.focus();
    }
  }, [isAtStart, isAtEnd]);

  const handleVideoTap = (slideId: string, isMainEntryLoop: boolean) => {
    if (isMainEntryLoop) {
      onToggleMute(false);
      setMainOfficeSubPhase('welcome');
      setPausedSlideId(null);
      return;
    }
    if (isMuted) {
      onToggleMute(false);
      const vid = videoRefs.current[slideId];
      if (vid) vid.muted = false;
      setPausedSlideId(null);
      return;
    }
    setPausedSlideId((prev) => (prev === slideId ? null : slideId));
  };

  if (slides.length === 0) {
    return (
      <div
        className="relative w-full h-[100dvh] flex flex-col items-center justify-center text-center px-6 bg-black"
        style={{
          background: 'linear-gradient(180deg, #0E4D64 0%, #082E4C 55%, #051636 100%)',
        }}
      >
        <div className="relative z-10 rounded-3xl bg-[#071726]/[0.88] border border-cyan-400/30 p-6 space-y-3 shadow-2xl max-w-[320px]">
          <Building2 className="w-10 h-10 text-amber-400 mx-auto" />
          <h1 className="text-xl font-black text-white">{mainOfficeTitle}</h1>
          <p className="text-xs text-cyan-100/85 leading-relaxed">
            ברוך הבא אל {mainOfficeTitle}. פתח את התפריט למעלה כדי לבחור משרד של עובד חכם או להתחבר לחשבונך.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative w-full h-[100dvh] bg-black overflow-hidden select-none"
      role="region"
      aria-roledescription="carousel"
      aria-label={`פיד גלילה — ${mainOfficeTitle}`}
    >
      {/* AMBIENT SPATIAL BACKDROP (Synced to active snapped slide) */}
      <div aria-hidden="true" className="hidden md:block fixed inset-0 overflow-hidden pointer-events-none z-0">
        {activeSlide?.ambientBg ? (
          <img
            key={activeSlide.ambientBg}
            src={activeSlide.ambientBg}
            alt=""
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover scale-110 blur-2xl opacity-45 transition-opacity duration-500"
          />
        ) : (
          <div
            className="w-full h-full"
            style={{ background: 'linear-gradient(180deg, #0b2442 0%, #0d4b6e 50%, #0b2b38 100%)' }}
          />
        )}
        <div className="absolute inset-0" style={{ background: timeAmbience.glow }} />
      </div>

      {/* YOUTUBE SHORTS-STYLE DESKTOP UP / DOWN CONTROLS */}
      {slides.length > 1 && !doorOpeningWorkerId && (
        <div className="hidden md:flex fixed left-5 xl:left-8 top-1/2 -translate-y-1/2 z-40 flex-col gap-3 pointer-events-none">
          <button
            ref={prevBtnRef}
            type="button"
            disabled={isAtStart}
            onClick={() => scrollToSlide(clampedActiveIndex - 1)}
            aria-label="הקודם"
            title="הקודם (חץ למעלה)"
            className="pointer-events-auto w-12 h-12 rounded-full bg-black/55 hover:bg-white/15 disabled:opacity-25 disabled:pointer-events-none border border-white/20 text-white flex items-center justify-center shadow-2xl backdrop-blur-xl transition hover:scale-105 active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <ChevronUp className="w-6 h-6" />
          </button>
          <button
            ref={nextBtnRef}
            type="button"
            disabled={isAtEnd}
            onClick={() => scrollToSlide(clampedActiveIndex + 1)}
            aria-label="הבא"
            title="הבא (חץ למטה)"
            className="pointer-events-auto w-12 h-12 rounded-full bg-black/55 hover:bg-white/15 disabled:opacity-25 disabled:pointer-events-none border border-white/20 text-white flex items-center justify-center shadow-2xl backdrop-blur-xl transition hover:scale-105 active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <ChevronDown className="w-6 h-6" />
          </button>
        </div>
      )}

      {/* VERTICAL POSITION RAIL (Accessible 24px+ touch targets, non-color active indicator) */}
      {slides.length > 1 && !doorOpeningWorkerId && (
        <nav
          aria-label="בחירת משרד בפיד"
          className="fixed right-1.5 sm:right-4 top-1/2 -translate-y-1/2 z-40 flex flex-col items-center gap-0.5"
        >
          {slides.map((s, idx) => {
            const isCurrent = idx === clampedActiveIndex;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => scrollToSlide(idx)}
                aria-label={`עבור אל ${s.labelHe}`}
                aria-current={isCurrent ? 'true' : undefined}
                title={s.labelHe}
                className="w-6 h-6 flex items-center justify-center cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                <span
                  aria-hidden="true"
                  className={`block rounded-full transition-all duration-300 ${
                    isCurrent
                      ? 'w-1.5 h-5 bg-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.75)] ring-1 ring-white/40'
                      : 'w-1.5 h-1.5 bg-white/40 hover:bg-white/75'
                  }`}
                />
              </button>
            );
          })}
        </nav>
      )}

      {/* VERTICAL SNAP-SCROLL FEED TRACK (TikTok / YouTube Shorts) */}
      <div
        ref={trackRef}
        tabIndex={0}
        role="group"
        aria-label="עמודי המשרד"
        className="kos-vertical-feed-track no-scrollbar relative z-10 w-full h-[100dvh] focus:outline-none"
      >
        {slides.map((slide, idx) => {
          const isCurrent = idx === clampedActiveIndex;
          const isPaused = pausedSlideId === slide.id;

          if (slide.kind === 'main_office') {
            const isEntryLoop = mainOfficeSubPhase === 'entry_loop' && Boolean(mainOfficeEntryLoopUrl);
            const activeMainVideoUrl = isEntryLoop
              ? mainOfficeEntryLoopUrl
              : mainOfficeVideoUrl || mainOfficeEntryLoopUrl;

            return (
              <div
                key={slide.id}
                ref={(el) => {
                  slideRefs.current[idx] = el;
                }}
                data-slide-index={idx}
                role="group"
                aria-roledescription="slide"
                aria-label={`${idx + 1} מתוך ${slides.length}: ${slide.labelHe}`}
                className="kos-vertical-feed-slide relative w-full h-[100dvh] shrink-0 flex items-center justify-center"
              >
                <div
                  className={`relative z-10 w-full h-full md:w-auto md:h-[100dvh] md:aspect-[9/16] md:border-x ${timeAmbience.borderClass} bg-black flex items-center justify-center overflow-hidden`}
                >
                  {activeMainVideoUrl && (
                    <video
                      key={`main-${mainOfficeSubPhase}-${activeMainVideoUrl}`}
                      ref={(el) => {
                        videoRefs.current[slide.id] = el;
                      }}
                      src={activeMainVideoUrl}
                      preload={isCurrent ? 'auto' : 'metadata'}
                      autoPlay={isCurrent}
                      loop={isEntryLoop}
                      playsInline
                      muted={isMuted}
                      onEnded={() => {
                        if (!isEntryLoop && slides.length > 1) {
                          scrollToSlide(1);
                        }
                      }}
                      onClick={() => handleVideoTap(slide.id, isEntryLoop)}
                      className="w-full h-full object-cover object-center bg-black cursor-pointer"
                    />
                  )}

                  {/* Top/Bottom Subtle Vignettes */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/60 to-transparent"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/80 via-black/35 to-transparent"
                  />

                  {/* Subtle Centered Play Overlay when paused */}
                  {isPaused && !isEntryLoop && (
                    <button
                      type="button"
                      onClick={() => setPausedSlideId(null)}
                      aria-label="המשך ניגון"
                      className="absolute z-30 w-16 h-16 rounded-full bg-black/55 border border-white/25 backdrop-blur-md text-white flex items-center justify-center shadow-2xl cursor-pointer"
                    >
                      <Play className="w-7 h-7 fill-current mr-0.5" />
                    </button>
                  )}

                  {/* STAGE 1: Blinking Blue Bell (preserved exactly) + Scroll-down cue */}
                  {isEntryLoop ? (
                    <div className="absolute inset-x-0 bottom-8 z-30 flex flex-col items-center gap-4 pointer-events-none">
                      <button
                        type="button"
                        onClick={() => {
                          onToggleMute(false);
                          setMainOfficeSubPhase('welcome');
                          setPausedSlideId(null);
                        }}
                        aria-label="היכנס למשרד"
                        className="pointer-events-auto relative flex items-center justify-center w-20 h-20 rounded-full bg-black border-2 border-sky-400/80 shadow-[0_0_35px_rgba(56,189,248,0.65)] hover:scale-110 transition-transform cursor-pointer"
                      >
                        <span className="absolute inset-0 rounded-full bg-sky-400/25 animate-ping" />
                        <Bell className="relative z-10 w-9 h-9 text-sky-400 animate-pulse" />
                      </button>

                      {slides.length > 1 && !hasScrolledOnce && (
                        <button
                          type="button"
                          onClick={() => scrollToSlide(1)}
                          className="pointer-events-auto inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-black/65 hover:bg-black/85 border border-white/15 text-white/85 text-xs font-semibold backdrop-blur-md transition cursor-pointer"
                        >
                          <span>גלול למטה למשרדים</span>
                          <ChevronDown className="w-4 h-4 text-sky-300 motion-safe:animate-bounce" />
                        </button>
                      )}
                    </div>
                  ) : (
                    slides.length > 1 && (
                      <div className="absolute bottom-6 inset-x-4 z-30 flex items-center justify-center">
                        <button
                          type="button"
                          onClick={() => scrollToSlide(1)}
                          className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-black/80 hover:bg-black text-sky-300 border border-sky-400/40 text-xs font-bold shadow-xl backdrop-blur-md transition cursor-pointer"
                        >
                          <span>גלול למטה להצגת העובדים</span>
                          <ChevronDown className="w-4 h-4 motion-safe:animate-bounce" />
                        </button>
                      </div>
                    )
                  )}
                </div>
              </div>
            );
          }

          // WORKER SLIDE (Exact existing 9:16 frameless stage + glass nameplate + brass door-handle CTA)
          const w = slide.worker;
          const isOpening = doorOpeningWorkerId === w.workerId;

          return (
            <div
              key={slide.id}
              ref={(el) => {
                slideRefs.current[idx] = el;
              }}
              data-slide-index={idx}
              role="group"
              aria-roledescription="slide"
              aria-label={`${idx + 1} מתוך ${slides.length}: ${slide.labelHe}`}
              className="kos-vertical-feed-slide relative w-full h-[100dvh] shrink-0 flex items-center justify-center kos-door-perspective"
            >
              {/* Warm Lit Office Threshold Revealed Behind the Swinging Door */}
              {isOpening && (
                <div
                  aria-hidden="true"
                  className="absolute z-10 w-full h-full md:w-auto md:h-[100dvh] md:aspect-[9/16] overflow-hidden kos-door-threshold-opening pointer-events-none"
                >
                  {slide.posterUrl && (
                    <img
                      src={slide.posterUrl}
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
                className={`relative z-20 w-full h-full md:w-auto md:h-[100dvh] md:aspect-[9/16] md:border-x ${timeAmbience.borderClass} bg-black flex items-center justify-center overflow-hidden kos-door-leaf ${
                  isOpening
                    ? 'kos-door-leaf-opening shadow-[0_0_80px_rgba(251,191,36,0.35)] border-l-2 border-amber-300/60'
                    : ''
                }`}
              >
                {slide.videoUrl ? (
                  <video
                    key={`${w.workerId}-${slide.videoUrl}`}
                    ref={(el) => {
                      videoRefs.current[slide.id] = el;
                    }}
                    src={slide.videoUrl}
                    poster={slide.posterUrl}
                    preload={Math.abs(idx - clampedActiveIndex) <= 1 ? 'auto' : 'metadata'}
                    autoPlay={isCurrent}
                    loop
                    muted={isMuted}
                    playsInline
                    onClick={() => handleVideoTap(slide.id, false)}
                    className="w-full h-full object-cover object-center cursor-pointer"
                  />
                ) : (
                  slide.posterUrl && (
                    <img
                      src={slide.posterUrl}
                      alt={w.identity.nameHe}
                      onClick={() => onTriggerDoorOpen(w.workerId)}
                      className="w-full h-full object-cover object-top cursor-pointer"
                    />
                  )
                )}

                {/* Subtle Centered Play Overlay when paused */}
                {isPaused && slide.videoUrl && (
                  <button
                    type="button"
                    onClick={() => setPausedSlideId(null)}
                    aria-label="המשך ניגון"
                    className="absolute z-30 w-16 h-16 rounded-full bg-black/55 border border-white/25 backdrop-blur-md text-white flex items-center justify-center shadow-2xl cursor-pointer"
                  >
                    <Play className="w-7 h-7 fill-current mr-0.5" />
                  </button>
                )}

                {/* Top Vignette for Capsule Readability */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/60 to-transparent"
                />

                {/* Subtle Bottom Atmospheric Gradient for Luxury Readability */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/90 via-black/40 to-transparent"
                />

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

                  <div className="flex items-center justify-between w-full gap-3 pt-1">
                    {/* Tactile Brass & Obsidian Door-Handle Entry Button */}
                    <button
                      type="button"
                      onClick={() => onTriggerDoorOpen(w.workerId)}
                      aria-label={`כניסה למשרד של ${w.identity.nameHe}`}
                      className="group relative inline-flex items-center gap-3.5 pl-5 pr-3.5 py-2.5 rounded-2xl bg-gradient-to-l from-slate-900/95 via-slate-950/95 to-stone-900/95 hover:from-stone-900 hover:to-slate-900 text-amber-100 border border-amber-300/45 hover:border-amber-200/80 shadow-[0_14px_34px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                    >
                      {/* Door Escutcheon Plate + Animated Lever Handle */}
                      <span
                        aria-hidden="true"
                        className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-amber-200/20 to-amber-500/10 border border-amber-300/40 shadow-inner"
                      >
                        <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-amber-200 to-amber-500 shadow-[0_0_8px_rgba(251,191,36,0.5)]" />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 origin-right w-5 h-1.5 rounded-full bg-gradient-to-l from-amber-200 via-amber-300 to-amber-500 shadow-md transition-transform duration-200 group-hover:-rotate-12 group-active:rotate-6" />
                      </span>

                      <span className="flex flex-col items-start leading-tight">
                        <span className="text-xs sm:text-sm font-extrabold tracking-wide text-white">
                          כניסה למשרד
                        </span>
                      </span>
                    </button>

                    {/* Subtle Next-Slide Swipe Cue on first worker slide until user scrolls */}
                    {idx === 0 && slides.length > 1 && !hasScrolledOnce && (
                      <button
                        type="button"
                        onClick={() => scrollToSlide(1)}
                        aria-label="גלול למשרד הבא"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 text-white/80 text-[11px] font-semibold backdrop-blur-md transition cursor-pointer"
                      >
                        <span>הבא</span>
                        <ChevronDown className="w-3.5 h-3.5 text-amber-300 motion-safe:animate-bounce" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Visually hidden polite live region announcing settled slide changes */}
      <p className="sr-only" role="status" aria-live="polite">
        {statusAnnouncement}
      </p>
    </div>
  );
};
