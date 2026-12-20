import { Firestore, collection, doc, getDocs, setDoc, deleteDoc } from 'firebase/firestore';
import { db as defaultFirestoreDb } from '../../../services/firebase';
import { BrandDna, TenantStylePreset } from '../../../core/contracts';
import { resolveCurrentTenantId, ROOT_TENANT_ID } from '../../../core/tenant/tenantResolver';
import {
  GlobalPageSettings,
  PageBuilderConfig,
  PageCategory,
  PageDesignSnapshot,
  SectionType,
} from '../types/pageBuilder.types';
import {
  applySectionDesignTemplate,
  extractSectionDesign,
} from '../types/sectionDesignTemplates';
import { createDynamicSectionConfig } from './brandSectionHydrator';
import { pageBuilderFirestore } from './pageBuilderFirestore';

const PUBLIC_PAGE_DESIGN_TEMPLATES_COLLECTION = 'tenants/_public/page_design_templates';
const LOCAL_CACHE_KEY = 'kosun_public_page_design_templates_cache';

function resolveDb(db?: Firestore | null): Firestore | null {
  return db || defaultFirestoreDb || null;
}

export interface PageTemplateSectionSlot {
  type: SectionType;
  slotIndex: number;
  slotKey: string; // e.g. "hero#0", "decorativeDivider#1"
}

export interface PageGlobalThemeTokens {
  theme?: GlobalPageSettings['theme'];
  layoutArchetype?: GlobalPageSettings['layoutArchetype'];
  headerLayout?: GlobalPageSettings['headerLayout'];
  headerSticky?: boolean;
  isHeaderVisible?: boolean;
  isFooterVisible?: boolean;
  primaryColor?: string;
  secondaryColor?: string;
  backgroundColor?: string;
  textColor?: string;
  textColorH1?: string;
  textColorH2?: string;
  textColorH3?: string;
  buttonBgColor?: string;
  buttonTextColor?: string;
  fontFamily?: string;
  borderRadius?: GlobalPageSettings['borderRadius'];
  buttonStyle?: GlobalPageSettings['buttonStyle'];
  customCss?: string;
}

export interface PublicPageDesignTemplate {
  id: string;
  name: string;
  description?: string;
  category?: PageCategory | 'all';
  stylePreset: TenantStylePreset;
  authorTenantId: string;
  authorName?: string;
  createdAt: string;
  updatedAt: string;
  isOfficial?: boolean;
  tags?: string[];
  globalTheme: PageGlobalThemeTokens;
  sectionOrder: PageTemplateSectionSlot[];
  sectionDesigns: Record<string, Record<string, any>>;
}

export interface ApplyPageTemplateOptions {
  colorMode?: 'keep_tenant_brand_colors' | 'template_colors';
  missingSectionBehavior?: 'skip' | 'create_with_brand_dna';
  extraSectionBehavior?: 'append_end' | 'hide';
  brandDna?: BrandDna | null;
  tenantId?: string;
}

export interface ApplyPageTemplateResult {
  updatedPage: PageBuilderConfig;
  snapshot: PageDesignSnapshot;
  stats: {
    matchedCount: number;
    createdCount: number;
    preservedExtraCount: number;
  };
}

const BRAND_COLOR_KEYS_TO_PRESERVE = new Set([
  'primaryColor',
  'secondaryColor',
  'accentColor',
  'primaryButtonColor',
  'secondaryButtonColor',
  'useBrandColors',
]);

