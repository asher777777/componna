import * as admin from 'firebase-admin';
import { GoogleGenerativeAI } from '@google/generative-ai';

export type WebStylePresetKey =
  | 'standard'
  | 'feminine'
  | 'masculine'
  | 'spiritual'
  | 'sharp'
  | 'analytical';

export interface WebPageSummary {
  id: string;
  title: string;
  slug: string;
  category?: string;
}

export interface WebSectionItemSummary {
  index: number;
  id: string;
  title: string;
  body: string;
}

export interface WebSectionSummary {
  id: string;
  type: string;
  labelHe: string;
  titlePreview: string;
  visible: boolean;
}

const SECTION_TYPE_LABELS_HE: Record<string, string> = {
  hero: 'Hero (כותרת ראשית ותמונה)',
  services: 'שירותים',
  servicesGrid: 'גריד שירותים',
  articlesListing: 'כתבות / קורסים',
  dynamicListing: 'ליסטינג עמודים ומידע',
  faq: 'שאלות ותשובות',
  contact: 'טופס השארת פרטים',
  smartForm: 'טופס חכם',
  pricing: 'מחירון וחבילות',
  testimonials: 'המלצות לקוחות',
  statsBento: 'מדדים והישגים',
  richContent: 'תוכן חופשי',
  videoBanner: 'באנר וידאו',
  videoGallery: 'גלריית וידאו',
  customHtml: 'קוד HTML מותאם',
};

const PRESET_COLORS: Record<
  WebStylePresetKey,
  { primary: string; secondary: string; bg: string; text: string; radius: string; labelHe: string }
> = {
  standard: { primary: '#6366f1', secondary: '#0ea5e9', bg: '#ffffff', text: '#0f172a', radius: 'md', labelHe: 'סטנדרטי ומאוזן' },
  feminine: { primary: '#ec4899', secondary: '#f43f5e', bg: '#fff1f2', text: '#4c0519', radius: 'full', labelHe: 'נשי ורך' },
  masculine: { primary: '#2563eb', secondary: '#0284c7', bg: '#0f172a', text: '#f8fafc', radius: 'md', labelHe: 'גברי ועוצמתי' },
  spiritual: { primary: '#8b5cf6', secondary: '#d946ef', bg: '#faf5ff', text: '#2e1065', radius: 'lg', labelHe: 'רוחני ועדין' },
  sharp: { primary: '#06b6d4', secondary: '#0891b2', bg: '#05070a', text: '#ecfeff', radius: 'none', labelHe: 'חד וטכנולוגי' },
  analytical: { primary: '#10b981', secondary: '#06b6d4', bg: '#ecfdf5', text: '#064e3b', radius: 'sm', labelHe: 'אנליטי ומדעי' },
};

const PAGE_COLLECTIONS = ['kos_web_ai_documents', 'mod_pages_documents', 'pages', 'mod_kos_tube_pages'] as const;

async function resolvePageDocRef(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string
): Promise<{ docRef: admin.firestore.DocumentReference; snap: admin.firestore.DocumentSnapshot }> {
  for (const col of PAGE_COLLECTIONS) {
    const docRef = db.collection('tenants').doc(tenantId).collection(col).doc(pageId);
    const snap = await docRef.get();
    if (snap.exists) return { docRef, snap };
  }
  const fallbackRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc(pageId);
  const fallbackSnap = await fallbackRef.get();
  return { docRef: fallbackRef, snap: fallbackSnap };
}

export async function listTenantWebPages(
  db: admin.firestore.Firestore,
  tenantId: string
): Promise<WebPageSummary[]> {
  const snaps = await Promise.all(
    PAGE_COLLECTIONS.map((col) =>
      db.collection('tenants').doc(tenantId).collection(col).limit(100).get()
    )
  );

  const seenIds = new Set<string>();
  const pages: WebPageSummary[] = [];
  for (const snap of snaps) {
    snap.forEach((d) => {
      if (seenIds.has(d.id)) return;
      seenIds.add(d.id);
      const data = d.data() || {};
      pages.push({
        id: d.id,
        title: String(data.pageTitle || data.title || (d.id === 'home' ? 'עמוד הבית' : d.id)),
        slug: String(data.slug || d.id),
        category: String(data.category || data.pageCategory || '').trim() || undefined,
      });
    });
  }

  pages.sort((a, b) => {
    if (a.id === 'home' || a.slug === 'home') return -1;
    if (b.id === 'home' || b.slug === 'home') return 1;
    return a.title.localeCompare(b.title, 'he');
  });

  return pages.slice(0, 40);
}

