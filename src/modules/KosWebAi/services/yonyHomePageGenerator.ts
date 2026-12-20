import { Firestore, collection, getDocs } from 'firebase/firestore';
import { BrandDna, BrandDesignTokens } from '../../../core/contracts';
import { ROOT_TENANT_ID } from '../../../core/tenant/tenantResolver';
import {
  PageBuilderConfig,
  PageCategory,
  SectionType,
} from '../types/pageBuilder.types';
import {
  ArticlesListingLayoutPreset,
  ArticlesListingSectionConfig,
  ContactSectionConfig,
  DynamicListingItem,
  DynamicListingLayout,
  DynamicListingSectionConfig,
  DynamicListingStylePreset,
  FaqSectionConfig,
  HeroSectionConfig,
} from '../types/sectionConfigs';
import { ServicesGridConfig, ServicesGridItem } from '../sections/servicesGrid/ServicesGridSection';
import { hydrateSectionWithBrandDna, resolveLiveBrandDna } from './brandSectionHydrator';
import { pageBuilderFirestore, resolveEffectiveTenant } from './pageBuilderFirestore';
import { pageAnalyticsService, PageAnalyticsTelemetry } from './pageAnalyticsService';

export type YonyPrimaryFocus = 'services_first' | 'courses_articles_first' | 'balanced';

export type YonyAttachedPageKind = 'service' | 'article' | 'landing' | 'info';

export interface GenerateYonyHomePageParams {
  db?: Firestore | null;
  tenantId?: string;
  businessCategory: string;
  primaryFocus: YonyPrimaryFocus;
  brandDna?: BrandDna | null;
}

export interface GenerateYonyHomePageResult {
  pageConfig: PageBuilderConfig;
  pageId: string;
  publicUrl: string;
}

export interface AttachPageToHomePageParams {
  db?: Firestore | null;
  tenantId?: string;
  pageId: string;
  pageTitle: string;
  pageSlug: string;
  pageKind: YonyAttachedPageKind;
  excerpt?: string;
  imageUrl?: string;
  category?: string;
}

export interface AttachPageToHomePageResult {
  updated: boolean;
  sectionId: string | null;
}

export interface YonyPageViewSummaryItem {
  pageId: string;
  title: string;
  slug: string;
  views: number;
  category: string;
}

export interface YonyPageViewsReport {
  totalViews: number;
  pages: YonyPageViewSummaryItem[];
  summaryHe: string;
}

interface CategoryListingDesign {
  dynamicLayout: DynamicListingLayout;
  articlesLayout: ArticlesListingLayoutPreset;
  servicesLayout: 'grid' | 'carousel' | 'image-card' | 'hover-card';
  gridColumns: 2 | 3 | 4;
  effectStyle: 'border-beam' | 'glow-hover' | 'tilt-3d' | 'subtle';
  aspectRatio: '16:9' | '4:3' | '1:1' | '9:16';
  cardBackgroundColor: string;
  accentColor: string;
  cardCtaBgColor: string;
  stylePreset: DynamicListingStylePreset;
  categoryLabelHe: string;
}

function normalizeHexOrFallback(value: string | undefined, fallback: string): string {
  return value && value.trim().length > 0 ? value.trim() : fallback;
}

function deriveCardTint(primaryColor: string, backgroundColor?: string): string {
  if (backgroundColor && backgroundColor !== '#ffffff' && backgroundColor !== '#fff' && backgroundColor !== 'transparent') {
    return backgroundColor;
  }
  const normalized = primaryColor.toLowerCase();
  if (normalized.includes('0f766e') || normalized.includes('0d9488')) return '#f0fdfa';
  if (normalized.includes('4f46e5') || normalized.includes('6366f1')) return '#eef2ff';
  if (normalized.includes('be185d') || normalized.includes('ec4899')) return '#fdf2f8';
  if (normalized.includes('d97706') || normalized.includes('ea580c')) return '#fff7ed';
  return '#f8fafc';
}