function extractGlobalTheme(globalSettings?: GlobalPageSettings): PageGlobalThemeTokens {
  if (!globalSettings) return {};
  return {
    ...(globalSettings.theme !== undefined ? { theme: globalSettings.theme } : {}),
    ...(globalSettings.layoutArchetype !== undefined ? { layoutArchetype: globalSettings.layoutArchetype } : {}),
    ...(globalSettings.headerLayout !== undefined ? { headerLayout: globalSettings.headerLayout } : {}),
    ...(globalSettings.headerSticky !== undefined ? { headerSticky: globalSettings.headerSticky } : {}),
    ...(globalSettings.isHeaderVisible !== undefined ? { isHeaderVisible: globalSettings.isHeaderVisible } : {}),
    ...(globalSettings.isFooterVisible !== undefined ? { isFooterVisible: globalSettings.isFooterVisible } : {}),
    ...(globalSettings.primaryColor !== undefined ? { primaryColor: globalSettings.primaryColor } : {}),
    ...(globalSettings.secondaryColor !== undefined ? { secondaryColor: globalSettings.secondaryColor } : {}),
    ...(globalSettings.backgroundColor !== undefined ? { backgroundColor: globalSettings.backgroundColor } : {}),
    ...(globalSettings.textColor !== undefined ? { textColor: globalSettings.textColor } : {}),
    ...(globalSettings.textColorH1 !== undefined ? { textColorH1: globalSettings.textColorH1 } : {}),
    ...(globalSettings.textColorH2 !== undefined ? { textColorH2: globalSettings.textColorH2 } : {}),
    ...(globalSettings.textColorH3 !== undefined ? { textColorH3: globalSettings.textColorH3 } : {}),
    ...(globalSettings.buttonBgColor !== undefined ? { buttonBgColor: globalSettings.buttonBgColor } : {}),
    ...(globalSettings.buttonTextColor !== undefined ? { buttonTextColor: globalSettings.buttonTextColor } : {}),
    ...(globalSettings.fontFamily !== undefined ? { fontFamily: globalSettings.fontFamily } : {}),
    ...(globalSettings.borderRadius !== undefined ? { borderRadius: globalSettings.borderRadius } : {}),
    ...(globalSettings.buttonStyle !== undefined ? { buttonStyle: globalSettings.buttonStyle } : {}),
    ...(globalSettings.customCss !== undefined ? { customCss: globalSettings.customCss } : {}),
  };
}

/**
 * Extracts a pure, content-free PublicPageDesignTemplate from an existing PageBuilderConfig.
 */
export function extractPageDesignTemplate(
  page: PageBuilderConfig,
  params: {
    name: string;
    description?: string;
    category?: PageCategory | 'all';
    stylePreset?: TenantStylePreset;
    authorTenantId?: string;
    authorName?: string;
    tags?: string[];
  }
): PublicPageDesignTemplate {
  const effTenant =
    params.authorTenantId ||
    (typeof window !== 'undefined' ? resolveCurrentTenantId() : ROOT_TENANT_ID) ||
    ROOT_TENANT_ID;
  const nowIso = new Date().toISOString();
  const resolvedPreset: TenantStylePreset =
    params.stylePreset ||
    (['standard', 'feminine', 'masculine', 'spiritual', 'sharp', 'analytical'].includes(
      String(page.globalSettings?.theme || '')
    )
      ? (page.globalSettings?.theme as TenantStylePreset)
      : 'standard');

  const typeCounts: Record<string, number> = {};
  const sectionOrder: PageTemplateSectionSlot[] = [];
  const sectionDesigns: Record<string, Record<string, any>> = {};

  const orderedIds =
    page.sectionOrder && page.sectionOrder.length > 0
      ? page.sectionOrder
      : Object.keys(page.sections || {});

  for (const secId of orderedIds) {
    const sec = page.sections?.[secId];
    if (!sec || !sec.type) continue;
    const secType = sec.type as SectionType;
    const slotIndex = typeCounts[secType] || 0;
    typeCounts[secType] = slotIndex + 1;
    const slotKey = `${secType}#${slotIndex}`;

    sectionOrder.push({ type: secType, slotIndex, slotKey });
    sectionDesigns[slotKey] = extractSectionDesign(sec, resolvedPreset);
  }

  return {
    id: `ptpl_${resolvedPreset}_${Date.now()}`,
    name: params.name.trim() || page.pageTitle || 'תבנית עיצוב עמוד',
    description: params.description?.trim() || '',
    category: params.category || page.pageCategory || 'all',
    stylePreset: resolvedPreset,
    authorTenantId: effTenant,
    authorName: params.authorName || effTenant,
    createdAt: nowIso,
    updatedAt: nowIso,
    isOfficial: effTenant === ROOT_TENANT_ID || effTenant === '_master',
    tags: params.tags || [],
    globalTheme: extractGlobalTheme(page.globalSettings),
    sectionOrder,
    sectionDesigns,
  };
}