export async function getWebPageSectionsSummary(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string
): Promise<WebSectionSummary[]> {
  const { snap } = await resolvePageDocRef(db, tenantId, pageId);

  if (!snap.exists) return [];
  const data = snap.data() || {};
  const sections = (data.sections || {}) as Record<string, any>;
  const order: string[] = Array.isArray(data.sectionOrder)
    ? data.sectionOrder
    : Object.keys(sections);

  return order
    .filter((id) => Boolean(sections[id]))
    .map((id) => {
      const sec = sections[id];
      const type = String(sec.type || id);
      const labelHe = SECTION_TYPE_LABELS_HE[type] || type;
      const titlePreview = String(sec.title || sec.headline || sec.badge || '').trim().slice(0, 28);
      return {
        id,
        type,
        labelHe,
        titlePreview,
        visible: sec.isVisible !== false && sec.hidden !== true,
      };
    });
}

async function mutatePageWithSnapshot(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  labelHe: string,
  mutator: (pageData: Record<string, any>) => Record<string, any>
): Promise<{ success: boolean; error?: string }> {
  const { docRef, snap } = await resolvePageDocRef(db, tenantId, pageId);
  if (!snap.exists) {
    return { success: false, error: 'העמוד לא נמצא במערכת.' };
  }

  const prev = snap.data() || {};
  const prevSnapshots: any[] = Array.isArray(prev.designSnapshots) ? prev.designSnapshots : [];
  const newSnapshot = {
    id: `snap_${Date.now()}`,
    labelHe,
    createdAtIso: new Date().toISOString(),
    sectionOrder: Array.isArray(prev.sectionOrder) ? prev.sectionOrder : [],
    sections: prev.sections || {},
    globalSettings: prev.globalSettings || {},
  };

  const nextData = mutator({
    ...prev,
    sections: { ...(prev.sections || {}) },
    sectionOrder: Array.isArray(prev.sectionOrder) ? [...prev.sectionOrder] : Object.keys(prev.sections || {}),
    globalSettings: { ...(prev.globalSettings || {}) },
  });

  await docRef.set(
    {
      ...nextData,
      designSnapshots: [newSnapshot, ...prevSnapshots].slice(0, 5),
      updatedAtIso: new Date().toISOString(),
    },
    { merge: true }
  );

  return { success: true };
}

export async function restoreLastWebPageSnapshot(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string
): Promise<{ success: boolean; restoredLabel?: string }> {
  const { docRef, snap } = await resolvePageDocRef(db, tenantId, pageId);
  if (!snap.exists) return { success: false };
  const data = snap.data() || {};
  const snapshots: any[] = Array.isArray(data.designSnapshots) ? data.designSnapshots : [];
  if (snapshots.length === 0) return { success: false };

  const [latest, ...rest] = snapshots;
  await docRef.set(
    {
      sectionOrder: latest.sectionOrder || data.sectionOrder,
      sections: latest.sections || data.sections,
      globalSettings: latest.globalSettings || data.globalSettings,
      designSnapshots: rest,
      updatedAtIso: new Date().toISOString(),
    },
    { merge: true }
  );
  return { success: true, restoredLabel: latest.labelHe || 'גרסה קודמת' };
}

export async function updateSectionTextField(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  sectionId: string,
  field: 'title' | 'subtitle' | 'ctaText',
  value: string
): Promise<{ success: boolean }> {
  return mutatePageWithSnapshot(db, tenantId, pageId, `עדכון ${field} באזור ${sectionId}`, (page) => {
    const sec = { ...(page.sections[sectionId] || {}) };
    sec[field] = value;
    if (field === 'ctaText' && sec.primaryButton) {
      sec.primaryButton = { ...sec.primaryButton, text: value };
    }
    page.sections[sectionId] = sec;
    return page;
  });
}