function resolveCategoryListingDesign(
  businessCategory: string,
  designTokens?: Partial<BrandDesignTokens>
): CategoryListingDesign {
  const cat = (businessCategory || '').toLowerCase();
  const tokenPrimary = normalizeHexOrFallback(designTokens?.primaryColor, '');
  const tokenSecondary = normalizeHexOrFallback(designTokens?.secondaryColor, '');
  const tokenButtonBg = normalizeHexOrFallback(designTokens?.buttonBgColor, '');
  const tokenBg = designTokens?.backgroundColor;
  const tokenPreset = designTokens?.defaultStylePreset as DynamicListingStylePreset | undefined;

  // Tech / SaaS / AI / Digital Marketing
  if (/(tech|saas|ai|software|digital|cyber|marketing|הייטק|טכנולוג|דיגיטל|שיווק|תוכנה)/.test(cat)) {
    const accent = tokenPrimary || '#4f46e5';
    return {
      dynamicLayout: 'bento-showcase',
      articlesLayout: 'analytical',
      servicesLayout: 'hover-card',
      gridColumns: 3,
      effectStyle: 'border-beam',
      aspectRatio: '16:9',
      cardBackgroundColor: deriveCardTint(accent, tokenBg),
      accentColor: accent,
      cardCtaBgColor: tokenButtonBg || accent,
      stylePreset: tokenPreset || 'analytical',
      categoryLabelHe: businessCategory || 'טכנולוגיה ודיגיטל',
    };
  }

  // Coaching / Academy / Courses / Education
  if (/(course|academy|education|coach|mentoring|training|קורס|הכשר|חינוך|הוראה|מנטור|אקדמ)/.test(cat)) {
    const accent = tokenPrimary || '#0d9488';
    return {
      dynamicLayout: 'floating-grid',
      articlesLayout: 'standard',
      servicesLayout: 'image-card',
      gridColumns: 3,
      effectStyle: 'glow-hover',
      aspectRatio: '4:3',
      cardBackgroundColor: deriveCardTint(accent, tokenBg) || '#eaf4f4',
      accentColor: accent,
      cardCtaBgColor: tokenButtonBg || tokenSecondary || '#ea580c',
      stylePreset: tokenPreset || 'standard',
      categoryLabelHe: businessCategory || 'הדרכה והכשרה',
    };
  }

  // Wellness / Therapy / Clinic / Beauty / Spiritual
  if (/(wellness|therapy|clinic|health|beauty|spa|spiritual|טיפול|בריאות|רפוא|קליניק|יופי|רוחנ)/.test(cat)) {
    const accent = tokenPrimary || '#be185d';
    return {
      dynamicLayout: 'snap-carousel',
      articlesLayout: 'feminine',
      servicesLayout: 'image-card',
      gridColumns: 3,
      effectStyle: 'subtle',
      aspectRatio: '4:3',
      cardBackgroundColor: deriveCardTint(accent, tokenBg) || '#fdf2f8',
      accentColor: accent,
      cardCtaBgColor: tokenButtonBg || accent,
      stylePreset: tokenPreset || 'feminine',
      categoryLabelHe: businessCategory || 'טיפול ובריאות',
    };
  }

  // Finance / Law / Consulting / Real Estate
  if (/(finance|law|legal|consult|real\s*estate|נדל"ן|פיננס|משפט|עורך\s*דין|ייעוץ|עסק)/.test(cat)) {
    const accent = tokenPrimary || '#1e293b';
    return {
      dynamicLayout: 'editorial-list',
      articlesLayout: 'sharp',
      servicesLayout: 'grid',
      gridColumns: 2,
      effectStyle: 'subtle',
      aspectRatio: '16:9',
      cardBackgroundColor: deriveCardTint(accent, tokenBg) || '#f1f5f9',
      accentColor: accent,
      cardCtaBgColor: tokenButtonBg || tokenSecondary || '#0f172a',
      stylePreset: tokenPreset || 'sharp',
      categoryLabelHe: businessCategory || 'ייעוץ ופיננסים',
    };
  }

  // E-commerce / Retail / Food / Events
  if (/(shop|store|ecommerce|retail|food|event|חנות|מסחר|אירוע|קולינר|מזון)/.test(cat)) {
    const accent = tokenPrimary || '#ea580c';
    return {
      dynamicLayout: 'masonry',
      articlesLayout: 'masculine',
      servicesLayout: 'carousel',
      gridColumns: 4,
      effectStyle: 'tilt-3d',
      aspectRatio: '1:1',
      cardBackgroundColor: deriveCardTint(accent, tokenBg) || '#fff7ed',
      accentColor: accent,
      cardCtaBgColor: tokenButtonBg || accent,
      stylePreset: tokenPreset || 'masculine',
      categoryLabelHe: businessCategory || 'מסחר ואירועים',
    };
  }

  // Default balanced adaptive design driven by Brand DNA tokens
  const fallbackAccent = tokenPrimary || '#2563eb';
  return {
    dynamicLayout: 'floating-grid',
    articlesLayout: 'standard',
    servicesLayout: 'grid',
    gridColumns: 3,
    effectStyle: 'glow-hover',
    aspectRatio: '16:9',
    cardBackgroundColor: deriveCardTint(fallbackAccent, tokenBg),
    accentColor: fallbackAccent,
    cardCtaBgColor: tokenButtonBg || tokenSecondary || fallbackAccent,
    stylePreset: tokenPreset || 'standard',
    categoryLabelHe: businessCategory || 'שירותים ותוכן',
  };
}

function buildServicesItemsFromBrand(brand: BrandDna, companyName: string): ServicesGridItem[] {
  const rawServices = brand.ecosystem?.services || [];
  if (rawServices.length > 0) {
    return rawServices.slice(0, 6).map((srv: any, index: number) => {
      const title =
        typeof srv === 'string'
          ? srv
          : srv.nameAndSlogan || srv.name || srv.title || `שירות ${index + 1}`;
      const description =
        typeof srv === 'object'
          ? srv.shortDescription || srv.description || `פתרון מקצועי מותאם אישית מבית ${companyName}`
          : `ליווי ושירות מקצועי מבית ${companyName}`;
      const slug = srv?.linkedPageSlug || brand.serviceSlugs?.[title];
      return {
        id: srv?.id || `srv_${index + 1}`,
        title,
        description,
        url: slug ? `/p/${slug}` : '#contact',
        icon: 'Sparkles',
        imageSrc: typeof srv === 'object' ? srv.imageUrl || '' : '',
        isVisible: true,
      };
    });
  }

  return [
    {
      id: 'srv_1',
      title: 'ייעוץ ואבחון ראשוני',
      description: `מיפוי צרכים מדויק ובניית תכנית פעולה מותאמת עם ${companyName}`,
      url: '#contact',
      icon: 'Compass',
      isVisible: true,
    },
    {
      id: 'srv_2',
      title: 'ליווי מקצועי שוטף',
      description: 'תהליך מובנה עם יעדים ברורים, כלים פרקטיים ומעקב תוצאות',
      url: '#contact',
      icon: 'Layers',
      isVisible: true,
    },
    {
      id: 'srv_3',
      title: 'סדנאות והכשרות מתקדמות',
      description: 'העמקת ידע ויישום מעשי בקבוצות קטנות או בהתאמה אישית',
      url: '#contact',
      icon: 'Award',
      isVisible: true,
    },
  ];
}

function buildAdaptiveSectionOrder(primaryFocus: YonyPrimaryFocus): string[] {
  if (primaryFocus === 'courses_articles_first') {
    return [
      'hero-1',
      'articles-1',
      'services-1',
      'dynamic-landings-1',
      'dynamic-info-1',
      'faq-1',
      'contact-1',
    ];
  }

  // Both 'services_first' and 'balanced' use servicesGrid before articlesListing
  return [
    'hero-1',
    'services-1',
    'articles-1',
    'dynamic-landings-1',
    'dynamic-info-1',
    'faq-1',
    'contact-1',
  ];
}

/**
 * Generates a category-adaptive, Brand-DNA-hydrated Home Page (`slug: 'home'`, `isHomePage: true`)
 * with adaptive section ordering, category-tuned listing designs, and a dedicated lead-capture form.
 */
export async function generateYonyHomePage(
  params: GenerateYonyHomePageParams
): Promise<GenerateYonyHomePageResult> {
  const { db, tenantId, businessCategory, primaryFocus, brandDna } = params;
  const effTenant = resolveEffectiveTenant(tenantId);
  const resolvedBrand = resolveLiveBrandDna(brandDna, effTenant);
  const design = resolveCategoryListingDesign(businessCategory, resolvedBrand.designTokens);

  const companyName =
    resolvedBrand.identity?.companyName ||
    (resolvedBrand.identity as any)?.brandName ||
    (effTenant === ROOT_TENANT_ID ? 'קושאן' : effTenant);
  const slogan = resolvedBrand.identity?.slogan || '';
  const pageId = effTenant === ROOT_TENANT_ID ? 'home' : `home_${effTenant}`;
  const publicUrl = '/';

  // 1. Hero section hydrated with Brand DNA + category copy
  const baseHero: HeroSectionConfig = {
    id: 'hero-1',
    type: 'hero',
    visible: true,
    anchorId: 'hero',
    title: slogan ? `${companyName} — ${slogan}` : `${companyName} | ${design.categoryLabelHe}`,
    subtitle:
      resolvedBrand.audience?.mainUvp ||
      `הבית המקצועי שלך לתחום ${design.categoryLabelHe} — פתרונות, תוכן וליווי אישי`,
    description:
      resolvedBrand.identity?.shortVision ||
      resolvedBrand.identity?.companyVision ||
      `גלו את השירותים, הקורסים והמדריכים של ${companyName} בתחום ${design.categoryLabelHe}.`,
    layout: 'split',
    heroStyle: 'modern',
    buttonsVisible: true,
    primaryButton: { text: 'התחילו עכשיו', url: '#contact' },
    secondaryButton: { text: 'לשירותים שלנו', url: '#services' },
    accentColor: design.accentColor,
  };
  const heroSection = hydrateSectionWithBrandDna(baseHero, resolvedBrand, 'hero', effTenant);

  // 2. Services Grid section (`services`)
  const baseServices: ServicesGridConfig & { id: string; type: 'services'; accentColor?: string; cardBackgroundColor?: string; cardCtaBgColor?: string; effectStyle?: string; aspectRatio?: string; gridColumns?: number } = {
    id: 'services-1',
    type: 'services',
    visible: true,
    anchorId: 'services',
    title: `השירותים והפתרונות של ${companyName}`,
    description: `מגוון מסלולים ושירותים מותאמים אישית בתחום ${design.categoryLabelHe}`,
    layout: design.servicesLayout,
    columns: design.gridColumns,
    gridColumns: design.gridColumns,
    effectStyle: design.effectStyle,
    aspectRatio: design.aspectRatio,
    backgroundColor: 'transparent',
    cardBackgroundColor: design.cardBackgroundColor,
    accentColor: design.accentColor,
    cardCtaBgColor: design.cardCtaBgColor,
    stylePreset: design.stylePreset,
    items: buildServicesItemsFromBrand(resolvedBrand, companyName),
  };
  const servicesSection = hydrateSectionWithBrandDna(baseServices, resolvedBrand, 'services', effTenant);

  // 3. Articles & Courses Listing (`articlesListing`)
  const isCoursesFocus = primaryFocus === 'courses_articles_first';
  const baseArticles: ArticlesListingSectionConfig & { gridColumns?: number; effectStyle?: string; aspectRatio?: string } = {
    id: 'articles-1',
    type: 'articlesListing',
    visible: true,
    anchorId: 'articles',
    title: isCoursesFocus
      ? `קורסים, מדריכים ומרכז הידע של ${companyName}`
      : `מאמרים ומדריכים בתחום ${design.categoryLabelHe}`,
    subtitle: isCoursesFocus
      ? 'תכנים מעמיקים, שיעורים ומסלולי למידה שוטפים'
      : 'תובנות מקצועיות, מדריכים וכלים פרקטיים',
    badge: design.categoryLabelHe,
    layout: design.articlesLayout,
    gridColumns: design.gridColumns,
    effectStyle: design.effectStyle,
    aspectRatio: design.aspectRatio,
    showTopCta: true,
    topCtaText: 'לכל התכנים',
    topCtaUrl: '#articles',
    source: 'tenant_pages',
    showSearchBar: true,
    showCategoryFilter: true,
    cardCtaText: 'לקריאה המלאה',
    cardCtaBgColor: design.cardCtaBgColor,
    cardBackgroundColor: design.cardBackgroundColor,
    accentColor: design.accentColor,
    backgroundColor: 'transparent',
    items: [],
  };
  const articlesSection = hydrateSectionWithBrandDna(baseArticles, resolvedBrand, 'articlesListing', effTenant);
  // Preserve category-adapted design tokens over generic defaults
  articlesSection.layout = design.articlesLayout;
  articlesSection.cardBackgroundColor = design.cardBackgroundColor;
  articlesSection.accentColor = design.accentColor;
  articlesSection.cardCtaBgColor = design.cardCtaBgColor;
  articlesSection.gridColumns = design.gridColumns;
  articlesSection.effectStyle = design.effectStyle;
  articlesSection.aspectRatio = design.aspectRatio;

  // 4. Dynamic Listing — Landing Pages
  const baseLandingListing: DynamicListingSectionConfig & { cardBackgroundColor?: string; cardCtaBgColor?: string } = {
    id: 'dynamic-landings-1',
    type: 'dynamicListing',
    visible: true,
    anchorId: 'landing-pages',
    badge: 'דפי נחיתה והצעות',
    title: 'מהלכים, הצעות מיוחדות ודפי נחיתה',
    subtitle: `הצעות ממוקדות והרשמה מהירה לשירותי ${companyName}`,
    source: 'pages',
    layout: design.dynamicLayout,
    gridColumns: design.gridColumns,
    aspectRatio: design.aspectRatio,
    effectStyle: design.effectStyle,
    stylePreset: design.stylePreset,
    cardBgColor: design.cardBackgroundColor,
    cardBackgroundColor: design.cardBackgroundColor,
    accentColor: design.accentColor,
    cardCtaBgColor: design.cardCtaBgColor,
    showCategoryFilter: true,
    showSearchBar: false,
    categories: ['דפי נחיתה', 'מבצעים', 'הרשמה'],
    items: [],
  };

  // 5. Dynamic Listing — Info Pages
  const baseInfoListing: DynamicListingSectionConfig & { cardBackgroundColor?: string; cardCtaBgColor?: string } = {
    id: 'dynamic-info-1',
    type: 'dynamicListing',
    visible: true,
    anchorId: 'info-pages',
    badge: 'מרכז מידע',
    title: 'עמודי מידע ושאלות חשובות',
    subtitle: `כל מה שחשוב לדעת על ${companyName} ותחום ${design.categoryLabelHe}`,
    source: 'pages',
    layout: design.dynamicLayout === 'bento-showcase' ? 'editorial-list' : design.dynamicLayout,
    gridColumns: design.gridColumns,
    aspectRatio: design.aspectRatio,
    effectStyle: design.effectStyle,
    stylePreset: design.stylePreset,
    cardBgColor: design.cardBackgroundColor,
    cardBackgroundColor: design.cardBackgroundColor,
    accentColor: design.accentColor,
    cardCtaBgColor: design.cardCtaBgColor,
    showCategoryFilter: false,
    showSearchBar: false,
    categories: ['אודות', 'מידע מקצועי', 'מדיניות'],
    items: [],
  };

  // 6. FAQ section
  const baseFaq: FaqSectionConfig = {
    id: 'faq-1',
    type: 'faq',
    visible: true,
    anchorId: 'faq',
    title: 'שאלות נפוצות',
    subtitle: `תשובות מהירות לשאלות הנפוצות על ${companyName}`,
    showSearchBar: false,
    showContactCard: true,
    whatsappContact: resolvedBrand.trust?.whatsappSupportNumber || '',
    items: [],
    cardBackgroundColor: design.cardBackgroundColor,
  };
  const faqSection = hydrateSectionWithBrandDna(baseFaq, resolvedBrand, 'faq', effTenant);

  // 7. Dedicated Lead-Capture Contact Form section
  const baseContact: ContactSectionConfig = {
    id: 'contact-1',
    type: 'contact',
    visible: true,
    anchorId: 'contact',
    title: `השאירו פרטים ונחזור אליכם — ${companyName}`,
    subtitle: `מעוניינים בייעוץ או פרטים נוספים בתחום ${design.categoryLabelHe}? מלאו את הטופס ונחזור בהקדם.`,
    phone: resolvedBrand.trust?.contactPhone || '',
    email: resolvedBrand.trust?.contactEmail || '',
    address: resolvedBrand.trust?.officeAddress || '',
    whatsapp: resolvedBrand.trust?.whatsappSupportNumber || '',
    showForm: true,
    directWhatsappChat: Boolean(resolvedBrand.trust?.whatsappSupportNumber),
    cardBackgroundColor: design.cardBackgroundColor,
    backgroundColor: 'transparent',
  };
  const contactSection = hydrateSectionWithBrandDna(baseContact, resolvedBrand, 'contact', effTenant);

  const sectionOrder = buildAdaptiveSectionOrder(primaryFocus);
  const now = new Date().toISOString();

  const pageConfig: PageBuilderConfig = {
    pageId,
    pageTitle: `${companyName} — דף הבית`,
    slug: 'home',
    pageCategory: 'general',
    published: true,
    publishedAt: now,
    publishedUrl: publicUrl,
    publicUrl,
    isHomePage: true,
    viewsCount: 0,
    leadsCount: 0,
    globalSettings: {
      siteTitle: `${companyName} | ${design.categoryLabelHe}`,
      siteLogoUrl: resolvedBrand.identity?.logoUrl || '',
      companyName,
      slogan,
      primaryColor: design.accentColor,
      secondaryColor: resolvedBrand.designTokens?.secondaryColor || design.cardCtaBgColor,
      backgroundColor: resolvedBrand.designTokens?.backgroundColor || '#ffffff',
      textColor: resolvedBrand.designTokens?.textColor || '#0f172a',
      textColorH1: resolvedBrand.designTokens?.textColorH1 || '#0f172a',
      textColorH2: resolvedBrand.designTokens?.textColorH2 || '#1e293b',
      buttonBgColor: design.cardCtaBgColor,
      buttonTextColor: resolvedBrand.designTokens?.buttonTextColor || '#ffffff',
      fontFamily: resolvedBrand.designTokens?.fontFamily || 'Heebo',
      contactPhone: resolvedBrand.trust?.contactPhone || '',
      contactEmail: resolvedBrand.trust?.contactEmail || '',
      contactWhatsApp: resolvedBrand.trust?.whatsappSupportNumber || '',
      address: resolvedBrand.trust?.officeAddress || '',
      brandDnaSynced: true,
    },
    seoSettings: {
      title: `${companyName} | ${design.categoryLabelHe}`,
      description:
        resolvedBrand.audience?.mainUvp ||
        `${companyName} — ${design.categoryLabelHe}. שירותים, קורסים, מאמרים ויצירת קשר.`,
      keywords: [companyName, design.categoryLabelHe, slogan].filter(Boolean),
    },
    sectionOrder,
    sections: {
      'hero-1': heroSection,
      'services-1': servicesSection,
      'articles-1': articlesSection,
      'dynamic-landings-1': baseLandingListing,
      'dynamic-info-1': baseInfoListing,
      'faq-1': faqSection,
      'contact-1': contactSection,
    },
    createdAt: now,
    updatedAt: now,
    lastModified: Date.now(),
  };

  if (db) {
    await pageBuilderFirestore.savePage(pageConfig, db, effTenant);
  }

  return {
    pageConfig,
    pageId,
    publicUrl,
  };
}

function findTargetSectionId(
  homePage: PageBuilderConfig,
  pageKind: YonyAttachedPageKind
): string | null {
  const sections = homePage.sections || {};
  const entries = Object.entries(sections);

  if (pageKind === 'service') {
    if (sections['services-1']?.type === 'services') return 'services-1';
    const match = entries.find(([_, s]) => s?.type === 'services');
    return match ? match[0] : null;
  }

  if (pageKind === 'article') {
    if (sections['articles-1']?.type === 'articlesListing') return 'articles-1';
    const match = entries.find(([_, s]) => s?.type === 'articlesListing');
    return match ? match[0] : null;
  }

  if (pageKind === 'landing') {
    if (sections['dynamic-landings-1']?.type === 'dynamicListing') return 'dynamic-landings-1';
    const byAnchor = entries.find(
      ([_, s]) => s?.type === 'dynamicListing' && s?.anchorId === 'landing-pages'
    );
    if (byAnchor) return byAnchor[0];
    const firstDynamic = entries.find(([_, s]) => s?.type === 'dynamicListing');
    return firstDynamic ? firstDynamic[0] : null;
  }

  // pageKind === 'info'
  if (sections['dynamic-info-1']?.type === 'dynamicListing') return 'dynamic-info-1';
  const byAnchor = entries.find(
    ([_, s]) => s?.type === 'dynamicListing' && s?.anchorId === 'info-pages'
  );
  if (byAnchor) return byAnchor[0];
  const dynamicMatches = entries.filter(([_, s]) => s?.type === 'dynamicListing');
  if (dynamicMatches.length > 0) {
    return dynamicMatches[dynamicMatches.length - 1][0];
  }
  return null;
}

/**
 * Attaches or updates a newly created page (service, article, landing, or info)
 * inside the corresponding listing section on the tenant's home page.
 */
export async function attachPageToHomePage(
  params: AttachPageToHomePageParams
): Promise<AttachPageToHomePageResult> {
  const { db, tenantId, pageId, pageTitle, pageSlug, pageKind, excerpt, imageUrl, category } = params;
  const effTenant = resolveEffectiveTenant(tenantId);

  let homePage = await pageBuilderFirestore.getHomePage(db, effTenant);
  if (!homePage) {
    const fallbackHomeId = effTenant === ROOT_TENANT_ID ? 'home' : `home_${effTenant}`;
    homePage = await pageBuilderFirestore.getPage(fallbackHomeId, db, effTenant);
  }

  if (!homePage || !homePage.sections) {
    return { updated: false, sectionId: null };
  }

  const sectionId = findTargetSectionId(homePage, pageKind);
  if (!sectionId) {
    return { updated: false, sectionId: null };
  }

  const targetSection = { ...homePage.sections[sectionId] };
  const cleanSlug = (pageSlug || pageId).replace(/^\/+/, '');
  const targetUrl = `/p/${cleanSlug}`;
  const existingItems: any[] = Array.isArray(targetSection.items) ? [...targetSection.items] : [];

  let newItem: any;
  if (pageKind === 'service') {
    newItem = {
      id: pageId,
      title: pageTitle,
      description: excerpt || `פרטים נוספים על ${pageTitle}`,
      url: targetUrl,
      icon: 'Sparkles',
      imageSrc: imageUrl || '',
      isVisible: true,
    } satisfies ServicesGridItem;
  } else if (pageKind === 'article') {
    newItem = {
      id: pageId,
      title: pageTitle,
      subtitle: excerpt || homePage.globalSettings?.companyName || 'מאמר מקצועי',
      tag: category || 'מאמרים',
      imageUrl: imageUrl || '',
      linkUrl: targetUrl,
      ctaText: 'למאמר המלא',
    };
  } else {
    newItem = {
      id: pageId,
      title: pageTitle,
      subtitle: excerpt || (pageKind === 'landing' ? 'דף נחיתה ייעודי' : 'עמוד מידע ומדריך'),
      imageUrl: imageUrl || '',
      category: category || (pageKind === 'landing' ? 'דפי נחיתה' : 'עמודי מידע'),
      badge: pageKind === 'landing' ? 'חדש' : undefined,
      linkUrl: targetUrl,
      actionType: 'link',
    } satisfies DynamicListingItem;
  }

  const existingIndex = existingItems.findIndex(
    (item) =>
      item?.id === pageId ||
      (item?.linkUrl && item.linkUrl === targetUrl) ||
      (item?.url && item.url === targetUrl)
  );

  if (existingIndex >= 0) {
    existingItems[existingIndex] = { ...existingItems[existingIndex], ...newItem };
  } else {
    existingItems.push(newItem);
  }

  const updatedHomePage: PageBuilderConfig = {
    ...homePage,
    sections: {
      ...homePage.sections,
      [sectionId]: {
        ...targetSection,
        items: existingItems,
      },
    },
  };

  await pageBuilderFirestore.savePage(updatedHomePage, db, effTenant);

  return {
    updated: true,
    sectionId,
  };
}

function translatePageCategoryToHebrew(category?: PageCategory | string, isHomePage?: boolean): string {
  if (isHomePage) return 'דף הבית';
  switch (category) {
    case 'articles':
    case 'article':
      return 'מאמרים';
    case 'courses':
      return 'קורסים';
    case 'services':
    case 'service':
      return 'שירותים';
    case 'events':
      return 'אירועים';
    case 'fundraising':
      return 'גיוס משאבים';
    case 'videos':
    case 'youtube_post':
      return 'וידאו';
    case 'landing':
      return 'דף נחיתה';
    case 'info':
      return 'עמוד מידע';
    case 'custom_html':
      return 'דף נחיתה HTML';
    default:
      return 'כללי';
  }
}

/**
 * Queries the tenant's pages (`pageBuilderFirestore`, `custom_html_landings`, and analytics telemetry)
 * and returns a clean Hebrew-ready summary of total views and top pages.
 */
export async function getYonyPageViewsReport(params: {
  db?: Firestore | null;
  tenantId?: string;
}): Promise<YonyPageViewsReport> {
  const { db, tenantId } = params;
  const effTenant = resolveEffectiveTenant(tenantId);

  const pages = await pageBuilderFirestore.getAllPages(db, effTenant);
  const telemetryByPageId = new Map<string, PageAnalyticsTelemetry>();

  if (db) {
    try {
      const telemetryColPath =
        effTenant === ROOT_TENANT_ID
          ? 'tenants/_master/page_analytics_telemetry'
          : `tenants/${effTenant}/page_analytics_telemetry`;
      const telemetrySnap = await getDocs(collection(db, telemetryColPath));
      telemetrySnap.forEach((docSnap) => {
        const data = docSnap.data() as PageAnalyticsTelemetry;
        telemetryByPageId.set(docSnap.id, { ...data, pageId: docSnap.id });
      });
    } catch {
      // Fallback to per-page / stored counts below
    }
  }

  const reportMap = new Map<string, YonyPageViewSummaryItem>();

  for (const page of pages) {
    let telemetryViews = telemetryByPageId.get(page.pageId)?.views || 0;
    if (!db && telemetryViews === 0) {
      try {
        const localAnalytics = await pageAnalyticsService.getPageAnalytics(null, effTenant, page.pageId);
        telemetryViews = localAnalytics.views || 0;
      } catch {
        // Ignore localStorage fallback errors
      }
    }

    const views = Math.max(page.viewsCount || 0, telemetryViews);
    reportMap.set(page.pageId, {
      pageId: page.pageId,
      title: page.pageTitle || page.slug || page.pageId,
      slug: page.slug || page.pageId,
      views,
      category: translatePageCategoryToHebrew(page.pageCategory, page.isHomePage),
    });
  }

  // Include custom_html_landings when Firestore is available
  if (db) {
    try {
      const htmlColPath =
        effTenant === ROOT_TENANT_ID
          ? 'tenants/_master/custom_html_landings'
          : `tenants/${effTenant}/custom_html_landings`;
      const htmlSnap = await getDocs(collection(db, htmlColPath));
      htmlSnap.forEach((docSnap) => {
        const data = docSnap.data() as Record<string, any>;
        const id = docSnap.id;
        if (reportMap.has(id)) return;
        const telemetryViews = telemetryByPageId.get(id)?.views || 0;
        const views = Math.max(Number(data.viewsCount || data.views || 0), telemetryViews);
        reportMap.set(id, {
          pageId: id,
          title: data.title || data.pageTitle || data.slug || id,
          slug: data.slug || id,
          views,
          category: translatePageCategoryToHebrew('custom_html', false),
        });
      });
    } catch {
      // Collection may not exist yet for tenant
    }
  }

  const sortedPages = Array.from(reportMap.values()).sort((a, b) => b.views - a.views);
  const totalViews = sortedPages.reduce((sum, item) => sum + item.views, 0);

  const summaryHe =
    sortedPages.length === 0
      ? 'לא נמצאו עמודים פעילים להצגת נתוני צפיות.'
      : `סה״כ ${totalViews.toLocaleString('he-IL')} צפיות ב-${sortedPages.length} עמודים פעילים. העמוד המוביל: "${sortedPages[0].title}" (${sortedPages[0].views.toLocaleString('he-IL')} צפיות).`;

  return {
    totalViews,
    pages: sortedPages,
    summaryHe,
  };
}
