import React from 'react';
import { clsx } from 'clsx';
import { Calendar, Clock, Coins, MapPin, User, ArrowDown } from 'lucide-react';
import { EditorialLandingSectionConfig } from '../../types/sectionConfigs';
import { resolveEditorialLandingTheme } from '../../utils/stylePresetTheme';
import { CapabilitySlot } from '../../../../core/bridge/CapabilitySlot';
import { eventBus } from '../../../../core/bridge/EventBus';
import { DynamicBrandIcon } from '../../../../core/ui/BrandIconPicker';

export interface EditorialLandingSectionProps {
  config: EditorialLandingSectionConfig;
  onLeadSubmit?: (formData: any) => void;
}

export const EditorialLandingSection: React.FC<EditorialLandingSectionProps> = ({
  config,
  onLeadSubmit,
}) => {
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

  const resolveIconNode = (iconName?: string) => (
    <span style={{ color: theme.primaryColor }}>
      <DynamicBrandIcon name={iconName || 'Sparkles'} className="w-5 h-5" />
    </span>
  );

  const scrollToForm = () => {
    const el = document.getElementById(`editorial-kfs-form-${config.id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const metaChips = [
    config.publishDate && { icon: Calendar, text: config.publishDate },
    config.timeLabel && { icon: Clock, text: config.timeLabel },
    config.locationLabel && { icon: MapPin, text: config.locationLabel },
    config.priceLabel && { icon: Coins, text: config.priceLabel },
    config.authorName && { icon: User, text: config.authorName },
  ].filter(Boolean) as Array<{ icon: React.ComponentType<any>; text: string }>;

  const isSplitHero =
    hasHeroImage &&
    (archetype === 'conversion_split' || archetype === 'field_journal');

  return (
    <section
      id={config.anchorId || `section-${config.id}`}
      dir="rtl"
      className={clsx(
        'relative w-full max-w-full overflow-x-hidden py-8 md:py-14 transition-colors',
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
              opacity: typeof config.backdropOpacity === 'number' ? config.backdropOpacity : 0.18,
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
        {/* HERO BLOCK (Adaptive: split when image + split archetype, centered/editorial otherwise) */}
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

            {mode === 'landing' && config.ctaText && showForm && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={scrollToForm}
                  className={clsx(
                    'inline-flex items-center gap-2 px-6 py-3.5 text-sm sm:text-base font-black transition-transform hover:-translate-y-0.5 cursor-pointer',
                    theme.presetTokens.buttonClass
                  )}
                  style={{
                    backgroundColor: theme.primaryColor,
                    color: theme.primaryButtonTextColor,
                  }}
                >
                  <span>{config.ctaText}</span>
                  <ArrowDown className="w-4 h-4" />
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
                  className="w-full h-auto max-h-[480px] object-cover block"
                />
              </div>
            </div>
          )}
        </div>

        {/* MARKETING / EDITORIAL BODY */}
        {config.bodyText && (
          <div
            className={clsx(
              'p-6 sm:p-8 border',
              theme.presetTokens.cardClass,
              archetype === 'editorial_article' && 'max-w-3xl mx-auto'
            )}
            style={theme.cardSurfaceStyle}
          >
            <div className="text-base sm:text-lg leading-relaxed whitespace-pre-line">
              {config.bodyText}
            </div>
          </div>
        )}

        {/* BENTO HIGHLIGHTS WITH TENANT BRAND ICONS */}
        {highlights.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {highlights.map((item) => (
              <div
                key={item.id}
                className={clsx('p-5 border flex flex-col gap-2.5', theme.presetTokens.cardClass)}
                style={theme.cardSurfaceStyle}
              >
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border"
                  style={{
                    backgroundColor: `${theme.primaryColor}14`,
                    borderColor: `${theme.primaryColor}33`,
                  }}
                >
                  {resolveIconNode(item.iconName)}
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

        {/* UNIFIED KFS FORM SLOT (Inherits Exact Page & Section Palette) */}
        {showForm && (
          <div
            id={`editorial-kfs-form-${config.id}`}
            className={clsx('p-5 sm:p-8 border max-w-3xl mx-auto', theme.presetTokens.featuredCardClass)}
            style={theme.cardSurfaceStyle}
          >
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
                  backgroundColor: theme.surfaceColor,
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
                <div className="p-5 text-center text-sm opacity-80">
                  בחר טופס KFS בעורך האזור כדי להציג כאן טופס הרשמה מסונכרן.
                </div>
              }
            />
          </div>
        )}
      </div>
    </section>
  );
};
