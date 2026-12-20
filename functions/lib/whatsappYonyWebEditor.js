"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rewriteSectionTitleWithMinimalTokens = exports.reorderOrToggleSectionFromWhatsApp = exports.updateSectionColorSchemeFromWhatsApp = exports.updateSectionLayoutFromWhatsApp = exports.applyStylePresetFromWhatsApp = exports.appendItemToSection = exports.updateSectionImageFromWhatsApp = exports.updateSectionTextField = exports.restoreLastWebPageSnapshot = exports.getWebPageSectionsSummary = exports.listTenantWebPages = void 0;
const generative_ai_1 = require("@google/generative-ai");
const SECTION_TYPE_LABELS_HE = {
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
const PRESET_COLORS = {
    standard: { primary: '#6366f1', secondary: '#0ea5e9', bg: '#ffffff', text: '#0f172a', radius: 'md', labelHe: 'סטנדרטי ומאוזן' },
    feminine: { primary: '#ec4899', secondary: '#f43f5e', bg: '#fff1f2', text: '#4c0519', radius: 'full', labelHe: 'נשי ורך' },
    masculine: { primary: '#2563eb', secondary: '#0284c7', bg: '#0f172a', text: '#f8fafc', radius: 'md', labelHe: 'גברי ועוצמתי' },
    spiritual: { primary: '#8b5cf6', secondary: '#d946ef', bg: '#faf5ff', text: '#2e1065', radius: 'lg', labelHe: 'רוחני ועדין' },
    sharp: { primary: '#06b6d4', secondary: '#0891b2', bg: '#05070a', text: '#ecfeff', radius: 'none', labelHe: 'חד וטכנולוגי' },
    analytical: { primary: '#10b981', secondary: '#06b6d4', bg: '#ecfdf5', text: '#064e3b', radius: 'sm', labelHe: 'אנליטי ומדעי' },
};
async function listTenantWebPages(db, tenantId) {
    const snap = await db
        .collection('tenants')
        .doc(tenantId)
        .collection('kos_web_ai_documents')
        .limit(15)
        .get();
    const pages = [];
    snap.forEach((d) => {
        const data = d.data() || {};
        pages.push({
            id: d.id,
            title: String(data.pageTitle || data.title || (d.id === 'home' ? 'עמוד הבית' : d.id)),
            slug: String(data.slug || d.id),
        });
    });
    pages.sort((a, b) => {
        if (a.id === 'home' || a.slug === 'home')
            return -1;
        if (b.id === 'home' || b.slug === 'home')
            return 1;
        return a.title.localeCompare(b.title, 'he');
    });
    return pages.slice(0, 9);
}
exports.listTenantWebPages = listTenantWebPages;
async function getWebPageSectionsSummary(db, tenantId, pageId) {
    const snap = await db
        .collection('tenants')
        .doc(tenantId)
        .collection('kos_web_ai_documents')
        .doc(pageId)
        .get();
    if (!snap.exists)
        return [];
    const data = snap.data() || {};
    const sections = (data.sections || {});
    const order = Array.isArray(data.sectionOrder)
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
exports.getWebPageSectionsSummary = getWebPageSectionsSummary;
async function mutatePageWithSnapshot(db, tenantId, pageId, labelHe, mutator) {
    const docRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc(pageId);
    const snap = await docRef.get();
    if (!snap.exists) {
        return { success: false, error: 'העמוד לא נמצא במערכת.' };
    }
    const prev = snap.data() || {};
    const prevSnapshots = Array.isArray(prev.designSnapshots) ? prev.designSnapshots : [];
    const newSnapshot = {
        id: `snap_${Date.now()}`,
        labelHe,
        createdAtIso: new Date().toISOString(),
        sectionOrder: Array.isArray(prev.sectionOrder) ? prev.sectionOrder : [],
        sections: prev.sections || {},
        globalSettings: prev.globalSettings || {},
    };
    const nextData = mutator(Object.assign(Object.assign({}, prev), { sections: Object.assign({}, (prev.sections || {})), sectionOrder: Array.isArray(prev.sectionOrder) ? [...prev.sectionOrder] : Object.keys(prev.sections || {}), globalSettings: Object.assign({}, (prev.globalSettings || {})) }));
    await docRef.set(Object.assign(Object.assign({}, nextData), { designSnapshots: [newSnapshot, ...prevSnapshots].slice(0, 5), updatedAtIso: new Date().toISOString() }), { merge: true });
    return { success: true };
}
async function restoreLastWebPageSnapshot(db, tenantId, pageId) {
    const docRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc(pageId);
    const snap = await docRef.get();
    if (!snap.exists)
        return { success: false };
    const data = snap.data() || {};
    const snapshots = Array.isArray(data.designSnapshots) ? data.designSnapshots : [];
    if (snapshots.length === 0)
        return { success: false };
    const [latest, ...rest] = snapshots;
    await docRef.set({
        sectionOrder: latest.sectionOrder || data.sectionOrder,
        sections: latest.sections || data.sections,
        globalSettings: latest.globalSettings || data.globalSettings,
        designSnapshots: rest,
        updatedAtIso: new Date().toISOString(),
    }, { merge: true });
    return { success: true, restoredLabel: latest.labelHe || 'גרסה קודמת' };
}
exports.restoreLastWebPageSnapshot = restoreLastWebPageSnapshot;
async function updateSectionTextField(db, tenantId, pageId, sectionId, field, value) {
    return mutatePageWithSnapshot(db, tenantId, pageId, `עדכון ${field} באזור ${sectionId}`, (page) => {
        const sec = Object.assign({}, (page.sections[sectionId] || {}));
        sec[field] = value;
        if (field === 'ctaText' && sec.primaryButton) {
            sec.primaryButton = Object.assign(Object.assign({}, sec.primaryButton), { text: value });
        }
        page.sections[sectionId] = sec;
        return page;
    });
}
exports.updateSectionTextField = updateSectionTextField;
async function updateSectionImageFromWhatsApp(db, tenantId, pageId, sectionId, imageUrl) {
    return mutatePageWithSnapshot(db, tenantId, pageId, `עדכון תמונה באזור ${sectionId}`, (page) => {
        const sec = Object.assign({}, (page.sections[sectionId] || {}));
        if (sec.type === 'hero') {
            sec.bgImageUrl = imageUrl;
            sec.imageUrl = imageUrl;
        }
        else {
            sec.bgMediaUrl = imageUrl;
            sec.imageUrl = imageUrl;
        }
        page.sections[sectionId] = sec;
        return page;
    });
}
exports.updateSectionImageFromWhatsApp = updateSectionImageFromWhatsApp;
async function appendItemToSection(db, tenantId, pageId, sectionId, itemTitle, itemBody) {
    return mutatePageWithSnapshot(db, tenantId, pageId, `הוספת פריט באזור ${sectionId}`, (page) => {
        const sec = Object.assign({}, (page.sections[sectionId] || {}));
        const id = `wa_${Date.now()}`;
        if (sec.type === 'faq') {
            const prevFaqs = Array.isArray(sec.faqs) ? sec.faqs : Array.isArray(sec.items) ? sec.items : [];
            const nextItem = { id, question: itemTitle, answer: itemBody };
            sec.faqs = [...prevFaqs, nextItem];
            if (Array.isArray(sec.items))
                sec.items = [...sec.items, nextItem];
        }
        else {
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
exports.appendItemToSection = appendItemToSection;
async function applyStylePresetFromWhatsApp(db, tenantId, pageId, sectionId, presetKey) {
    const tokens = PRESET_COLORS[presetKey];
    const res = await mutatePageWithSnapshot(db, tenantId, pageId, `סגנון ${tokens.labelHe}`, (page) => {
        const targetIds = sectionId === 'ALL' ? Object.keys(page.sections) : [sectionId];
        for (const sid of targetIds) {
            const sec = Object.assign({}, (page.sections[sid] || {}));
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
            page.globalSettings = Object.assign(Object.assign({}, (page.globalSettings || {})), { primaryColor: tokens.primary, secondaryColor: tokens.secondary, buttonBgColor: tokens.primary, borderRadius: tokens.radius, defaultStylePreset: presetKey });
        }
        return page;
    });
    return { success: res.success, presetLabelHe: tokens.labelHe };
}
exports.applyStylePresetFromWhatsApp = applyStylePresetFromWhatsApp;
async function updateSectionLayoutFromWhatsApp(db, tenantId, pageId, sectionId, layoutMode) {
    return mutatePageWithSnapshot(db, tenantId, pageId, `פריסה ${layoutMode}`, (page) => {
        const sec = Object.assign({}, (page.sections[sectionId] || {}));
        sec.layout = layoutMode;
        sec.gridColumns = layoutMode === 'grid-2' ? 2 : layoutMode === 'list' ? 1 : 3;
        page.sections[sectionId] = sec;
        return page;
    });
}
exports.updateSectionLayoutFromWhatsApp = updateSectionLayoutFromWhatsApp;
async function updateSectionColorSchemeFromWhatsApp(db, tenantId, pageId, sectionId, scheme) {
    var _a, _b;
    const [modSnap, setSnap] = await Promise.all([
        db.doc(`tenants/${tenantId}/mod_brand_dna/main`).get(),
        db.doc(`tenants/${tenantId}/settings/brand_dna`).get(),
    ]);
    const dna = (modSnap.exists ? modSnap.data() : setSnap.exists ? setSnap.data() : null);
    const brandPrimary = ((_a = dna === null || dna === void 0 ? void 0 : dna.designTokens) === null || _a === void 0 ? void 0 : _a.primaryColor) || '#2563eb';
    const brandSecondary = ((_b = dna === null || dna === void 0 ? void 0 : dna.designTokens) === null || _b === void 0 ? void 0 : _b.secondaryColor) || '#0f172a';
    return mutatePageWithSnapshot(db, tenantId, pageId, `צבעי ${scheme}`, (page) => {
        const sec = Object.assign({}, (page.sections[sectionId] || {}));
        if (scheme === 'light') {
            sec.backgroundColor = '#ffffff';
            sec.titleColor = '#0f172a';
            sec.accentColor = brandPrimary;
        }
        else if (scheme === 'dark_luxury') {
            sec.backgroundColor = '#07111f';
            sec.titleColor = '#f8fafc';
            sec.accentColor = '#fbbf24';
        }
        else {
            sec.backgroundColor = brandSecondary;
            sec.titleColor = '#ffffff';
            sec.accentColor = brandPrimary;
        }
        page.sections[sectionId] = sec;
        return page;
    });
}
exports.updateSectionColorSchemeFromWhatsApp = updateSectionColorSchemeFromWhatsApp;
async function reorderOrToggleSectionFromWhatsApp(db, tenantId, pageId, sectionId, op) {
    let messageHe = 'השינוי נשמר.';
    const res = await mutatePageWithSnapshot(db, tenantId, pageId, `סידור אזור ${sectionId}`, (page) => {
        const order = [...page.sectionOrder];
        const idx = order.indexOf(sectionId);
        if (op === 'move_up' && idx > 0) {
            [order[idx - 1], order[idx]] = [order[idx], order[idx - 1]];
            page.sectionOrder = order;
            messageHe = '⬆️ האזור הועלה מיקום אחד למעלה בעמוד.';
        }
        else if (op === 'move_down' && idx >= 0 && idx < order.length - 1) {
            [order[idx], order[idx + 1]] = [order[idx + 1], order[idx]];
            page.sectionOrder = order;
            messageHe = '⬇️ האזור הורד מיקום אחד למטה בעמוד.';
        }
        else if (op === 'toggle_visibility') {
            const sec = Object.assign({}, (page.sections[sectionId] || {}));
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
exports.reorderOrToggleSectionFromWhatsApp = reorderOrToggleSectionFromWhatsApp;
async function rewriteSectionTitleWithMinimalTokens(db, tenantId, pageId, sectionId, geminiKey) {
    var _a;
    if (!geminiKey)
        return { success: false };
    const snap = await db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc(pageId).get();
    if (!snap.exists)
        return { success: false };
    const sec = (((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.sections) || {})[sectionId] || {};
    const currentTitle = String(sec.title || sec.headline || '').trim() || 'שירותי העסק';
    const genAI = new generative_ai_1.GoogleGenerativeAI(geminiKey);
    for (const modelName of ['gemini-3.8-flash-lite', 'gemini-3.8-flash']) {
        try {
            const model = genAI.getGenerativeModel({
                model: modelName,
                generationConfig: { maxOutputTokens: 80, temperature: 0.5 },
            });
            const res = await model.generateContent(`שכתב לכותרת שיווקית חדה וקצרה בעברית (עד 8 מילים, ללא מרכאות): ${currentTitle}`);
            const nextTitle = res.response.text().trim().replace(/^["']|["']$/g, '');
            if (nextTitle) {
                await updateSectionTextField(db, tenantId, pageId, sectionId, 'title', nextTitle);
                return { success: true, newTitle: nextTitle };
            }
        }
        catch (_b) {
            // Fallback to next authorized model
        }
    }
    return { success: false };
}
exports.rewriteSectionTitleWithMinimalTokens = rewriteSectionTitleWithMinimalTokens;
//# sourceMappingURL=whatsappYonyWebEditor.js.map