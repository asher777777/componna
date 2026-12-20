import { collection, Firestore, getDocs } from 'firebase/firestore';
import { BrandDna } from '../../../core/contracts';
import { SYSTEM_COLLECTIONS } from '../../../core/contracts/collections';
import { resolveCurrentTenantId, ROOT_TENANT_ID } from '../../../core/tenant/tenantResolver';
import {
  getCategoryFromPage,
  PAGE_CATEGORIES,
  PageBuilderConfig,
  PageCategory,
} from '../types/pageBuilder.types';
import {
  DynamicFeedSortBy,
  DynamicSectionVisibilityRule,
  KoswebDynamicQueryConfig,
} from '../types/sectionConfigs';
import { pageBuilderFirestore } from './pageBuilderFirestore';

export interface UnifiedKoswebFeedItem {
  id: string;
  title: string;
  subtitle: string;
  description?: string;
  tag: string;
  category: PageCategory;
  slug: string;
  slugPrefix: string;
  linkUrl: string;
  imageUrl?: string;
  published: boolean;
  createdAtMs: number;
  publishedAtFormatted?: string;
  readingTimeMinutes?: number;
  viewsCount: number;
  author?: string;
  priceLabel?: string;
  eventDate?: string;
  eventTime?: string;
  locationName?: string;
  youtubeId?: string;
  sourceType: 'page' | 'brand_service' | 'brand_product' | 'kos_tube' | 'manual';
  rawPage?: PageBuilderConfig;
}

interface TenantFeedCacheEntry {
  timestamp: number;
  pages: PageBuilderConfig[];
  tubeItems?: UnifiedKoswebFeedItem[];
}

const CACHE_TTL_MS = 15_000;
const tenantFeedCache = new Map<string, TenantFeedCacheEntry>();
const inflightPagesRequests = new Map<string, Promise<PageBuilderConfig[]>>();

export function invalidateKoswebFeedCache(tenantId?: string): void {
  if (tenantId) {
    tenantFeedCache.delete(tenantId);
  } else {
    tenantFeedCache.clear();
  }
}