export async function updateSectionImageFromWhatsApp(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  sectionId: string,
  imageUrl: string
): Promise<{ success: boolean }> {
  return mutatePageWithSnapshot(db, tenantId, pageId, `עדכון תמונה באזור ${sectionId}`, (page) => {
    const sec = { ...(page.sections[sectionId] || {}) };
    if (sec.type === 'hero') {
      sec.bgImageUrl = imageUrl;
      sec.imageUrl = imageUrl;
    } else {
      sec.bgMediaUrl = imageUrl;
      sec.imageUrl = imageUrl;
    }
    page.sections[sectionId] = sec;
    return page;
  });
}

export async function appendItemToSection(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  sectionId: string,
  itemTitle: string,
  itemBody: string
): Promise<{ success: boolean }> {
  return mutatePageWithSnapshot(db, tenantId, pageId, `הוספת פריט באזור ${sectionId}`, (page) => {
    const sec = { ...(page.sections[sectionId] || {}) };
    const id = `wa_${Date.now()}`;
    if (sec.type === 'faq') {
      const prevFaqs = Array.isArray(sec.faqs) ? sec.faqs : Array.isArray(sec.items) ? sec.items : [];
      const nextItem = { id, question: itemTitle, answer: itemBody };
      sec.faqs = [...prevFaqs, nextItem];
      if (Array.isArray(sec.items)) sec.items = [...sec.items, nextItem];
    } else {
      const prevItems = Array.isArray(sec.items) ? sec.items : [];
      sec.items = [
        ...prevItems,
        {
          id,
          title: itemTitle,
          description: itemBody,
          subtitle: itemBody,
        },
      ];
    }
    page.sections[sectionId] = sec;
    return page;
  });
}

export async function applyStylePresetFromWhatsApp(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  sectionId: string | 'ALL',
  presetKey: WebStylePresetKey
): Promise<{ success: boolean; presetLabelHe: string }> {
  const tokens = PRESET_COLORS[presetKey];
  const res = await mutatePageWithSnapshot(
    db,
    tenantId,
    pageId,
    `סגנון ${tokens.labelHe}`,
    (page) => {
      const targetIds = sectionId === 'ALL' ? Object.keys(page.sections) : [sectionId];
      for (const sid of targetIds) {
        const sec = { ...(page.sections[sid] || {}) };
        sec.stylePreset = presetKey;
        sec.accentColor = tokens.primary;
        sec.cardCtaBgColor = tokens.primary;
        if (sectionId !== 'ALL') {
          sec.backgroundColor = tokens.bg;
          sec.titleColor = tokens.text;
        }
        page.sections[sid] = sec;
      }
      if (sectionId === 'ALL') {
        page.globalSettings = {
          ...(page.globalSettings || {}),
          primaryColor: tokens.primary,
          secondaryColor: tokens.secondary,
          buttonBgColor: tokens.primary,
          borderRadius: tokens.radius,
          defaultStylePreset: presetKey,
        };
      }
      return page;
    }
  );
  return { success: res.success, presetLabelHe: tokens.labelHe };
}

export async function updateSectionLayoutFromWhatsApp(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  sectionId: string,
  layoutMode: 'grid-3' | 'grid-2' | 'bento-showcase' | 'list'
): Promise<{ success: boolean }> {
  return mutatePageWithSnapshot(db, tenantId, pageId, `פריסה ${layoutMode}`, (page) => {
    const sec = { ...(page.sections[sectionId] || {}) };
    sec.layout = layoutMode;
    sec.gridColumns = layoutMode === 'grid-2' ? 2 : layoutMode === 'list' ? 1 : 3;
    page.sections[sectionId] = sec;
    return page;
  });
}

