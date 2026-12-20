import React, { useEffect, useState } from 'react';
import {
  DynamicCategoriesSectionConfig,
  DynamicCategoryCardItem,
  DynamicCategoriesLayoutPreset,
} from '../../types/sectionConfigs';
import { PAGE_CATEGORIES, PageCategory } from '../../types/pageBuilder.types';
import { useHostCapabilities } from '../../../../core/bridge/HostCapabilitiesContext';
import { BrandDnaContract } from '../../../../core/contracts';
import { useSystemConnection } from '../../../../core/connection/SystemConnectionContext';
import { resolveLiveBrandDna } from '../../services/brandSectionHydrator';
import {
  computeCategoryCounts,
  fetchKoswebDynamicFeed,
  shouldHideEmptySection,
} from '../../services/koswebDynamicFeedService';
import { resolveSectionTheme } from '../../styles';
import {
  Mic,
  Heart,
  Briefcase,
  MessageSquare,
  Sparkles,
  BookOpen,
  Calendar,
  Layers,
  GraduationCap,
  Users,
  Compass,
  Zap,
  Shield,
  Flower2,
  Cpu,
  ArrowLeft,
  Activity,
  LucideIcon,
} from 'lucide-react';
import { clsx } from 'clsx';

// Icon mapping lookup
const ICON_LOOKUP: Record<string, LucideIcon> = {
  Mic,
  Heart,
  Briefcase,
  MessageSquare,
  Sparkles,
  BookOpen,
  Calendar,
  Layers,
  GraduationCap,
  Users,
  Compass,
  Zap,
  Shield,
  Flower2,
  Cpu,
  Activity,
};