function parseTimestampMs(raw?: string | number | null): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function formatHebrewDate(ms: number): string | undefined {
  if (!ms || ms <= 0) return undefined;
  try {
    return new Date(ms).toLocaleDateString('he-IL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return undefined;
  }
}

function buildCanonicalPageUrl(page: PageBuilderConfig): string {
  if (page.publishedUrl && page.publishedUrl.startsWith('/')) {
    return page.publishedUrl;
  }
  if (page.shortUrl && page.shortUrl.startsWith('/')) {
    return page.shortUrl;
  }
  const rawSlug = (page.slug || '').trim();
  if (rawSlug) {
    return rawSlug.startsWith('/') ? rawSlug : `/${rawSlug}`;
  }
  return `/p/${page.pageId}`;
}

function estimateReadingMinutes(page: PageBuilderConfig): number | undefined {
  const sections = Object.values(page.sections || {}) as Array<Record<string, any>>;
  let totalWords = 0;
  for (const sec of sections) {
    if (!sec) continue;
    const html = typeof sec.content === 'string' ? sec.content : typeof sec.descriptionHtml === 'string' ? sec.descriptionHtml : '';
    const text = [sec.title, sec.subtitle, sec.description, html.replace(/<[^>]+>/g, ' ')]
      .filter((v) => typeof v === 'string' && v.trim())
      .join(' ');
    if (text) {
      totalWords += text.trim().split(/\s+/).length;
    }
  }
  if (totalWords < 40) return undefined;
  return Math.max(1, Math.round(totalWords / 180));
}

export function isLegalSystemPage(page: PageBuilderConfig): boolean {
  const s = (page.slug || '').toLowerCase();
  const t = (page.pageTitle || '').toLowerCase();
  return (
    s.includes('privacy') ||
    s.includes('terms') ||
    s.includes('accessibility') ||
    s.includes('legal') ||
    t.includes('מדיניות פרטיות') ||
    t.includes('תנאי שימוש') ||
    t.includes('הצהרת נגישות')
  );
}

export function normalizePageToFeedItem(
  page: PageBuilderConfig,
  brandDna?: BrandDna | null
): UnifiedKoswebFeedItem | null {
  if (!page || !page.pageTitle) return null;
  if (page.isHomePage || (page.slug || '').toLowerCase() === 'home' || page.isArchivePage) {
    return null;
  }

  const category: PageCategory = getCategoryFromPage(page) || 'general';
  const catMeta = PAGE_CATEGORIES[category] || PAGE_CATEGORIES.general;
  const sectionsList = Object.values(page.sections || {}) as Array<Record<string, any>>;
  const heroSec = sectionsList.find((s) => s && s.type === 'hero');
  const rsvpSec = sectionsList.find((s) => s && s.type === 'eventRsvp');
  const pricingSec = sectionsList.find((s) => s && s.type === 'pricing');
  const kosvidioSec = sectionsList.find((s) => s && s.type === 'kosvidio');

  const imageUrl =
    heroSec?.imageSrc ||
    heroSec?.imageUrl ||
    page.seoSettings?.ogImage ||
    page.globalSettings?.siteLogoUrl ||
    undefined;

  const createdAtMs =
    parseTimestampMs(page.publishedAt) ||
    parseTimestampMs(page.updatedAt) ||
    parseTimestampMs(page.createdAt) ||
    parseTimestampMs(page.lastModified);

  const subtitle =
    heroSec?.subtitle ||
    page.seoSettings?.description ||
    page.globalSettings?.slogan ||
    brandDna?.identity?.companyName ||
    catMeta.shortLabel;

  let priceLabel: string | undefined;
  const firstTier = Array.isArray(pricingSec?.tiers) ? pricingSec.tiers[0] : undefined;
  if (firstTier?.price) {
    priceLabel = `${firstTier.price}${firstTier.currency || '₪'}`;
  }

  return {
    id: page.pageId,
    title: page.pageTitle,
    subtitle,
    description: page.seoSettings?.description || heroSec?.description,
    tag: catMeta.shortLabel,
    category,
    slug: page.slug || page.pageId,
    slugPrefix: catMeta.slugPrefixLower,
    linkUrl: buildCanonicalPageUrl(page),
    imageUrl,
    published: page.published !== false,
    createdAtMs,
    publishedAtFormatted: formatHebrewDate(createdAtMs),
    readingTimeMinutes: estimateReadingMinutes(page),
    viewsCount: page.viewsCount || 0,
    author: page.seoSettings?.author || brandDna?.identity?.companyName,
    priceLabel,
    eventDate: rsvpSec?.eventDate,
    eventTime: rsvpSec?.eventTime,
    locationName: rsvpSec?.locationName || rsvpSec?.locationAddress,
    youtubeId: kosvidioSec?.youtubeId,
    sourceType: 'page',
    rawPage: page,
  };
}

async function fetchTenantPagesCached(
  db?: Firestore | null,
  tenantId?: string,
  forceRefresh = false
): Promise<PageBuilderConfig[]> {
  const effTenant = tenantId || (typeof window !== 'undefined' ? resolveCurrentTenantId() : ROOT_TENANT_ID);
  const cached = tenantFeedCache.get(effTenant);
  const now = Date.now();

  if (!forceRefresh && cached && now - cached.timestamp < CACHE_TTL_MS) {
    return cached.pages;
  }

  const inflight = inflightPagesRequests.get(effTenant);
  if (!forceRefresh && inflight) {
    return inflight;
  }

  const req = pageBuilderFirestore
    .getAllPages(db || undefined, effTenant)
    .then((pages) => {
      tenantFeedCache.set(effTenant, {
        timestamp: Date.now(),
        pages,
        tubeItems: cached?.tubeItems,
      });
      inflightPagesRequests.delete(effTenant);
      return pages;
    })
    .catch((err) => {
      inflightPagesRequests.delete(effTenant);
      throw err;
    });

  inflightPagesRequests.set(effTenant, req);
  return req;
}

async function fetchKosTubeItems(
  db: Firestore | null | undefined,
  effTenant: string
): Promise<UnifiedKoswebFeedItem[]> {
  if (!db) return [];
  const items: UnifiedKoswebFeedItem[] = [];
  const seenYt = new Set<string>();
  const tenantPrefix = `tenants/${effTenant}`;

  try {
    const snap = await getDocs(collection(db, `${tenantPrefix}/${SYSTEM_COLLECTIONS.KOS_TUBE_PAGES}`));
    snap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, any>;
      const ytId = typeof d.youtubeId === 'string' ? d.youtubeId : '';
      if (ytId) seenYt.add(ytId);
      const slug = d.slug ? (String(d.slug).startsWith('/') ? String(d.slug) : `/${d.slug}`) : `/kosvidio/${docSnap.id}`;
      const ms = parseTimestampMs(d.createdAt || d.updatedAt);
      items.push({
        id: `tube_page_${docSnap.id}`,
        title: d.title || d.pageTitle || 'סרטון וידאו',
        subtitle: d.subtitle || d.description || 'מרכז הווידאו Kosvidio',
        description: d.description,
        tag: PAGE_CATEGORIES.youtube_post.shortLabel,
        category: 'youtube_post',
        slug: d.slug || docSnap.id,
        slugPrefix: 'kosvidio',
        linkUrl: slug,
        imageUrl: d.thumbnailUrl || (ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : undefined),
        published: d.published !== false,
        createdAtMs: ms,
        publishedAtFormatted: formatHebrewDate(ms),
        viewsCount: Number(d.viewsCount || 0),
        youtubeId: ytId || undefined,
        sourceType: 'kos_tube',
      });
    });
  } catch {
    // Collection may not exist for this tenant
  }

  try {
    const snap = await getDocs(collection(db, `${tenantPrefix}/${SYSTEM_COLLECTIONS.KOS_TUBE_VIDEOS}`));
    snap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, any>;
      const ytId = typeof d.youtubeId === 'string' ? d.youtubeId : '';
      if (ytId && seenYt.has(ytId)) return;
      if (ytId) seenYt.add(ytId);
      const ms = parseTimestampMs(d.createdAt || d.publishedAt);
      items.push({
        id: `tube_vid_${docSnap.id}`,
        title: d.title || 'סרטון וידאו',
        subtitle: d.channelTitle || d.description || 'Kosvidio',
        description: d.description,
        tag: PAGE_CATEGORIES.youtube_post.shortLabel,
        category: 'youtube_post',
        slug: `kosvidio-${docSnap.id}`,
        slugPrefix: 'kosvidio',
        linkUrl: d.slug ? (String(d.slug).startsWith('/') ? String(d.slug) : `/${d.slug}`) : `/kosvidio/${docSnap.id}`,
        imageUrl: d.thumbnailUrl || (ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : undefined),
        published: true,
        createdAtMs: ms,
        publishedAtFormatted: formatHebrewDate(ms),
        viewsCount: Number(d.viewsCount || 0),
        youtubeId: ytId || undefined,
        sourceType: 'kos_tube',
      });
    });
  } catch {
    // Collection may not exist for this tenant
  }

  return items;
}

