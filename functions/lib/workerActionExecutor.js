"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleExecuteWorkerAction = exports.enforceAndTrackYonyPageQuota = void 0;
const pricingCatalog_1 = require("./pricingCatalog");
const DEFAULT_KUSHAN_PHONE = '972544567299';
const BRANCH_CATEGORIES = [
    'marketing',
    'sales',
    'tech_support',
    'customer_service',
];
const DEFAULT_BRANCH_META = {
    marketing: {
        title: 'מידע ושירותים',
        buttonText: 'מידע ושירותים',
        description: 'היכרות עם השירותים, המבצעים וההטבות שלנו',
        replyText: 'נשמח לספר לך על השירותים והפתרונות שלנו! כתוב לנו במה אתה מתעניין ונחזור אליך מיד.',
        keywords: ['מידע', 'שירותים', 'שיווק', 'מבצעים', 'פרטים'],
    },
    sales: {
        title: 'הצעת מחיר ומכירות',
        buttonText: 'הצעת מחיר',
        description: 'קבלת הצעת מחיר מותאמת ותיאום שיחה',
        replyText: 'מעולה! ספר לנו בקצרה מה הצורך שלך ומה היקף הפרויקט, ונכין עבורך הצעה מדויקת.',
        keywords: ['מחיר', 'הצעה', 'מכירות', 'רכישה', 'עלות'],
    },
    tech_support: {
        title: 'תמיכה ושאלות טכניות',
        buttonText: 'תמיכה טכנית',
        description: 'מענה מהיר לתקלות ושאלות תפעוליות',
        replyText: 'אנחנו כאן לעזור! תאר בקצרה את השאלה או התקלה שנתקלת בה ונפתור זאת בהקדם.',
        keywords: ['תמיכה', 'תקלה', 'עזרה', 'טכני', 'בעיה'],
    },
    customer_service: {
        title: 'שירות לקוחות ונציג אישי',
        buttonText: 'שירות לקוחות',
        description: 'תיאום פגישה, בירורים ושיחה עם נציג',
        replyText: 'תודה שפנית לשירות הלקוחות שלנו. השאר את שמך והנושא, ונציג אישי יחזור אליך בהקדם.',
        keywords: ['שירות', 'נציג', 'אנושי', 'בירור', 'פגישה'],
    },
};
function normalizeKeywordKey(raw) {
    return String(raw || '')
        .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
        .replace(/[\u0591-\u05C7]/g, '')
        .replace(/\u00A0/g, ' ')
        .toLowerCase()
        .trim()
        .replace(/[^\w\u0590-\u05ff-]+/g, '-')
        .replace(/^-+|-+$/g, '');
}
function sanitizePhoneDigits(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits)
        return '';
    if (digits.startsWith('0') && digits.length >= 9 && digits.length <= 10) {
        return `972${digits.slice(1)}`;
    }
    return digits;
}
function sanitizeDomain(raw, tenantId) {
    const cleaned = String(raw || '')
        .trim()
        .replace(/^https?:\/\//i, '')
        .replace(/\/+$/, '');
    if (cleaned)
        return cleaned;
    if (tenantId === '_master')
        return 'kosun.pro';
    return `${tenantId}.kosun.pro`;
}
/**
 * Atomically enforces and increments Yony's monthly page creation quota
 * on tenants/{tenantId}/settings/staff_roster (resets automatically on new YYYY-MM).
 */
async function enforceAndTrackYonyPageQuota(db, tenantId) {
    var _a;
    const cleanTenant = String(tenantId || '').trim().toLowerCase();
    const defaultLimit = (_a = pricingCatalog_1.AGENTS_CATALOG.branding_agent.monthlyPageLimit) !== null && _a !== void 0 ? _a : 5;
    const nowIso = new Date().toISOString();
    const currentMonth = nowIso.slice(0, 7);
    const rosterRef = db.collection('tenants').doc(cleanTenant).collection('settings').doc('staff_roster');
    return db.runTransaction(async (tx) => {
        var _a;
        const rosterSnap = await tx.get(rosterRef);
        const roster = rosterSnap.exists ? rosterSnap.data() : {};
        const monthlyPageLimit = Math.max(1, Number((_a = roster.monthlyPageLimit) !== null && _a !== void 0 ? _a : defaultLimit) || defaultLimit);
        const isSameMonth = roster.lastPageQuotaMonth === currentMonth;
        const currentUsed = isSameMonth ? Math.max(0, Number(roster.monthlyPagesUsed || 0)) : 0;
        if (currentUsed >= monthlyPageLimit) {
            return {
                monthlyPagesUsed: currentUsed,
                monthlyPageLimit,
                pageQuotaExceeded: true,
            };
        }
        const nextUsed = currentUsed + 1;
        tx.set(rosterRef, {
            monthlyPageLimit,
            monthlyPagesUsed: nextUsed,
            lastPageQuotaMonth: currentMonth,
            updatedAtIso: nowIso,
        }, { merge: true });
        return {
            monthlyPagesUsed: nextUsed,
            monthlyPageLimit,
            pageQuotaExceeded: false,
        };
    });
}
exports.enforceAndTrackYonyPageQuota = enforceAndTrackYonyPageQuota;
async function handleExecuteWorkerAction(db, body) {
    var _a, _b, _c, _d, _e, _f;
    const rawTenantId = String((body === null || body === void 0 ? void 0 : body.tenantId) || '').trim();
    const tenantId = rawTenantId.toLowerCase();
    if (!tenantId || tenantId === 'guest' || tenantId === 'anonymous' || tenantId === 'demo') {
        return {
            success: false,
            statusCode: 400,
            error: 'נדרש מזהה משרד (tenantId) תקין ומחובר כדי לשמור נכסים אמיתיים במערכת.',
        };
    }
    const SUPPORTED_ACTION_TYPES = [
        'whatsapp_automation',
        'crm_pipeline',
        'community_hub',
        'payment_request',
        'receipt_issue',
        'expenses_tracker',
        'visual_upgrade',
        'market_research',
        'landing_page',
    ];
    const actionType = String((body === null || body === void 0 ? void 0 : body.actionType) || '').trim();
    if (!SUPPORTED_ACTION_TYPES.includes(actionType)) {
        return {
            success: false,
            statusCode: 400,
            error: `סוג פעולה לא נתמך: ${actionType || 'חסר'}`,
        };
    }
    const payload = (body === null || body === void 0 ? void 0 : body.payload) && typeof body.payload === 'object' ? body.payload : {};
    const workerId = String((body === null || body === void 0 ? void 0 : body.workerId) || 'koby_crm').trim() || 'koby_crm';
    const nowIso = new Date().toISOString();
    // Load tenant metadata once (for kosunPhone, companyName, fullDomain, ownerPhone)
    let tenantData = {};
    try {
        const tenantSnap = await db.collection('tenants').doc(tenantId).get();
        if (tenantSnap.exists) {
            tenantData = tenantSnap.data() || {};
        }
    }
    catch (err) {
        console.warn(`[workerActionExecutor] Could not read tenant doc ${tenantId}:`, err);
    }
    const kushanPhone = sanitizePhoneDigits(tenantData.kosunPhone) || DEFAULT_KUSHAN_PHONE;
    const companyName = String(payload.companyName ||
        tenantData.businessName ||
        tenantData.companyName ||
        tenantData.name ||
        tenantId).trim() || tenantId;
    // =========================================================================
    // CASE 1: WHATSAPP AUTOMATION (Service Tree + Master Keyword Routing)
    // =========================================================================
    if (actionType === 'whatsapp_automation') {
        const rawTrigger = String(payload.triggerKeyword || companyName || tenantId).trim();
        const triggerKeyword = rawTrigger || tenantId;
        const kwKey = normalizeKeywordKey(triggerKeyword) || normalizeKeywordKey(tenantId) || 'start';
        const waMeLink = `https://wa.me/${kushanPhone}?text=${encodeURIComponent(triggerKeyword)}`;
        const welcomeMessage = String(payload.welcomeMessage || '').trim() ||
            `שלום וברוכים הבאים ל-${companyName}! 👋 איך נוכל לעזור לך היום? בחר מהאפשרויות למטה:`;
        const inputButtons = Array.isArray(payload.botButtons)
            ? payload.botButtons
            : Array.isArray(payload.branches)
                ? payload.branches
                : [];
        const branches = {};
        const nodes = {};
        BRANCH_CATEGORIES.forEach((cat, idx) => {
            const defaults = DEFAULT_BRANCH_META[cat];
            const byCategory = payload.branches && !Array.isArray(payload.branches) && payload.branches[cat]
                ? payload.branches[cat]
                : inputButtons.find((b) => (b === null || b === void 0 ? void 0 : b.category) === cat) || inputButtons[idx] || {};
            const rootNodeId = `node_${cat}`;
            const title = String(byCategory.title || defaults.title).trim().slice(0, 60);
            const buttonText = String(byCategory.buttonText || byCategory.title || defaults.buttonText)
                .trim()
                .slice(0, 20);
            const description = String(byCategory.description || defaults.description).trim().slice(0, 120);
            const replyText = String(byCategory.replyText || defaults.replyText).trim();
            const semanticKeywords = Array.isArray(byCategory.semanticKeywords) && byCategory.semanticKeywords.length > 0
                ? byCategory.semanticKeywords.map((k) => String(k).trim()).filter(Boolean)
                : defaults.keywords;
            const semanticIntents = Array.isArray(byCategory.semanticIntents) && byCategory.semanticIntents.length > 0
                ? byCategory.semanticIntents.map((k) => String(k).trim()).filter(Boolean)
                : [title, description];
            const synonyms = Array.isArray(byCategory.synonyms) && byCategory.synonyms.length > 0
                ? byCategory.synonyms.map((k) => String(k).trim()).filter(Boolean)
                : [buttonText];
            branches[cat] = {
                category: cat,
                title,
                buttonText,
                description,
                rootNodeId,
            };
            nodes[rootNodeId] = {
                id: rootNodeId,
                category: cat,
                parentId: null,
                title,
                buttonText,
                replyText,
                childrenIds: [],
                semanticKeywords,
                semanticIntents,
                synonyms,
            };
        });
        const ownerPhone = sanitizePhoneDigits(tenantData.ownerPhone || tenantData.phone);
        const managerPhones = ownerPhone ? [ownerPhone] : [];
        const serviceTreeDoc = {
            id: 'default',
            tenantId,
            companyName,
            isActive: true,
            keyword: triggerKeyword,
            waMeLink,
            managerGatewayPhone: kushanPhone,
            managerPhones,
            welcomeMessage,
            branches,
            nodes,
            updatedAtIso: nowIso,
            createdByWorkerId: workerId,
        };
        const treePath = `tenants/${tenantId}/kos_whatsup_service_trees/default`;
        const routingPath = `tenants/_master/whatsapp_keyword_routing/${kwKey}`;
        await db
            .collection('tenants')
            .doc(tenantId)
            .collection('kos_whatsup_service_trees')
            .doc('default')
            .set(serviceTreeDoc, { merge: true });
        await db
            .collection('tenants')
            .doc('_master')
            .collection('whatsapp_keyword_routing')
            .doc(kwKey)
            .set({
            tenantId,
            keyword: triggerKeyword,
            isActive: true,
            source: workerId,
            updatedAtIso: nowIso,
        }, { merge: true });
        const createdAssets = [
            {
                kind: 'whatsapp_tree',
                id: 'default',
                collectionPath: treePath,
                labelHe: `עץ שירות WhatsApp — ${companyName}`,
                detailHe: `${BRANCH_CATEGORIES.length} כפתורי תפריט פעילים`,
                liveUrl: waMeLink,
            },
            {
                kind: 'whatsapp_keyword',
                id: kwKey,
                collectionPath: routingPath,
                labelHe: `מילת טריגר פעילה: "${triggerKeyword}"`,
                detailHe: `ניתוב אוטומטי לעץ השירות של ${companyName}`,
                liveUrl: waMeLink,
            },
        ];
        return {
            success: true,
            statusCode: 200,
            actionType,
            waMeTestUrl: waMeLink,
            triggerKeyword,
            welcomeMessage,
            createdAssets,
        };
    }
    // =========================================================================
    // CASE 2: CRM PIPELINE (Lead Form + Lead Group)
    // =========================================================================
    if (actionType === 'crm_pipeline') {
        const formId = `koby_leads_${Date.now()}`;
        const formTitleHe = String(payload.formTitleHe || '').trim() || `טופס לידים — ${companyName}`;
        const formDescriptionHe = String(payload.formDescriptionHe || '').trim() ||
            'השאירו פרטים ונחזור אליכם בהקדם עם מענה מותאם אישית.';
        const submitButtonTextHe = String(payload.submitButtonTextHe || '').trim() || 'שלח פרטים';
        const rawFields = Array.isArray(payload.fields) && payload.fields.length > 0
            ? payload.fields
            : [
                { label: 'שם מלא', type: 'text', required: true },
                { label: 'טלפון / וואטסאפ', type: 'tel', required: true },
                { label: 'אימייל', type: 'email', required: false },
                { label: 'במה נוכל לעזור?', type: 'textarea', required: false },
            ];
        const mappedFields = rawFields.slice(0, 10).map((f, idx) => {
            const label = String((f === null || f === void 0 ? void 0 : f.label) || `שדה ${idx + 1}`).trim();
            const rawType = String((f === null || f === void 0 ? void 0 : f.type) || 'text').trim().toLowerCase();
            const allowedTypes = ['text', 'tel', 'phone', 'email', 'textarea', 'select', 'single_choice', 'multi_choice', 'number', 'checkbox'];
            const type = allowedTypes.includes(rawType) ? rawType : 'text';
            const options = Array.isArray(f === null || f === void 0 ? void 0 : f.options)
                ? f.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 8)
                : undefined;
            return Object.assign({ id: String((f === null || f === void 0 ? void 0 : f.id) || `field_${idx + 1}`), name: String((f === null || f === void 0 ? void 0 : f.name) || `field_${idx + 1}`), label,
                type, required: (f === null || f === void 0 ? void 0 : f.required) !== undefined ? Boolean(f.required) : idx < 2, placeholder: String((f === null || f === void 0 ? void 0 : f.placeholder) || label).trim() }, (options && options.length > 0 ? { options } : {}));
        });
        const mappedSteps = mappedFields.map((f, idx) => {
            const fieldType = f.type === 'tel'
                ? 'phone'
                : f.type === 'select'
                    ? 'single_choice'
                    : f.type === 'checkbox'
                        ? 'multi_choice'
                        : f.type;
            const lower = f.label.toLowerCase();
            const mappingKey = fieldType === 'phone' || lower.includes('טלפון') || lower.includes('נייד') || lower.includes('וואטסאפ')
                ? 'conta_phone'
                : fieldType === 'email' || lower.includes('אימייל') || lower.includes('מייל')
                    ? 'email'
                    : lower.includes('שם') && !lower.includes('עסק') && !lower.includes('חברה')
                        ? 'conta_name'
                        : f.name;
            return Object.assign({ id: `step_${idx + 1}`, order: idx, title: f.label, fieldType, iconName: fieldType === 'phone'
                    ? 'Phone'
                    : fieldType === 'email'
                        ? 'Mail'
                        : fieldType === 'single_choice' || fieldType === 'multi_choice'
                            ? 'ListChecks'
                            : fieldType === 'textarea'
                                ? 'MessageSquare'
                                : 'User', placeholder: f.placeholder || f.label, required: f.required, mappingKey }, (f.options
                ? {
                    options: f.options.map((opt, oIdx) => ({
                        id: `opt_${oIdx + 1}`,
                        label: opt,
                        value: opt,
                    })),
                }
                : {}));
        });
        const pipelineStagesHe = Array.isArray(payload.pipelineStagesHe) && payload.pipelineStagesHe.length > 0
            ? payload.pipelineStagesHe.map((s) => String(s).trim()).filter(Boolean).slice(0, 8)
            : ['ליד חדש', 'שיחת היכרות', 'הצעת מחיר', 'נסגר בהצלחה'];
        const autoReplyHe = String(payload.autoReplyHe || '').trim() ||
            `תודה שפנית ל-${companyName}! קיבלנו את הפרטים שלך ונחזור אליך בהקדם.`;
        const targetGroupNameHe = String(payload.targetGroupNameHe || '').trim() || `לידים חדשים — ${companyName}`;
        const targetGroupDescriptionHe = String(payload.targetGroupDescriptionHe || '').trim() ||
            'קבוצת קליטה אוטומטית ללידים הנכנסים מטופס ה-CRM של קובי.';
        const formDoc = {
            id: formId,
            slug: formId,
            title: formTitleHe,
            description: formDescriptionHe,
            submitButtonText: submitButtonTextHe,
            status: 'published',
            isPublic: true,
            type: 'leads',
            tone: 'innovative_tech',
            fields: mappedFields,
            steps: mappedSteps,
            theme: {
                primaryColor: '#0f172a',
                accentColor: '#06b6d4',
                backgroundColor: '#020617',
                textColor: '#f8fafc',
                cardBackground: '#0f172a',
                borderRadius: 'xl',
                showProgressBar: true,
                showStepNumbers: true,
                luxuryBorder: true,
                buttonStyle: 'gradient',
                displayMode: 'standard_card',
            },
            completion: {
                title: 'הפרטים נקלטו בהצלחה!',
                subtitle: autoReplyHe,
                iconName: 'CheckCircle2',
                showRedirectButton: false,
            },
            isCrmSyncEnabled: true,
            crmDefaultCommunity: targetGroupNameHe,
            crmDefaultTags: ['ליד חדש', 'קובי'],
            whatsappAutomationEnabled: true,
            pipelineStagesHe,
            autoReplyHe,
            createdByWorkerId: workerId,
            createdAt: nowIso,
            updatedAt: nowIso,
        };
        const formRef = db.collection('tenants').doc(tenantId).collection('mod_forms').doc(formId);
        const groupRef = db.collection('tenants').doc(tenantId).collection('crm_groups').doc();
        const groupId = groupRef.id;
        const groupDoc = {
            id: groupId,
            name: targetGroupNameHe,
            type: 'manual',
            category: 'group',
            description: targetGroupDescriptionHe,
            color: '#2563eb',
            count: 0,
            createdByWorkerId: workerId,
            createdAt: nowIso,
            updatedAt: nowIso,
        };
        await Promise.all([formRef.set(formDoc), groupRef.set(groupDoc)]);
        const domain = sanitizeDomain(tenantData.fullDomain, tenantId);
        const formUrl = `https://${domain}/?formId=${encodeURIComponent(formId)}`;
        const createdAssets = [
            {
                kind: 'lead_form',
                id: formId,
                collectionPath: `tenants/${tenantId}/mod_forms/${formId}`,
                labelHe: `טופס לידים פעיל: ${formTitleHe}`,
                detailHe: `${mappedFields.length} שדות קליטה · ${pipelineStagesHe.length} שלבי פייפליין`,
                liveUrl: formUrl,
            },
            {
                kind: 'crm_group',
                id: groupId,
                collectionPath: `tenants/${tenantId}/crm_groups/${groupId}`,
                labelHe: `קבוצת CRM: ${targetGroupNameHe}`,
                detailHe: targetGroupDescriptionHe,
            },
        ];
        return {
            success: true,
            statusCode: 200,
            actionType,
            formId,
            formUrl,
            groupId,
            createdAssets,
        };
    }
    // =========================================================================
    // CASE 3: COMMUNITY HUB (CRM Community Groups + Draft Broadcast Templates)
    // =========================================================================
    if (actionType === 'community_hub') {
        const rawGroups = Array.isArray(payload.groupsToCreate) && payload.groupsToCreate.length > 0
            ? payload.groupsToCreate.slice(0, 4)
            : [
                {
                    name: `קהילת הלקוחות של ${companyName}`,
                    category: 'community',
                    description: 'עדכונים שוטפים, הטבות בלעדיות וטיפים מקצועיים.',
                    color: '#10b981',
                },
                {
                    name: `לקוחות VIP — ${companyName}`,
                    category: 'community',
                    description: 'מועדון לקוחות מועדפים עם גישה מוקדמת להטבות.',
                    color: '#059669',
                },
            ];
        const rawBroadcasts = Array.isArray(payload.broadcastTemplates) && payload.broadcastTemplates.length > 0
            ? payload.broadcastTemplates.slice(0, 4)
            : [
                {
                    titleHe: 'הודעת ברוכים הבאים לקהילה',
                    messageHe: `ברוכים הבאים לקהילה של ${companyName}! שמחים שאתם כאן. נשתף כאן עדכונים שווים והטבות בלעדיות.`,
                    timingHe: 'מיידי עם הצטרפות',
                },
                {
                    titleHe: 'עדכון שבועי והטבה לחברי הקהילה',
                    messageHe: `שבוע טוב מחברי ${companyName}! הכנו לכם טיפ קצר והטבה מיוחדת לשבוע הקרוב. השיבו להודעה לפרטים.`,
                    timingHe: 'יום ראשון בשעה 10:00',
                },
            ];
        const createdGroups = [];
        const createdGroupIds = [];
        const createdAssets = [];
        for (const item of rawGroups) {
            const groupRef = db.collection('tenants').doc(tenantId).collection('crm_groups').doc();
            const id = groupRef.id;
            const name = String((item === null || item === void 0 ? void 0 : item.name) || `קבוצת קהילה — ${companyName}`).trim();
            const category = String((item === null || item === void 0 ? void 0 : item.category) || 'community').trim();
            const description = String((item === null || item === void 0 ? void 0 : item.description) || '').trim();
            const color = String((item === null || item === void 0 ? void 0 : item.color) || '#10b981').trim();
            await groupRef.set({
                id,
                name,
                type: 'manual',
                category,
                description,
                color,
                count: 0,
                createdByWorkerId: workerId,
                createdAt: nowIso,
                updatedAt: nowIso,
            });
            createdGroupIds.push(id);
            createdGroups.push({ id, name, category, description, color });
            createdAssets.push({
                kind: 'crm_group',
                id,
                collectionPath: `tenants/${tenantId}/crm_groups/${id}`,
                labelHe: `קבוצת קהילה: ${name}`,
                detailHe: description || `קטגוריה: ${category}`,
            });
        }
        const createdBroadcasts = [];
        for (const item of rawBroadcasts) {
            const remRef = db.collection('tenants').doc(tenantId).collection('scheduled_reminders').doc();
            const id = remRef.id;
            const titleHe = String((item === null || item === void 0 ? void 0 : item.titleHe) || 'טיוטת שידור לקהילה').trim();
            const messageHe = String((item === null || item === void 0 ? void 0 : item.messageHe) || '').trim();
            const timingHe = String((item === null || item === void 0 ? void 0 : item.timingHe) || 'מתוזמן ידנית').trim();
            await remRef.set({
                id,
                titleHe,
                messageHe,
                timingHe,
                status: 'draft_ready',
                channel: 'whatsapp_community',
                targetGroupIds: createdGroupIds,
                createdByWorkerId: workerId,
                createdAtIso: nowIso,
            });
            createdBroadcasts.push({ id, titleHe, messageHe, timingHe });
            createdAssets.push({
                kind: 'scheduled_broadcast',
                id,
                collectionPath: `tenants/${tenantId}/scheduled_reminders/${id}`,
                labelHe: `טיוטת שידור: ${titleHe}`,
                detailHe: timingHe,
            });
        }
        return {
            success: true,
            statusCode: 200,
            actionType,
            groups: createdGroups,
            broadcastTemplates: createdBroadcasts,
            createdAssets,
        };
    }
    // =========================================================================
    // CASE 4: PAYMENT REQUEST (Sarit — Payment Form + Payment Request)
    // =========================================================================
    if (actionType === 'payment_request') {
        const ts = Date.now();
        const formId = `sarit_pay_${ts}`;
        const prId = `pr_${ts}`;
        const serviceTitleHe = String(payload.serviceTitleHe || payload.title || payload.descriptionHe || '').trim() ||
            `תשלום עבור שירות — ${companyName}`;
        const rawAmount = Number(payload.amountILS);
        const amountILS = Number.isFinite(rawAmount) && rawAmount > 0 ? Math.round(rawAmount * 100) / 100 : 250;
        const clientNameHe = String(payload.clientNameHe || payload.clientName || '').trim();
        const paymentMessageHe = String(payload.paymentMessageHe || '').trim() ||
            `שלום${clientNameHe ? ` ${clientNameHe}` : ''}, מצורף קישור מאובטח לתשלום בסך ₪${amountILS} עבור "${serviceTitleHe}" (${companyName}):`;
        const domain = sanitizeDomain(tenantData.fullDomain || tenantData.customDomain, tenantId);
        const paymentUrl = `https://${domain}/?formId=${formId}`;
        const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(`${paymentMessageHe}\n${paymentUrl}`)}`;
        const formRef = db
            .collection('tenants')
            .doc(tenantId)
            .collection('mod_forms')
            .doc(formId);
        const prRef = db
            .collection('tenants')
            .doc(tenantId)
            .collection('payment_requests')
            .doc(prId);
        await Promise.all([
            formRef.set({
                id: formId,
                type: 'payment',
                title: serviceTitleHe,
                amountILS,
                isPublic: true,
                status: 'active',
                steps: [
                    {
                        id: 'field_full_name',
                        fieldType: 'text',
                        mappingKey: 'fullName',
                        title: 'שם מלא',
                        placeholder: 'שם מלא',
                        required: true,
                    },
                    {
                        id: 'field_phone',
                        fieldType: 'phone',
                        mappingKey: 'phone',
                        title: 'טלפון',
                        placeholder: 'טלפון',
                        required: true,
                    },
                    {
                        id: 'field_email',
                        fieldType: 'email',
                        mappingKey: 'email',
                        title: 'אימייל',
                        placeholder: 'אימייל',
                        required: false,
                    },
                    {
                        id: 'field_payment',
                        fieldType: 'payment',
                        title: serviceTitleHe,
                        defaultValue: amountILS,
                        paymentDocumentType: 320,
                        required: true,
                    },
                ],
                completion: {
                    title: 'התשלום הושלם בהצלחה!',
                    subtitle: 'הקבלה המקורית תישלח אליך לוואטסאפ בדקות הקרובות.',
                },
                fields: [
                    {
                        id: 'field_full_name',
                        name: 'fullName',
                        label: 'שם מלא',
                        type: 'text',
                        required: true,
                        placeholder: 'שם מלא',
                    },
                    {
                        id: 'field_phone',
                        name: 'phone',
                        label: 'טלפון',
                        type: 'tel',
                        required: true,
                        placeholder: 'טלפון',
                    },
                    {
                        id: 'field_email',
                        name: 'email',
                        label: 'אימייל',
                        type: 'email',
                        required: false,
                        placeholder: 'אימייל',
                    },
                ],
                createdByWorkerId: 'sarit_accounting',
                createdAt: nowIso,
                updatedAt: nowIso,
            }),
            prRef.set({
                id: prId,
                formId,
                serviceTitleHe,
                amountILS,
                clientNameHe,
                paymentMessageHe,
                status: 'active',
                paymentUrl,
                whatsappShareUrl,
                createdAtIso: nowIso,
                createdByWorkerId: 'sarit_accounting',
            }),
        ]);
        const createdAssets = [
            {
                kind: 'payment_form',
                id: formId,
                collectionPath: `tenants/${tenantId}/mod_forms/${formId}`,
                labelHe: `טופס תשלום פעיל: ${serviceTitleHe}`,
                detailHe: `₪${amountILS.toLocaleString('he-IL')}`,
                liveUrl: paymentUrl,
            },
            {
                kind: 'payment_request',
                id: prId,
                collectionPath: `tenants/${tenantId}/payment_requests/${prId}`,
                labelHe: `דרישת תשלום${clientNameHe ? ` — ${clientNameHe}` : ''}`,
                detailHe: `${serviceTitleHe} · ₪${amountILS.toLocaleString('he-IL')}`,
                liveUrl: whatsappShareUrl,
            },
        ];
        return {
            success: true,
            statusCode: 200,
            actionType,
            formId,
            requestId: prId,
            paymentUrl,
            whatsappShareUrl,
            createdAssets,
        };
    }
    // =========================================================================
    // CASE 5: RECEIPT ISSUE (Sarit — Accounting Document)
    // =========================================================================
    if (actionType === 'receipt_issue') {
        const ts = Date.now();
        const docId = `doc_${ts}`;
        const year = new Date().getFullYear();
        const suffix = String(ts % 10000).padStart(4, '0');
        const docNumber = `KOS-${year}-${suffix}`;
        const docTypeHe = String(payload.docTypeHe || payload.documentTypeLabelHe || payload.docType || '').trim() ||
            'חשבונית מס / קבלה';
        const clientNameHe = String(payload.clientNameHe || payload.clientName || 'לקוח').trim() || 'לקוח';
        const rawAmount = Number(payload.amountILS);
        const amountILS = Number.isFinite(rawAmount) && rawAmount > 0 ? Math.round(rawAmount * 100) / 100 : 0;
        const descriptionHe = String(payload.descriptionHe || payload.description || payload.serviceDescription || '').trim() ||
            `שירותים מקצועיים — ${companyName}`;
        const paymentMethodHe = String(payload.paymentMethodHe || payload.paymentMethod || '').trim() || 'העברה בנקאית';
        await db
            .collection('tenants')
            .doc(tenantId)
            .collection('accounting_documents')
            .doc(docId)
            .set({
            id: docId,
            docNumber,
            docTypeHe,
            clientNameHe,
            amountILS,
            descriptionHe,
            paymentMethodHe,
            status: 'issued_draft',
            createdAtIso: nowIso,
            createdByWorkerId: 'sarit_accounting',
        });
        const createdAssets = [
            {
                kind: 'accounting_document',
                id: docId,
                collectionPath: `tenants/${tenantId}/accounting_documents/${docId}`,
                labelHe: `${docTypeHe} #${docNumber} — ${clientNameHe}`,
                detailHe: `₪${amountILS.toLocaleString('he-IL')} · ${paymentMethodHe}`,
            },
        ];
        return {
            success: true,
            statusCode: 200,
            actionType,
            docId,
            docNumber,
            createdAssets,
        };
    }
    // =========================================================================
    // CASE 6: EXPENSES TRACKER (Sarit — Business Expenses Ledger)
    // =========================================================================
    if (actionType === 'expenses_tracker') {
        const ts = Date.now();
        const rawExpenses = Array.isArray(payload.expenses) && payload.expenses.length > 0
            ? payload.expenses.slice(0, 5)
            : [
                {
                    supplierName: String(payload.supplierName || 'ספק כללי').trim() || 'ספק כללי',
                    categoryHe: String(payload.categoryHe || payload.expenseCategoryHe || 'הוצאות תפעול').trim() ||
                        'הוצאות תפעול',
                    amountILS: Number(payload.amountILS) || 0,
                    notesHe: String(payload.notesHe || payload.descriptionHe || '').trim(),
                },
            ];
        const savedExpenses = [];
        const createdAssets = [];
        for (let idx = 0; idx < rawExpenses.length; idx++) {
            const item = rawExpenses[idx] || {};
            const expId = `exp_${ts}_${idx}`;
            const supplierName = String(item.supplierName || `ספק #${idx + 1}`).trim() || `ספק #${idx + 1}`;
            const categoryHe = String(item.categoryHe || item.expenseCategoryHe || 'הוצאות תפעול').trim() ||
                'הוצאות תפעול';
            const rawAmount = Number(item.amountILS);
            const amountILS = Number.isFinite(rawAmount) && rawAmount >= 0 ? Math.round(rawAmount * 100) / 100 : 0;
            const notesHe = String(item.notesHe || item.descriptionHe || '').trim();
            const expenseDoc = {
                id: expId,
                supplierName,
                categoryHe,
                amountILS,
                notesHe,
                status: 'recorded',
                createdAtIso: nowIso,
                createdByWorkerId: 'sarit_accounting',
            };
            await db
                .collection('tenants')
                .doc(tenantId)
                .collection('business_expenses')
                .doc(expId)
                .set(expenseDoc);
            savedExpenses.push(expenseDoc);
            createdAssets.push({
                kind: 'business_expense',
                id: expId,
                collectionPath: `tenants/${tenantId}/business_expenses/${expId}`,
                labelHe: `הוצאה: ${supplierName} (₪${amountILS.toLocaleString('he-IL')})`,
                detailHe: `${categoryHe}${notesHe ? ` · ${notesHe}` : ''}`,
            });
        }
        return {
            success: true,
            statusCode: 200,
            actionType,
            expenses: savedExpenses,
            createdAssets,
        };
    }
    // =========================================================================
    // CASE 7: VISUAL UPGRADE (Yony — Brand DNA Document)
    // =========================================================================
    if (actionType === 'visual_upgrade') {
        let quotaResult;
        if (workerId === 'yony_branding' && payload.isPageCreation === true) {
            quotaResult = await enforceAndTrackYonyPageQuota(db, tenantId);
            if (quotaResult.pageQuotaExceeded) {
                return {
                    success: false,
                    statusCode: 429,
                    error: `הגעת למכסה החודשית של יוני (${quotaResult.monthlyPagesUsed}/${quotaResult.monthlyPageLimit} עמודים בחודש).`,
                    actionType,
                    monthlyPagesUsed: quotaResult.monthlyPagesUsed,
                    monthlyPageLimit: quotaResult.monthlyPageLimit,
                    pageQuotaExceeded: true,
                };
            }
        }
        const brandName = String(payload.brandName || payload.brandNameHe || payload.businessName || companyName).trim() ||
            companyName;
        const taglineHe = String(payload.taglineHe || payload.brandTaglineHe || '').trim() ||
            `${brandName} — מותג מדויק, נקי ובלתי נשכח.`;
        const rawPalette = payload.palette && typeof payload.palette === 'object' ? payload.palette : {};
        const primaryHex = String(rawPalette.primaryHex || '#1e3a8a').trim() || '#1e3a8a';
        const secondaryHex = String(rawPalette.secondaryHex || '#0f172a').trim() || '#0f172a';
        const accentHex = String(rawPalette.accentHex || '#f59e0b').trim() || '#f59e0b';
        const toneOfVoiceHe = String(payload.toneOfVoiceHe || '').trim() ||
            'מקצועי, בהיר, חם ובטוח בעצמו — בגובה העיניים.';
        const keyMessagesHe = Array.isArray(payload.keyMessagesHe) && payload.keyMessagesHe.length > 0
            ? payload.keyMessagesHe.map((m) => String(m).trim()).filter(Boolean).slice(0, 6)
            : Array.isArray(payload.messagingPillarsHe) && payload.messagingPillarsHe.length > 0
                ? payload.messagingPillarsHe.map((m) => String(m).trim()).filter(Boolean).slice(0, 6)
                : ['מצוינות ושירות אישי', 'תוצאות מדידות ושקיפות', 'חוויית לקוח מוקפדת'];
        await Promise.all([
            db
                .collection('tenants')
                .doc(tenantId)
                .collection('brand_dna')
                .doc('default')
                .set({
                brandName,
                taglineHe,
                palette: {
                    primaryHex,
                    secondaryHex,
                    accentHex,
                },
                toneOfVoiceHe,
                keyMessagesHe,
                updatedAtIso: nowIso,
                createdByWorkerId: 'yony_branding',
            }, { merge: true }),
            db
                .collection('tenants')
                .doc(tenantId)
                .collection('settings')
                .doc('kos_branding_dna')
                .set({
                identity: {
                    companyName: brandName,
                    slogan: taglineHe,
                },
                designTokens: {
                    primaryColor: primaryHex,
                    secondaryColor: secondaryHex,
                    accentColor: accentHex,
                },
                audience: {
                    mainUvp: keyMessagesHe[0] || taglineHe,
                },
                toneOfVoiceHe,
                keyMessagesHe,
                updatedAt: nowIso,
                updatedAtIso: nowIso,
                createdByWorkerId: 'yony_branding',
            }, { merge: true }),
        ]);
        // Ensure starter home page exists in KosWebAi if missing
        const homeDocRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc('home');
        const homeSnap = await homeDocRef.get();
        if (!homeSnap.exists) {
            await homeDocRef.set({
                pageId: 'home',
                slug: 'home',
                shortSlug: 'home',
                pageTitle: brandName,
                description: taglineHe,
                published: true,
                isHomePage: true,
                category: 'עמוד הבית',
                sectionOrder: ['hero-1', 'services-1', 'contact-1'],
                sections: {
                    'hero-1': {
                        id: 'hero-1',
                        type: 'hero',
                        visible: true,
                        anchorId: 'hero',
                        layout: 'split-modern',
                        title: brandName,
                        headline: brandName,
                        subtitle: taglineHe,
                        ctaText: 'לשיחה והשארת פרטים',
                        ctaUrl: '#contact',
                    },
                    'services-1': {
                        id: 'services-1',
                        type: 'services',
                        visible: true,
                        anchorId: 'services',
                        layout: 'grid-3',
                        title: 'המסרים והשירותים שלנו',
                        subtitle: toneOfVoiceHe,
                        items: keyMessagesHe.map((m, idx) => ({
                            id: `msg_${idx + 1}`,
                            title: m.length > 48 ? `${m.slice(0, 45)}...` : m,
                            description: m,
                        })),
                    },
                    'contact-1': {
                        id: 'contact-1',
                        type: 'contact',
                        visible: true,
                        anchorId: 'contact',
                        title: 'השאירו פרטים ונחזור אליכם',
                        subtitle: taglineHe,
                        submitButtonText: 'שליחה',
                    },
                },
                globalSettings: {
                    theme: 'standard',
                    primaryColor: primaryHex,
                    secondaryColor: secondaryHex,
                    backgroundColor: '#ffffff',
                    textColor: '#0f172a',
                    fontFamily: 'Heebo',
                    companyName: brandName,
                    hideHeader: false,
                },
                createdAt: nowIso,
                updatedAt: nowIso,
                createdBy: 'Yony Brand Sync',
            });
        }
        const createdAssets = [
            {
                kind: 'brand_dna',
                id: 'kos_branding_dna',
                collectionPath: `tenants/${tenantId}/settings/kos_branding_dna`,
                labelHe: `ספר מותג (Brand DNA) — ${brandName}`,
                detailHe: `${taglineHe} · ${primaryHex} / ${secondaryHex} / ${accentHex}`,
                liveUrl: '/brand-dna',
            },
        ];
        return Object.assign(Object.assign({ success: true, statusCode: 200, actionType, brandDnaRoute: '/brand-dna' }, (quotaResult
            ? {
                monthlyPagesUsed: quotaResult.monthlyPagesUsed,
                monthlyPageLimit: quotaResult.monthlyPageLimit,
                pageQuotaExceeded: quotaResult.pageQuotaExceeded,
            }
            : {})), { createdAssets });
    }
    // =========================================================================
    // CASE 7B: LANDING PAGE (Yony — Page Creation with 5/month Quota)
    // =========================================================================
    if (actionType === 'landing_page') {
        const quota = await enforceAndTrackYonyPageQuota(db, tenantId);
        if (quota.pageQuotaExceeded) {
            return {
                success: false,
                statusCode: 429,
                error: `הגעת למכסה החודשית של יוני (${quota.monthlyPagesUsed}/${quota.monthlyPageLimit} עמודים בחודש). ניתן להמתין לחידוש החודשי או לשדרג חבילה.`,
                actionType,
                monthlyPagesUsed: quota.monthlyPagesUsed,
                monthlyPageLimit: quota.monthlyPageLimit,
                pageQuotaExceeded: true,
            };
        }
        const pageTs = Date.now();
        const pageId = `lp_${pageTs}`;
        const titleHe = String(payload.titleHe || payload.pageTitle || payload.businessName || `עמוד נחיתה — ${companyName}`).trim() ||
            `עמוד נחיתה — ${companyName}`;
        const subtitleHe = String(payload.subtitleHe || payload.descriptionHe || '').trim() ||
            `פתרון ממותג ומותאם אישית מבית ${companyName}`;
        const ctaLabelHe = String(payload.ctaLabelHe || 'השאירו פרטים עכשיו').trim() || 'השאירו פרטים עכשיו';
        const audienceHe = String(payload.audienceHe || '').trim();
        const structuredBenefits = Array.isArray(payload.benefitCards)
            ? payload.benefitCards
                .map((c) => ({
                title: String((c === null || c === void 0 ? void 0 : c.title) || '').trim(),
                description: String((c === null || c === void 0 ? void 0 : c.description) || '').trim(),
            }))
                .filter((c) => c.title)
                .slice(0, 6)
            : [];
        const rawBenefits = Array.isArray(payload.benefitsHe)
            ? payload.benefitsHe.map((s) => String(s || '').trim()).filter(Boolean)
            : String(payload.benefitsHe || '')
                .split(/\n|•|-|,/)
                .map((s) => s.trim())
                .filter(Boolean);
        const benefitItems = structuredBenefits.length
            ? structuredBenefits.map((c, idx) => ({ id: `srv_${idx + 1}`, title: c.title, description: c.description }))
            : (rawBenefits.length
                ? rawBenefits.slice(0, 6)
                : [
                    `מותאם במיוחד עבור ${titleHe}`,
                    subtitleHe,
                    `ליווי מקצועי וממותג מבית ${companyName}`,
                ]).map((b, idx) => ({
                id: `srv_${idx + 1}`,
                title: b.length > 48 ? `${b.slice(0, 45)}...` : b,
                description: b,
            }));
        const statsItems = Array.isArray(payload.stats) && payload.stats.length
            ? payload.stats.slice(0, 3).map((s) => ({
                value: String((s === null || s === void 0 ? void 0 : s.value) || '100%').trim(),
                label: String((s === null || s === void 0 ? void 0 : s.label) || '').trim(),
            }))
            : [
                { value: '100%', label: 'מותאם אישית לעסק' },
                { value: '24/7', label: 'זמינות ורישום מהיר' },
                { value: '1:1', label: 'ליווי ותוצאות בשטח' },
            ];
        const faqItems = Array.isArray(payload.faqs) && payload.faqs.length
            ? payload.faqs.slice(0, 4).map((f, idx) => ({
                id: `faq_${idx + 1}`,
                question: String((f === null || f === void 0 ? void 0 : f.question) || '').trim(),
                answer: String((f === null || f === void 0 ? void 0 : f.answer) || '').trim(),
            })).filter((f) => f.question && f.answer)
            : [
                {
                    id: 'faq_1',
                    question: `למי מתאים ${titleHe}?`,
                    answer: audienceHe ? `השירות מותאם במיוחד עבור ${audienceHe}. ${subtitleHe}` : subtitleHe,
                },
                {
                    id: 'faq_2',
                    question: 'איך מתקדמים מכאן?',
                    answer: `משאירים פרטים בטופס למטה ונציג מבית ${companyName} חוזר אליכם בהקדם.`,
                },
            ];
        // Hydrate Brand DNA colors, logo, and vibe image if available for this tenant
        let primaryColor = '#6366f1';
        let secondaryColor = '#0ea5e9';
        let backgroundColor = '#ffffff';
        let textColor = '#0f172a';
        let brandLogoUrl = '';
        let heroBgImageUrl = '';
        try {
            const [kosBrandSnap, dnaDefaultSnap, dnaMainSnap] = await Promise.all([
                db.collection('tenants').doc(tenantId).collection('settings').doc('kos_branding_dna').get(),
                db.collection('tenants').doc(tenantId).collection('brand_dna').doc('default').get(),
                db.collection('tenants').doc(tenantId).collection('brand_dna').doc('main').get(),
            ]);
            const kosBrand = kosBrandSnap.exists ? kosBrandSnap.data() || {} : null;
            const dna = dnaDefaultSnap.exists ? dnaDefaultSnap.data() || {} : dnaMainSnap.exists ? dnaMainSnap.data() || {} : null;
            if ((_a = kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.designTokens) === null || _a === void 0 ? void 0 : _a.primaryColor)
                primaryColor = String(kosBrand.designTokens.primaryColor);
            else if ((_b = dna === null || dna === void 0 ? void 0 : dna.palette) === null || _b === void 0 ? void 0 : _b.primaryHex)
                primaryColor = String(dna.palette.primaryHex);
            if ((_c = kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.designTokens) === null || _c === void 0 ? void 0 : _c.secondaryColor)
                secondaryColor = String(kosBrand.designTokens.secondaryColor);
            else if ((_d = dna === null || dna === void 0 ? void 0 : dna.palette) === null || _d === void 0 ? void 0 : _d.secondaryHex)
                secondaryColor = String(dna.palette.secondaryHex);
            if ((_e = kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.identity) === null || _e === void 0 ? void 0 : _e.logoUrl)
                brandLogoUrl = String(kosBrand.identity.logoUrl);
            if (kosBrand && Array.isArray((_f = kosBrand.identity) === null || _f === void 0 ? void 0 : _f.vibeImages) && kosBrand.identity.vibeImages[0]) {
                heroBgImageUrl = String(kosBrand.identity.vibeImages[0]);
            }
        }
        catch (_g) {
            // Fallback to default palette
        }
        const baseDomain = sanitizeDomain(tenantData.fullDomain, tenantId);
        const pagePath = `/p/${pageId}`;
        const pageUrl = `https://${baseDomain}${pagePath}`;
        const viralFooterHtml = `<div dir="rtl" style="text-align:center;padding:18px 12px;margin-top:16px;border-top:1px solid rgba(148,163,184,0.25);font-size:13px;color:#64748b;">דף זה נבנה והופק ב-3 דקות ע״י <strong>יוני</strong> · <a href="https://so.kosun.pro/?ref=${encodeURIComponent(tenantId)}" target="_blank" rel="noopener" style="color:${primaryColor};font-weight:700;text-decoration:underline;">רוצים דף כזה לעסק שלכם?</a></div>`;
        const pageDoc = {
            pageId,
            slug: pageId,
            shortSlug: pageId,
            pageTitle: titleHe,
            description: subtitleHe,
            published: true,
            isHomePage: false,
            category: 'דפי נחיתה',
            pageCategory: 'kosass',
            sectionOrder: ['hero-1', 'stats-1', 'services-1', 'faq-1', 'contact-1', 'viral-1'],
            sections: {
                'hero-1': Object.assign(Object.assign({ id: 'hero-1', type: 'hero', visible: true, anchorId: 'hero', layout: 'split-modern', title: titleHe, headline: titleHe, subtitle: subtitleHe, ctaText: ctaLabelHe, ctaUrl: '#contact', badgeText: companyName }, (brandLogoUrl ? { logoUrl: brandLogoUrl } : {})), (heroBgImageUrl ? { bgImageUrl: heroBgImageUrl, imageUrl: heroBgImageUrl } : {})),
                'stats-1': {
                    id: 'stats-1',
                    type: 'statsBento',
                    visible: true,
                    anchorId: 'stats',
                    title: 'למה דווקא עכשיו?',
                    items: statsItems.map((s, idx) => ({ id: `st_${idx + 1}`, value: s.value, label: s.label, title: s.value, description: s.label })),
                },
                'services-1': {
                    id: 'services-1',
                    type: 'services',
                    visible: true,
                    anchorId: 'services',
                    layout: 'grid-3',
                    title: 'מה מקבלים?',
                    subtitle: audienceHe ? `מותאם במיוחד עבור ${audienceHe}` : `היתרונות המרכזיים של ${titleHe}`,
                    items: benefitItems,
                },
                'faq-1': {
                    id: 'faq-1',
                    type: 'faq',
                    visible: true,
                    anchorId: 'faq',
                    title: 'שאלות נפוצות',
                    subtitle: 'כל מה שחשוב לדעת לפני שמתחילים',
                    items: faqItems,
                },
                'contact-1': {
                    id: 'contact-1',
                    type: 'contact',
                    visible: true,
                    anchorId: 'contact',
                    title: 'השאירו פרטים ונחזור אליכם',
                    subtitle: subtitleHe,
                    submitButtonText: ctaLabelHe,
                },
                'viral-1': {
                    id: 'viral-1',
                    type: 'customHtml',
                    visible: true,
                    html: viralFooterHtml,
                },
            },
            globalSettings: Object.assign(Object.assign({ theme: 'standard', primaryColor,
                secondaryColor,
                backgroundColor,
                textColor, fontFamily: 'Heebo', companyName }, (brandLogoUrl ? { logoUrl: brandLogoUrl } : {})), { hideHeader: false }),
            seoSettings: Object.assign({ title: `${titleHe} | ${companyName}`, description: subtitleHe.slice(0, 160) }, (heroBgImageUrl ? { ogImage: heroBgImageUrl } : {})),
            createdAt: nowIso,
            updatedAt: nowIso,
            createdAtIso: nowIso,
            updatedAtIso: nowIso,
            createdBy: 'Yony WhatsApp Agent',
            createdByWorkerId: workerId === 'yony_branding' ? 'yony_branding' : workerId,
        };
        await Promise.all([
            db
                .collection('tenants')
                .doc(tenantId)
                .collection('kos_web_ai_documents')
                .doc(pageId)
                .set(pageDoc, { merge: true }),
            db
                .collection('tenants')
                .doc(tenantId)
                .collection('landing_pages')
                .doc(pageId)
                .set({
                id: pageId,
                titleHe,
                subtitleHe,
                ctaLabelHe,
                liveUrl: pageUrl,
                status: 'published',
                createdAtIso: nowIso,
                createdByWorkerId: workerId === 'yony_branding' ? 'yony_branding' : workerId,
            }),
        ]);
        const createdAssets = [
            {
                kind: 'landing_page',
                id: pageId,
                collectionPath: `tenants/${tenantId}/kos_web_ai_documents/${pageId}`,
                labelHe: titleHe,
                detailHe: `${quota.monthlyPagesUsed}/${quota.monthlyPageLimit} עמודים החודש`,
                liveUrl: pageUrl,
            },
        ];
        return {
            success: true,
            statusCode: 200,
            actionType,
            pageId,
            pageUrl,
            monthlyPagesUsed: quota.monthlyPagesUsed,
            monthlyPageLimit: quota.monthlyPageLimit,
            pageQuotaExceeded: false,
            createdAssets,
        };
    }
    // =========================================================================
    // CASE 8: MARKET RESEARCH (Yony — Market Research Report)
    // =========================================================================
    const ts = Date.now();
    const reportId = `mr_${ts}`;
    const nicheHe = String(payload.nicheHe || payload.businessNiche || payload.businessField || companyName).trim() ||
        companyName;
    const rawCompetitors = Array.isArray(payload.competitorsHe)
        ? payload.competitorsHe
        : Array.isArray(payload.competitors)
            ? payload.competitors
            : [];
    const competitorsHe = rawCompetitors.length > 0
        ? rawCompetitors.slice(0, 6).map((c, idx) => ({
            name: String((c === null || c === void 0 ? void 0 : c.name) || `מתחרה #${idx + 1}`).trim(),
            strength: String((c === null || c === void 0 ? void 0 : c.strength) || (c === null || c === void 0 ? void 0 : c.strengthHe) || 'נוכחות מוכרת בשוק').trim(),
            gap: String((c === null || c === void 0 ? void 0 : c.gap) || (c === null || c === void 0 ? void 0 : c.gapHe) || 'זמני תגובה איטיים וחוסר התאמה אישית').trim(),
        }))
        : [
            {
                name: 'שחקנים ותיקים בשוק',
                strength: 'מוניטין קיים וקהל לקוחות רחב',
                gap: 'תהליכים איטיים וחוויה דיגיטלית מיושנת',
            },
            {
                name: 'ספקי לואו-קוסט',
                strength: 'מחיר כניסה נמוך',
                gap: 'איכות לא אחידה ושירות לקוחות מינימלי',
            },
        ];
    const differentiatorsHe = Array.isArray(payload.differentiatorsHe) && payload.differentiatorsHe.length > 0
        ? payload.differentiatorsHe.map((d) => String(d).trim()).filter(Boolean).slice(0, 6)
        : [
            'ליווי אישי מהיר בשילוב מערך דיגיטלי חכם',
            'שקיפות מלאה בתהליך ובתוצאות מדידות',
        ];
    const recommendedOffersHe = Array.isArray(payload.recommendedOffersHe) && payload.recommendedOffersHe.length > 0
        ? payload.recommendedOffersHe.map((o) => String(o).trim()).filter(Boolean).slice(0, 6)
        : [
            'חבילת היכרות מהירה עם תוצאה מובטחת תוך 7 ימים',
            'מסלול ליווי חודשי שקוף עם מענה ישיר בוואטסאפ',
        ];
    const summaryHe = String(payload.summaryHe || payload.positioningAngleHe || '').trim() ||
        `דוח מחקר שוק ובידול עבור תחום "${nicheHe}" — כולל ${competitorsHe.length} מתחרים מנותחים ו-${differentiatorsHe.length} נקודות בידול.`;
    await db
        .collection('tenants')
        .doc(tenantId)
        .collection('market_research_reports')
        .doc(reportId)
        .set({
        id: reportId,
        nicheHe,
        competitorsHe,
        differentiatorsHe,
        recommendedOffersHe,
        summaryHe,
        createdAtIso: nowIso,
        createdByWorkerId: 'yony_branding',
    });
    const createdAssets = [
        {
            kind: 'market_research',
            id: reportId,
            collectionPath: `tenants/${tenantId}/market_research_reports/${reportId}`,
            labelHe: `דוח מחקר שוק — ${nicheHe}`,
            detailHe: `${competitorsHe.length} מתחרים נותחו · ${differentiatorsHe.length} נקודות בידול`,
        },
    ];
    return {
        success: true,
        statusCode: 200,
        actionType,
        reportId,
        createdAssets,
    };
}
exports.handleExecuteWorkerAction = handleExecuteWorkerAction;
//# sourceMappingURL=workerActionExecutor.js.map