export const DynamicCategoriesSection: React.FC<{ config: DynamicCategoriesSectionConfig }> = ({
  config,
}) => {
  const { getCapability } = useHostCapabilities();
  const { db } = useSystemConnection();
  const rawBrandDna = getCapability<BrandDnaContract>('brand-dna')?.getBrandDna() || null;
  const brandDna = resolveLiveBrandDna(rawBrandDna);

  const fallbackCompanyName = brandDna?.identity?.companyName || '';
  const fallbackSlogan = brandDna?.identity?.slogan || '';

  const {
    anchorId = 'dynamicCategories',
    title = fallbackCompanyName ? `התכנים והשירותים של ${fallbackCompanyName}` : 'המתחמים והקטגוריות שלנו',
    subtitle = fallbackSlogan || 'גלו את מגוון השירותים, הפודקאסטים, ההכשרות והאירועים',
    badge,
    descriptionHtml,
    layout = 'standard',
    categories = [],
    iconMotionEffect = 'bounce-gentle',
    titleFontSize = '3xl',
    titleFontWeight = 'bold',
    titleColor,
    titleItalic = false,
    titleUnderline = false,
    titleAlignment = 'center',
    cardTitleFontSize = 'xl',
    cardTitleFontWeight = 'bold',
    cardTitleColor,
    cardSubtitleFontSize = 'sm',
    cardSubtitleColor,
    backgroundColor = 'transparent',
    cardBackgroundColor,
    accentColor,
    borderColor,
    bgMediaUrl,
    bgMediaType = 'image',
    bgMediaOverlayColor = '#000000',
    bgMediaOverlayOpacity = 40,
    sourceMode,
    selectedCategories,
    showItemCounts = true,
    hideEmptyCategories = true,
    visibilityRule = 'always',
    displayMode = 'arch-grid',
    maxColumns = 4,
  } = config;

  const isAutoSlugMode =
    sourceMode === 'auto_active_slugs' || (sourceMode !== 'manual' && categories.length === 0);

  const [autoCategories, setAutoCategories] = useState<Array<DynamicCategoryCardItem & { itemCount?: number }>>([]);
  const [autoLoaded, setAutoLoaded] = useState(false);
  const selectedCatsKey = (selectedCategories || []).join(',');

  useEffect(() => {
    if (!isAutoSlugMode) {
      setAutoLoaded(true);
      return;
    }
    let mounted = true;
    setAutoLoaded(false);
    fetchKoswebDynamicFeed({
      db,
      brandDna,
      includeKosTube: true,
      includeBrandServices: true,
      includeBrandProducts: true,
    })
      .then((all) => {
        if (!mounted) return;
        const counts = computeCategoryCounts(all, true);
        const iconByCategory: Partial<Record<PageCategory, string>> = {
          info_content: 'MessageSquare',
          event: 'Calendar',
          course: 'GraduationCap',
          youtube_post: 'Mic',
          community: 'Users',
          fundraising: 'Heart',
          service_product: 'Briefcase',
          checkout: 'Zap',
          general: 'BookOpen',
        };
        const vocabTitleKey: Partial<Record<PageCategory, string>> = {
          info_content: 'articles',
          event: 'events',
          course: 'courses',
          youtube_post: 'videos',
          community: 'community',
          fundraising: 'fundraising',
          service_product: 'services',
          checkout: 'checkout',
          general: 'posts',
        };
        const candidateKeys: PageCategory[] =
          selectedCategories && selectedCategories.length > 0
            ? selectedCategories
            : ['info_content', 'service_product', 'event', 'course', 'youtube_post', 'community', 'fundraising', 'checkout', 'general'];

        const compiled: Array<DynamicCategoryCardItem & { itemCount?: number }> = [];
        for (const key of candidateKeys) {
          if (key === 'home') continue;
          const count = counts[key] || 0;
          if (hideEmptyCategories && count === 0) continue;
          const spec = PAGE_CATEGORIES[key];
          const vKey = vocabTitleKey[key];
          const uiVocabAny = brandDna?.uiVocabulary as Record<string, any> | undefined;
          const customTitle = vKey ? uiVocabAny?.categoryTitles?.[vKey] : undefined;
          const customDesc = vKey ? uiVocabAny?.categoryDescriptions?.[vKey] : undefined;
          compiled.push({
            id: `auto_cat_${key}`,
            title: customTitle || spec.label,
            subtitle: customDesc || spec.description,
            iconName: iconByCategory[key] || 'BookOpen',
            linkUrl: `/${spec.slugPrefixLower}`,
            itemCount: count,
          });
        }
        setAutoCategories(compiled);
      })
      .catch(() => {
        if (mounted) setAutoCategories([]);
      })
      .finally(() => {
        if (mounted) setAutoLoaded(true);
      });
    return () => {
      mounted = false;
    };
  }, [isAutoSlugMode, selectedCatsKey, hideEmptyCategories, db]);

  const effectiveCategories: Array<DynamicCategoryCardItem & { itemCount?: number }> = isAutoSlugMode
    ? autoCategories
    : categories;

  if (autoLoaded && shouldHideEmptySection(visibilityRule, effectiveCategories.length)) {
    return null;
  }

  const { tokens, resolvedColors } = resolveSectionTheme(
    { layout, backgroundColor, titleColor, accentColor },
    brandDna
  );
  const activeAccentColor = resolvedColors.accentColor || accentColor || brandDna?.designTokens?.primaryColor || '#0ea5e9';
  const isDarkPreset = layout === 'masculine' || layout === 'sharp' || layout === 'analytical';

  const getSmartGridClass = () => {
    const count = effectiveCategories.length;
    if (displayMode === 'pill-strip') {
      return 'flex flex-wrap items-center justify-center gap-3 pt-2';
    }
    if (count === 1) return 'grid grid-cols-1 max-w-md mx-auto gap-5 pt-2';
    if (count === 2) return 'grid grid-cols-1 sm:grid-cols-2 max-w-3xl mx-auto gap-5 pt-2';
    if (count === 3) return 'grid grid-cols-1 sm:grid-cols-3 max-w-5xl mx-auto gap-5 pt-2';
    if (displayMode === 'compact-tiles') {
      return maxColumns === 6
        ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 pt-2'
        : maxColumns === 5
        ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 pt-2'
        : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 pt-2';
    }
    if (maxColumns === 3) return 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 pt-2';
    if (maxColumns === 5) return 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-2';
    if (maxColumns === 6) return 'grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-2';
    return 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-2';
  };

  // 6 Visual Styles Presets
  const getLayoutClasses = (preset: DynamicCategoriesLayoutPreset) => {
    switch (preset) {
      case 'feminine':
        return {
          cardShape: 'rounded-t-[70px] rounded-b-2xl border-pink-200/50 dark:border-pink-900/30 shadow-pink-500/10 hover:shadow-pink-500/25',
          cardBg: cardBackgroundColor || 'bg-gradient-to-b from-white via-pink-50/20 to-white dark:from-slate-900 dark:via-pink-950/10 dark:to-slate-900',
          iconWrapper: 'bg-pink-100/60 dark:bg-pink-950/40 text-pink-600 dark:text-pink-400 border border-pink-200 dark:border-pink-800/40',
          hoverBorder: 'hover:border-pink-400',
        };
      case 'masculine':
        return {
          cardShape: 'rounded-t-[60px] rounded-b-none border-2 border-slate-700 dark:border-slate-800 shadow-xl',
          cardBg: cardBackgroundColor || 'bg-slate-900 dark:bg-black',
          iconWrapper: 'bg-slate-800 text-cyan-400 border border-cyan-500/30',
          hoverBorder: 'hover:border-cyan-400',
        };
      case 'spiritual':
        return {
          cardShape: 'rounded-t-[80px] rounded-b-3xl border-purple-300/40 dark:border-purple-800/40 shadow-purple-500/10 backdrop-blur-md',
          cardBg: cardBackgroundColor || 'bg-purple-50/30 dark:bg-slate-900/70',
          iconWrapper: 'bg-purple-100/70 dark:bg-purple-900/40 text-purple-600 dark:text-purple-300 border border-purple-200 dark:border-purple-700/50',
          hoverBorder: 'hover:border-purple-400',
        };
      case 'sharp':
        return {
          cardShape: 'rounded-t-[40px] rounded-b-none border border-cyan-500/40 shadow-none',
          cardBg: cardBackgroundColor || 'bg-zinc-900 dark:bg-black',
          iconWrapper: 'bg-cyan-950/50 text-cyan-400 border border-cyan-500/50',
          hoverBorder: 'hover:border-cyan-300',
        };
      case 'analytical':
        return {
          cardShape: 'rounded-t-[50px] rounded-b-md border border-emerald-500/30 dark:border-emerald-600/30 shadow-emerald-500/5 font-mono-subtle',
          cardBg: cardBackgroundColor || 'bg-slate-900/90 dark:bg-[#091528]',
          iconWrapper: 'bg-emerald-950/40 text-emerald-400 border border-emerald-500/40',
          hoverBorder: 'hover:border-emerald-400',
        };
      case 'standard':
      default:
        // Arch shape exactly like screenshot: dome/arch top with subtle bottom rounding
        return {
          cardShape: 'rounded-t-[90px] rounded-b-xl border border-slate-200/80 dark:border-slate-800 shadow-lg hover:shadow-xl transition-all duration-300',
          cardBg: cardBackgroundColor || 'bg-white dark:bg-slate-900',
          iconWrapper: 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/40',
          hoverBorder: 'hover:border-emerald-500/50',
        };
    }
  };

  const styleTheme = getLayoutClasses(layout);

  // Icon motion CSS class
  const getMotionClass = (motion: string) => {
    switch (motion) {
      case 'bounce-gentle':
        return 'animate-bounce';
      case 'pulse-slow':
        return 'animate-pulse';
      case 'float-subtle':
        return 'motion-safe:animate-[pulse_3s_ease-in-out_infinite] hover:-translate-y-1.5 transition-transform duration-300';
      case 'wiggle':
        return 'hover:rotate-6 transition-transform duration-300';
      case 'scale-hover':
        return 'group-hover:scale-125 transition-transform duration-300';
      default:
        return 'group-hover:scale-110 transition-transform duration-300';
    }
  };

  const motionClass = getMotionClass(iconMotionEffect);

  // Typography font size mapping
  const titleSizeMap: Record<string, string> = {
    sm: 'text-lg',
    base: 'text-xl',
    lg: 'text-2xl',
    xl: 'text-3xl',
    '2xl': 'text-4xl',
    '3xl': 'text-4xl md:text-5xl',
    '4xl': 'text-5xl md:text-6xl',
  };

  const titleWeightMap: Record<string, string> = {
    normal: 'font-normal',
    medium: 'font-medium',
    semibold: 'font-semibold',
    bold: 'font-bold',
    extrabold: 'font-extrabold',
  };

  const titleAlignMap: Record<string, string> = {
    right: 'text-right',
    center: 'text-center',
    left: 'text-left',
  };

  const cardTitleSizeMap: Record<string, string> = {
    sm: 'text-base',
    base: 'text-lg',
    lg: 'text-xl',
    xl: 'text-2xl',
    '2xl': 'text-3xl',
  };

  return (
    <section
      id={anchorId}
      dir="rtl"
      className={clsx(
        'relative py-10 md:py-16 px-4 sm:px-6 lg:px-8 overflow-hidden font-sans transition-colors duration-300',
        tokens.sectionClass
      )}
      style={{ backgroundColor: resolvedColors.backgroundColor }}
    >
      {/* Background Cloud Media Support */}
      {bgMediaUrl && (
        <div className="absolute inset-0 pointer-events-none -z-10 overflow-hidden">
          {bgMediaType === 'video' ? (
            <video
              src={bgMediaUrl}
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <img
              src={bgMediaUrl}
              alt="Section background"
              className="w-full h-full object-cover"
            />
          )}
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: bgMediaOverlayColor,
              opacity: (bgMediaOverlayOpacity || 40) / 100,
            }}
          />
        </div>
      )}

      <div className="max-w-7xl mx-auto space-y-6">
        {/* Section Header */}
        <div className={clsx('space-y-3 max-w-3xl mx-auto', titleAlignMap[titleAlignment] || 'text-center')}>
          {badge && (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold tracking-wide border shadow-sm"
              style={{
                borderColor: `${activeAccentColor}40`,
                backgroundColor: `${activeAccentColor}15`,
                color: activeAccentColor,
              }}
            >
              {badge}
            </span>
          )}

          {title && (
            <h2
              className={clsx(
                'tracking-tight leading-tight',
                titleSizeMap[titleFontSize] || 'text-4xl md:text-5xl',
                titleWeightMap[titleFontWeight] || 'font-bold',
                titleItalic && 'italic',
                titleUnderline && 'underline',
                !titleColor && 'text-slate-900 dark:text-white'
              )}
              style={titleColor ? { color: titleColor } : undefined}
            >
              {title}
            </h2>
          )}

          {subtitle && (
            <p className="text-base md:text-lg text-slate-600 dark:text-slate-300 leading-relaxed font-normal">
              {subtitle}
            </p>
          )}

          {/* WYSIWYG Description rendering if present */}
          {descriptionHtml && (
            <div
              className="text-sm md:text-base text-slate-600 dark:text-slate-300 prose dark:prose-invert max-w-none pt-2"
              dangerouslySetInnerHTML={{ __html: descriptionHtml }}
            />
          )}
        </div>

        {/* Dynamic Category Cards Grid (Smart Centering + High Density) */}
        <div className={getSmartGridClass()}>
          {effectiveCategories.map((cat, idx) => {
            const IconComponent = cat.iconName && ICON_LOOKUP[cat.iconName] ? ICON_LOOKUP[cat.iconName] : BookOpen;

            if (displayMode === 'pill-strip') {
              return (
                <a
                  key={cat.id || idx}
                  href={cat.linkUrl || '#'}
                  className={clsx(
                    'group inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full border transition-all duration-200 hover:-translate-y-0.5 shadow-sm hover:shadow-md cursor-pointer',
                    styleTheme.cardBg,
                    styleTheme.hoverBorder
                  )}
                  style={borderColor ? { borderColor } : undefined}
                >
                  <span
                    className={clsx(
                      'w-8 h-8 rounded-full flex items-center justify-center shrink-0',
                      styleTheme.iconWrapper
                    )}
                  >
                    {cat.iconUrl ? (
                      <img src={cat.iconUrl} alt={cat.title} className="w-4 h-4 object-contain" />
                    ) : (
                      <IconComponent className="w-4 h-4" />
                    )}
                  </span>
                  <span
                    className={clsx(
                      'text-sm font-bold',
                      !cardTitleColor && (isDarkPreset ? 'text-white' : 'text-slate-900 dark:text-white')
                    )}
                    style={cardTitleColor ? { color: cardTitleColor } : undefined}
                  >
                    {cat.title}
                  </span>
                  {showItemCounts && typeof cat.itemCount === 'number' && (
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                      style={{
                        backgroundColor: `${activeAccentColor}18`,
                        color: activeAccentColor,
                      }}
                    >
                      {cat.itemCount}
                    </span>
                  )}
                </a>
              );
            }

            const isCompact = displayMode === 'compact-tiles';
            const isBentoLead = displayMode === 'bento-hub' && idx === 0 && effectiveCategories.length >= 4;

            return (
              <a
                key={cat.id || idx}
                href={cat.linkUrl || '#'}
                className={clsx(
                  'group relative flex flex-col items-center text-center transition-all duration-300 cursor-pointer hover:-translate-y-1',
                  isCompact ? 'p-4 md:p-5 rounded-2xl border' : 'p-5 md:p-6',
                  isBentoLead && 'sm:col-span-2',
                  !isCompact && styleTheme.cardShape,
                  styleTheme.cardBg,
                  styleTheme.hoverBorder
                )}
                style={borderColor ? { borderColor } : undefined}
              >
                {/* Moving Animated Icon */}
                <div
                  className={clsx(
                    'rounded-full flex items-center justify-center shadow-sm transition-transform duration-300',
                    isCompact ? 'w-11 h-11 mb-3' : 'w-14 h-14 mb-4',
                    styleTheme.iconWrapper,
                    motionClass
                  )}
                  style={{
                    boxShadow: `0 4px 14px ${activeAccentColor}20`,
                  }}
                >
                  {cat.iconUrl ? (
                    <img
                      src={cat.iconUrl}
                      alt={cat.title}
                      className={isCompact ? 'w-5 h-5 object-contain' : 'w-7 h-7 object-contain'}
                    />
                  ) : (
                    <IconComponent className={isCompact ? 'w-5 h-5 stroke-[1.75]' : 'w-7 h-7 stroke-[1.75]'} />
                  )}
                </div>

                {/* Card Title */}
                <h3
                  className={clsx(
                    'leading-tight mb-1.5 tracking-tight group-hover:text-primary transition-colors',
                    isCompact ? 'text-sm md:text-base' : cardTitleSizeMap[cardTitleFontSize] || 'text-xl',
                    cardTitleFontWeight === 'bold' ? 'font-bold' : 'font-semibold',
                    !cardTitleColor && (isDarkPreset ? 'text-white' : 'text-slate-900 dark:text-white')
                  )}
                  style={cardTitleColor ? { color: cardTitleColor } : undefined}
                >
                  {cat.title}
                </h3>

                {/* Card Subtitle */}
                {cat.subtitle && !isCompact && (
                  <p
                    className={clsx(
                      'leading-relaxed font-normal line-clamp-2',
                      cardSubtitleFontSize === 'xs' ? 'text-xs' : 'text-sm',
                      !cardSubtitleColor && (isDarkPreset ? 'text-slate-300' : 'text-slate-600 dark:text-slate-400')
                    )}
                    style={cardSubtitleColor ? { color: cardSubtitleColor } : undefined}
                  >
                    {cat.subtitle}
                  </p>
                )}

                {/* Subtle Hover Action Arrow + Live Slug Item Count */}
                {showItemCounts && typeof cat.itemCount === 'number' && (
                  <span
                    className="mt-2.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border"
                    style={{
                      borderColor: `${activeAccentColor}35`,
                      backgroundColor: `${activeAccentColor}12`,
                      color: activeAccentColor,
                    }}
                  >
                    {cat.itemCount} פריטים פעילים
                  </span>
                )}
                {!isCompact && (
                  <div
                    className="mt-2.5 opacity-0 group-hover:opacity-100 transition-opacity duration-300 text-xs font-semibold flex items-center gap-1"
                    style={{ color: activeAccentColor }}
                  >
                    <span>גלה עוד</span>
                    <ArrowLeft className="w-3.5 h-3.5 transform group-hover:-translate-x-1 transition-transform" />
                  </div>
                )}
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
};
