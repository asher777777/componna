"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateSectionVideoFromWhatsApp = exports.attachPageToHomeHub = exports.buildTenantSiteIndexContext = exports.addSectionToPageFromWhatsApp = exports.deleteSectionItemByIndex = exports.updateSectionItemByIndex = exports.listSectionItems = exports.rewriteSectionTitleWithMinimalTokens = exports.reorderOrToggleSectionFromWhatsApp = exports.updateSectionColorSchemeFromWhatsApp = exports.updateSectionLayoutFromWhatsApp = exports.applyStylePresetFromWhatsApp = exports.appendItemToSection = exports.updateSectionImageFromWhatsApp = exports.updateSectionTextField = exports.restoreLastWebPageSnapshot = exports.getWebPageSectionsSummary = exports.listTenantWebPages = void 0;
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
const PAGE_COLLECTIONS = ['kos_web_ai_documents', 'mod_pages_documents', 'pages', 'mod_kos_tube_pages'];
async function resolvePageDocRef(db, tenantId, pageId) {
    for (const col of PAGE_COLLECTIONS) {
        const docRef = db.collection('tenants').doc(tenantId).collection(col).doc(pageId);
        const snap = await docRef.get();
        if (snap.exists)
            return { docRef, snap };
    }
    const fallbackRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc(pageId);
    const fallbackSnap = await fallbackRef.get();
    return { docRef: fallbackRef, snap: fallbackSnap };
}
async function listTenantWebPages(db, tenantId) {
    const snaps = await Promise.all(PAGE_COLLECTIONS.map((col) => db.collection('tenants').doc(tenantId).collection(col).limit(100).get()));
    const seenIds = new Set();
    const pages = [];
    for (const snap of snaps) {
        snap.forEach((d) => {
            if (seenIds.has(d.id))
                return;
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
        if (a.id === 'home' || a.slug === 'home')
            return -1;
        if (b.id === 'home' || b.slug === 'home')
            return 1;
        return a.title.localeCompare(b.title, 'he');
    });
    return pages.slice(0, 40);
}
exports.listTenantWebPages = listTenantWebPages;
async function getWebPageSectionsSummary(db, tenantId, pageId) {
    const { snap } = await resolvePageDocRef(db, tenantId, pageId);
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
    const { docRef, snap } = await resolvePageDocRef(db, tenantId, pageId);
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
    const { docRef, snap } = await resolvePageDocRef(db, tenantId, pageId);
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
    const { snap } = await resolvePageDocRef(db, tenantId, pageId);
    if (!snap.exists)
        return { success: false };
    const sec = (((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.sections) || {})[sectionId] || {};
    const currentTitle = String(sec.title || sec.headline || '').trim() || 'שירותי העסק';
    const genAI = new generative_ai_1.GoogleGenerativeAI(geminiKey);
    for (const modelName of ['gemini-3.8-flash-lite', 'gemini-3.8-flash']) {
        try {
            const model = genAI.getGenerativeModel({
                model: modelName,
                generationConfig: {
                    maxOutputTokens: 160,
                    temperature: 0.5,
                    thinkingConfig: { thinkingBudget: 0 },
                },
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
async function listSectionItems(db, tenantId, pageId, sectionId) {
    var _a;
    const { snap } = await resolvePageDocRef(db, tenantId, pageId);
    if (!snap.exists)
        return [];
    const sec = (((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.sections) || {})[sectionId] || {};
    const rawList = sec.type === 'faq'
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
        id: String((item === null || item === void 0 ? void 0 : item.id) || `item_${idx}`),
        title: String((item === null || item === void 0 ? void 0 : item.title) || (item === null || item === void 0 ? void 0 : item.question) || (item === null || item === void 0 ? void 0 : item.name) || `פריט ${idx + 1}`).trim(),
        body: String((item === null || item === void 0 ? void 0 : item.description) || (item === null || item === void 0 ? void 0 : item.subtitle) || (item === null || item === void 0 ? void 0 : item.answer) || (item === null || item === void 0 ? void 0 : item.price) || '').trim(),
    }));
}
exports.listSectionItems = listSectionItems;
async function updateSectionItemByIndex(db, tenantId, pageId, sectionId, itemIndex, nextTitle, nextBody) {
    return mutatePageWithSnapshot(db, tenantId, pageId, `עדכון פריט באזור ${sectionId}`, (page) => {
        const sec = Object.assign({}, (page.sections[sectionId] || {}));
        if (sec.type === 'faq') {
            const list = Array.isArray(sec.faqs) ? [...sec.faqs] : Array.isArray(sec.items) ? [...sec.items] : [];
            if (itemIndex >= 0 && itemIndex < list.length) {
                list[itemIndex] = Object.assign(Object.assign({}, list[itemIndex]), { question: nextTitle, answer: nextBody });
                sec.faqs = list;
                if (Array.isArray(sec.items))
                    sec.items = list;
            }
        }
        else {
            const list = Array.isArray(sec.items) ? [...sec.items] : [];
            if (itemIndex >= 0 && itemIndex < list.length) {
                list[itemIndex] = Object.assign(Object.assign({}, list[itemIndex]), { title: nextTitle, description: nextBody, subtitle: nextBody });
                sec.items = list;
            }
        }
        page.sections[sectionId] = sec;
        return page;
    });
}
exports.updateSectionItemByIndex = updateSectionItemByIndex;
async function deleteSectionItemByIndex(db, tenantId, pageId, sectionId, itemIndex) {
    return mutatePageWithSnapshot(db, tenantId, pageId, `מחיקת פריט באזור ${sectionId}`, (page) => {
        const sec = Object.assign({}, (page.sections[sectionId] || {}));
        if (sec.type === 'faq') {
            const list = Array.isArray(sec.faqs) ? [...sec.faqs] : Array.isArray(sec.items) ? [...sec.items] : [];
            if (itemIndex >= 0 && itemIndex < list.length) {
                list.splice(itemIndex, 1);
                sec.faqs = list;
                if (Array.isArray(sec.items))
                    sec.items = list;
            }
        }
        else {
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
exports.deleteSectionItemByIndex = deleteSectionItemByIndex;
async function addSectionToPageFromWhatsApp(db, tenantId, pageId, sectionType) {
    const sectionId = `${sectionType}-${Date.now().toString().slice(-5)}`;
    const defaults = {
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
exports.addSectionToPageFromWhatsApp = addSectionToPageFromWhatsApp;
async function buildTenantSiteIndexContext(db, tenantId) {
    const snaps = await Promise.all(PAGE_COLLECTIONS.map((col) => db.collection('tenants').doc(tenantId).collection(col).limit(40).get()));
    const seen = new Set();
    const lines = [];
    for (const snap of snaps) {
        snap.forEach((d) => {
            if (seen.has(d.id))
                return;
            seen.add(d.id);
            const data = d.data() || {};
            const title = String(data.pageTitle || data.title || d.id).trim();
            const slug = String(data.slug || d.id).trim();
            const sections = (data.sections || {});
            const secSummaries = [];
            for (const [sid, sec] of Object.entries(sections)) {
                if (!sec)
                    continue;
                const sTitle = String(sec.title || sec.headline || sec.type || sid).trim();
                const items = Array.isArray(sec.items) ? sec.items : Array.isArray(sec.faqs) ? sec.faqs : [];
                const itemNames = items
                    .slice(0, 5)
                    .map((it) => String((it === null || it === void 0 ? void 0 : it.title) || (it === null || it === void 0 ? void 0 : it.question) || (it === null || it === void 0 ? void 0 : it.name) || '').trim())
                    .filter(Boolean);
                secSummaries.push(itemNames.length ? `${sTitle} (${itemNames.join(', ')})` : sTitle);
            }
            lines.push(`/${slug} [${title}]: ${secSummaries.slice(0, 4).join(' | ')}`);
        });
    }
    return lines.slice(0, 18).join('\n').slice(0, 1400);
}
exports.buildTenantSiteIndexContext = buildTenantSiteIndexContext;
async function attachPageToHomeHub(db, tenantId, page) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    const homeRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc('home');
    const [homeSnap, kbSnap, tenantSnap] = await Promise.all([
        homeRef.get(),
        db.doc(`tenants/${tenantId}/settings/kos_branding_dna`).get(),
        db.collection('tenants').doc(tenantId).get(),
    ]);
    const kb = kbSnap.exists ? kbSnap.data() : {};
    const tenant = tenantSnap.exists ? tenantSnap.data() : {};
    const companyName = String(((_a = kb === null || kb === void 0 ? void 0 : kb.identity) === null || _a === void 0 ? void 0 : _a.companyName) || (tenant === null || tenant === void 0 ? void 0 : tenant.companyName) || (tenant === null || tenant === void 0 ? void 0 : tenant.clientName) || tenantId).trim();
    const slogan = String(((_b = kb === null || kb === void 0 ? void 0 : kb.identity) === null || _b === void 0 ? void 0 : _b.slogan) || `הבית הדיגיטלי של ${companyName}`).trim();
    const primaryColor = String(((_c = kb === null || kb === void 0 ? void 0 : kb.designTokens) === null || _c === void 0 ? void 0 : _c.primaryColor) || '#6366f1').trim();
    const secondaryColor = String(((_d = kb === null || kb === void 0 ? void 0 : kb.designTokens) === null || _d === void 0 ? void 0 : _d.secondaryColor) || '#0ea5e9').trim();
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
                'hero-1': Object.assign(Object.assign({ id: 'hero-1', type: 'hero', visible: true, layout: 'split-modern', title: companyName, headline: companyName, subtitle: slogan, ctaText: 'השאירו פרטים', ctaUrl: '#contact' }, (((_e = kb === null || kb === void 0 ? void 0 : kb.identity) === null || _e === void 0 ? void 0 : _e.logoUrl) ? { logoUrl: kb.identity.logoUrl } : {})), (Array.isArray((_f = kb === null || kb === void 0 ? void 0 : kb.identity) === null || _f === void 0 ? void 0 : _f.vibeImages) && kb.identity.vibeImages[0]
                    ? { bgImageUrl: kb.identity.vibeImages[0], imageUrl: kb.identity.vibeImages[0] }
                    : {})),
                'services-1': {
                    id: 'services-1',
                    type: 'services',
                    visible: true,
                    layout: 'grid-3',
                    title: 'השירותים שלנו',
                    subtitle: slogan,
                    items: (Array.isArray((_g = kb === null || kb === void 0 ? void 0 : kb.ecosystem) === null || _g === void 0 ? void 0 : _g.services) && kb.ecosystem.services.length
                        ? kb.ecosystem.services
                        : [`ליווי ושירות מבית ${companyName}`]).map((s, i) => ({ id: `srv_${i + 1}`, title: s, description: s })),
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
            globalSettings: Object.assign(Object.assign({ theme: 'standard', primaryColor,
                secondaryColor, backgroundColor: '#ffffff', textColor: '#0f172a', fontFamily: 'Heebo', companyName }, (((_h = kb === null || kb === void 0 ? void 0 : kb.identity) === null || _h === void 0 ? void 0 : _h.logoUrl) ? { logoUrl: kb.identity.logoUrl } : {})), { hideHeader: false }),
            createdAt: nowIso,
            updatedAt: nowIso,
            createdBy: 'Yony Home Hub',
        });
    }
    else {
        const data = homeSnap.data() || {};
        const prevOrder = Array.isArray(data.sectionOrder) ? [...data.sectionOrder] : Object.keys(data.sections || {});
        const existingListing = (data.sections || {})['listing-1'] || {
            id: 'listing-1',
            type: 'dynamicListing',
            visible: true,
            layout: 'grid-3',
            title: 'עמודים, כתבות ומידע',
            subtitle: 'כל התכנים, השירותים ודפי הנחיתה שלנו במקום אחד',
            items: [],
        };
        const prevItems = Array.isArray(existingListing.items) ? existingListing.items : [];
        const filtered = prevItems.filter((it) => (it === null || it === void 0 ? void 0 : it.id) !== newItem.id);
        if (!prevOrder.includes('listing-1')) {
            const contactIdx = prevOrder.findIndex((id) => id.includes('contact'));
            if (contactIdx >= 0)
                prevOrder.splice(contactIdx, 0, 'listing-1');
            else
                prevOrder.push('listing-1');
        }
        await homeRef.set({
            sectionOrder: prevOrder,
            sections: {
                'listing-1': Object.assign(Object.assign({}, existingListing), { items: [newItem, ...filtered].slice(0, 24) }),
            },
            updatedAt: nowIso,
        }, { merge: true });
    }
    return { success: true, homeUrl: `https://${tenantId}.kosun.pro` };
}
exports.attachPageToHomeHub = attachPageToHomeHub;
function extractYoutubeId(url) {
    const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
    return m ? m[1] : '';
}
async function updateSectionVideoFromWhatsApp(db, tenantId, pageId, sectionId, videoUrl) {
    const ytId = extractYoutubeId(videoUrl);
    const res = await mutatePageWithSnapshot(db, tenantId, pageId, `הטמעת וידאו באזור ${sectionId}`, (page) => {
        const sec = Object.assign({}, (page.sections[sectionId] || {}));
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
exports.updateSectionVideoFromWhatsApp = updateSectionVideoFromWhatsApp;
//# sourceMappingURL=whatsappYonyWebEditor.js.map