/**
 * Applies a PublicPageDesignTemplate onto a target PageBuilderConfig:
 * - Preserves all existing tenant content (titles, texts, items, media, forms).
 * - Reorders sections according to template.sectionOrder.
 * - Merges per-section design tokens without overwriting content.
 * - Creates an automatic PageDesignSnapshot for safe rollback.
 */
export function applyPageDesignTemplateToPage(
  page: PageBuilderConfig,
  template: PublicPageDesignTemplate,
  options: ApplyPageTemplateOptions = {}
): ApplyPageTemplateResult {
  const {
    colorMode = 'keep_tenant_brand_colors',
    missingSectionBehavior = 'skip',
    extraSectionBehavior = 'append_end',
    brandDna,
    tenantId,
  } = options;

  const now = new Date();
  const formattedDate = now.toLocaleDateString('he-IL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const snapshot: PageDesignSnapshot = {
    id: `snap_ptpl_${Date.now()}`,
    timestamp: now.toISOString(),
    createdAtFormatted: formattedDate,
    label: `לפני החלת תבנית עיצוב: ${template.name}`,
    preset: template.stylePreset || (page.globalSettings?.theme as string) || 'standard',
    sections: JSON.parse(JSON.stringify(page.sections || {})),
    theme: page.globalSettings?.theme,
  };

  const existingSections = { ...(page.sections || {}) };
  const currentOrder =
    page.sectionOrder && page.sectionOrder.length > 0
      ? page.sectionOrder
      : Object.keys(existingSections);

  const nextSections: Record<string, any> = {};
  const nextOrder: string[] = [];
  const processedKeys = new Set<string>();

  let matchedCount = 0;
  let createdCount = 0;
  let preservedExtraCount = 0;

  for (const slot of template.sectionOrder || []) {
    // Find first unmatched existing section of this type (respecting current order first)
    let matchingKey = currentOrder.find(
      (k) => !processedKeys.has(k) && existingSections[k]?.type === slot.type
    );
    if (!matchingKey) {
      matchingKey = Object.keys(existingSections).find(
        (k) => !processedKeys.has(k) && existingSections[k]?.type === slot.type
      );
    }

    const rawTemplateDesign = template.sectionDesigns?.[slot.slotKey] || {};
    const templateDesign =
      colorMode === 'keep_tenant_brand_colors'
        ? Object.fromEntries(
            Object.entries(rawTemplateDesign).filter(([k]) => !BRAND_COLOR_KEYS_TO_PRESERVE.has(k))
          )
        : rawTemplateDesign;

    if (matchingKey) {
      processedKeys.add(matchingKey);
      const merged = applySectionDesignTemplate(
        JSON.parse(JSON.stringify(existingSections[matchingKey])),
        templateDesign
      );
      nextSections[matchingKey] = merged;
      nextOrder.push(matchingKey);
      matchedCount++;
    } else if (slot.type === 'decorativeDivider' || missingSectionBehavior === 'create_with_brand_dna') {
      try {
        const freshSec = createDynamicSectionConfig(slot.type, brandDna, undefined, tenantId);
        const newKey = freshSec.id || `${slot.type}_${Date.now()}_${slot.slotIndex}`;
        freshSec.id = newKey;
        const merged = applySectionDesignTemplate(freshSec, templateDesign);
        nextSections[newKey] = merged;
        nextOrder.push(newKey);
        createdCount++;
      } catch (err) {
        console.warn(`[applyPageDesignTemplateToPage] Failed to create missing section ${slot.type}`, err);
      }
    }
  }

  // Preserve any existing sections in target page that weren't part of the template
  for (const key of currentOrder) {
    if (!processedKeys.has(key) && existingSections[key]) {
      const cloned = JSON.parse(JSON.stringify(existingSections[key]));
      if (extraSectionBehavior === 'hide') {
        cloned.visible = false;
      }
      nextSections[key] = cloned;
      nextOrder.push(key);
      processedKeys.add(key);
      preservedExtraCount++;
    }
  }
  for (const key of Object.keys(existingSections)) {
    if (!processedKeys.has(key) && existingSections[key]) {
      const cloned = JSON.parse(JSON.stringify(existingSections[key]));
      if (extraSectionBehavior === 'hide') {
        cloned.visible = false;
      }
      nextSections[key] = cloned;
      nextOrder.push(key);
      processedKeys.add(key);
      preservedExtraCount++;
    }
  }

  // Merge GlobalPageSettings (preserving tenant identity, contact info, analytics, navLinks)
  const tplGlobal = template.globalTheme || {};
  const nextGlobalSettings: GlobalPageSettings = {
    ...(page.globalSettings || {}),
    ...(tplGlobal.theme !== undefined ? { theme: tplGlobal.theme } : {}),
    ...(tplGlobal.layoutArchetype !== undefined ? { layoutArchetype: tplGlobal.layoutArchetype } : {}),
    ...(tplGlobal.headerLayout !== undefined ? { headerLayout: tplGlobal.headerLayout } : {}),
    ...(tplGlobal.headerSticky !== undefined ? { headerSticky: tplGlobal.headerSticky } : {}),
    ...(tplGlobal.isHeaderVisible !== undefined ? { isHeaderVisible: tplGlobal.isHeaderVisible } : {}),
    ...(tplGlobal.isFooterVisible !== undefined ? { isFooterVisible: tplGlobal.isFooterVisible } : {}),
    ...(tplGlobal.fontFamily !== undefined ? { fontFamily: tplGlobal.fontFamily } : {}),
    ...(tplGlobal.borderRadius !== undefined ? { borderRadius: tplGlobal.borderRadius } : {}),
    ...(tplGlobal.buttonStyle !== undefined ? { buttonStyle: tplGlobal.buttonStyle } : {}),
    ...(tplGlobal.customCss !== undefined ? { customCss: tplGlobal.customCss } : {}),
  };

  if (colorMode === 'template_colors') {
    if (tplGlobal.primaryColor !== undefined) nextGlobalSettings.primaryColor = tplGlobal.primaryColor;
    if (tplGlobal.secondaryColor !== undefined) nextGlobalSettings.secondaryColor = tplGlobal.secondaryColor;
    if (tplGlobal.backgroundColor !== undefined) nextGlobalSettings.backgroundColor = tplGlobal.backgroundColor;
    if (tplGlobal.textColor !== undefined) nextGlobalSettings.textColor = tplGlobal.textColor;
    if (tplGlobal.textColorH1 !== undefined) nextGlobalSettings.textColorH1 = tplGlobal.textColorH1;
    if (tplGlobal.textColorH2 !== undefined) nextGlobalSettings.textColorH2 = tplGlobal.textColorH2;
    if (tplGlobal.textColorH3 !== undefined) nextGlobalSettings.textColorH3 = tplGlobal.textColorH3;
    if (tplGlobal.buttonBgColor !== undefined) nextGlobalSettings.buttonBgColor = tplGlobal.buttonBgColor;
    if (tplGlobal.buttonTextColor !== undefined) nextGlobalSettings.buttonTextColor = tplGlobal.buttonTextColor;
  }

  const updatedPage: PageBuilderConfig = {
    ...page,
    sections: nextSections,
    sectionOrder: nextOrder,
    globalSettings: nextGlobalSettings,
    designSnapshots: [snapshot, ...(page.designSnapshots || [])],
    lastModified: Date.now(),
  };

  return {
    updatedPage,
    snapshot,
    stats: {
      matchedCount,
      createdCount,
      preservedExtraCount,
    },
  };
}

