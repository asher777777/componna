import React, { useState, useEffect, useMemo } from 'react';
import {
  ArticlesListingSectionConfig,
  ArticleCardItem,
  ArticlesListingLayoutPreset,
} from '../../types/sectionConfigs';
import { useHostCapabilities } from '../../../../core/bridge/HostCapabilitiesContext';
import { BrandDnaContract } from '../../../../core/contracts';
import { useSystemConnection } from '../../../../core/connection/SystemConnectionContext';
import { resolveLiveBrandDna } from '../../services/brandSectionHydrator';
import {
  fetchKoswebDynamicFeed,
  filterAndSortFeedItems,
  shouldHideEmptySection,
} from '../../services/koswebDynamicFeedService';
import {
  resolveSectionTheme,
  getTitleScaleClass,
  getTitleWeightClass,
  getButtonShapeClass,
} from '../../styles';
import { ArrowLeft, BookOpen, Clock, Search, X, Calendar, User } from 'lucide-react';
import { clsx } from 'clsx';

type EnrichedArticleItem = ArticleCardItem & {
  publishedAtFormatted?: string;
  readingTimeMinutes?: number;
  createdAtMs?: number;
  viewsCount?: number;
};

export const ArticlesListingSection: React.FC<{ config: ArticlesListingSectionConfig }> = ({
  config,
}) => {
  const { getCapability } = useHostCapabilities();
  const { db } = useSystemConnection();
  const rawBrandDna = getCapability<BrandDnaContract>('brand-dna')?.getBrandDna() || null;
  const brandDna = resolveLiveBrandDna(rawBrandDna);

  const fallbackCompanyName = brandDna?.identity?.companyName || '';
  const fallbackSlogan = brandDna?.identity?.slogan || '';
  const uiVocab = brandDna?.uiVocabulary;

  const {
    anchorId = 'articlesListing',
    title = fallbackCompanyName ? `מרכז הידע והתוכן של ${fallbackCompanyName}` : 'מרכז הידע והתוכן',
    subtitle = fallbackSlogan || 'מאמרים, שיעורים ומדריכים מעמיקים',
    badge = fallbackCompanyName ? `• ${fallbackCompanyName} •` : undefined,
    descriptionHtml,
    layout = 'standard',
    topCtaText = uiVocab?.primaryCta || 'למרכז התוכן',
    topCtaUrl = '#content',
    showTopCta = true,
    source = 'all',
    items = [],
    showSearchBar = true,
    searchPlaceholder = 'חיפוש במאגר הידע והמאמרים...',
    showCategoryFilter = true,
    selectedTagFilter = 'all',
    sortBy = 'date-desc',
    cardCtaText = 'למאמר המלא',
    cardCtaBgColor = '#ea580c', // Coral orange matching screenshot
    titleFontSize = '3xl',
    titleFontWeight = 'bold',
    titleColor,
    titleItalic = false,
    titleUnderline = false,
    titleAlignment = 'right',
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
    selectedCategories,
    visibilityRule = 'always',
    pinManualItems = true,
    layoutMode = 'grid',
    showMeta = true,
  } = config;

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string>(selectedTagFilter || 'all');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [dynamicArticles, setDynamicArticles] = useState<EnrichedArticleItem[]>(items && items.length > 0 ? items : []);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [feedLoaded, setFeedLoaded] = useState<boolean>(false);
  const [visibleLimit, setVisibleLimit] = useState<number>(config.maxItems || 12);

  useEffect(() => {
    setVisibleLimit(config.maxItems || 12);
  }, [config.maxItems]);

  const selectedCatsKey = (selectedCategories || []).join(',');

  // Fetch Dynamic Articles from Cached KOSWEB Feed
  useEffect(() => {
    let isMounted = true;
    async function loadDynamicContent() {
      if (source === 'manual' && items && items.length > 0) {
        if (isMounted) {
          setDynamicArticles(items);
          setFeedLoaded(true);
        }
        return;
      }

      setIsLoading(true);
      setFeedLoaded(false);
      try {
        const all = await fetchKoswebDynamicFeed({
          db,
          brandDna,
          includeBrandServices: source === 'all' || source === 'brand_services',
          includeBrandProducts: source === 'brand_services',
        });

        const sourceFiltered = all.filter((entry) => {
          if (source === 'tenant_pages') return entry.sourceType === 'page';
          if (source === 'brand_services') return entry.sourceType === 'brand_service' || entry.sourceType === 'brand_product';
          return true;
        });

        const effectiveCats =
          selectedCategories && selectedCategories.length > 0
            ? selectedCategories
            : source === 'tenant_pages'
            ? (['info_content', 'general', 'course'] as const)
            : undefined;

        const sorted = filterAndSortFeedItems(sourceFiltered, {
          selectedCategories: effectiveCats ? [...effectiveCats] : undefined,
          sortBy: (sortBy as any) || 'date-desc',
          onlyPublished: true,
        });

        const compiledArticles: EnrichedArticleItem[] = sorted.map((f) => ({
          id: f.id,
          title: f.title,
          subtitle: f.author || f.subtitle,
          tag: f.tag,
          imageUrl: f.imageUrl,
          linkUrl: f.linkUrl,
          ctaText: cardCtaText || 'למאמר המלא',
          publishedAtFormatted: f.publishedAtFormatted,
          readingTimeMinutes: f.readingTimeMinutes,
          createdAtMs: f.createdAtMs,
          viewsCount: f.viewsCount,
        }));

        const userManualItems = (items || []).filter(
          (m) => !(m.id?.startsWith('art_') && m.linkUrl?.startsWith('#article-'))
        );

        const merged =
          pinManualItems && userManualItems.length > 0
            ? [
                ...userManualItems,
                ...compiledArticles.filter(
                  (c) => !userManualItems.some((m) => m.linkUrl && c.linkUrl && m.linkUrl.toLowerCase() === c.linkUrl.toLowerCase())
                ),
              ]
            : compiledArticles.length > 0
            ? compiledArticles
            : visibilityRule === 'when-has-items'
            ? []
            : userManualItems;

        if (isMounted) setDynamicArticles(merged);
      } catch (err) {
        console.warn('Failed to load dynamic articles, using fallback items:', err);
        if (isMounted && items && items.length > 0) setDynamicArticles(items);
      } finally {
        if (isMounted) {
          setIsLoading(false);
          setFeedLoaded(true);
        }
      }
    }

    loadDynamicContent();
  }, [source, selectedCatsKey, sortBy, pinManualItems, visibilityRule, items, fallbackCompanyName, cardCtaText, db]);

  const { styleKey, tokens, resolvedColors, effectiveButtonShape } = resolveSectionTheme(
    {
      layout,
      backgroundColor,
      titleColor,
      accentColor,
      primaryButtonColor: cardCtaBgColor,
    },
    brandDna
  );
  const activeAccent = resolvedColors.accentColor || accentColor || brandDna?.designTokens?.primaryColor || '#0ea5e9';

  // 6 Visual Style Presets
  const getLayoutTheme = (preset: ArticlesListingLayoutPreset) => {
    switch (preset) {
      case 'feminine':
        return {
          cardShape: 'rounded-3xl border-pink-200/60 dark:border-pink-900/40 shadow-sm hover:shadow-pink-500/10',
          imageRadius: 'rounded-t-3xl',
          cardBg: cardBackgroundColor || 'bg-pink-50/40 dark:bg-slate-900',
          tagDefaultBg: 'bg-pink-500/80 text-white',
          buttonClass: 'rounded-full bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-pink-500/20',
        };
      case 'masculine':
        return {
          cardShape: 'rounded-xl border-2 border-slate-700 dark:border-slate-800 shadow-md',
          imageRadius: 'rounded-t-lg',
          cardBg: cardBackgroundColor || 'bg-slate-900 dark:bg-black',
          tagDefaultBg: 'bg-slate-800 text-cyan-400 border border-cyan-500/30',
          buttonClass: 'rounded-md bg-cyan-600 hover:bg-cyan-500 text-white font-bold',
        };
      case 'spiritual':
        return {
          cardShape: 'rounded-3xl border-purple-200/50 dark:border-purple-800/40 shadow-sm backdrop-blur-sm',
          imageRadius: 'rounded-t-3xl',
          cardBg: cardBackgroundColor || 'bg-purple-50/30 dark:bg-slate-900/60',
          tagDefaultBg: 'bg-purple-600/80 text-white',
          buttonClass: 'rounded-2xl bg-purple-600 hover:bg-purple-500 text-white',
        };
      case 'sharp':
        return {
          cardShape: 'rounded-none border border-cyan-500/40 shadow-none',
          imageRadius: 'rounded-none',
          cardBg: cardBackgroundColor || 'bg-zinc-900 dark:bg-black',
          tagDefaultBg: 'bg-cyan-950 text-cyan-300 border border-cyan-500/40',
          buttonClass: 'rounded-none bg-cyan-500 text-black font-extrabold hover:bg-cyan-400',
        };
      case 'analytical':
        return {
          cardShape: 'rounded-md border border-emerald-500/30 dark:border-emerald-600/30 font-mono-subtle',
          imageRadius: 'rounded-t-sm',
          cardBg: cardBackgroundColor || 'bg-slate-900/80 dark:bg-[#091528]',
          tagDefaultBg: 'bg-emerald-950 text-emerald-300 border border-emerald-500/30',
          buttonClass: 'rounded-sm bg-emerald-600 hover:bg-emerald-500 text-white',
        };
      case 'standard':
      default:
        // Mint/light cyan container with rounded-3xl and coral buttons (1:1 with screenshot)
        return {
          cardShape: 'rounded-3xl border border-slate-200/70 dark:border-slate-800 shadow-sm hover:shadow-md transition-all duration-300',
          imageRadius: 'rounded-t-3xl',
          cardBg: cardBackgroundColor || 'bg-[#eaf4f4] dark:bg-slate-900/80',
          tagDefaultBg: 'bg-black/60 backdrop-blur-sm text-white',
          buttonClass: 'rounded-xl text-white font-bold shadow-md hover:brightness-110 transition-all',
        };
    }
  };

  const theme = getLayoutTheme(layout);

  // Typography Size Maps
  const titleSizeMap: Record<string, string> = {
    sm: 'text-lg',
    base: 'text-xl',
    lg: 'text-2xl',
    xl: 'text-3xl',
    '2xl': 'text-4xl',
    '3xl': 'text-4xl md:text-5xl',
    '4xl': 'text-5xl md:text-6xl',
  };

  const cardTitleSizeMap: Record<string, string> = {
    sm: 'text-base',
    base: 'text-lg',
    lg: 'text-xl',
    xl: 'text-2xl',
    '2xl': 'text-3xl',
  };

  // Extract unique tags for filtering
  const allTags = useMemo(() => {
    const set = new Set<string>();
    dynamicArticles.forEach((art) => {
      if (art.tag) set.add(art.tag);
    });
    return ['all', ...Array.from(set)];
  }, [dynamicArticles]);

  const effectiveActiveTag = allTags.includes(activeTag) ? activeTag : 'all';

  // Filtered and Sorted Articles
  const allMatchingArticles = useMemo(() => {
    const result = dynamicArticles.filter((art) => {
      const matchesTag = effectiveActiveTag === 'all' || art.tag === effectiveActiveTag;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        art.title.toLowerCase().includes(q) ||
        (art.subtitle && art.subtitle.toLowerCase().includes(q)) ||
        (art.tag && art.tag.toLowerCase().includes(q));

      return matchesTag && matchesSearch;
    });

    return [...result].sort((a, b) => {
      if (sortBy === 'title-asc') return a.title.localeCompare(b.title, 'he');
      if (sortBy === 'title-desc') return b.title.localeCompare(a.title, 'he');
      if (sortBy === 'date-asc') return (a.createdAtMs || 0) - (b.createdAtMs || 0);
      if (sortBy === 'date-desc') return (b.createdAtMs || 0) - (a.createdAtMs || 0);
      return 0;
    });
  }, [dynamicArticles, effectiveActiveTag, searchQuery, sortBy]);

  const filteredArticles = useMemo(() => {
    if (visibleLimit && visibleLimit > 0) {
      return allMatchingArticles.slice(0, visibleLimit);
    }
    return allMatchingArticles;
  }, [allMatchingArticles, visibleLimit]);

  if (source !== 'manual' && feedLoaded && shouldHideEmptySection(visibilityRule, dynamicArticles.length)) {
    return null;
  }

  const isDarkPreset = styleKey === 'masculine' || styleKey === 'sharp' || styleKey === 'analytical';

  return (
    <section
      id={anchorId}
      dir="rtl"
      className={clsx(
        'relative py-16 md:py-24 px-4 sm:px-6 lg:px-8 overflow-hidden font-sans transition-colors duration-300',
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

      <div className="max-w-7xl mx-auto space-y-8">
        {/* Section Header: Title on Right (first in RTL), CTA Button on Left (second in RTL) */}
        <div
          className={clsx(
            'flex flex-col md:flex-row md:items-center gap-4 pb-4 border-b border-slate-200/60 dark:border-slate-800',
            titleAlignment === 'center' ? 'md:justify-center text-center' : 'md:justify-between'
          )}
        >
          {/* Main Title on Right */}
          <div
            className={clsx(
              'space-y-1.5 max-w-3xl',
              titleAlignment === 'center' ? 'text-center mx-auto' : titleAlignment === 'left' ? 'text-left' : 'text-right'
            )}
          >
            {badge && (
              <span
                className="inline-block px-3 py-0.5 rounded-full text-xs font-semibold border mb-1"
                style={{
                  borderColor: `${activeAccent}40`,
                  backgroundColor: `${activeAccent}15`,
                  color: activeAccent,
                }}
              >
                {badge}
              </span>
            )}

            {title && (
              <h2
                className={clsx(
                  'tracking-tight leading-tight',
                  getTitleScaleClass(titleFontSize, 'normal', tokens.typography.defaultTitleScale),
                  getTitleWeightClass(titleFontWeight, tokens.typography.defaultTitleWeight),
                  tokens.typography.titleClass,
                  titleItalic && 'italic',
                  titleUnderline && 'underline',
                  !titleColor && !resolvedColors.titleColor && 'text-[#0e3b5e] dark:text-white'
                )}
                style={{ color: titleColor || resolvedColors.titleColor }}
              >
                {title}
              </h2>
            )}

            {subtitle && (
              <p className="text-sm md:text-base text-slate-600 dark:text-slate-400 font-normal">
                {subtitle}
              </p>
            )}
          </div>

          {/* Header Action Button on Left */}
          {showTopCta && titleAlignment !== 'center' && (
            <div className="shrink-0">
              <a
                href={topCtaUrl || '#'}
                className={clsx(
                  'inline-flex items-center gap-2 px-5 py-2.5 border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 hover:bg-white dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold transition-all shadow-sm hover:shadow',
                  getButtonShapeClass(effectiveButtonShape, tokens.button.defaultShapeRadius)
                )}
                title={topCtaText}
              >
                <span>{topCtaText}</span>
              </a>
            </div>
          )}
        </div>

        {/* Dynamic Search & Tag Filtering Bar */}
        {(showSearchBar || (showCategoryFilter && allTags.length > 2)) && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
            {/* Tag Pills */}
            {showCategoryFilter && allTags.length > 2 && (
              <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0 scrollbar-none">
                {allTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setActiveTag(tag)}
                    className={clsx(
                      'px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition cursor-pointer',
                      effectiveActiveTag === tag
                        ? 'text-white shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    )}
                    style={effectiveActiveTag === tag ? { backgroundColor: activeAccent } : undefined}
                  >
                    {tag === 'all' ? 'הכל' : tag}
                  </button>
                ))}
              </div>
            )}

            {/* Instant Search Bar */}
            {showSearchBar && (
              <div className="relative w-full sm:w-64 shrink-0">
                <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full pr-9 pl-8 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-full text-xs text-slate-800 dark:text-white focus:outline-none focus:border-[#0e3b5e] transition"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* WYSIWYG Description if provided */}
        {descriptionHtml && (
          <div
            className="text-sm md:text-base text-slate-600 dark:text-slate-300 prose dark:prose-invert max-w-none"
            dangerouslySetInnerHTML={{ __html: descriptionHtml }}
          />
        )}

        {/* Loading Skeleton State */}
        {isLoading && filteredArticles.length === 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-3xl border border-slate-200/60 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-900/60 overflow-hidden animate-pulse">
                <div className="aspect-[16/10] bg-slate-200 dark:bg-slate-800" />
                <div className="p-6 space-y-3">
                  <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-3/4 mx-auto" />
                  <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/2 mx-auto" />
                  <div className="h-9 bg-slate-200 dark:bg-slate-800 rounded-xl w-36 mx-auto mt-4" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Empty State */}
        {filteredArticles.length === 0 && !isLoading && (
          <div className="py-12 text-center text-slate-500 flex flex-col items-center gap-2">
            <BookOpen className="w-10 h-10 text-slate-300 dark:text-slate-700" />
            <p className="text-sm font-semibold">לא נמצאו מאמרים תואמים לחיפוש</p>
          </div>
        )}

        {/* Cards Layout (Grid / Bento / Carousel / List) */}
        <div
          className={clsx(
            layoutMode === 'carousel'
              ? 'flex overflow-x-auto snap-x snap-mandatory gap-6 pb-4'
              : layoutMode === 'list'
              ? 'grid grid-cols-1 md:grid-cols-2 gap-6'
              : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6'
          )}
        >
          {filteredArticles.map((item, idx) => (
            <div
              key={item.id || idx}
              className={clsx(
                'group flex overflow-hidden transition-all duration-300 relative hover:-translate-y-1',
                layoutMode === 'list' ? 'flex-col sm:flex-row' : 'flex-col',
                layoutMode === 'bento' && idx === 0 && 'sm:col-span-2 lg:col-span-2',
                layoutMode === 'carousel' && 'shrink-0 w-[85%] sm:w-[300px] snap-start',
                theme.cardShape,
                theme.cardBg
              )}
              style={borderColor ? { borderColor } : undefined}
            >
              {/* Card Image with Tag Badge */}
              <div
                className={clsx(
                  'relative overflow-hidden bg-slate-200 dark:bg-slate-800',
                  layoutMode === 'list' ? 'sm:w-44 shrink-0 aspect-[16/10] sm:aspect-auto' : 'aspect-[16/10] w-full'
                )}
              >
                {item.imageUrl && !failedImages[item.id || String(idx)] ? (
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [item.id || String(idx)]: true }))
                    }
                    className={clsx(
                      'w-full h-full object-cover transition-transform duration-500 group-hover:scale-105',
                      theme.imageRadius
                    )}
                  />
                ) : (
                  <div
                    className={clsx('w-full h-full flex flex-col items-center justify-center gap-1.5', theme.imageRadius)}
                    style={{
                      background: `linear-gradient(135deg, ${activeAccent}28 0%, ${activeAccent}0d 100%)`,
                      color: activeAccent,
                    }}
                  >
                    <BookOpen className="w-9 h-9 stroke-[1.6]" />
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/45 to-transparent pointer-events-none" />

                {/* Tag Badge over Image (e.g. "כללי" or "הורות ומשפחה") */}
                {item.tag && (
                  <div className="absolute bottom-2.5 right-2.5">
                    <span
                      className={clsx(
                        'px-2.5 py-1 rounded-md text-xs font-semibold shadow-sm',
                        item.tagColor ? '' : theme.tagDefaultBg
                      )}
                      style={
                        item.tagColor
                          ? { backgroundColor: item.tagColor, color: '#ffffff' }
                          : item.tag === 'הורות ומשפחה'
                          ? { backgroundColor: '#48bb78', color: '#ffffff' } // Green badge from screenshot
                          : undefined
                      }
                    >
                      {item.tag}
                    </span>
                  </div>
                )}
              </div>

              {/* Card Body & Content */}
              <div className="p-6 flex-1 flex flex-col items-center text-center justify-between space-y-4">
                <div className="space-y-2 w-full">
                  {/* Article Title */}
                  <h3
                    className={clsx(
                      'tracking-tight leading-snug group-hover:text-primary transition-colors',
                      cardTitleSizeMap[cardTitleFontSize] || 'text-xl',
                      cardTitleFontWeight === 'bold' ? 'font-bold' : 'font-semibold',
                      !cardTitleColor && (isDarkPreset ? 'text-white' : 'text-[#0e3b5e] dark:text-white')
                    )}
                    style={cardTitleColor ? { color: cardTitleColor } : undefined}
                  >
                    {item.title}
                  </h3>

                  {/* Subtitle / Author (e.g. "הרב אוהד תירוש") */}
                  {item.subtitle && (
                    <p
                      className={clsx(
                        'text-xs md:text-sm font-medium inline-flex items-center gap-1 justify-center',
                        !cardSubtitleColor && (isDarkPreset ? 'text-slate-300' : 'text-slate-600 dark:text-slate-400')
                      )}
                      style={cardSubtitleColor ? { color: cardSubtitleColor } : undefined}
                    >
                      <User className="w-3 h-3 opacity-70 shrink-0" />
                      <span>{item.subtitle}</span>
                    </p>
                  )}

                  {/* Meta Row: Date & Reading Time */}
                  {showMeta && (item.publishedAtFormatted || item.readingTimeMinutes) && (
                    <div className="flex items-center justify-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                      {item.publishedAtFormatted && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          <span>{item.publishedAtFormatted}</span>
                        </span>
                      )}
                      {item.readingTimeMinutes && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{item.readingTimeMinutes} דק&apos; קריאה</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* CTA Button: "למאמר המלא <-" */}
                <a
                  href={item.linkUrl || '#'}
                  className={clsx(
                    'w-full max-w-[180px] py-2 px-4 flex items-center justify-center gap-2 text-xs md:text-sm transition-all cursor-pointer',
                    theme.buttonClass
                  )}
                  style={{
                    backgroundColor: cardCtaBgColor || '#ea580c',
                  }}
                  title={item.ctaText || cardCtaText}
                >
                  <span>{item.ctaText || cardCtaText}</span>
                  <ArrowLeft className="w-3.5 h-3.5 transform group-hover:-translate-x-1 transition-transform" />
                </a>
              </div>
            </div>
          ))}
        </div>

        {/* Load More Pagination */}
        {allMatchingArticles.length > filteredArticles.length && (
          <div className="flex justify-center pt-4">
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + (config.maxItems || 8))}
              className="px-6 py-2.5 rounded-full border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 hover:bg-white dark:hover:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 shadow-sm transition cursor-pointer"
            >
              טען מאמרים נוספים ({allMatchingArticles.length - filteredArticles.length} נוספים)
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
