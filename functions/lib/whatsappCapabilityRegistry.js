"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleWhatsAppCapabilityDiscovery = exports.isCapabilityDiscoveryTrigger = exports.resolveCapabilityQuickActionCommand = exports.WHATSAPP_CAPABILITY_REGISTRY = void 0;
const whatsappFlyerLanding_1 = require("./whatsappFlyerLanding");
/**
 * Single Source of Truth for all WhatsApp AI capabilities and their numbered selector.
 */
exports.WHATSAPP_CAPABILITY_REGISTRY = [
    {
        id: 'flyer_landing',
        num: 1,
        emoji: '🚀',
        title: 'יצירת עמוד חדש (מפלייר, מ-0 או כתבה)',
        description: 'בניית עמוד 2026 מעוצב + תמונות WEBP/OG + טופס KFS + SEO מלא.',
        keywords: ['קושאן צור לי עמוד נחיתה', 'קושאן בנה דף נחיתה'],
        triggerCommand: 'קושאן צור לי עמוד נחיתה',
        requiredRole: 'admin',
    },
    {
        id: 'edit_page',
        num: 2,
        emoji: '✏️',
        title: 'עריכת עמוד קיים',
        description: 'בחירת עמוד קיים ועדכון כותרות, טקסטים, עיצוב או תמונות.',
        keywords: ['קושאן ערוך עמוד', 'קושאן עדכן עמוד'],
        triggerCommand: 'קושאן ערוך עמוד',
        requiredRole: 'admin',
    },
    {
        id: 'edit_form',
        num: 3,
        emoji: '📋',
        title: 'עריכת טופס בבונה הטפסים (KSF)',
        description: 'הוספה/שינוי שדות CRM, פתיחת לשוניות מותאמות ב-CRM ועדכון כפתור.',
        keywords: ['קושאן ערוך טופס', 'קושאן עדכן טופס'],
        triggerCommand: 'קושאן ערוך טופס',
        requiredRole: 'admin',
    },
    {
        id: 'add_form_to_page',
        num: 4,
        emoji: '➕',
        title: 'הוספת אזור טופס לעמוד קיים',
        description: 'חיבור טופס KSF קיים או יצירת טופס חדש והטמעתו בעמוד.',
        keywords: ['קושאן הוסף טופס לעמוד', 'קושאן חבר טופס לעמוד'],
        triggerCommand: 'קושאן הוסף טופס לעמוד',
        requiredRole: 'admin',
    },
    {
        id: 'cancel_session',
        num: 0,
        emoji: '🛑',
        title: 'סגירה / ביטול תהליך פעיל',
        description: 'סוגר את תהליך היצירה או העריכה הפתוח כרגע.',
        keywords: ['בטל', 'ביטול', 'סגור'],
        triggerCommand: 'סגור',
        requiredRole: 'all',
    },
];
function resolveCapabilityQuickActionCommand(rawMessageText) {
    const clean = (rawMessageText || '').trim();
    if (!clean)
        return null;
    if (clean.startsWith('cap:')) {
        const capId = clean.slice('cap:'.length).trim();
        const found = exports.WHATSAPP_CAPABILITY_REGISTRY.find((c) => c.id === capId);
        return found ? found.triggerCommand : null;
    }
    return null;
}
exports.resolveCapabilityQuickActionCommand = resolveCapabilityQuickActionCommand;
function isCapabilityDiscoveryTrigger(rawMessageText) {
    const lower = (rawMessageText || '').trim().toLowerCase();
    if (!lower)
        return false;
    return /^(קושאן[\s,:-]+)?(עזרה|תפריט|פקודות|יכולות|רשימת פקודות|מדריך|מה אתה יודע(\s+לעשות)?|מה יש לך)\??$/.test(lower);
}
exports.isCapabilityDiscoveryTrigger = isCapabilityDiscoveryTrigger;
async function fetchActiveBotKeywordsForTenant(db, tenantId) {
    const lines = [];
    try {
        const effTenant = tenantId && tenantId !== '_master' ? tenantId : '_master';
        const snap = await db.collection('tenants').doc(effTenant).collection('wa_bot_configs').get();
        snap.forEach((docSnap) => {
            const d = docSnap.data() || {};
            if (d.isActive === false)
                return;
            const name = String(d.name || d.botName || docSnap.id).trim();
            const kw = Array.isArray(d.triggerKeywords)
                ? d.triggerKeywords.filter(Boolean).slice(0, 4).join(', ')
                : '';
            lines.push(`- *${name}*${kw ? ` (מילות מפתח: ${kw})` : ''}`);
        });
    }
    catch (_a) {
        // ignore missing collection
    }
    return lines.slice(0, 6);
}
async function handleWhatsAppCapabilityDiscovery(params) {
    const { db, tenantId, targetChatId, normPhone, cleanDigits, messageText, apiKeys, greenApiInstanceId, greenApiToken, } = params;
    const trimmed = (messageText || '').trim();
    const menuSessionRef = db.collection('wa_menu_sessions').doc(`${tenantId}_${cleanDigits}`);
    // 1. Check if user replied with a menu number (0..4) while menu session is fresh (10 min)
    if (/^[0-9]$/.test(trimmed)) {
        const menuSnap = await menuSessionRef.get();
        const menuData = menuSnap.exists ? menuSnap.data() : null;
        const isFresh = menuData &&
            typeof menuData.updatedAtMs === 'number' &&
            Date.now() - menuData.updatedAtMs < 10 * 60 * 1000;
        if (isFresh) {
            const num = parseInt(trimmed, 10);
            const found = exports.WHATSAPP_CAPABILITY_REGISTRY.find((c) => c.num === num);
            if (found) {
                await menuSessionRef.delete().catch(() => { });
                return { handled: false, resolvedCommand: found.triggerCommand };
            }
        }
    }
    if (!isCapabilityDiscoveryTrigger(trimmed)) {
        return { handled: false };
    }
    const { isMaster, authorized, tenants } = await (0, whatsappFlyerLanding_1.resolveSenderTenantScope)(db, normPhone, apiKeys);
    const roleLabel = isMaster ? 'מנהל ראשי (Master)' : authorized ? 'מנהל טננט' : 'משתמש';
    const visibleCapabilities = exports.WHATSAPP_CAPABILITY_REGISTRY.filter((cap) => {
        if (cap.requiredRole === 'all')
            return true;
        if (cap.requiredRole === 'admin')
            return authorized || isMaster;
        if (cap.requiredRole === 'master')
            return isMaster;
        return false;
    });
    const activeBots = await fetchActiveBotKeywordsForTenant(db, tenants.length === 1 && !isMaster ? tenants[0].id : tenantId);
    const menuRows = visibleCapabilities
        .map((cap) => `*${cap.num}. ${cap.emoji} ${cap.title}*\n   ${cap.description}\n   _(או כתוב: "${cap.keywords[0]}")_`)
        .join('\n\n');
    const botsBlock = activeBots.length > 0
        ? `\n\n🤖 *בוטים אוטומטיים פעילים:*\n${activeBots.join('\n')}`
        : '';
    const summaryMessage = `✨ *תפריט היכולות של קושאן (${roleLabel})* ✨\n` +
        `━━━━━━━━━━━━━━━━━━\n\n` +
        menuRows +
        botsBlock +
        `\n\n━━━━━━━━━━━━━━━━━━\n` +
        `👇 *השב עם המספר הרצוי (לדוגמה: 1)* כדי להתחיל מיד!`;
    await menuSessionRef.set({
        updatedAtMs: Date.now(),
        normPhone,
    });
    await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, summaryMessage);
    return { handled: true };
}
exports.handleWhatsAppCapabilityDiscovery = handleWhatsAppCapabilityDiscovery;
//# sourceMappingURL=whatsappCapabilityRegistry.js.map