export interface FetchKoswebFeedOptions {
  db?: Firestore | null;
  tenantId?: string;
  brandDna?: BrandDna | null;
  includeBrandServices?: boolean;
  includeBrandProducts?: boolean;
  includeKosTube?: boolean;
  includeLegalPages?: boolean;
  forceRefresh?: boolean;
}

export async function fetchKoswebDynamicFeed(
  options: FetchKoswebFeedOptions = {}
): Promise<UnifiedKoswebFeedItem[]> {
  const {
    db,
    tenantId,
    brandDna,
    includeBrandServices = false,
    includeBrandProducts = false,
    includeKosTube = false,
    includeLegalPages = false,
    forceRefresh = false,
  } = options;

  const effTenant = tenantId || (typeof window !== 'undefined' ? resolveCurrentTenantId() : ROOT_TENANT_ID);
  const pages = await fetchTenantPagesCached(db, effTenant, forceRefresh);

  const items: UnifiedKoswebFeedItem[] = [];
  const seenSlugs = new Set<string>();

  for (const page of pages) {
    if (!includeLegalPages && isLegalSystemPage(page)) continue;
    const normalized = normalizePageToFeedItem(page, brandDna);
    if (normalized) {
      items.push(normalized);
      seenSlugs.add(normalized.linkUrl.toLowerCase());
    }
  }

  if (includeKosTube) {
    const tubeItems = await fetchKosTubeItems(db, effTenant);
    for (const t of tubeItems) {
      if (!seenSlugs.has(t.linkUrl.toLowerCase())) {
        items.push(t);
        seenSlugs.add(t.linkUrl.toLowerCase());
      }
    }
  }

  if (includeBrandServices && brandDna?.ecosystem?.services?.length) {
    brandDna.ecosystem.services.forEach((srv: any, idx: number) => {
      if (!srv) return;
      const title = typeof srv === 'string' ? srv : srv.name || srv.title || `שירות ${idx + 1}`;
      const desc = typeof srv === 'string' ? '' : srv.description || srv.shortDescription || '';
      const rawSlug = typeof srv === 'string' ? '' : srv.linkedPageSlug || '';
      const linkUrl = rawSlug
        ? rawSlug.startsWith('/')
          ? rawSlug
          : `/${rawSlug}`
        : `/kosass/srv-${srv.id || idx + 1}`;
      if (seenSlugs.has(linkUrl.toLowerCase())) return;
      const imageUrl = typeof srv === 'string' ? undefined : srv.imageUrl || srv.galleryImages?.[0];
      items.push({
        id: `brand_srv_${srv.id || idx}`,
        title,
        subtitle: desc || brandDna.identity?.companyName || 'שירות מקצועי',
        description: desc,
        tag: PAGE_CATEGORIES.service_product.shortLabel,
        category: 'service_product',
        slug: linkUrl.replace(/^\//, ''),
        slugPrefix: 'kosass',
        linkUrl,
        imageUrl,
        published: true,
        createdAtMs: 0,
        viewsCount: 0,
        priceLabel: typeof srv === 'object' && srv.price ? `${srv.price}₪` : undefined,
        sourceType: 'brand_service',
      });
    });
  }

  if (includeBrandProducts && brandDna?.ecosystem?.products?.length) {
    brandDna.ecosystem.products.forEach((prod: any, idx: number) => {
      if (!prod) return;
      const title = typeof prod === 'string' ? prod : prod.name || prod.title || `מוצר ${idx + 1}`;
      const desc = typeof prod === 'string' ? '' : prod.description || '';
      const rawSlug = typeof prod === 'string' ? '' : prod.linkedPageSlug || '';
      const linkUrl = rawSlug
        ? rawSlug.startsWith('/')
          ? rawSlug
          : `/${rawSlug}`
        : `/koscheckout/prod-${prod.id || idx + 1}`;
      if (seenSlugs.has(linkUrl.toLowerCase())) return;
      items.push({
        id: `brand_prod_${prod.id || idx}`,
        title,
        subtitle: desc || brandDna.identity?.companyName || 'מוצר מותג',
        description: desc,
        tag: PAGE_CATEGORIES.checkout.shortLabel,
        category: 'checkout',
        slug: linkUrl.replace(/^\//, ''),
        slugPrefix: 'koscheckout',
        linkUrl,
        imageUrl: typeof prod === 'object' ? prod.imageUrl : undefined,
        published: true,
        createdAtMs: 0,
        viewsCount: 0,
        priceLabel: typeof prod === 'object' && prod.price ? `${prod.price}₪` : undefined,
        sourceType: 'brand_product',
      });
    });
  }

  return items;
}

export interface FilterAndSortOptions extends KoswebDynamicQueryConfig {
  onlyUpcomingEvents?: boolean;
}

export function filterAndSortFeedItems(
  items: UnifiedKoswebFeedItem[],
  options: FilterAndSortOptions = {}
): UnifiedKoswebFeedItem[] {
  const {
    selectedCategories,
    onlyPublished = true,
    sortBy = 'date-desc',
    maxItems,
    onlyUpcomingEvents = false,
  } = options;

  const hasCatFilter = Array.isArray(selectedCategories) && selectedCategories.length > 0;
  const nowMs = Date.now();

  let filtered = items.filter((item) => {
    if (onlyPublished && !item.published) return false;
    if (hasCatFilter && !selectedCategories!.includes(item.category)) return false;
    if (onlyUpcomingEvents && item.eventDate) {
      const evMs = Date.parse(item.eventDate);
      if (!Number.isNaN(evMs) && evMs < nowMs - 86_400_000) return false;
    }
    return true;
  });

  if (sortBy !== 'manual') {
    filtered = [...filtered].sort((a, b) => {
      switch (sortBy as DynamicFeedSortBy) {
        case 'date-desc':
          return b.createdAtMs - a.createdAtMs;
        case 'date-asc':
          return a.createdAtMs - b.createdAtMs;
        case 'title-asc':
          return a.title.localeCompare(b.title, 'he');
        case 'title-desc':
          return b.title.localeCompare(a.title, 'he');
        case 'views-desc':
          return b.viewsCount - a.viewsCount;
        case 'event-upcoming': {
          const aEv = a.eventDate ? Date.parse(a.eventDate) : Number.MAX_SAFE_INTEGER;
          const bEv = b.eventDate ? Date.parse(b.eventDate) : Number.MAX_SAFE_INTEGER;
          return (Number.isNaN(aEv) ? Number.MAX_SAFE_INTEGER : aEv) - (Number.isNaN(bEv) ? Number.MAX_SAFE_INTEGER : bEv);
        }
        default:
          return 0;
      }
    });
  }

  if (maxItems && maxItems > 0) {
    return filtered.slice(0, maxItems);
  }

  return filtered;
}

export function computeCategoryCounts(
  items: UnifiedKoswebFeedItem[],
  onlyPublished = true
): Record<PageCategory, number> {
  const counts: Record<PageCategory, number> = {
    info_content: 0,
    event: 0,
    checkout: 0,
    community: 0,
    fundraising: 0,
    course: 0,
    service_product: 0,
    youtube_post: 0,
    general: 0,
    home: 0,
  };

  for (const item of items) {
    if (onlyPublished && !item.published) continue;
    counts[item.category] = (counts[item.category] || 0) + 1;
  }
  return counts;
}

export function shouldHideEmptySection(
  rule: DynamicSectionVisibilityRule | undefined,
  itemCount: number
): boolean {
  return rule === 'when-has-items' && itemCount === 0;
}