/**
 * Applies a PublicPageDesignTemplate to all pages (or only home page) of a tenant.
 */
export async function applyPageDesignTemplateToTenant(
  db: Firestore | null,
  tenantId: string,
  template: PublicPageDesignTemplate,
  options: ApplyPageTemplateOptions & { scope?: 'all_pages' | 'home_only' } = {}
): Promise<{ updatedCount: number; pages: PageBuilderConfig[] }> {
  const allPages = await pageBuilderFirestore.getAllPages(db, tenantId);
  const scope = options.scope || 'home_only';
  const targetPages =
    scope === 'home_only'
      ? allPages.filter((p) => p.isHomePage || p.slug === 'home' || p.pageCategory === 'home')
      : allPages;

  const updatedPages: PageBuilderConfig[] = [];

  for (const page of targetPages) {
    const { updatedPage } = applyPageDesignTemplateToPage(page, template, {
      ...options,
      tenantId,
    });
    await pageBuilderFirestore.savePage(updatedPage, db, tenantId);
    updatedPages.push(updatedPage);
  }

  if (typeof window !== 'undefined' && updatedPages.length > 0) {
    const activePage = updatedPages.find((p) => p.isHomePage) || updatedPages[0];
    window.dispatchEvent(
      new CustomEvent('kos_page_sections_updated', {
        detail: {
          sections: activePage?.sections,
          preset: template.stylePreset,
          globalSettings: activePage?.globalSettings,
          tenantId,
          allPagesUpdated: scope === 'all_pages',
        },
      })
    );
  }

  return { updatedCount: updatedPages.length, pages: updatedPages };
}