export async function updateSectionColorSchemeFromWhatsApp(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  sectionId: string,
  scheme: 'light' | 'dark_luxury' | 'brand_primary'
): Promise<{ success: boolean }> {
  const [modSnap, setSnap] = await Promise.all([
    db.doc(`tenants/${tenantId}/mod_brand_dna/main`).get(),
    db.doc(`tenants/${tenantId}/settings/brand_dna`).get(),
  ]);
  const dna = (modSnap.exists ? modSnap.data() : setSnap.exists ? setSnap.data() : null) as any;
  const brandPrimary = dna?.designTokens?.primaryColor || '#2563eb';
  const brandSecondary = dna?.designTokens?.secondaryColor || '#0f172a';

  return mutatePageWithSnapshot(db, tenantId, pageId, `צבעי ${scheme}`, (page) => {
    const sec = { ...(page.sections[sectionId] || {}) };
    if (scheme === 'light') {
      sec.backgroundColor = '#ffffff';
      sec.titleColor = '#0f172a';
      sec.accentColor = brandPrimary;
    } else if (scheme === 'dark_luxury') {
      sec.backgroundColor = '#07111f';
      sec.titleColor = '#f8fafc';
      sec.accentColor = '#fbbf24';
    } else {
      sec.backgroundColor = brandSecondary;
      sec.titleColor = '#ffffff';
      sec.accentColor = brandPrimary;
    }
    page.sections[sectionId] = sec;
    return page;
  });
}

export async function reorderOrToggleSectionFromWhatsApp(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  sectionId: string,
  op: 'move_up' | 'move_down' | 'toggle_visibility'
): Promise<{ success: boolean; messageHe: string }> {
  let messageHe = 'השינוי נשמר.';
  const res = await mutatePageWithSnapshot(db, tenantId, pageId, `סידור אזור ${sectionId}`, (page) => {
    const order: string[] = [...page.sectionOrder];
    const idx = order.indexOf(sectionId);
    if (op === 'move_up' && idx > 0) {
      [order[idx - 1], order[idx]] = [order[idx], order[idx - 1]];
      page.sectionOrder = order;
      messageHe = '⬆️ האזור הועלה מיקום אחד למעלה בעמוד.';
    } else if (op === 'move_down' && idx >= 0 && idx < order.length - 1) {
      [order[idx], order[idx + 1]] = [order[idx + 1], order[idx]];
      page.sectionOrder = order;
      messageHe = '⬇️ האזור הורד מיקום אחד למטה בעמוד.';
    } else if (op === 'toggle_visibility') {
      const sec = { ...(page.sections[sectionId] || {}) };
      const nextVisible = sec.isVisible === false || sec.hidden === true;
      sec.isVisible = nextVisible;
      sec.hidden = !nextVisible;
      page.sections[sectionId] = sec;
      messageHe = nextVisible ? '👁️ האזור הוצג בעמוד.' : '🙈 האזור הוסתר מהעמוד.';
    }
    return page;
  });
  return { success: res.success, messageHe };
}

export async function rewriteSectionTitleWithMinimalTokens(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  sectionId: string,
  geminiKey: string
): Promise<{ success: boolean; newTitle?: string }> {
  if (!geminiKey) return { success: false };
  const { snap } = await resolvePageDocRef(db, tenantId, pageId);
  if (!snap.exists) return { success: false };
  const sec = (snap.data()?.sections || {})[sectionId] || {};
  const currentTitle = String(sec.title || sec.headline || '').trim() || 'שירותי העסק';

  const genAI = new GoogleGenerativeAI(geminiKey);
  for (const modelName of ['gemini-3.8-flash-lite', 'gemini-3.8-flash']) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          maxOutputTokens: 160,
          temperature: 0.5,
          thinkingConfig: { thinkingBudget: 0 },
        } as any,
      });
      const res = await model.generateContent(
        `שכתב לכותרת שיווקית חדה וקצרה בעברית (עד 8 מילים, ללא מרכאות): ${currentTitle}`
      );
      const nextTitle = res.response.text().trim().replace(/^["']|["']$/g, '');
      if (nextTitle) {
        await updateSectionTextField(db, tenantId, pageId, sectionId, 'title', nextTitle);
        return { success: true, newTitle: nextTitle };
      }
    } catch {
      // Fallback to next authorized model
    }
  }
  return { success: false };
}

export async function listSectionItems(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  sectionId: string
): Promise<WebSectionItemSummary[]> {
  const { snap } = await resolvePageDocRef(db, tenantId, pageId);
  if (!snap.exists) return [];
  const sec = (snap.data()?.sections || {})[sectionId] || {};
  const rawList: any[] =
    sec.type === 'faq'
      ? Array.isArray(sec.faqs)
        ? sec.faqs
        : Array.isArray(sec.items)
        ? sec.items
        : []
      : Array.isArray(sec.items)
      ? sec.items
      : [];

  return rawList.map((item, idx) => ({
    index: idx,
    id: String(item?.id || `item_${idx}`),
    title: String(item?.title || item?.question || item?.name || `פריט ${idx + 1}`).trim(),
    body: String(item?.description || item?.subtitle || item?.answer || item?.price || '').trim(),
  }));
}

