import React, { useEffect, useState } from 'react';
import { Play, X, Sparkles, ArrowLeft } from 'lucide-react';
import { clsx } from 'clsx';
import { VideoBannerSectionConfig } from '../../types/sectionConfigs';
import { resolveSectionTheme } from '../../styles/resolveSectionTheme';
import { useBrandDna } from '../../../KosBranding/hooks/useBrandDna';
import { GlobalPageSettings } from '../../types/pageBuilder.types';

function extractYouTubeId(input?: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(
    /(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?/\s]{11})/i
  );
  return match ? match[1] : null;
}

function getEmbedUrl(urlOrId?: string, autoplay = true): string {
  if (!urlOrId) return '';
  const ytId = extractYouTubeId(urlOrId);
  if (ytId) {
    return `https://www.youtube.com/embed/${ytId}?rel=0${autoplay ? '&autoplay=1' : ''}`;
  }
  if (urlOrId.includes('vimeo.com/')) {
    const id = urlOrId.split('vimeo.com/')[1]?.split('?')[0];
    return `https://player.vimeo.com/video/${id}${autoplay ? '?autoplay=1' : ''}`;
  }
  return urlOrId;
}

export interface VideoBannerSectionProps {
  config: VideoBannerSectionConfig;
  globalSettings?: GlobalPageSettings;
}