export class PageDesignTemplateRepository {
  static async saveTemplate(
    page: PageBuilderConfig,
    params: {
      name: string;
      description?: string;
      category?: PageCategory | 'all';
      stylePreset?: TenantStylePreset;
      authorTenantId?: string;
      authorName?: string;
      tags?: string[];
    },
    firestoreDb?: Firestore | null
  ): Promise<PublicPageDesignTemplate> {
    const db = resolveDb(firestoreDb);
    const template = extractPageDesignTemplate(page, params);

    if (db) {
      try {
        const docRef = doc(db, PUBLIC_PAGE_DESIGN_TEMPLATES_COLLECTION, template.id);
        await setDoc(docRef, template, { merge: true });
      } catch (err) {
        console.error('[PageDesignTemplateRepository] Firestore save failed:', err);
        throw err;
      }
    }

    this.saveToLocalCache(template);
    return template;
  }

  static async getTemplates(
    filters?: {
      stylePreset?: TenantStylePreset;
      category?: PageCategory | 'all';
    },
    firestoreDb?: Firestore | null
  ): Promise<PublicPageDesignTemplate[]> {
    const db = resolveDb(firestoreDb);
    let results: PublicPageDesignTemplate[] = [];

    if (db) {
      try {
        const colRef = collection(db, PUBLIC_PAGE_DESIGN_TEMPLATES_COLLECTION);
        const snap = await getDocs(colRef);
        snap.forEach((d) => {
          results.push(d.data() as PublicPageDesignTemplate);
        });
      } catch (err) {
        console.warn('[PageDesignTemplateRepository] Firestore getDocs failed, using local cache:', err);
        results = this.loadFromLocalCache();
      }
    } else {
      results = this.loadFromLocalCache();
    }

    if (filters?.stylePreset) {
      results = results.filter((t) => t.stylePreset === filters.stylePreset);
    }
    if (filters?.category && filters.category !== 'all') {
      results = results.filter((t) => !t.category || t.category === 'all' || t.category === filters.category);
    }

    return results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  static async deleteTemplate(templateId: string, firestoreDb?: Firestore | null): Promise<boolean> {
    const db = resolveDb(firestoreDb);
    if (db) {
      try {
        const docRef = doc(db, PUBLIC_PAGE_DESIGN_TEMPLATES_COLLECTION, templateId);
        await deleteDoc(docRef);
      } catch (err) {
        console.error('[PageDesignTemplateRepository] Firestore delete failed:', err);
        throw err;
      }
    }
    this.removeFromLocalCache(templateId);
    return true;
  }

  private static loadFromLocalCache(): PublicPageDesignTemplate[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(LOCAL_CACHE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  private static saveToLocalCache(item: PublicPageDesignTemplate): void {
    if (typeof window === 'undefined') return;
    try {
      const list = this.loadFromLocalCache().filter((i) => i.id !== item.id);
      list.unshift(item);
      localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(list.slice(0, 50)));
    } catch {
      // ignore storage quota errors
    }
  }

  private static removeFromLocalCache(id: string): void {
    if (typeof window === 'undefined') return;
    try {
      const list = this.loadFromLocalCache().filter((i) => i.id !== id);
      localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(list));
    } catch {
      // ignore
    }
  }
}