export async function updateSectionItemByIndex(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  sectionId: string,
  itemIndex: number,
  nextTitle: string,
  nextBody: string
): Promise<{ success: boolean }> {
  return mutatePageWithSnapshot(db, tenantId, pageId, `עדכון פריט באזור ${sectionId}`, (page) => {
    const sec = { ...(page.sections[sectionId] || {}) };
    if (sec.type === 'faq') {
      const list = Array.isArray(sec.faqs) ? [...sec.faqs] : Array.isArray(sec.items) ? [...sec.items] : [];
      if (itemIndex >= 0 && itemIndex < list.length) {
        list[itemIndex] = { ...list[itemIndex], question: nextTitle, answer: nextBody };
        sec.faqs = list;
        if (Array.isArray(sec.items)) sec.items = list;
      }
    } else {
      const list = Array.isArray(sec.items) ? [...sec.items] : [];
      if (itemIndex >= 0 && itemIndex < list.length) {
        list[itemIndex] = {
          ...list[itemIndex],
          title: nextTitle,
          description: nextBody,
          subtitle: nextBody,
        };
        sec.items = list;
      }
    }
    page.sections[sectionId] = sec;
    return page;
  });
}

export async function deleteSectionItemByIndex(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  sectionId: string,
  itemIndex: number
): Promise<{ success: boolean }> {
  return mutatePageWithSnapshot(db, tenantId, pageId, `מחיקת פריט באזור ${sectionId}`, (page) => {
    const sec = { ...(page.sections[sectionId] || {}) };
    if (sec.type === 'faq') {
      const list = Array.isArray(sec.faqs) ? [...sec.faqs] : Array.isArray(sec.items) ? [...sec.items] : [];
      if (itemIndex >= 0 && itemIndex < list.length) {
        list.splice(itemIndex, 1);
        sec.faqs = list;
        if (Array.isArray(sec.items)) sec.items = list;
      }
    } else {
      const list = Array.isArray(sec.items) ? [...sec.items] : [];
      if (itemIndex >= 0 && itemIndex < list.length) {
        list.splice(itemIndex, 1);
        sec.items = list;
      }
    }
    page.sections[sectionId] = sec;
    return page;
  });
}

export async function addSectionToPageFromWhatsApp(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  sectionType: 'services' | 'faq' | 'richContent' | 'testimonials' | 'contact'
): Promise<{ success: boolean; sectionId: string; labelHe: string }> {
  const sectionId = `${sectionType}-${Date.now().toString().slice(-5)}`;
  const defaults: Record<typeof sectionType, Record<string, any>> = {
    services: {
      id: sectionId,
      type: 'services',
      visible: true,
      layout: 'grid-3',
      title: 'השירותים שלנו',
      subtitle: 'פתרונות מותאמים אישית עבורכם',
      items: [{ id: `srv_${Date.now()}`, title: 'שירות ראשון', description: 'תיאור השירות' }],
    },
    faq: {
      id: sectionId,
      type: 'faq',
      visible: true,
      title: 'שאלות ותשובות',
      subtitle: 'תשובות לשאלות נפוצות',
      items: [{ id: `faq_${Date.now()}`, question: 'איך מתחילים?', answer: 'משאירים פרטים ונחזור אליכם.' }],
    },
    richContent: {
      id: sectionId,
      type: 'richContent',
      visible: true,
      title: 'מידע נוסף',
      subtitle: 'תוכן מפורט על הפעילות והיתרונות שלנו',
    },
    testimonials: {
      id: sectionId,
      type: 'testimonials',
      visible: true,
      title: 'לקוחות ממליצים',
      subtitle: 'סיפורי הצלחה אמיתיים',
      items: [{ id: `test_${Date.now()}`, title: 'לקוח מרוצה', description: 'שירות מקצועי ומדויק!' }],
    },
    contact: {
      id: sectionId,
      type: 'contact',
      visible: true,
      title: 'השאירו פרטים ונחזור אליכם',
      subtitle: 'נשמח לעמוד לשירותכם',
      submitButtonText: 'שליחה',
    },
  };

  const labelHe = SECTION_TYPE_LABELS_HE[sectionType] || sectionType;
  const res = await mutatePageWithSnapshot(db, tenantId, pageId, `הוספת אזור ${labelHe}`, (page) => {
    page.sections[sectionId] = defaults[sectionType];
    page.sectionOrder = [...page.sectionOrder, sectionId];
    return page;
  });

  return { success: res.success, sectionId, labelHe };
}

