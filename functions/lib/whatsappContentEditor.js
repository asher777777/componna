"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleWhatsAppContentEditor = void 0;
const whatsappFlyerLanding_1 = require("./whatsappFlyerLanding");
function resolvePagesCollection(db, effectiveTenantId) {
    const eff = effectiveTenantId && effectiveTenantId !== '_master' ? effectiveTenantId : '_master';
    return db.collection('tenants').doc(eff).collection('kos_web_ai_documents');
}
function resolveFormsCollection(db, effectiveTenantId) {
    const eff = effectiveTenantId && effectiveTenantId !== '_master' ? effectiveTenantId : '_master';
    return db.collection('tenants').doc(eff).collection('mod_forms');
}
function resolveTenantSubcollection(db, effectiveTenantId, subName) {
    const eff = effectiveTenantId && effectiveTenantId !== '_master' ? effectiveTenantId : '_master';
    return db.collection('tenants').doc(eff).collection(subName);
}
async function persistCrmTabsAndFields(params) {
    const { db, effectiveTenantId, newCrmTabs, newCrmFields } = params;
    const createdTabs = [];
    const createdFields = [];
    const tabsColl = resolveTenantSubcollection(db, effectiveTenantId, 'crm_contact_tabs');
    const fieldsColl = resolveTenantSubcollection(db, effectiveTenantId, 'crm_custom_fields');
    const now = new Date().toISOString();
    const tabLabelToId = new Map();
    const existingTabsSnap = await tabsColl.get();
    existingTabsSnap.forEach((d) => {
        var _a;
        const lbl = String(((_a = d.data()) === null || _a === void 0 ? void 0 : _a.label) || '').trim();
        if (lbl)
            tabLabelToId.set(lbl, d.id);
    });
    if (Array.isArray(newCrmTabs)) {
        for (const tab of newCrmTabs) {
            const label = String((tab === null || tab === void 0 ? void 0 : tab.label) || '').trim();
            if (!label)
                continue;
            const existingId = tabLabelToId.get(label);
            const tabId = existingId || String(tab.id || `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
            await tabsColl.doc(tabId).set(Object.assign({ id: tabId, label, icon: tab.icon || 'FolderPlus', description: tab.description || '', updatedAt: now }, (existingId ? {} : { createdAt: now })), { merge: true });
            tabLabelToId.set(label, tabId);
            if (!existingId)
                createdTabs.push(label);
        }
    }
    if (Array.isArray(newCrmFields)) {
        for (const f of newCrmFields) {
            const rawKey = String((f === null || f === void 0 ? void 0 : f.key) || '').trim();
            const label = String((f === null || f === void 0 ? void 0 : f.label) || '').trim();
            if (!rawKey || !label)
                continue;
            const key = rawKey.startsWith('kosun_crm_') ? rawKey : `kosun_crm_${rawKey}`;
            const tabLabel = String((f === null || f === void 0 ? void 0 : f.tabLabel) || '').trim();
            const resolvedTabId = f.tabId || (tabLabel ? tabLabelToId.get(tabLabel) : undefined) || '';
            await fieldsColl.doc(key).set(Object.assign(Object.assign(Object.assign({ key,
                label, name: label, type: f.type || 'text' }, (resolvedTabId ? { tabId: resolvedTabId } : {})), (tabLabel ? { tabLabel } : {})), { updatedAt: now, createdAt: now }), { merge: true });
            createdFields.push(`${label} (${key})`);
        }
    }
    return { createdTabs, createdFields };
}
function resolvePageHost(effectiveTenantId) {
    return effectiveTenantId && effectiveTenantId !== '_master'
        ? `${effectiveTenantId}.kosun.pro`
        : 'kosun.pro';
}
function detectIntent(lower) {
    if (/^קושאן[\s,:-]+(הוסף|צרף|חבר)\s+(את\s+)?(אזור\s+)?(ה)?טופס(\s+ל(עמוד|דף))?/.test(lower)) {
        return 'add_form_to_page';
    }
    if (/^קושאן[\s,:-]+(ערוך|עדכן|שנה)\s+(את\s+)?(ה)?טופס/.test(lower)) {
        return 'edit_form';
    }
    if (/^קושאן[\s,:-]+(ערוך|עדכן|שנה)\s+(את\s+)?(ה)?(עמוד|דף)/.test(lower)) {
        return 'edit_page';
    }
    return null;
}
async function listPageOptions(db, effectiveTenantId) {
    const snap = await resolvePagesCollection(db, effectiveTenantId).limit(15).get();
    const options = [];
    snap.forEach((docSnap) => {
        const d = docSnap.data() || {};
        const title = String(d.pageTitle || d.title || d.slug || docSnap.id).trim();
        options.push({
            id: docSnap.id,
            label: title.slice(0, 20),
        });
    });
    return options.slice(0, 9);
}
async function listFormOptions(db, effectiveTenantId) {
    const snap = await resolveFormsCollection(db, effectiveTenantId).limit(15).get();
    const options = [];
    snap.forEach((docSnap) => {
        const d = docSnap.data() || {};
        const title = String(d.title || d.slug || docSnap.id).trim();
        options.push({
            id: docSnap.id,
            label: title.slice(0, 20),
        });
    });
    return options.slice(0, 9);
}
function buildSmartFormSectionForPage(params) {
    const { formId, formTitle, formSubtitle, submitButtonText, pageData } = params;
    const global = pageData.globalSettings || {};
    const sectionId = `sec_smartForm_${Date.now()}`;
    const sectionObj = {
        id: sectionId,
        type: 'smartForm',
        visible: true,
        formId,
        sectionTitle: formTitle || 'טופס הרשמה מהירה',
        sectionSubtitle: formSubtitle || 'מלאו את הפרטים ונחזור אליכם בהקדם',
        submitButtonText: submitButtonText || 'שליחה והרשמה',
        containerWidth: 'md',
        backgroundColor: global.backgroundColor || 'transparent',
        accentColor: global.primaryColor || '#6366f1',
        primaryButtonColor: global.primaryColor || '#6366f1',
    };
    const currentOrder = Array.isArray(pageData.sectionOrder) ? [...pageData.sectionOrder] : [];
    const footerIdx = currentOrder.findIndex((id) => {
        var _a, _b;
        const secType = (_b = (_a = pageData.sections) === null || _a === void 0 ? void 0 : _a[id]) === null || _b === void 0 ? void 0 : _b.type;
        return secType === 'footer' || id.toLowerCase().includes('footer');
    });
    if (footerIdx >= 0) {
        currentOrder.splice(footerIdx, 0, sectionId);
    }
    else {
        currentOrder.push(sectionId);
    }
    return { sectionId, sectionObj, nextSectionOrder: currentOrder };
}
/**
 * Handles WhatsApp commands for:
 * - "קושאן ערוך עמוד"
 * - "קושאן ערוך טופס"
 * - "קושאן הוסף טופס לעמוד"
 */
async function handleWhatsAppContentEditor(input) {
    var _a, _b, _c;
    const { db, tenantId, targetChatId, normPhone, cleanDigits, messageText, fileData, apiKeys, geminiKey, greenApiInstanceId, greenApiToken, logStep, } = input;
    const trimmed = (messageText || '').trim();
    const lower = trimmed.toLowerCase();
    const sessionRef = db.collection('wa_content_editor_sessions').doc(`${tenantId}_${cleanDigits}`);
    const sessionSnap = await sessionRef.get();
    const sessionData = sessionSnap.exists ? sessionSnap.data() : null;
    const isSessionFresh = sessionData &&
        typeof sessionData.updatedAtMs === 'number' &&
        Date.now() - sessionData.updatedAtMs < 60 * 60 * 1000;
    const startIntent = detectIntent(lower);
    if (!isSessionFresh && !startIntent) {
        return false;
    }
    const { isMaster, authorized, tenants: scopedTenants } = await (0, whatsappFlyerLanding_1.resolveSenderTenantScope)(db, normPhone, apiKeys);
    if (!authorized) {
        return false;
    }
    if (logStep) {
        await logStep('ContentEditor: Matched', {
            tenantId,
            normPhone,
            startIntent,
            stage: (sessionData === null || sessionData === void 0 ? void 0 : sessionData.stage) || null,
        });
    }
    // Cancel command
    if (isSessionFresh && /^(בטל|ביטול|סגור)$/.test(lower)) {
        await sessionRef.delete();
        await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'מצב העריכה נסגר.');
        return true;
    }
    const proceedAfterTenantPicked = async (intent, effectiveTenantId) => {
        if (intent === 'edit_page' || intent === 'add_form_to_page') {
            const pageOpts = await listPageOptions(db, effectiveTenantId);
            if (pageOpts.length === 0) {
                await sessionRef.delete();
                await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `לא נמצאו עמודים קיימים בטננט *${effectiveTenantId}*. תוכל ליצור עמוד חדש עם "קושאן צור לי עמוד נחיתה".`);
                return;
            }
            await sessionRef.set({
                stage: 'awaiting_target_page',
                intent,
                tenantId,
                targetTenantId: effectiveTenantId,
                availablePages: pageOpts,
                updatedAtMs: Date.now(),
            });
            const q = intent === 'add_form_to_page'
                ? 'לאיזה עמוד תרצה להוסיף אזור טופס?'
                : 'איזה עמוד תרצה לערוך?';
            await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, q, pageOpts, 'page:');
            return;
        }
        if (intent === 'edit_form') {
            const formOpts = await listFormOptions(db, effectiveTenantId);
            if (formOpts.length === 0) {
                await sessionRef.delete();
                await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `לא נמצאו טפסים קיימים בבונה הטפסים של הטננט *${effectiveTenantId}*.`);
                return;
            }
            await sessionRef.set({
                stage: 'awaiting_target_form',
                intent,
                tenantId,
                targetTenantId: effectiveTenantId,
                availableForms: formOpts,
                updatedAtMs: Date.now(),
            });
            await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, 'איזה טופס מבונה הטפסים תרצה לערוך?', formOpts, 'form:');
        }
    };
    try {
        // STEP 0: Start trigger -> ask tenant if Master or multi-tenant admin
        if (startIntent) {
            const needsTenantSelection = isMaster || scopedTenants.length > 1;
            if (needsTenantSelection && scopedTenants.length > 0) {
                await sessionRef.set({
                    stage: 'awaiting_tenant',
                    intent: startIntent,
                    tenantId,
                    availableTenants: scopedTenants,
                    updatedAtMs: Date.now(),
                });
                await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, 'באיזה טננט תרצה לבצע את הפעולה?', scopedTenants, 'tenant:');
                return true;
            }
            const singleTenantId = ((_a = scopedTenants[0]) === null || _a === void 0 ? void 0 : _a.id) || tenantId;
            await proceedAfterTenantPicked(startIntent, singleTenantId);
            return true;
        }
        // STEP 1: Tenant selection response
        if (isSessionFresh && (sessionData === null || sessionData === void 0 ? void 0 : sessionData.stage) === 'awaiting_tenant') {
            const options = Array.isArray(sessionData.availableTenants) && sessionData.availableTenants.length > 0
                ? sessionData.availableTenants
                : scopedTenants;
            const matched = (0, whatsappFlyerLanding_1.matchSelectedTenant)(trimmed, options, 'tenant:');
            if (!matched) {
                await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, 'לא זיהיתי את הטננט שנבחר. באיזה טננט נמשיך?', options, 'tenant:');
                return true;
            }
            await proceedAfterTenantPicked(sessionData.intent, matched.id);
            return true;
        }
        const effectiveTenantId = (sessionData === null || sessionData === void 0 ? void 0 : sessionData.targetTenantId) ||
            (scopedTenants.length === 1 && !isMaster ? scopedTenants[0].id : tenantId);
        // STEP 2A: Page selection response (for edit_page or add_form_to_page)
        if (isSessionFresh && (sessionData === null || sessionData === void 0 ? void 0 : sessionData.stage) === 'awaiting_target_page') {
            const pageOpts = Array.isArray(sessionData.availablePages)
                ? sessionData.availablePages
                : [];
            const matchedPage = (0, whatsappFlyerLanding_1.matchSelectedTenant)(trimmed, pageOpts, 'page:');
            if (!matchedPage) {
                await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, 'לא זיהיתי את העמוד שנבחר. בחר עמוד מהכפתורים:', pageOpts, 'page:');
                return true;
            }
            const pageSnap = await resolvePagesCollection(db, effectiveTenantId).doc(matchedPage.id).get();
            if (!pageSnap.exists) {
                await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'העמוד שנבחר לא נמצא.');
                return true;
            }
            const pageData = pageSnap.data() || {};
            if (sessionData.intent === 'add_form_to_page') {
                await sessionRef.set({
                    stage: 'awaiting_form_source',
                    targetPageId: matchedPage.id,
                    targetPageTitle: pageData.pageTitle || matchedPage.label,
                    updatedAtMs: Date.now(),
                }, { merge: true });
                await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, `איזה טופס תרצה להוסיף לעמוד "${pageData.pageTitle || matchedPage.label}"?`, [
                    { id: 'existing', label: 'חבר טופס קיים' },
                    { id: 'new', label: 'צור טופס חדש' },
                ], 'formsrc:');
                return true;
            }
            const sectionSummary = (Array.isArray(pageData.sectionOrder) ? pageData.sectionOrder : [])
                .map((id) => {
                var _a;
                const s = (_a = pageData.sections) === null || _a === void 0 ? void 0 : _a[id];
                return s ? `- ${s.type}${s.sectionTitle || s.title || s.headline ? `: ${s.sectionTitle || s.title || s.headline}` : ''}` : '';
            })
                .filter(Boolean)
                .join('\n');
            await sessionRef.set({
                stage: 'awaiting_page_edit',
                targetPageId: matchedPage.id,
                updatedAtMs: Date.now(),
            }, { merge: true });
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `נבחר העמוד: *${pageData.pageTitle || matchedPage.label}*\n` +
                (sectionSummary ? `\n*אזורים קיימים בעמוד:*\n${sectionSummary}\n` : '') +
                `\nמה תרצה לערוך או לשנות בעמוד? (ניתן גם לשלוח תמונה חדשה, או לכתוב *"סגור"* לסיום)`);
            return true;
        }
        // STEP 2B: Form selection response (for edit_form)
        if (isSessionFresh && (sessionData === null || sessionData === void 0 ? void 0 : sessionData.stage) === 'awaiting_target_form') {
            const formOpts = Array.isArray(sessionData.availableForms)
                ? sessionData.availableForms
                : [];
            const matchedForm = (0, whatsappFlyerLanding_1.matchSelectedTenant)(trimmed, formOpts, 'form:');
            if (!matchedForm) {
                await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, 'לא זיהיתי את הטופס שנבחר. בחר טופס מהכפתורים:', formOpts, 'form:');
                return true;
            }
            const formSnap = await resolveFormsCollection(db, effectiveTenantId).doc(matchedForm.id).get();
            if (!formSnap.exists) {
                await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'הטופס שנבחר לא נמצא.');
                return true;
            }
            const formData = formSnap.data() || {};
            const stepsSummary = (Array.isArray(formData.steps) ? formData.steps : [])
                .map((st, idx) => `${idx + 1}. ${st.title || st.label || st.id} (${st.fieldType || 'text'}${st.required ? ', חובה' : ''})`)
                .join('\n');
            await sessionRef.set({
                stage: 'awaiting_form_edit',
                targetFormId: matchedForm.id,
                updatedAtMs: Date.now(),
            }, { merge: true });
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `נבחר הטופס: *${formData.title || matchedForm.label}*\n` +
                (stepsSummary ? `\n*שדות קיימים בטופס:*\n${stepsSummary}\n` : '') +
                `\nמה תרצה לערוך או להוסיף בטופס? (למשל: "הוסף שדה עיר חובה", "שנה כותרת ל...", או כתוב *"סגור"* לסיום)`);
            return true;
        }
        // STEP 3A: Execute Page Edit
        if (isSessionFresh && (sessionData === null || sessionData === void 0 ? void 0 : sessionData.stage) === 'awaiting_page_edit') {
            if (!trimmed && !(fileData === null || fileData === void 0 ? void 0 : fileData.downloadUrl))
                return false;
            const pageRef = resolvePagesCollection(db, effectiveTenantId).doc(sessionData.targetPageId);
            const pageSnap = await pageRef.get();
            if (!pageSnap.exists) {
                await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'העמוד לא נמצא במערכת.');
                return true;
            }
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'מעדכן את העמוד דרך KOSAI...');
            let uploadedImageUrl = '';
            if (fileData === null || fileData === void 0 ? void 0 : fileData.downloadUrl) {
                const stored = await (0, whatsappFlyerLanding_1.downloadAndStoreMedia)(fileData.downloadUrl, effectiveTenantId, fileData.fileName, fileData.mimeType);
                if (stored.mimeType.startsWith('image/')) {
                    uploadedImageUrl = stored.publicUrl;
                }
            }
            const pageData = pageSnap.data() || {};
            const slimSections = {};
            for (const [secId, secVal] of Object.entries(pageData.sections || {})) {
                const s = secVal;
                if (!s || typeof s !== 'object')
                    continue;
                slimSections[secId] = Object.assign(Object.assign(Object.assign(Object.assign(Object.assign(Object.assign(Object.assign(Object.assign({ type: s.type }, (s.headline ? { headline: s.headline } : {})), (s.title ? { title: s.title } : {})), (s.sectionTitle ? { sectionTitle: s.sectionTitle } : {})), (s.subtitle ? { subtitle: s.subtitle } : {})), (s.description ? { description: String(s.description).slice(0, 350) } : {})), (s.featuredDescription ? { featuredDescription: String(s.featuredDescription).slice(0, 350) } : {})), (s.addressText ? { addressText: s.addressText } : {})), (s.submitButtonText ? { submitButtonText: s.submitButtonText } : {}));
            }
            const editPrompt = `ערוך רק שדות מבוקשים בעמוד ב-KOSWEB בלי לשנות מזהי ID/Slug ובלי אימוג'ים.
עמוד נוכחי: ${JSON.stringify({ pageTitle: pageData.pageTitle, sections: slimSections }).slice(0, 4500)}
${uploadedImageUrl ? `תמונה חדשה: ${uploadedImageUrl}` : ''}
בקשה: "${trimmed || 'שלב את התמונה החדשה באזור המתאים'}"
החזר JSON בלבד:
{ "pageTitle": "אם השתנה", "updatedSections": { "<sectionId>": { ...רק השדות שהשתנו } }, "changeSummaryHe": "סיכום קצר" }`;
            const aiRes = await (0, whatsappFlyerLanding_1.callGeminiJson)(geminiKey, editPrompt, undefined, db, {
                model: 'gemini-flash-lite-latest',
                maxOutputTokens: 2048,
            });
            const mergedSections = Object.assign({}, (pageData.sections || {}));
            if ((aiRes === null || aiRes === void 0 ? void 0 : aiRes.updatedSections) && typeof aiRes.updatedSections === 'object') {
                for (const [secId, patch] of Object.entries(aiRes.updatedSections)) {
                    if (patch && typeof patch === 'object' && mergedSections[secId]) {
                        mergedSections[secId] = Object.assign(Object.assign({}, mergedSections[secId]), patch);
                    }
                }
            }
            const now = new Date().toISOString();
            await pageRef.set({
                pageTitle: (aiRes === null || aiRes === void 0 ? void 0 : aiRes.pageTitle) || pageData.pageTitle,
                sections: mergedSections,
                updatedAt: now,
            }, { merge: true });
            await sessionRef.set({ updatedAtMs: Date.now() }, { merge: true });
            const host = resolvePageHost(effectiveTenantId);
            const slug = pageData.slug || sessionData.targetPageId;
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `העמוד עודכן בהצלחה!\n${(aiRes === null || aiRes === void 0 ? void 0 : aiRes.changeSummaryHe) ? `*מה בוצע:* ${aiRes.changeSummaryHe}\n` : ''}*קישור חי:* https://${host}/p/${slug}\n\nניתן לשלוח תיקון נוסף או לכתוב *"סגור"*.`);
            return true;
        }
        // STEP 3B: Execute Form Edit (mod_forms)
        if (isSessionFresh && (sessionData === null || sessionData === void 0 ? void 0 : sessionData.stage) === 'awaiting_form_edit') {
            if (!trimmed)
                return false;
            const formRef = resolveFormsCollection(db, effectiveTenantId).doc(sessionData.targetFormId);
            const formSnap = await formRef.get();
            if (!formSnap.exists) {
                await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'הטופס לא נמצא בבונה הטפסים.');
                return true;
            }
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'מעדכן את הטופס בבונה הטפסים (KSF)...');
            const formData = formSnap.data() || {};
            const existingSteps = Array.isArray(formData.steps) ? formData.steps : [];
            const slimSteps = existingSteps.map((st, idx) => {
                var _a;
                return ({
                    id: st.id || `step_${idx + 1}`,
                    order: (_a = st.order) !== null && _a !== void 0 ? _a : idx + 1,
                    title: st.title || st.label || '',
                    fieldType: st.fieldType || 'text',
                    required: Boolean(st.required),
                    mappingKey: st.mappingKey || '',
                });
            });
            const needsCrmSchema = /(לשונית|כרטיס|crm|שדה|קשר|נתונים|קטגוריה)/i.test(trimmed);
            let existingTabs = [];
            let existingFields = [];
            if (needsCrmSchema) {
                const [existingTabsSnap, existingFieldsSnap] = await Promise.all([
                    resolveTenantSubcollection(db, effectiveTenantId, 'crm_contact_tabs').get(),
                    resolveTenantSubcollection(db, effectiveTenantId, 'crm_custom_fields').get(),
                ]);
                existingTabs = existingTabsSnap.docs.map((d) => {
                    var _a;
                    return ({
                        id: d.id,
                        label: ((_a = d.data()) === null || _a === void 0 ? void 0 : _a.label) || d.id,
                    });
                });
                existingFields = existingFieldsSnap.docs.map((d) => {
                    var _a, _b, _c;
                    return ({
                        key: ((_a = d.data()) === null || _a === void 0 ? void 0 : _a.key) || d.id,
                        label: ((_b = d.data()) === null || _b === void 0 ? void 0 : _b.label) || d.id,
                        tabId: ((_c = d.data()) === null || _c === void 0 ? void 0 : _c.tabId) || '',
                    });
                });
            }
            const crmContextLine = needsCrmSchema
                ? `\nלשוניות CRM: ${JSON.stringify(existingTabs)} | שדות CRM: ${JSON.stringify(existingFields)}\nאם התבקשה לשונית/שדה CRM חדש, החזר גם newCrmTabs / newCrmFields וקשר mappingKey="kosun_crm_<slug>".`
                : '';
            const formEditPrompt = `ערוך טופס KSF לפי בקשת המנהל באמצעות Delta Patch (בלי לשכפל שלבים שלא השתנו, ובלי אימוג'ים).${crmContextLine}
טופס נוכחי: ${JSON.stringify({ title: formData.title, steps: slimSteps }).slice(0, 4000)}
בקשה: "${trimmed}"
החזר JSON בלבד:
{
  "title": "רק אם השתנה",
  "newCrmTabs": [{ "id": "tab_...", "label": "שם", "icon": "Users" }],
  "newCrmFields": [{ "key": "kosun_crm_...", "label": "שם שדה", "type": "text|number", "tabId": "tab_...", "tabLabel": "שם" }],
  "addSteps": [{ "id": "step_new_1", "title": "שאלה", "fieldType": "text|tel|email|number|textarea|select", "required": true, "mappingKey": "kosun_crm_..." }],
  "updateSteps": [{ "id": "id קיים", "title": "...", "required": true, "mappingKey": "..." }],
  "removeStepIds": [],
  "changeSummaryHe": "סיכום קצר"
}`;
            const aiForm = await (0, whatsappFlyerLanding_1.callGeminiJson)(geminiKey, formEditPrompt, undefined, db, {
                model: 'gemini-flash-lite-latest',
                maxOutputTokens: 2048,
            });
            const { createdTabs, createdFields } = await persistCrmTabsAndFields({
                db,
                effectiveTenantId,
                newCrmTabs: aiForm === null || aiForm === void 0 ? void 0 : aiForm.newCrmTabs,
                newCrmFields: aiForm === null || aiForm === void 0 ? void 0 : aiForm.newCrmFields,
            });
            // Merge Delta Patch cleanly (while remaining backwards-compatible if full `steps` array was returned)
            let nextSteps = [...existingSteps];
            if (Array.isArray(aiForm === null || aiForm === void 0 ? void 0 : aiForm.steps) && aiForm.steps.length > 0) {
                nextSteps = aiForm.steps;
            }
            else {
                if (Array.isArray(aiForm === null || aiForm === void 0 ? void 0 : aiForm.removeStepIds) && aiForm.removeStepIds.length > 0) {
                    const removeSet = new Set(aiForm.removeStepIds.map(String));
                    nextSteps = nextSteps.filter((s) => !removeSet.has(String(s.id)));
                }
                if (Array.isArray(aiForm === null || aiForm === void 0 ? void 0 : aiForm.updateSteps)) {
                    for (const upd of aiForm.updateSteps) {
                        if (!(upd === null || upd === void 0 ? void 0 : upd.id))
                            continue;
                        const idx = nextSteps.findIndex((s) => s.id === upd.id);
                        if (idx >= 0)
                            nextSteps[idx] = Object.assign(Object.assign({}, nextSteps[idx]), upd);
                    }
                }
                if (Array.isArray(aiForm === null || aiForm === void 0 ? void 0 : aiForm.addSteps)) {
                    for (const added of aiForm.addSteps) {
                        if (!(added === null || added === void 0 ? void 0 : added.title))
                            continue;
                        nextSteps.push(Object.assign(Object.assign({}, added), { id: added.id || `step_${Date.now()}_${nextSteps.length + 1}`, order: nextSteps.length + 1 }));
                    }
                }
            }
            const now = new Date().toISOString();
            await formRef.set({
                title: (aiForm === null || aiForm === void 0 ? void 0 : aiForm.title) || formData.title,
                description: (_c = (_b = aiForm === null || aiForm === void 0 ? void 0 : aiForm.description) !== null && _b !== void 0 ? _b : formData.description) !== null && _c !== void 0 ? _c : '',
                steps: nextSteps,
                completion: (aiForm === null || aiForm === void 0 ? void 0 : aiForm.completion) || formData.completion,
                updatedAt: now,
            }, { merge: true });
            await sessionRef.set({ updatedAtMs: Date.now() }, { merge: true });
            const crmReportLines = [
                createdTabs.length > 0 ? `*לשוניות CRM שנפתחו:* ${createdTabs.join(', ')}` : '',
                createdFields.length > 0 ? `*שדות CRM שקושרו:* ${createdFields.join(', ')}` : '',
            ]
                .filter(Boolean)
                .join('\n');
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `הטופס *"${(aiForm === null || aiForm === void 0 ? void 0 : aiForm.title) || formData.title}"* עודכן בהצלחה בבונה הטפסים!\n` +
                `${(aiForm === null || aiForm === void 0 ? void 0 : aiForm.changeSummaryHe) ? `*מה בוצע:* ${aiForm.changeSummaryHe}\n` : ''}` +
                `${crmReportLines ? `${crmReportLines}\n` : ''}` +
                `\nניתן לשלוח שינוי נוסף או לכתוב *"סגור"*.`);
            return true;
        }
        // STEP 3C: Add Form to Page -> Choose existing vs new form
        if (isSessionFresh && (sessionData === null || sessionData === void 0 ? void 0 : sessionData.stage) === 'awaiting_form_source') {
            const pickedSource = (0, whatsappFlyerLanding_1.matchSelectedTenant)(trimmed, [
                { id: 'existing', label: 'חבר טופס קיים' },
                { id: 'new', label: 'צור טופס חדש' },
            ], 'formsrc:');
            if (!pickedSource) {
                await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, 'בחר האם לחבר טופס קיים או ליצור טופס חדש:', [
                    { id: 'existing', label: 'חבר טופס קיים' },
                    { id: 'new', label: 'צור טופס חדש' },
                ], 'formsrc:');
                return true;
            }
            if (pickedSource.id === 'existing') {
                const formOpts = await listFormOptions(db, effectiveTenantId);
                if (formOpts.length === 0) {
                    await sessionRef.set({ stage: 'awaiting_new_form_spec', updatedAtMs: Date.now() }, { merge: true });
                    await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'לא נמצאו טפסים קיימים בטננט. כתוב לי אילו שדות לכלול בטופס החדש שניצור עבור העמוד:');
                    return true;
                }
                await sessionRef.set({
                    stage: 'awaiting_existing_form_pick',
                    availableForms: formOpts,
                    updatedAtMs: Date.now(),
                }, { merge: true });
                await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, 'בחר את הטופס מבונה הטפסים לחיבור לעמוד:', formOpts, 'form:');
                return true;
            }
            await sessionRef.set({
                stage: 'awaiting_new_form_spec',
                updatedAtMs: Date.now(),
            }, { merge: true });
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'כתוב לי אילו פרטים/שדות תרצה שהטופס החדש יאסוף (לדוגמה: "שם מלא, טלפון, מייל ומספר משתתפים"):');
            return true;
        }
        // STEP 3D: Attach selected existing KSF form to page
        if (isSessionFresh && (sessionData === null || sessionData === void 0 ? void 0 : sessionData.stage) === 'awaiting_existing_form_pick') {
            const formOpts = Array.isArray(sessionData.availableForms)
                ? sessionData.availableForms
                : [];
            const matchedForm = (0, whatsappFlyerLanding_1.matchSelectedTenant)(trimmed, formOpts, 'form:');
            if (!matchedForm) {
                await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, 'בחר טופס מהכפתורים:', formOpts, 'form:');
                return true;
            }
            const [pageSnap, formSnap] = await Promise.all([
                resolvePagesCollection(db, effectiveTenantId).doc(sessionData.targetPageId).get(),
                resolveFormsCollection(db, effectiveTenantId).doc(matchedForm.id).get(),
            ]);
            if (!pageSnap.exists || !formSnap.exists) {
                await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'העמוד או הטופס לא נמצאו.');
                return true;
            }
            const pageData = pageSnap.data() || {};
            const formData = formSnap.data() || {};
            const { sectionId, sectionObj, nextSectionOrder } = buildSmartFormSectionForPage({
                formId: matchedForm.id,
                formTitle: formData.title || matchedForm.label,
                formSubtitle: formData.description || '',
                pageData,
            });
            await resolvePagesCollection(db, effectiveTenantId)
                .doc(sessionData.targetPageId)
                .set({
                sectionOrder: nextSectionOrder,
                sections: Object.assign(Object.assign({}, (pageData.sections || {})), { [sectionId]: sectionObj }),
                updatedAt: new Date().toISOString(),
            }, { merge: true });
            await sessionRef.delete();
            const host = resolvePageHost(effectiveTenantId);
            const slug = pageData.slug || sessionData.targetPageId;
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `אזור הטופס *"${formData.title || matchedForm.label}"* נוסף לעמוד בהצלחה!\n*קישור חי:* https://${host}/p/${slug}`);
            return true;
        }
        // STEP 3E: Create new KSF form from spec & attach as SmartForm section to page
        if (isSessionFresh && (sessionData === null || sessionData === void 0 ? void 0 : sessionData.stage) === 'awaiting_new_form_spec') {
            if (!trimmed)
                return false;
            const pageRef = resolvePagesCollection(db, effectiveTenantId).doc(sessionData.targetPageId);
            const pageSnap = await pageRef.get();
            if (!pageSnap.exists) {
                await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'העמוד לא נמצא.');
                return true;
            }
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'יוצר טופס חדש בבונה הטפסים (KSF) ומחבר אותו כאזור בעמוד...');
            const pageData = pageSnap.data() || {};
            const newFormPrompt = `אתה אדריכל טפסים חכמים (KSF) במערכת KOSUN.
צור טופס חדש עבור העמוד "${pageData.pageTitle || sessionData.targetPageTitle || ''}" לפי בקשת המנהל:
"${trimmed}"
השתמש במפתחות מיפוי CRM תקניים (kosun_crm_name, kosun_crm_phone, kosun_crm_email, kosun_crm_city, kosun_crm_notes).
אסור להשתמש באימוג'ים. החזר JSON תקני בלבד:
{
  "title": "כותרת הטופס",
  "description": "תת-כותרת קצרה",
  "submitButtonText": "שליחה והרשמה",
  "steps": [
    { "id": "step_1", "order": 1, "title": "מהו שמך המלא?", "fieldType": "text", "iconName": "User", "required": true, "mappingKey": "kosun_crm_name" }
  ],
  "completion": { "title": "תודה רבה!", "subtitle": "פרטיך נקלטו בהצלחה.", "iconName": "CheckCircle2", "showRedirectButton": false }
}`;
            const generatedForm = await (0, whatsappFlyerLanding_1.callGeminiJson)(geminiKey, newFormPrompt, undefined, db);
            const now = new Date().toISOString();
            const formId = `form_wa_${Date.now()}`;
            const formDoc = {
                id: formId,
                title: (generatedForm === null || generatedForm === void 0 ? void 0 : generatedForm.title) || 'טופס הרשמה',
                slug: `${pageData.slug || 'page'}-form-${Date.now().toString().slice(-4)}`,
                description: (generatedForm === null || generatedForm === void 0 ? void 0 : generatedForm.description) || '',
                category: 'דפי נחיתה',
                tone: 'executive_luxury',
                steps: Array.isArray(generatedForm === null || generatedForm === void 0 ? void 0 : generatedForm.steps) ? generatedForm.steps : [],
                completion: (generatedForm === null || generatedForm === void 0 ? void 0 : generatedForm.completion) || {
                    title: 'תודה רבה!',
                    subtitle: 'פרטיך נקלטו בהצלחה.',
                    iconName: 'CheckCircle2',
                    showRedirectButton: false,
                },
                status: 'published',
                isCrmSyncEnabled: true,
                crmDefaultTags: ['טופס וואטסאפ', pageData.pageTitle || 'KSF'],
                createdAt: now,
                updatedAt: now,
                createdBy: 'KOSAI WhatsApp Agent',
            };
            await resolveFormsCollection(db, effectiveTenantId).doc(formId).set(formDoc, { merge: true });
            const { sectionId, sectionObj, nextSectionOrder } = buildSmartFormSectionForPage({
                formId,
                formTitle: formDoc.title,
                formSubtitle: formDoc.description,
                submitButtonText: (generatedForm === null || generatedForm === void 0 ? void 0 : generatedForm.submitButtonText) || 'שליחה והרשמה',
                pageData,
            });
            await pageRef.set({
                sectionOrder: nextSectionOrder,
                sections: Object.assign(Object.assign({}, (pageData.sections || {})), { [sectionId]: sectionObj }),
                updatedAt: now,
            }, { merge: true });
            await sessionRef.delete();
            const host = resolvePageHost(effectiveTenantId);
            const slug = pageData.slug || sessionData.targetPageId;
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `הטופס *"${formDoc.title}"* נוצר בבונה הטפסים וחובר כאזור חדש בעמוד!\n*קישור חי:* https://${host}/p/${slug}`);
            return true;
        }
    }
    catch (err) {
        console.error('[waContentEditor] Error:', err);
        await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `חלה שגיאה בתהליך העריכה: ${(err === null || err === void 0 ? void 0 : err.message) || 'שגיאה לא צפויה'}`);
        return true;
    }
    return false;
}
exports.handleWhatsAppContentEditor = handleWhatsAppContentEditor;
//# sourceMappingURL=whatsappContentEditor.js.map