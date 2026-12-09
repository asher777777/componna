import React, { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Calendar, Clock, Coins, MapPin, User, ChevronDown, ChevronUp, X, Sparkles } from 'lucide-react';
import { EditorialLandingSectionConfig } from '../../types/sectionConfigs';
import { resolveEditorialLandingTheme } from '../../utils/stylePresetTheme';
import { CapabilitySlot } from '../../../../core/bridge/CapabilitySlot';
import { eventBus } from '../../../../core/bridge/EventBus';
import { DynamicBrandIcon } from '../../../../core/ui/BrandIconPicker';
import { fetchPublicBrandIcons, PublicBrandIconItem } from '../../../../core/ui/publicBrandIconsService';
import { useSystemConnection } from '../../../../core/connection/SystemConnectionContext';
import { TenantStylePreset } from '../../../../core/contracts';

export interface EditorialLandingSectionProps {
  config: EditorialLandingSectionConfig;
  onLeadSubmit?: (formData: any) => void;
}

export const EditorialLandingSection: React.FC<EditorialLandingSectionProps> = ({
  config,
  onLeadSubmit,
}) => {
  const { db } = useSystemConnection();
  const mode = config.mode || 'landing';
  const archetype =
    config.archetype ||
    (mode === 'article'
      ? 'editorial_article'
      : mode === 'field_update'
      ? 'field_journal'
      : 'conversion_split');

  const theme = resolveEditorialLandingTheme({
    stylePreset: config.stylePreset,
    semanticStyle: config.semanticStyle,
    widthMode: (config as any).widthMode,
  });

  const hasHeroImage = Boolean(config.heroImageUrl);
  const hasBackdrop = Boolean(config.backdropImageUrl);
  const highlights = Array.isArray(config.highlights) ? config.highlights : [];
  const mediaGallery = Array.isArray(config.mediaGallery) ? config.mediaGallery : [];
  const showForm = config.showEmbeddedForm !== false && Boolean(config.formId || mode === 'landing');

  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [showStickyCta, setShowStickyCta] = useState(false);
  const [isBodyExpanded, setIsBodyExpanded] = useState(false);
  const [publicIcons, setPublicIcons] = useState<PublicBrandIconItem[]>([]);
  const heroCtaRef = useRef<HTMLDivElement | null>(null);

  // Load style icons from `tenants/_public/brand_icons`
  useEffect(() => {
    let active = true;
    const preset = (config.stylePreset || 'standard') as TenantStylePreset;
    fetchPublicBrandIcons(db, preset)
      .then((list) => {
        if (active && list.length > 0) {
          setPublicIcons(list);
          return;
        }
        return fetchPublicBrandIcons(db);
      })
      .then((fallbackList) => {
        if (active && Array.isArray(fallbackList) && fallbackList.length > 0) {
          setPublicIcons(fallbackList);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [db, config.stylePreset]);

  // Show sticky bottom CTA once user scrolls past the Hero CTA
  useEffect(() => {
    if (!showForm || !heroCtaRef.current || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        setShowStickyCta(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0.1 }
    );
    obs.observe(heroCtaRef.current);
    return () => obs.disconnect();
  }, [showForm]);

  const resolveIconNode = (iconName?: string, idx = 0) => {
    const cleanName = String(iconName || '').trim().toLowerCase();
    const matched =
      publicIcons.find(
        (p) =>
          p.name.toLowerCase() === cleanName ||
          p.labelHe.toLowerCase() === cleanName ||
          p.id.toLowerCase() === cleanName
      ) || publicIcons[idx % Math.max(1, publicIcons.length)];

    if (matched?.svgUrl) {
      return (
        <img
          src={matched.svgUrl}
          alt={matched.labelHe || matched.name}
          className="w-8 h-8 object-contain"
          loading="lazy"
        />
      );
    }

    return (
      <span style={{ color: theme.primaryColor }}>
        <DynamicBrandIcon name={iconName || 'Sparkles'} className="w-8 h-8" />
      </span>
    );
  };

  const metaChips = [
    config.publishDate && { icon: Calendar, text: config.publishDate },
    config.timeLabel && { icon: Clock, text: config.timeLabel },
    config.locationLabel && { icon: MapPin, text: config.locationLabel },
    config.priceLabel && { icon: Coins, text: config.priceLabel },
    config.authorName && { icon: User, text: config.authorName },
  ].filter(Boolean) as Array<{ icon: React.ComponentType<any>; text: string }>;

  const isSplitHero =
    hasHeroImage && (archetype === 'conversion_split' || archetype === 'field_journal');

  const bodyText = String(config.bodyText || '').trim();
  const isLongBody = bodyText.length > 220 || bodyText.split('\n').length > 3;
  const previewBody = isLongBody ? `${bodyText.slice(0, 210).trim()}...` : bodyText;

  return (
    <section
      id={config.anchorId || `section-${config.id}`}
      dir="rtl"
      className={clsx(
        'relative w-full max-w-full overflow-x-hidden pt-3 md:pt-6 pb-20 transition-colors',
        theme.presetTokens.sectionWrapperClass,
        config.mobileHidden && 'hidden md:block'
      )}
      style={{
        backgroundColor: config.backgroundColor || theme.surfaceColor,
        color: theme.surfaceTextColor,
        fontFamily: "'Heebo', sans-serif",
      }}
    >
      {/* Optional cleaned flyer / atmosphere backdrop with automatic contrast veil */}
      {hasBackdrop && (
        <>
          <div
            className="absolute inset-0 bg-cover bg-center pointer-events-none"
            style={{
              backgroundImage: `url(${config.backdropImageUrl})`,
              opacity: typeof config.backdropOpacity === 'number' ? config.backdropOpacity : 0.16,
            }}
          />
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background: `linear-gradient(180deg, ${theme.surfaceColor}d9 0%, ${theme.surfaceColor}b8 50%, ${theme.surfaceColor}eb 100%)`,
            }}
          />
        </>
      )}

      <div className={clsx('relative z-10 space-y-8 md:space-y-10', theme.containerWidthClass)}>
        {/* HERO BLOCK */}
        <div
          className={clsx(
            'grid gap-6 md:gap-10 items-center',
            isSplitHero ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'
          )}
        >
          <div
            className={clsx(
              'space-y-4',
              isSplitHero
                ? 'lg:col-span-7 text-right'
                : archetype === 'editorial_article'
                ? 'max-w-3xl mx-auto text-right'
                : 'max-w-3xl mx-auto text-center'
            )}
          >
            {config.badge && (
              <span
                className={clsx(
                  'inline-flex items-center gap-1.5 px-3.5 py-1 text-xs font-extrabold',
                  theme.presetTokens.badgeClass
                )}
              >
                {config.badge}
              </span>
            )}

            <h1
              className="text-3xl sm:text-5xl font-black leading-[1.12] tracking-tight break-words"
              style={{ color: theme.surfaceTextColor }}
            >
              {config.headline}
            </h1>

            {config.subtitle && (
              <p
                className="text-lg sm:text-xl font-medium leading-relaxed"
                style={{ color: theme.mutedTextColor }}
              >
                {config.subtitle}
              </p>
            )}

            {metaChips.length > 0 && (
              <div
                className={clsx(
                  'flex flex-wrap gap-2.5 pt-1',
                  !isSplitHero && archetype !== 'editorial_article' && 'justify-center'
                )}
              >
                {metaChips.map((chip, idx) => {
                  const Icon = chip.icon;
                  return (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-bold"
                      style={theme.cardSurfaceStyle}
                    >
                      <Icon className="w-4 h-4 shrink-0" style={{ color: theme.accentColor }} />
                      <span>{chip.text}</span>
                    </span>
                  );
                })}
              </div>
            )}

            {showForm && (
              <div ref={heroCtaRef} className="pt-2">
                <button
                  type="button"
                  onClick={() => setIsFormModalOpen(true)}
                  className={clsx(
                    'inline-flex items-center gap-2 px-7 py-3.5 text-sm sm:text-base font-black transition-all duration-300 hover:-translate-y-0.5 shadow-xl cursor-pointer',
                    theme.presetTokens.buttonClass
                  )}
                  style={{
                    backgroundColor: theme.primaryColor,
                    color: theme.primaryButtonTextColor,
                  }}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{config.ctaText || 'לשמירת מקום והרשמה'}</span>
                </button>
              </div>
            )}
          </div>

          {hasHeroImage && (
            <div className={isSplitHero ? 'lg:col-span-5' : 'max-w-4xl mx-auto w-full'}>
              <div
                className={clsx('overflow-hidden shadow-2xl border', theme.presetTokens.cardClass)}
                style={{ borderColor: theme.frameBorderColor }}
              >
                <img
                  src={config.heroImageUrl}
                  alt={config.heroImageAlt || config.headline}
                  loading="eager"
                  decoding="async"
                  className="w-full h-auto max-h-[480px] object-contain mx-auto block"
                />
              </div>
            </div>
          )}
        </div>

        {/* MARKETING / EDITORIAL BODY WITH MODERN EXPANDABLE READ-MORE & STICKY CLOSE */}
        {bodyText && (
          <div
            className={clsx(
              'relative p-6 sm:p-8 border transition-all duration-300',
              theme.presetTokens.cardClass,
              archetype === 'editorial_article' && 'max-w-3xl mx-auto'
            )}
            style={theme.cardSurfaceStyle}
          >
            {!isLongBody ? (
              <div className="text-base sm:text-lg leading-relaxed whitespace-pre-line">{bodyText}</div>
            ) : (
              <div className="space-y-4">
                {!isBodyExpanded && (
                  <div className="text-base sm:text-lg leading-relaxed whitespace-pre-line">
                    {previewBody}
                  </div>
                )}

                <div
                  className={clsx(
                    'grid transition-all duration-500 ease-out',
                    isBodyExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  )}
                >
                  <div className="overflow-hidden">
                    <div className="text-base sm:text-lg leading-relaxed whitespace-pre-line pb-2">
                      {bodyText}
                    </div>
                  </div>
                </div>

                <div
                  className={clsx(
                    'flex justify-center',
                    isBodyExpanded && 'sticky bottom-20 z-20 pt-2'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setIsBodyExpanded((prev) => !prev)}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs sm:text-sm font-black border shadow-lg backdrop-blur-md transition-all hover:scale-[1.02] cursor-pointer"
                    style={{
                      backgroundColor: theme.primaryColor,
                      color: theme.primaryButtonTextColor,
                      borderColor: theme.frameBorderColor,
                    }}
                  >
                    {isBodyExpanded ? (
                      <>
                        <ChevronUp className="w-4 h-4" />
                        <span>סגור תוכן</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-4 h-4" />
                        <span>קרא עוד</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* BENTO HIGHLIGHTS — 4 PER ROW DESKTOP, 1 PER ROW MOBILE, LARGE CENTERED ICON */}
        {highlights.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
            {highlights.map((item, idx) => (
              <div
                key={item.id || idx}
                className={clsx(
                  'p-6 border flex flex-col items-center text-center gap-3',
                  theme.presetTokens.cardClass
                )}
                style={theme.cardSurfaceStyle}
              >
                <div
                  className="w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 border shadow-sm"
                  style={{
                    backgroundColor: `${theme.primaryColor}14`,
                    borderColor: `${theme.primaryColor}33`,
                  }}
                >
                  {resolveIconNode(item.iconName, idx)}
                </div>
                <h3 className="text-base sm:text-lg font-black">{item.title}</h3>
                {item.description && (
                  <p className="text-sm opacity-85 leading-relaxed">{item.description}</p>
                )}
              </div>
            ))}
          </div>
        )}

        {/* FIELD UPDATE / ARTICLE MEDIA GALLERY */}
        {mediaGallery.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {mediaGallery.map((media) => (
              <figure
                key={media.id}
                className={clsx('overflow-hidden border', theme.presetTokens.cardClass)}
                style={theme.cardSurfaceStyle}
              >
                {media.type === 'video' ? (
                  <video
                    src={media.url}
                    controls
                    preload="metadata"
                    className="w-full h-56 object-cover bg-black"
                  />
                ) : (
                  <img
                    src={media.url}
                    alt={media.alt || media.caption || config.headline}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-56 object-cover block"
                  />
                )}
                {media.caption && (
                  <figcaption className="px-4 py-2.5 text-xs font-bold opacity-85">
                    {media.caption}
                  </figcaption>
                )}
              </figure>
            ))}
          </div>
        )}
      </div>

      {/* STICKY BOTTOM CTA BAR (Appears with smooth expand effect when user scrolls past Hero CTA) */}
      {showForm && (
        <div
          className={clsx(
            'fixed bottom-4 inset-x-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-40 transition-all duration-300 pointer-events-none',
            showStickyCta ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-6 scale-90'
          )}
        >
          <button
            type="button"
            onClick={() => setIsFormModalOpen(true)}
            className={clsx(
              'pointer-events-auto w-full sm:w-auto sm:min-w-[340px] flex items-center justify-center gap-2.5 px-7 py-3.5 text-sm sm:text-base font-black shadow-2xl border transition-all duration-300 hover:scale-[1.02] cursor-pointer',
              theme.presetTokens.buttonClass
            )}
            style={{
              backgroundColor: theme.primaryColor,
              color: theme.primaryButtonTextColor,
              borderColor: theme.frameBorderColor,
            }}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>{config.ctaText || 'לשמירת מקום והרשמה'}</span>
          </button>
        </div>
      )}

      {/* REGISTRATION MODAL WITH UNIFIED PAGE COLORS & STRICT CONTRAST */}
      {showForm && isFormModalOpen && (
        <div
          className="fixed inset-0 z-[140] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto animate-in fade-in duration-200"
          dir="rtl"
          onClick={() => setIsFormModalOpen(false)}
        >
          <div
            className={clsx(
              'relative w-full max-w-2xl border shadow-2xl overflow-hidden my-auto',
              theme.presetTokens.featuredCardClass
            )}
            style={{
              backgroundColor: theme.cardBgColor,
              color: theme.cardTextColor,
              borderColor: theme.frameBorderColor,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between gap-3"
              style={{ borderColor: `${theme.frameBorderColor}55` }}
            >
              <div>
                <h2 className="text-lg font-black" style={{ color: theme.cardTextColor }}>
                  {config.formTitle || config.headline}
                </h2>
                {config.formSubtitle && (
                  <p className="text-xs opacity-80" style={{ color: theme.cardTextColor }}>
                    {config.formSubtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsFormModalOpen(false)}
                className="p-2 rounded-xl hover:bg-black/10 transition-colors cursor-pointer"
                style={{ color: theme.cardTextColor }}
                aria-label="סגור"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6">
              <CapabilitySlot
                name="form-renderer"
                props={{
                  formId: config.formId || undefined,
                  submitButtonText: config.submitButtonText || config.ctaText || 'שליחה והרשמה',
                  submitButtonBgColor: theme.primaryColor,
                  submitButtonTextColor: theme.primaryButtonTextColor,
                  themeOverride: {
                    primaryColor: theme.primaryColor,
                    accentColor: theme.accentColor,
                    cardBackground: theme.cardBgColor,
                    backgroundColor: theme.cardBgColor,
                    textColor: theme.cardTextColor,
                    displayMode: 'standard_card',
                  },
                  onComplete: (answers: Record<string, any>, submissionId: string) => {
                    eventBus.publish('smart_form:submitted', {
                      formId: config.formId || `form_${config.id}`,
                      formTitle: config.formTitle || config.headline,
                      submissionId,
                      data: answers,
                      submittedAt: new Date().toISOString(),
                    });
                    onLeadSubmit?.(answers);
                  },
                }}
                fallback={
                  <div className="p-5 text-center text-sm" style={{ color: theme.cardTextColor }}>
                    בחר טופס KFS בעורך האזור כדי להציג כאן טופס הרשמה מסונכרן.
                  </div>
                }
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