export const VideoBannerSection: React.FC<VideoBannerSectionProps> = ({
  config,
  globalSettings,
}) => {
  const brandContext = useBrandDna();
  const brandDna = brandContext?.brandDna;

  const {
    anchorId,
    stylePreset,
    layout,
    badge,
    title,
    subtitle,
    videoUrl,
    images = [],
    aspectRatio = '21:9',
    autoPlaySeconds = 5,
    overlayOpacity = 35,
    showTitleOverlay = true,
    buttonShape = 'auto',
    ctaButtonText,
    ctaButtonUrl,
    backgroundColor,
    titleColor,
    subtitleColor,
    accentColor,
    primaryButtonColor,
    useBrandColors = true,
  } = config;

  const effectivePreset = stylePreset || layout || 'standard';
  const resolved = resolveSectionTheme(
    {
      layout: effectivePreset,
      useBrandColors,
      backgroundColor,
      titleColor,
      descriptionColor: subtitleColor,
      accentColor,
      primaryButtonColor,
      buttonShape,
    },
    brandDna
  );

  const themeKey = resolved.styleKey;
  const tokens = resolved.tokens;
  const colors = resolved.resolvedColors;

  const validImages = (Array.isArray(images) ? images : []).filter((img) => Boolean(img?.url?.trim()));
  const [bannerIndex, setBannerIndex] = useState(0);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    if (validImages.length <= 1) return;
    const ms = Math.max(2, autoPlaySeconds || 5) * 1000;
    const timer = setInterval(() => {
      setBannerIndex((prev) => (prev + 1) % validImages.length);
    }, ms);
    return () => clearInterval(timer);
  }, [validImages.length, autoPlaySeconds]);

  const currentBanner =
    validImages.length > 0
      ? validImages[bannerIndex % validImages.length]
      : {
          url: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1600&q=80',
          title: title || 'באנר וידאו',
        };

  const aspectClass =
    aspectRatio === '16:9'
      ? 'aspect-video min-h-[260px] max-h-[640px]'
      : aspectRatio === '4:3'
        ? 'aspect-[4/3] min-h-[260px] max-h-[680px]'
        : 'aspect-[21/9] min-h-[220px] max-h-[540px]';

  const frameStyleClasses = (() => {
    switch (themeKey) {
      case 'feminine':
        return 'rounded-[2.5rem] border-2 border-rose-300/70 dark:border-rose-500/40 shadow-[0_24px_60px_-15px_rgba(244,63,94,0.35)]';
      case 'masculine':
        return 'rounded-xl border-2 border-amber-500/75 shadow-[0_24px_60px_-15px_rgba(245,158,11,0.3)]';
      case 'spiritual':
        return 'rounded-[2rem] border border-emerald-400/50 shadow-[0_24px_60px_-15px_rgba(16,185,129,0.3)]';
      case 'sharp':
        return 'rounded-none border-2 border-cyan-400 shadow-[0_0_30px_rgba(6,182,212,0.35)]';
      case 'analytical':
        return 'rounded-lg border border-emerald-500/50 shadow-xl';
      default:
        return 'rounded-3xl border border-indigo-400/40 shadow-2xl shadow-indigo-500/15';
    }
  })();

  const playShapeClass =
    resolved.effectiveButtonShape === 'sharp'
      ? 'rounded-none'
      : resolved.effectiveButtonShape === 'rounded' || resolved.effectiveButtonShape === 'chiseled'
        ? 'rounded-2xl'
        : 'rounded-full';

  const alpha = Math.min(90, Math.max(0, overlayOpacity)) / 100;
  const playAccent = colors.primaryButtonColor || colors.accentColor || tokens.defaults.accentColor;

  return (
    <>
      <section
        id={anchorId || 'videoBanner'}
        dir="rtl"
        style={{
          backgroundColor: colors.backgroundColor,
          fontFamily: globalSettings?.fontFamily || undefined,
        }}
        className={clsx(
          'w-full select-none transition-all duration-300',
          !colors.backgroundColor && tokens.sectionClass,
          themeKey === 'sharp' ? 'py-4 px-0' : 'py-8 sm:py-12 px-3 sm:px-6'
        )}
      >
        <div className="max-w-7xl mx-auto space-y-5">
          {/* Optional Header Above Banner when title/badge exist and not overlaid */}
          {!showTitleOverlay && (badge || title || subtitle) && (
            <div className="text-center max-w-3xl mx-auto space-y-2">
              {badge && (
                <span className={tokens.badge.className}>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{badge}</span>
                </span>
              )}
              {title && (
                <h2
                  className={clsx('text-2xl sm:text-4xl', tokens.typography.titleClass, tokens.typography.defaultTitleWeight)}
                  style={colors.titleColor ? { color: colors.titleColor } : undefined}
                >
                  {title}
                </h2>
              )}
              {subtitle && (
                <p
                  className={clsx('text-sm sm:text-base', tokens.typography.descClass)}
                  style={colors.descriptionColor ? { color: colors.descriptionColor } : undefined}
                >
                  {subtitle}
                </p>
              )}
            </div>
          )}

          {/* Main Banner Container */}
          <div
            className={clsx(
              'relative w-full overflow-hidden bg-slate-900 transition-all duration-300 group',
              aspectClass,
              frameStyleClasses
            )}
          >
            <img
              src={currentBanner.url}
              alt={currentBanner.title || title || 'באנר וידאו'}
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.02]"
            />

            {/* Dynamic Theme Overlay */}
            <div
              className="absolute inset-0 transition-opacity duration-300"
              style={{
                background: `linear-gradient(to top, rgba(2,6,23,${Math.min(0.92, alpha + 0.35)}) 0%, rgba(2,6,23,${alpha}) 55%, rgba(2,6,23,${Math.max(0.05, alpha - 0.15)}) 100%)`,
              }}
            />

            {/* Play Button Center */}
            <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center gap-4">
              {videoUrl && (
                <button
                  type="button"
                  onClick={() => setIsModalOpen(true)}
                  aria-label="הפעל סרטון"
                  style={{
                    borderColor: playAccent,
                    boxShadow: `0 0 35px ${playAccent}55`,
                  }}
                  className={clsx(
                    'w-16 h-16 sm:w-20 sm:h-20 md:w-24 md:h-24 bg-black/60 backdrop-blur-md border-2 text-white hover:scale-110 hover:bg-black/80 transition-all flex items-center justify-center shadow-2xl cursor-pointer',
                    playShapeClass
                  )}
                >
                  <Play className="w-7 h-7 sm:w-9 sm:h-9 md:w-10 md:h-10 fill-current ml-1" style={{ color: playAccent }} />
                </button>
              )}

              {/* Optional Overlaid Title & CTA */}
              {showTitleOverlay && (badge || title || subtitle || ctaButtonText) && (
                <div className="max-w-2xl space-y-2 pointer-events-auto">
                  {badge && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/50 backdrop-blur-md border border-white/20 text-white text-[11px] font-bold">
                      {badge}
                    </span>
                  )}
                  {title && (
                    <h2
                      className="text-xl sm:text-3xl md:text-4xl font-black text-white drop-shadow-lg leading-tight"
                      style={titleColor ? { color: titleColor } : undefined}
                    >
                      {title}
                    </h2>
                  )}
                  {subtitle && (
                    <p
                      className="text-xs sm:text-base text-slate-200 drop-shadow max-w-xl mx-auto"
                      style={subtitleColor ? { color: subtitleColor } : undefined}
                    >
                      {subtitle}
                    </p>
                  )}
                  {ctaButtonText && (
                    <div className="pt-2">
                      <a
                        href={ctaButtonUrl || '#contact'}
                        style={{ backgroundColor: playAccent }}
                        className={clsx(
                          'inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xl hover:opacity-95 transition-all',
                          playShapeClass
                        )}
                      >
                        <span>{ctaButtonText}</span>
                        <ArrowLeft className="w-4 h-4" />
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Carousel Dots */}
            {validImages.length > 1 && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-10">
                {validImages.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setBannerIndex(i)}
                    aria-label={`תמונה ${i + 1}`}
                    style={
                      i === bannerIndex % validImages.length
                        ? { backgroundColor: playAccent }
                        : undefined
                    }
                    className={clsx(
                      'h-2 rounded-full transition-all cursor-pointer',
                      i === bannerIndex % validImages.length ? 'w-6' : 'w-2 bg-white/60 hover:bg-white'
                    )}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Cinema Video Modal */}
      {isModalOpen && videoUrl && (
        <div
          className="fixed inset-0 z-[140] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsModalOpen(false)}
          dir="rtl"
        >
          <div
            className="relative w-full max-w-4xl bg-black rounded-2xl overflow-hidden shadow-2xl border border-white/15"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="absolute top-3 left-3 z-10 w-9 h-9 rounded-full bg-black/75 text-white hover:bg-black flex items-center justify-center cursor-pointer"
              aria-label="סגור נגן"
            >
              <X className="w-5 h-5" />
            </button>
            {videoUrl.includes('.mp4') ? (
              <video src={videoUrl} controls autoPlay className="w-full max-h-[80vh] bg-black" />
            ) : (
              <iframe
                src={getEmbedUrl(videoUrl, true)}
                title={title || 'Video'}
                loading="lazy"
                className="w-full aspect-video"
                allow="autoplay; fullscreen"
                allowFullScreen
              />
            )}
          </div>
        </div>
      )}
    </>
  );
};