export async function buildTenantSiteIndexContext(
  db: admin.firestore.Firestore,
  tenantId: string
): Promise<string> {
  const snaps = await Promise.all(
    PAGE_COLLECTIONS.map((col) =>
      db.collection('tenants').doc(tenantId).collection(col).limit(40).get()
    )
  );
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const snap of snaps) {
    snap.forEach((d) => {
      if (seen.has(d.id)) return;
      seen.add(d.id);
      const data = d.data() || {};
      const title = String(data.pageTitle || data.title || d.id).trim();
      const slug = String(data.slug || d.id).trim();
      const sections = (data.sections || {}) as Record<string, any>;
      const secSummaries: string[] = [];
      for (const [sid, sec] of Object.entries(sections)) {
        if (!sec) continue;
        const sTitle = String(sec.title || sec.headline || sec.type || sid).trim();
        const items = Array.isArray(sec.items) ? sec.items : Array.isArray(sec.faqs) ? sec.faqs : [];
        const itemNames = items
          .slice(0, 5)
          .map((it: any) => String(it?.title || it?.question || it?.name || '').trim())
          .filter(Boolean);
        secSummaries.push(
          itemNames.length ? `${sTitle} (${itemNames.join(', ')})` : sTitle
        );
      }
      lines.push(`/${slug} [${title}]: ${secSummaries.slice(0, 4).join(' | ')}`);
    });
  }
  return lines.slice(0, 18).join('\n').slice(0, 1400);
}

export async function attachPageToHomeHub(
  db: admin.firestore.Firestore,
  tenantId: string,
  page: { pageId: string; title: string; subtitle: string; category?: string }
): Promise<{ success: boolean; homeUrl: string }> {
  const homeRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc('home');
  const [homeSnap, kbSnap, tenantSnap] = await Promise.all([
    homeRef.get(),
    db.doc(`tenants/${tenantId}/settings/kos_branding_dna`).get(),
    db.collection('tenants').doc(tenantId).get(),
  ]);

  const kb = kbSnap.exists ? (kbSnap.data() as any) : {};
  const tenant = tenantSnap.exists ? (tenantSnap.data() as any) : {};
  const companyName = String(kb?.identity?.companyName || tenant?.companyName || tenant?.clientName || tenantId).trim();
  const slogan = String(kb?.identity?.slogan || `הבית הדיגיטלי של ${companyName}`).trim();
  const primaryColor = String(kb?.designTokens?.primaryColor || '#6366f1').trim();
  const secondaryColor = String(kb?.designTokens?.secondaryColor || '#0ea5e9').trim();
  const nowIso = new Date().toISOString();

  const newItem = {
    id: page.pageId,
    title: page.title,
    description: page.subtitle.slice(0, 140),
    subtitle: page.subtitle.slice(0, 140),
    category: page.category || 'דפי נחיתה',
    badge: page.category || 'חדש',
    url: `/p/${page.pageId}`,
    href: `/p/${page.pageId}`,
    ctaText: 'לצפייה בעמוד',
    createdAtIso: nowIso,
  };

  if (!homeSnap.exists) {
    await homeRef.set({
      pageId: 'home',
      slug: 'home',
      shortSlug: 'home',
      pageTitle: companyName,
      description: slogan,
      published: true,
      isHomePage: true,
      category: 'עמוד הבית',
      sectionOrder: ['hero-1', 'services-1', 'listing-1', 'contact-1'],
      sections: {
        'hero-1': {
          id: 'hero-1',
          type: 'hero',
          visible: true,
          layout: 'split-modern',
          title: companyName,
          headline: companyName,
          subtitle: slogan,
          ctaText: 'השאירו פרטים',
          ctaUrl: '#contact',
          ...(kb?.identity?.logoUrl ? { logoUrl: kb.identity.logoUrl } : {}),
          ...(Array.isArray(kb?.identity?.vibeImages) && kb.identity.vibeImages[0]
            ? { bgImageUrl: kb.identity.vibeImages[0], imageUrl: kb.identity.vibeImages[0] }
            : {}),
        },
        'services-1': {
          id: 'services-1',
          type: 'services',
          visible: true,
          layout: 'grid-3',
          title: 'השירותים שלנו',
          subtitle: slogan,
          items: (Array.isArray(kb?.ecosystem?.services) && kb.ecosystem.services.length
            ? kb.ecosystem.services
            : [`ליווי ושירות מבית ${companyName}`]
          ).map((s: string, i: number) => ({ id: `srv_${i + 1}`, title: s, description: s })),
        },
        'listing-1': {
          id: 'listing-1',
          type: 'dynamicListing',
          visible: true,
          layout: 'grid-3',
          title: 'עמודים, כתבות ומידע',
          subtitle: 'כל התכנים, השירותים ודפי הנחיתה שלנו במקום אחד',
          items: [newItem],
        },
        'contact-1': {
          id: 'contact-1',
          type: 'contact',
          visible: true,
          title: 'השאירו פרטים ונחזור אליכם',
          subtitle: slogan,
          submitButtonText: 'שליחה',
        },
      },
      globalSettings: {
        theme: 'standard',
        primaryColor,
        secondaryColor,
        backgroundColor: '#ffffff',
        textColor: '#0f172a',
        fontFamily: 'Heebo',
        companyName,
        ...(kb?.identity?.logoUrl ? { logoUrl: kb.identity.logoUrl } : {}),
        hideHeader: false,
      },
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: 'Yony Home Hub',
    });
  } else {
    const data = homeSnap.data() || {};
    const prevOrder: string[] = Array.isArray(data.sectionOrder) ? [...data.sectionOrder] : Object.keys(data.sections || {});
    const existingListing = (data.sections || {})['listing-1'] || {
      id: 'listing-1',
      type: 'dynamicListing',
      visible: true,
      layout: 'grid-3',
      title: 'עמודים, כתבות ומידע',
      subtitle: 'כל התכנים, השירותים ודפי הנחיתה שלנו במקום אחד',
      items: [],
    };
    const prevItems: any[] = Array.isArray(existingListing.items) ? existingListing.items : [];
    const filtered = prevItems.filter((it) => it?.id !== newItem.id);
    if (!prevOrder.includes('listing-1')) {
      const contactIdx = prevOrder.findIndex((id) => id.includes('contact'));
      if (contactIdx >= 0) prevOrder.splice(contactIdx, 0, 'listing-1');
      else prevOrder.push('listing-1');
    }
    await homeRef.set(
      {
        sectionOrder: prevOrder,
        sections: {
          'listing-1': {
            ...existingListing,
            items: [newItem, ...filtered].slice(0, 24),
          },
        },
        updatedAt: nowIso,
      },
      { merge: true }
    );
  }

  return { success: true, homeUrl: `https://${tenantId}.kosun.pro` };
}


function extractYoutubeId(url: string): string {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : '';
}

export async function updateSectionVideoFromWhatsApp(
  db: admin.firestore.Firestore,
  tenantId: string,
  pageId: string,
  sectionId: string,
  videoUrl: string
): Promise<{ success: boolean; youtubeId?: string }> {
  const ytId = extractYoutubeId(videoUrl);
  const res = await mutatePageWithSnapshot(db, tenantId, pageId, `הטמעת וידאו באזור ${sectionId}`, (page) => {
    const sec = { ...(page.sections[sectionId] || {}) };
    sec.videoUrl = videoUrl;
    sec.bgVideoUrl = videoUrl;
    if (ytId) {
      sec.youtubeVideoId = ytId;
      sec.youtubeUrl = videoUrl;
    }
    page.sections[sectionId] = sec;
    return page;
  });
  return { success: res.success, youtubeId: ytId || undefined };
}
