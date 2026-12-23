"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleWhatsAppYonyBot = exports.isYonyTriggerMessage = void 0;
const generative_ai_1 = require("@google/generative-ai");
const whatsappFlyerLanding_1 = require("./whatsappFlyerLanding");
const workerActionExecutor_1 = require("./workerActionExecutor");
const yonyBrandCollector_1 = require("./yonyBrandCollector");
const yonyGeminiAgent_1 = require("./yonyGeminiAgent");
const yonyLearningEngine_1 = require("./yonyLearningEngine");
const whatsappYonyWebEditor_1 = require("./whatsappYonyWebEditor");
const SESSION_TTL_MS = 30 * 60 * 1000;
function normalizeInput(raw) {
    return String(raw || '')
        .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
        .replace(/[\u0591-\u05C7]/g, '')
        .replace(/\u00A0/g, ' ')
        .trim();
}
function isYonyTriggerMessage(rawText) {
    const clean = normalizeInput(rawText)
        .replace(/[?!.,״"']/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
    if (!clean)
        return false;
    return (clean === 'יוני מה המצב' ||
        clean === 'היי יוני מה המצב' ||
        clean === 'שלום יוני מה המצב' ||
        clean === 'יוני' ||
        clean === 'תפריט יוני');
}
exports.isYonyTriggerMessage = isYonyTriggerMessage;
function isCancelCommand(clean) {
    const lower = clean.toLowerCase();
    return lower === '0' || lower === 'בטל' || lower === 'ביטול' || lower === 'סגור' || lower === 'יציאה';
}
async function resolveTenantBrandSummary(db, tenantId) {
    var _a, _b, _c, _d;
    const [kosBrandSnap, defSnap, tenantSnap] = await Promise.all([
        db.doc(`tenants/${tenantId}/settings/kos_branding_dna`).get(),
        db.doc(`tenants/${tenantId}/brand_dna/default`).get(),
        db.collection('tenants').doc(tenantId).get(),
    ]);
    const kosBrand = kosBrandSnap.exists ? kosBrandSnap.data() : null;
    const def = defSnap.exists ? defSnap.data() : null;
    const tenant = tenantSnap.exists ? tenantSnap.data() : null;
    const companyName = String(((_a = kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.identity) === null || _a === void 0 ? void 0 : _a.companyName) ||
        (def === null || def === void 0 ? void 0 : def.brandName) ||
        (tenant === null || tenant === void 0 ? void 0 : tenant.companyName) ||
        (tenant === null || tenant === void 0 ? void 0 : tenant.clientName) ||
        '').trim();
    const slogan = String(((_b = kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.identity) === null || _b === void 0 ? void 0 : _b.slogan) || (def === null || def === void 0 ? void 0 : def.taglineHe) || '').trim();
    const uvp = String(((_c = kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.audience) === null || _c === void 0 ? void 0 : _c.mainUvp) || ((_d = def === null || def === void 0 ? void 0 : def.keyMessagesHe) === null || _d === void 0 ? void 0 : _d[0]) || '').trim();
    const tone = String((kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.toneOfVoiceHe) || (def === null || def === void 0 ? void 0 : def.toneOfVoiceHe) || '').trim();
    const parts = [slogan, uvp, tone].filter(Boolean);
    const hasBrand = Boolean(kosBrand || def || (companyName && companyName !== tenantId));
    return {
        hasBrand,
        companyName: companyName || tenantId,
        contextHint: parts.slice(0, 2).join(' | '),
    };
}
function isBackToMenuCommand(clean) {
    const lower = clean.toLowerCase();
    return lower === 'תפריט' || lower === 'ראשי' || lower === 'תפריט ראשי';
}
function buildFriendlyGreetingText(senderName, tenantId) {
    const greeting = senderName ? `היי ${senderName}! ` : 'היי! ';
    return [
        `${greeting}כאן *יוני* 😊`,
        `אני מחובר למשרד *${tenantId}.kosun.pro* ומוכן לעזור לך לבנות ולשדרג הכל בשיחה חופשית.`,
        '',
        'דבר איתי חופשי לגמרי — אפשר לבקש ממני:',
        '• להקים דף נחיתה חדש או לצרף תוכן לעמוד הבית',
        '• לשדרג מיתוג, צבעים, לוגו או תמונות אווירה (אפשר לשלוח תמונה ישר לכאן!)',
        '• לערוך כותרות, שירותים ושאלות באתר',
        '• להריץ מחקר שוק או לבדוק צפיות ונתונים',
        '',
        'מה בא לך שנעשה עכשיו? _(אפשר גם לשלוח *תפריט* למספרים או *0* לסגירה)_',
    ].join('\n');
}
function buildMainMenuText(senderName, tenantId) {
    const greeting = senderName ? `שלום ${senderName}! ` : 'שלום! ';
    return [
        `${greeting}כאן *יוני* — מעצב הקריאייטיב ומנהל המותג הדיגיטלי שלך 🎨✨`,
        `משרד פעיל: *${tenantId}.kosun.pro*`,
        '',
        'במה נתקדם עכשיו? שלח מספר:',
        '1️⃣ *מצב פעולות* (שדרוג מותג, מחקר שוק, הקמת דף נחיתה, עריכת אתר)',
        '2️⃣ *מצב הצגת נתונים* (צפיות, ספר מותג, דוחות שוק, אחסון בענן, מכסת עמודים)',
        '3️⃣ *שיחה חופשית עם יוני*',
        '0️⃣ *סגירה*',
    ].join('\n');
}
function buildActionsMenuText() {
    return [
        '⚡ *מצב פעולות — יוני*',
        'בחר פעולה לביצוע (שלח מספר):',
        '1️⃣ שדרוג שפה חזותית וספר המותג של העסק',
        '2️⃣ מחקר שוק ומתחרים לעסק',
        '3️⃣ הקמת עמוד נחיתה ממותג (עד 5 עמודים בחודש)',
        '4️⃣ עריכת תוכן ועיצוב באתר (כותרות, תמונות, סגנונות ופריסה)',
        '5️⃣ השלמת פרטי המותג (לוגו, תמונות אווירה, שירותים וקופי)',
        '9️⃣ חזרה לתפריט הראשי | 0️⃣ סגירה',
    ].join('\n');
}
async function openBrandGapMenuText(db, tenantId) {
    const rep = await (0, yonyBrandCollector_1.computeBrandCompleteness)(db, tenantId);
    return [
        rep.summaryTextHe,
        '',
        'מה תרצה להשלים או לעדכן עכשיו? (שלח מספר):',
        '1️⃣ העלאת לוגו (או יצירת לוגו חדש אוטומטית)',
        '2️⃣ הוספת תמונת אווירה לענן שלך במערכת ולאתר',
        '3️⃣ עדכון השירותים המרכזיים של העסק (מתעדכן גם באתר)',
        '4️⃣ בניית שפה, מילות כוח ושאלות ותשובות של לקוחות',
        '9️⃣ חזרה לתפריט הראשי | 0️⃣ סגירה',
    ].join('\n');
}
function buildDataMenuText() {
    return [
        '📊 *מצב הצגת נתונים — יוני*',
        'בחר דוח לצפייה:',
        '1️⃣ דוח צפיות ועמודים באתר',
        '2️⃣ ספר המותג הפעיל (Brand DNA)',
        '3️⃣ דוחות מחקר שוק שמורים',
        '4️⃣ ניצולת אחסון KosCloud (1GB) ונכסי מדיה',
        '5️⃣ יתרת מכסת עמודים החודש (5 בחודש)',
        '9️⃣ חזרה לתפריט הראשי | 0️⃣ סגירה',
    ].join('\n');
}
async function handleWhatsAppYonyBot(input) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u;
    const cleanText = normalizeInput(input.messageText);
    const handledByMasterLearn = await (0, yonyLearningEngine_1.handleMasterLearningCommand)({
        db: input.db,
        normPhone: input.normPhone,
        targetChatId: input.targetChatId,
        messageText: cleanText,
        apiKeys: input.apiKeys,
        greenApiInstanceId: input.greenApiInstanceId,
        greenApiToken: input.greenApiToken,
    });
    if (handledByMasterLearn) {
        return true;
    }
    const reply = async (text) => {
        await (0, whatsappFlyerLanding_1.sendGreenApiText)(input.greenApiInstanceId, input.greenApiToken, input.targetChatId, text);
    };
    const sessionRef = input.db
        .collection('tenants')
        .doc(input.resolvedTenantId)
        .collection('whatsapp_yony_sessions')
        .doc(input.normPhone || 'unknown');
    const isTrigger = isYonyTriggerMessage(cleanText);
    const snap = await sessionRef.get();
    const existing = snap.exists ? snap.data() : null;
    const isFresh = Boolean(existing && Date.now() - (existing.updatedAtMs || 0) < SESSION_TTL_MS);
    if (!isTrigger && !isFresh) {
        return false;
    }
    if (!isTrigger && isCancelCommand(cleanText)) {
        await sessionRef.delete().catch(() => { });
        await reply('סגור 👍 מוזמן לכתוב *יוני מה המצב* בכל רגע שנצטרך לעצב או להקים דף חדש.');
        return true;
    }
    const stripUndefinedDeep = (val) => {
        if (Array.isArray(val))
            return val.map(stripUndefinedDeep).filter((x) => x !== undefined);
        if (val && typeof val === 'object') {
            const out = {};
            for (const [k, v] of Object.entries(val)) {
                if (v !== undefined)
                    out[k] = stripUndefinedDeep(v);
            }
            return out;
        }
        return val;
    };
    const saveSession = async (next) => {
        const merged = Object.assign(Object.assign(Object.assign({}, (existing && isFresh ? existing : { stage: 'main_menu', tenantId: input.resolvedTenantId })), next), { updatedAtMs: Date.now() });
        const sanitized = stripUndefinedDeep(merged);
        await sessionRef.set(sanitized);
        return sanitized;
    };
    // Trigger Entry
    if (isTrigger) {
        if (input.preselectedTenantId) {
            await sessionRef.set({
                stage: 'free_chat',
                tenantId: input.preselectedTenantId,
                chatHistory: [],
                updatedAtMs: Date.now(),
            });
            await reply(buildFriendlyGreetingText(input.senderName, input.preselectedTenantId));
            return true;
        }
        const scope = await (0, whatsappFlyerLanding_1.resolveSenderTenantScope)(input.db, input.normPhone, input.apiKeys);
        if (scope.tenants.length > 1) {
            const mapped = scope.tenants.map((t) => ({ id: t.id, label: t.label }));
            const listLines = mapped.map((t, idx) => `${idx + 1}. ${t.label} (${t.id})`);
            await sessionRef.set({
                stage: 'select_tenant',
                tenantId: ((_a = mapped[0]) === null || _a === void 0 ? void 0 : _a.id) || input.resolvedTenantId,
                availableTenants: mapped,
                updatedAtMs: Date.now(),
            });
            await reply([
                `היי ${input.senderName || ''}! כאן *יוני* 🎨`,
                'זיהיתי שיש לך כמה משרדים פעילים. עבור איזה משרד נתקדם עכשיו? (שלח מספר):',
                ...listLines,
            ].join('\n'));
            return true;
        }
        const activeTenant = ((_b = scope.tenants[0]) === null || _b === void 0 ? void 0 : _b.id) || input.resolvedTenantId;
        await sessionRef.set({
            stage: 'free_chat',
            tenantId: activeTenant,
            chatHistory: [],
            updatedAtMs: Date.now(),
        });
        await reply(buildFriendlyGreetingText(input.senderName, activeTenant));
        return true;
    }
    const session = existing;
    const resolvedTenant = session.tenantId || input.resolvedTenantId;
    // Stage 1: Select Tenant
    if (session.stage === 'select_tenant') {
        const idx = parseInt(cleanText, 10) - 1;
        const chosen = Array.isArray(session.availableTenants) && idx >= 0 && idx < session.availableTenants.length
            ? session.availableTenants[idx]
            : null;
        if (!chosen) {
            await reply('אנא בחר מספר תקין מרשימת המשרדים (או שלח *0* לסגירה):');
            return true;
        }
        await saveSession({ stage: 'free_chat', tenantId: chosen.id, chatHistory: [] });
        await reply(buildFriendlyGreetingText(input.senderName, chosen.id));
        return true;
    }
    if (cleanText === 'תפריט') {
        await saveSession({ stage: 'main_menu', actionId: undefined, stepIndex: undefined, answers: {} });
        await reply(buildMainMenuText(input.senderName, resolvedTenant));
        return true;
    }
    if (isBackToMenuCommand(cleanText) || (cleanText === '9' && session.stage !== 'main_menu')) {
        await saveSession({ stage: 'free_chat', actionId: undefined, stepIndex: undefined, answers: {} });
        await reply(buildFriendlyGreetingText(input.senderName, resolvedTenant));
        return true;
    }
    // Stage 2: Main Menu
    if (session.stage === 'main_menu') {
        if (cleanText === '1' || cleanText.includes('פעול')) {
            await saveSession({ stage: 'actions_menu' });
            await reply(buildActionsMenuText());
            return true;
        }
        if (cleanText === '2' || cleanText.includes('נתונ')) {
            await saveSession({ stage: 'data_menu' });
            await reply(buildDataMenuText());
            return true;
        }
        if (cleanText === '3' || cleanText.includes('שאל') || cleanText.length > 2) {
            await saveSession({ stage: 'free_chat' });
            if (cleanText === '3') {
                await reply('בשמחה! כתוב לי כל שאלה על מיתוג, מסרים, צבעים או דפי נחיתה (או *9* לתפריט הראשי):');
                return true;
            }
            // Fall through to free_chat below
        }
        else {
            await reply(buildMainMenuText(input.senderName, resolvedTenant));
            return true;
        }
    }
    // Stage 3: Actions Menu
    if (session.stage === 'actions_menu') {
        if (cleanText === '1') {
            await saveSession({ stage: 'action_step', actionId: 'visual_upgrade', stepIndex: 0, answers: {} });
            await reply('מעולה! 🎨 מה *שם המותג / העסק* שתרצה לשדרג?');
            return true;
        }
        if (cleanText === '2') {
            const brand = await resolveTenantBrandSummary(input.db, resolvedTenant);
            if (brand.hasBrand) {
                const prefilled = brand.contextHint
                    ? `${brand.companyName} (${brand.contextHint})`
                    : brand.companyName;
                await saveSession({
                    stage: 'action_step',
                    actionId: 'market_research',
                    stepIndex: 0,
                    answers: { prefilledNiche: prefilled },
                });
                await reply([
                    `בדקתי ברכיב המיתוג שלך 🔍 — העסק הרשום הוא *${brand.companyName}*${brand.contextHint ? `\n(${brand.contextHint})` : ''}.`,
                    '',
                    'רוצה שאפיק עכשיו דוח מחקר שוק ומתחרים על התחום הזה?',
                    'שלח *1* להרצה מיידית על נתוני המיתוג, או הקלד תת-תחום / מיקוד ספציפי שתרצה לחקור:',
                ].join('\n'));
                return true;
            }
            await saveSession({ stage: 'action_step', actionId: 'market_research', stepIndex: 0, answers: {} });
            await reply('יאללה! 🔍 באיזה *תחום או נישה* העסק פועל?');
            return true;
        }
        if (cleanText === '3') {
            await saveSession({ stage: 'action_step', actionId: 'landing_page', stepIndex: 0, answers: {} });
            await reply([
                'יאללה, בונים דף נחיתה חדש! 🚀',
                'מה *הנושא או הכותרת הראשית* שתרצה שיופיעו בראש העמוד? (לדוגמה: סדנת מיתוג לעסקים)',
            ].join('\n'));
            return true;
        }
        if (cleanText === '4') {
            const pages = await (0, whatsappYonyWebEditor_1.listTenantWebPages)(input.db, resolvedTenant);
            if (!pages.length) {
                await reply('לא נמצאו עמודים שמורים במשרד עדיין. שלח *3* כדי להקים עמוד ראשון!');
                return true;
            }
            await saveSession({ stage: 'edit_select_page', editPages: pages });
            const lines = pages.map((p, i) => `${i + 1}. ${p.title} (/${p.slug})${p.category ? ` [${p.category}]` : ''}`);
            await reply([
                `✏️ *כל הסלאגים והעמודים במשרד (${pages.length}) — שלח מספר או שם סלאג:*`,
                ...lines,
                '9️⃣ חזרה | 0️⃣ סגירה',
            ].join('\n'));
            return true;
        }
        if (cleanText === '5') {
            await saveSession({ stage: 'brand_gap_menu' });
            await reply(await openBrandGapMenuText(input.db, resolvedTenant));
            return true;
        }
        await reply(buildActionsMenuText());
        return true;
    }
    // Stage 3B: Website Editor — Select Page
    if (session.stage === 'edit_select_page') {
        const idx = parseInt(cleanText, 10) - 1;
        const pages = session.editPages || [];
        const lowerQ = cleanText.toLowerCase().replace(/^\//, '');
        const chosen = idx >= 0 && idx < pages.length
            ? pages[idx]
            : pages.find((p) => p.slug.toLowerCase() === lowerQ ||
                p.id.toLowerCase() === lowerQ ||
                p.title.toLowerCase().includes(lowerQ) ||
                p.slug.toLowerCase().includes(lowerQ)) || null;
        if (!chosen) {
            await reply('בחר מספר עמוד תקין או הקלד שם/סלאג מהרשימה (או *9* לתפריט הראשי):');
            return true;
        }
        const sections = await (0, whatsappYonyWebEditor_1.getWebPageSectionsSummary)(input.db, resolvedTenant, chosen.id);
        if (!sections.length) {
            await reply('בעמוד זה עדיין אין אזורים לעריכה. בחר עמוד אחר או הקם עמוד חדש.');
            return true;
        }
        await saveSession({
            stage: 'edit_select_section',
            editPageId: chosen.id,
            editPageTitle: chosen.title,
            editSections: sections,
        });
        const secLines = sections.map((s, i) => `${i + 1}. ${s.labelHe}${s.titlePreview ? ` — "${s.titlePreview}"` : ''}${s.visible ? '' : ' (מוסתר)'}`);
        await reply([
            `🧩 *אזורים בעמוד "${chosen.title}" (/${chosen.slug})*`,
            'בחר מספר אזור לעריכה:',
            ...secLines,
            `${sections.length + 1}. ➕ הוספת אזור חדש לעמוד (שירותים / FAQ / תוכן / המלצות / טופס)`,
            `${sections.length + 2}. 🎨 החלפת סגנון על העמוד כולו`,
            `${sections.length + 3}. ↩️ שחזור גרסה קודמת (Undo)`,
        ].join('\n'));
        return true;
    }
    // Stage 3C: Website Editor — Select Section
    if (session.stage === 'edit_select_section') {
        const sections = session.editSections || [];
        const idx = parseInt(cleanText, 10) - 1;
        const pageId = session.editPageId || 'home';
        if (idx === sections.length) {
            await saveSession({ stage: 'edit_input', editSectionId: 'NEW', editSectionLabel: 'הוספת אזור', editInputMode: 'add_section_pick' });
            await reply([
                '➕ *איזה אזור חדש להוסיף לעמוד?*',
                '1️⃣ שירותים (רשימת שירותים וכרטיסים)',
                '2️⃣ שאלות ותשובות (FAQ)',
                '3️⃣ תוכן ומידע חופשי',
                '4️⃣ המלצות לקוחות',
                '5️⃣ טופס השארת פרטים',
            ].join('\n'));
            return true;
        }
        if (idx === sections.length + 1) {
            await saveSession({ stage: 'edit_input', editSectionId: 'ALL', editSectionLabel: 'העמוד כולו', editInputMode: 'preset_pick' });
            await reply([
                '🎨 *בחר סגנון עיצוב לעמוד כולו (0 טוקנים):*',
                '1️⃣ סטנדרטי ומאוזן',
                '2️⃣ נשי ורך',
                '3️⃣ גברי ועוצמתי',
                '4️⃣ רוחני ועדין',
                '5️⃣ חד וטכנולוגי',
                '6️⃣ אנליטי ומדעי',
            ].join('\n'));
            return true;
        }
        if (idx === sections.length + 2) {
            const rest = await (0, whatsappYonyWebEditor_1.restoreLastWebPageSnapshot)(input.db, resolvedTenant, pageId);
            await saveSession({ stage: 'actions_menu' });
            await reply(rest.success
                ? `↩️ *העמוד שוחזר בהצלחה!* (${rest.restoredLabel})\n\n_(שלח *4* לעריכה נוספת או *9* לראשי)_`
                : 'אין גרסה קודמת שמורה לשחזור בעמוד זה.');
            return true;
        }
        const chosen = idx >= 0 && idx < sections.length ? sections[idx] : null;
        if (!chosen) {
            await reply('בחר מספר אזור תקין מהרשימה:');
            return true;
        }
        await saveSession({
            stage: 'edit_section_mode',
            editSectionId: chosen.id,
            editSectionLabel: chosen.labelHe,
        });
        await reply([
            `⚙️ *אזור נבחר: ${chosen.labelHe}*`,
            'מה תרצה לערוך?',
            '1️⃣ *שליטה בתוכן* (כותרת, תת-כותרת, כפתור, תמונה, הוספת פריט)',
            '2️⃣ *שליטה בעיצוב* (סגנון, פריסה, צבעים, מיקום בעמוד)',
            '9️⃣ חזרה לתפריט הראשי | 0️⃣ סגירה',
        ].join('\n'));
        return true;
    }
    // Stage 3D: Section Mode (Content vs Design)
    if (session.stage === 'edit_section_mode') {
        if (cleanText === '1') {
            await saveSession({ stage: 'edit_content_menu' });
            await reply([
                `📝 *עריכת תוכן — ${session.editSectionLabel}*`,
                '1️⃣ עדכון כותרת ראשית',
                '2️⃣ עדכון תת-כותרת / תיאור',
                '3️⃣ עדכון טקסט כפתור (CTA)',
                '4️⃣ החלפת תמונת רקע/אזור (שליחת תמונה בוואטסאפ)',
                '5️⃣ הוספת פריט חדש (שירות / שאלה ב-FAQ / מאמר)',
                '6️⃣ צפייה, שינוי או מחיקה של שירות / פריט קיים',
                '7️⃣ שדרוג כותרת בטון המותג (AI קצר)',
                '9️⃣ חזרה לראשי | 0️⃣ סגירה',
            ].join('\n'));
            return true;
        }
        if (cleanText === '2') {
            await saveSession({ stage: 'edit_design_menu' });
            await reply([
                `🎨 *עריכת עיצוב — ${session.editSectionLabel} (0 טוקנים)*`,
                '1️⃣ החלפת סגנון עיצוב (6 Presets)',
                '2️⃣ שינוי פריסת כרטיסים (3 עמודות / 2 / בנטו / רשימה)',
                '3️⃣ החלפת צבעוניות (בהיר / כהה יוקרתי / צבעי מותג)',
                '4️⃣ הזזה למעלה בעמוד ⬆️',
                '5️⃣ הזזה למטה בעמוד ⬇️',
                '6️⃣ הסתר / הצג אזור 👁️',
                '9️⃣ חזרה לראשי | 0️⃣ סגירה',
            ].join('\n'));
            return true;
        }
        await reply('שלח *1* לעריכת תוכן או *2* לעריכת עיצוב:');
        return true;
    }
    // Stage 3E: Content Submenu
    if (session.stage === 'edit_content_menu') {
        const pageId = session.editPageId || 'home';
        const sectionId = session.editSectionId || 'hero';
        if (cleanText === '1') {
            await saveSession({ stage: 'edit_input', editInputMode: 'title' });
            await reply('הקלד את הכותרת החדשה:');
            return true;
        }
        if (cleanText === '2') {
            await saveSession({ stage: 'edit_input', editInputMode: 'subtitle' });
            await reply('הקלד את תת-הכותרת החדשה:');
            return true;
        }
        if (cleanText === '3') {
            await saveSession({ stage: 'edit_input', editInputMode: 'ctaText' });
            await reply('הקלד את הטקסט החדש לכפתור:');
            return true;
        }
        if (cleanText === '4') {
            await saveSession({ stage: 'edit_input', editInputMode: 'image' });
            await reply('📸 שלח עכשיו תמונה בוואטסאפ והיא תתעדכן מיד באזור!');
            return true;
        }
        if (cleanText === '5') {
            await saveSession({ stage: 'edit_input', editInputMode: 'add_item_title' });
            await reply('מה הכותרת של הפריט החדש? (שם השירות / השאלה / כותרת המאמר)');
            return true;
        }
        if (cleanText === '6') {
            const items = await (0, whatsappYonyWebEditor_1.listSectionItems)(input.db, resolvedTenant, pageId, sectionId);
            if (!items.length) {
                await reply('באזור זה אין פריטים/שירותים ברשימה עדיין. שלח *5* כדי להוסיף פריט חדש!');
                return true;
            }
            await saveSession({ stage: 'edit_input', editInputMode: 'edit_item_pick', editItems: items });
            const itemLines = items.slice(0, 20).map((it, i) => `${i + 1}. *${it.title}*${it.body ? ` — ${it.body.slice(0, 40)}` : ''}`);
            await reply(['📋 *פריטים / שירותים באזור זה (שלח מספר לעריכה או מחיקה):*', ...itemLines].join('\n'));
            return true;
        }
        if (cleanText === '7') {
            const rw = await (0, whatsappYonyWebEditor_1.rewriteSectionTitleWithMinimalTokens)(input.db, resolvedTenant, pageId, sectionId, input.geminiKey);
            await saveSession({ stage: 'edit_section_mode' });
            await reply(rw.success
                ? `✨ הכותרת שודרגה ונשמרה: *"${rw.newTitle}"*\n\n_(שלח *1* לתוכן, *2* לעיצוב, או *9* לראשי)_`
                : 'לא ניתן לשדרג כרגע — תוכל להקליד כותרת ידנית באפשרות *1*.');
            return true;
        }
        await reply('בחר מספר 1–7 (או *9* לתפריט הראשי):');
        return true;
    }
    // Stage 3F: Design Submenu
    if (session.stage === 'edit_design_menu') {
        const pageId = session.editPageId || 'home';
        const sectionId = session.editSectionId || 'hero';
        if (cleanText === '1') {
            await saveSession({ stage: 'edit_input', editInputMode: 'preset_pick' });
            await reply([
                '🎨 *בחר סגנון לאזור:*',
                '1️⃣ סטנדרטי ומאוזן',
                '2️⃣ נשי ורך',
                '3️⃣ גברי ועוצמתי',
                '4️⃣ רוחני ועדין',
                '5️⃣ חד וטכנולוגי',
                '6️⃣ אנליטי ומדעי',
            ].join('\n'));
            return true;
        }
        if (cleanText === '2') {
            await saveSession({ stage: 'edit_input', editInputMode: 'layout_pick' });
            await reply([
                '📐 *בחר פריסה לאזור:*',
                '1️⃣ גריד 3 עמודות',
                '2️⃣ גריד 2 עמודות',
                '3️⃣ תצוגת בנטו (Bento Showcase)',
                '4️⃣ רשימה קומפקטית',
            ].join('\n'));
            return true;
        }
        if (cleanText === '3') {
            await saveSession({ stage: 'edit_input', editInputMode: 'color_pick' });
            await reply([
                '🌈 *בחר צבעוניות לאזור:*',
                '1️⃣ בהיר ונקי',
                '2️⃣ כהה יוקרתי',
                '3️⃣ צבעי ה-Brand DNA של המותג',
            ].join('\n'));
            return true;
        }
        if (cleanText === '4' || cleanText === '5' || cleanText === '6') {
            const op = cleanText === '4' ? 'move_up' : cleanText === '5' ? 'move_down' : 'toggle_visibility';
            const res = await (0, whatsappYonyWebEditor_1.reorderOrToggleSectionFromWhatsApp)(input.db, resolvedTenant, pageId, sectionId, op);
            await saveSession({ stage: 'edit_section_mode' });
            await reply(`${res.messageHe}\n\n_(שלח *1* לתוכן, *2* לעיצוב, או *9* לראשי)_`);
            return true;
        }
        await reply('בחר מספר 1–6 (או *9* לתפריט הראשי):');
        return true;
    }
    // Stage 3G: Edit Input Execution
    if (session.stage === 'edit_input') {
        const pageId = session.editPageId || 'home';
        const sectionId = session.editSectionId || 'hero';
        const mode = session.editInputMode;
        if (mode === 'title' || mode === 'subtitle' || mode === 'ctaText') {
            await (0, whatsappYonyWebEditor_1.updateSectionTextField)(input.db, resolvedTenant, pageId, sectionId, mode, cleanText);
            await saveSession({ stage: 'edit_section_mode' });
            await reply(`✅ עודכן ונשמר באתר! (${cleanText})\n\n_(שלח *1* לתוכן, *2* לעיצוב, או *9* לראשי)_`);
            return true;
        }
        if (mode === 'image') {
            const imgUrl = ((_c = input.fileMessageData) === null || _c === void 0 ? void 0 : _c.downloadUrl) || (cleanText.startsWith('http') ? cleanText : '');
            if (!imgUrl) {
                await reply('אנא שלח תמונה בוואטסאפ (או הדבק קישור לתמונה):');
                return true;
            }
            await (0, whatsappYonyWebEditor_1.updateSectionImageFromWhatsApp)(input.db, resolvedTenant, pageId, sectionId, imgUrl);
            await saveSession({ stage: 'edit_section_mode' });
            await reply('✅ התמונה עודכנה בהצלחה באזור!\n\n_(שלח *1* לתוכן, *2* לעיצוב, או *9* לראשי)_');
            return true;
        }
        if (mode === 'add_item_title') {
            await saveSession({ stage: 'edit_input', editInputMode: 'add_item_body', editPendingItemTitle: cleanText });
            await reply('מעולה! מה התיאור הקצר / התשובה לפריט הזה?');
            return true;
        }
        if (mode === 'add_item_body') {
            await (0, whatsappYonyWebEditor_1.appendItemToSection)(input.db, resolvedTenant, pageId, sectionId, session.editPendingItemTitle || 'פריט חדש', cleanText);
            await saveSession({ stage: 'edit_section_mode', editPendingItemTitle: undefined });
            await reply('✅ הפריט נוסף בהצלחה לאזור בעמוד!\n\n_(שלח *1* לתוכן, *2* לעיצוב, או *9* לראשי)_');
            return true;
        }
        if (mode === 'edit_item_pick') {
            const items = session.editItems || [];
            const itemIdx = parseInt(cleanText, 10) - 1;
            const chosen = itemIdx >= 0 && itemIdx < items.length ? items[itemIdx] : null;
            if (!chosen) {
                await reply('בחר מספר פריט תקין מהרשימה:');
                return true;
            }
            await saveSession({ stage: 'edit_input', editInputMode: 'edit_item_action', editItemIndex: chosen.index });
            await reply([
                `✏️ *נבחר: ${chosen.title}*`,
                '1️⃣ עריכה ושינוי שם ותיאור',
                '2️⃣ מחיקת הפריט מהרשימה',
            ].join('\n'));
            return true;
        }
        if (mode === 'edit_item_action') {
            const itemIdx = (_d = session.editItemIndex) !== null && _d !== void 0 ? _d : 0;
            if (cleanText === '1') {
                await saveSession({ stage: 'edit_input', editInputMode: 'edit_item_title' });
                await reply('מה השם / הכותרת החדשה לפריט?');
                return true;
            }
            if (cleanText === '2') {
                await (0, whatsappYonyWebEditor_1.deleteSectionItemByIndex)(input.db, resolvedTenant, pageId, sectionId, itemIdx);
                await saveSession({ stage: 'edit_section_mode', editItems: undefined, editItemIndex: undefined });
                await reply('🗑️ הפריט נמחק בהצלחה מהאזור! (נשמר גיבוי לשחזור)\n\n_(שלח *1* לתוכן, *2* לעיצוב, או *9* לראשי)_');
                return true;
            }
            await reply('שלח *1* לעריכה או *2* למחיקה:');
            return true;
        }
        if (mode === 'edit_item_title') {
            await saveSession({ stage: 'edit_input', editInputMode: 'edit_item_body', editPendingItemTitle: cleanText });
            await reply('מעולה! מה התיאור / התוכן המעודכן לפריט?');
            return true;
        }
        if (mode === 'edit_item_body') {
            const itemIdx = (_e = session.editItemIndex) !== null && _e !== void 0 ? _e : 0;
            await (0, whatsappYonyWebEditor_1.updateSectionItemByIndex)(input.db, resolvedTenant, pageId, sectionId, itemIdx, session.editPendingItemTitle || 'פריט מעודכן', cleanText);
            await saveSession({ stage: 'edit_section_mode', editPendingItemTitle: undefined, editItems: undefined, editItemIndex: undefined });
            await reply('✅ הפריט עודכן ונשמר באתר!\n\n_(שלח *1* לתוכן, *2* לעיצוב, או *9* לראשי)_');
            return true;
        }
        if (mode === 'add_section_pick') {
            const typeMap = {
                '1': 'services',
                '2': 'faq',
                '3': 'richContent',
                '4': 'testimonials',
                '5': 'contact',
            };
            const secType = typeMap[cleanText];
            if (!secType) {
                await reply('בחר מספר 1–5 לסוג האזור שברצונך להוסיף:');
                return true;
            }
            const added = await (0, whatsappYonyWebEditor_1.addSectionToPageFromWhatsApp)(input.db, resolvedTenant, pageId, secType);
            const refreshed = await (0, whatsappYonyWebEditor_1.getWebPageSectionsSummary)(input.db, resolvedTenant, pageId);
            await saveSession({
                stage: 'edit_section_mode',
                editSectionId: added.sectionId,
                editSectionLabel: added.labelHe,
                editSections: refreshed,
            });
            await reply(`✅ האזור *${added.labelHe}* נוסף לעמוד ונבחר אוטומטית לעריכה!\n\n_(שלח *1* לערוך תוכן, *2* לעיצוב, או *9* לראשי)_`);
            return true;
        }
        if (mode === 'preset_pick') {
            const presetMap = {
                '1': 'standard',
                '2': 'feminine',
                '3': 'masculine',
                '4': 'spiritual',
                '5': 'sharp',
                '6': 'analytical',
            };
            const key = presetMap[cleanText];
            if (!key) {
                await reply('בחר מספר 1–6 לבחירת סגנון:');
                return true;
            }
            const res = await (0, whatsappYonyWebEditor_1.applyStylePresetFromWhatsApp)(input.db, resolvedTenant, pageId, sectionId, key);
            await saveSession({ stage: 'edit_section_mode' });
            await reply(`🎨 סגנון *${res.presetLabelHe}* הוחל ונשמר! (נשמרה גרסת גיבוי לשחזור)\n\n_(שלח *1* לתוכן, *2* לעיצוב, או *9* לראשי)_`);
            return true;
        }
        if (mode === 'layout_pick') {
            const layoutMap = {
                '1': 'grid-3',
                '2': 'grid-2',
                '3': 'bento-showcase',
                '4': 'list',
            };
            const l = layoutMap[cleanText];
            if (!l) {
                await reply('בחר מספר 1–4 לבחירת פריסה:');
                return true;
            }
            await (0, whatsappYonyWebEditor_1.updateSectionLayoutFromWhatsApp)(input.db, resolvedTenant, pageId, sectionId, l);
            await saveSession({ stage: 'edit_section_mode' });
            await reply('✅ פריסת האזור עודכנה ונשמרה!\n\n_(שלח *1* לתוכן, *2* לעיצוב, או *9* לראשי)_');
            return true;
        }
        if (mode === 'color_pick') {
            const colorMap = {
                '1': 'light',
                '2': 'dark_luxury',
                '3': 'brand_primary',
            };
            const c = colorMap[cleanText];
            if (!c) {
                await reply('בחר מספר 1–3 לבחירת צבעוניות:');
                return true;
            }
            await (0, whatsappYonyWebEditor_1.updateSectionColorSchemeFromWhatsApp)(input.db, resolvedTenant, pageId, sectionId, c);
            await saveSession({ stage: 'edit_section_mode' });
            await reply('✅ צבעוניות האזור עודכנה בהצלחה!\n\n_(שלח *1* לתוכן, *2* לעיצוב, או *9* לראשי)_');
            return true;
        }
    }
    // Stage 4: Action Steps
    if (session.stage === 'action_step') {
        const answers = Object.assign({}, (session.answers || {}));
        const step = session.stepIndex || 0;
        if (session.actionId === 'visual_upgrade') {
            if (step === 0) {
                answers.brandName = cleanText;
                await saveSession({ stage: 'action_step', actionId: 'visual_upgrade', stepIndex: 1, answers });
                await reply(`איזה סגנון תרצה עבור *${answers.brandName}*? (לדוגמה: יוקרתי ונקי / חם ואישי / חדשני ודינמי)`);
                return true;
            }
            if (step === 1) {
                const styleHe = cleanText;
                const brandName = answers.brandName || 'המותג שלך';
                // Style-aware fallback palette (never hardcode dark tech blue for spiritual/warm styles)
                const sLower = styleHe.toLowerCase();
                let palette = sLower.includes('רוחנ') || sLower.includes('עדין') || sLower.includes('נשמ') || sLower.includes('אור')
                    ? { primaryHex: '#4c1d95', secondaryHex: '#7c3aed', accentHex: '#d97706' }
                    : sLower.includes('נשי') || sLower.includes('רך') || sLower.includes('טיפוח')
                        ? { primaryHex: '#be185d', secondaryHex: '#f43f5e', accentHex: '#fbbf24' }
                        : sLower.includes('חם') || sLower.includes('טבע') || sLower.includes('אדמה')
                            ? { primaryHex: '#78350f', secondaryHex: '#15803d', accentHex: '#eab308' }
                            : { primaryHex: '#0f172a', secondaryHex: '#1e3a8a', accentHex: '#f59e0b' };
                let taglineHe = `${brandName} — שפה מותגית מדויקת בסגנון ${styleHe}`;
                let toneOfVoiceHe = `טון דיבור אותנטי, מעורר אמון ומותאם אישית בסגנון ${styleHe}.`;
                let keyMessagesHe = [
                    `${brandName} מעניקה חוויה עמוקה ומותאמת אישית בסגנון ${styleHe}.`,
                    'חיבור אמיתי, בהירות וערך משמעותי לכל לקוח.',
                ];
                if (input.geminiKey) {
                    try {
                        const genAI = new generative_ai_1.GoogleGenerativeAI(input.geminiKey);
                        const prompt = [
                            `צור Brand DNA קצר בעברית עבור המותג "${brandName}" בסגנון "${styleHe}".`,
                            'החזר JSON תקין בלבד עם השדות: taglineHe (עד 10 מילים), primaryHex, secondaryHex, accentHex (צבעי HEX שמתאימים בדיוק לסגנון המבוקש), toneOfVoiceHe (משפט אחד), keyMessagesHe (מערך של 2-3 משפטים קצרים ואותנטיים).',
                        ].join('\n');
                        for (const modelName of ['gemini-3.8-flash-lite', 'gemini-3.8-flash']) {
                            try {
                                const model = genAI.getGenerativeModel({
                                    model: modelName,
                                    generationConfig: {
                                        maxOutputTokens: 600,
                                        temperature: 0.6,
                                        responseMimeType: 'application/json',
                                        thinkingConfig: { thinkingBudget: 0 },
                                    },
                                });
                                const res = await model.generateContent(prompt);
                                const parsed = JSON.parse(res.response.text().trim());
                                if (parsed === null || parsed === void 0 ? void 0 : parsed.taglineHe)
                                    taglineHe = String(parsed.taglineHe).trim();
                                if (parsed === null || parsed === void 0 ? void 0 : parsed.toneOfVoiceHe)
                                    toneOfVoiceHe = String(parsed.toneOfVoiceHe).trim();
                                if (Array.isArray(parsed === null || parsed === void 0 ? void 0 : parsed.keyMessagesHe) && parsed.keyMessagesHe.length > 0) {
                                    keyMessagesHe = parsed.keyMessagesHe.map((x) => String(x).trim()).filter(Boolean).slice(0, 3);
                                }
                                if (/^#[0-9a-fA-F]{6}$/.test(String((parsed === null || parsed === void 0 ? void 0 : parsed.primaryHex) || ''))) {
                                    palette = {
                                        primaryHex: String(parsed.primaryHex),
                                        secondaryHex: /^#[0-9a-fA-F]{6}$/.test(String((parsed === null || parsed === void 0 ? void 0 : parsed.secondaryHex) || ''))
                                            ? String(parsed.secondaryHex)
                                            : palette.secondaryHex,
                                        accentHex: /^#[0-9a-fA-F]{6}$/.test(String((parsed === null || parsed === void 0 ? void 0 : parsed.accentHex) || ''))
                                            ? String(parsed.accentHex)
                                            : palette.accentHex,
                                    };
                                }
                                break;
                            }
                            catch (_v) {
                                // Fallback to next model
                            }
                        }
                    }
                    catch (_w) {
                        // Keep style-aware fallback
                    }
                }
                await (0, workerActionExecutor_1.handleExecuteWorkerAction)(input.db, {
                    tenantId: resolvedTenant,
                    workerId: 'yony_branding',
                    actionType: 'visual_upgrade',
                    payload: {
                        brandName,
                        taglineHe,
                        palette,
                        toneOfVoiceHe,
                        keyMessagesHe,
                    },
                });
                const comp = await (0, yonyBrandCollector_1.computeBrandCompleteness)(input.db, resolvedTenant);
                await saveSession({ stage: 'brand_gap_menu' });
                await reply([
                    `✅ *ספר המותג של ${brandName} עודכן ונשמר במערכת!*`,
                    `סלוגן: “${taglineHe}”`,
                    `פלטת צבעים: ${palette.primaryHex} | ${palette.secondaryHex} | ${palette.accentHex}`,
                    `צפייה בעסק: https://${resolvedTenant}.kosun.pro/brand-dna`,
                    '',
                    comp.summaryTextHe,
                    '',
                    'רוצה להשלים עכשיו לוגו, תמונות אווירה, שירותים או קופי?',
                    '1️⃣ העלאת או יצירת לוגו | 2️⃣ תמונת אווירה | 3️⃣ שירותים | 4️⃣ שפה וקופי',
                    '_(או שלח *9* לתפריט הראשי / *0* לסגירה)_',
                ].join('\n'));
                return true;
            }
        }
        if (session.actionId === 'market_research') {
            const usePrefilled = Boolean(answers.prefilledNiche) &&
                (cleanText === '1' || cleanText === 'כן' || cleanText === 'אשר' || cleanText === 'המשך');
            const nicheHe = usePrefilled ? String(answers.prefilledNiche) : cleanText;
            let competitorsHe = [
                {
                    name: `שחקנים מסורתיים בתחום ${nicheHe}`,
                    strength: 'ותק ונוכחות מוכרת',
                    gap: 'חוויה דיגיטלית מיושנת ותגובה איטית',
                },
                {
                    name: 'ספקי מחיר נמוך',
                    strength: 'מחיר כניסה נמוך',
                    gap: 'חוסר בידול וליווי אישי',
                },
            ];
            let differentiatorsHe = [
                `נראות מותגית מדויקת וחיבור אישי בתחום ${nicheHe}`,
                'שקיפות מלאה וזמני תגובה מהירים',
            ];
            let recommendedOffersHe = ['פגישת אבחון ממוקדת', 'חבילת השקה וצמיחה'];
            if (input.geminiKey) {
                try {
                    const genAI = new generative_ai_1.GoogleGenerativeAI(input.geminiKey);
                    const prompt = [
                        `הפק מחקר שוק תמציתי בעברית עבור: "${nicheHe}".`,
                        'החזר JSON תקין בלבד עם: competitorsHe (מערך של 2 אובייקטים {name, strength, gap}), differentiatorsHe (מערך של 2-3 נקודות בידול חדות בעברית), recommendedOffersHe (מערך של 2 הצעות ערך/שירות מומלצות).',
                    ].join('\n');
                    for (const modelName of ['gemini-3.8-flash-lite', 'gemini-3.8-flash']) {
                        try {
                            const model = genAI.getGenerativeModel({
                                model: modelName,
                                generationConfig: {
                                    maxOutputTokens: 700,
                                    temperature: 0.5,
                                    responseMimeType: 'application/json',
                                    thinkingConfig: { thinkingBudget: 0 },
                                },
                            });
                            const res = await model.generateContent(prompt);
                            const parsed = JSON.parse(res.response.text().trim());
                            if (Array.isArray(parsed === null || parsed === void 0 ? void 0 : parsed.competitorsHe) && parsed.competitorsHe.length > 0) {
                                competitorsHe = parsed.competitorsHe.slice(0, 3);
                            }
                            if (Array.isArray(parsed === null || parsed === void 0 ? void 0 : parsed.differentiatorsHe) && parsed.differentiatorsHe.length > 0) {
                                differentiatorsHe = parsed.differentiatorsHe.map((x) => String(x).trim()).filter(Boolean).slice(0, 3);
                            }
                            if (Array.isArray(parsed === null || parsed === void 0 ? void 0 : parsed.recommendedOffersHe) && parsed.recommendedOffersHe.length > 0) {
                                recommendedOffersHe = parsed.recommendedOffersHe.map((x) => String(x).trim()).filter(Boolean).slice(0, 3);
                            }
                            break;
                        }
                        catch (_x) {
                            // Fallback to next model
                        }
                    }
                }
                catch (_y) {
                    // Keep fallback
                }
            }
            await (0, workerActionExecutor_1.handleExecuteWorkerAction)(input.db, {
                tenantId: resolvedTenant,
                workerId: 'yony_branding',
                actionType: 'market_research',
                payload: {
                    nicheHe,
                    competitorsHe,
                    differentiatorsHe,
                    recommendedOffersHe,
                    summaryHe: `דוח מחקר שוק לתחום ${nicheHe}`,
                },
            });
            await saveSession({ stage: 'actions_menu' });
            await reply([
                `✅ *דוח מחקר השוק עבור "${nicheHe}" הופק ונשמר במשרד!*`,
                'נקודות בידול מומלצות:',
                ...differentiatorsHe.map((d) => `• ${d}`),
                '',
                'הצעות שכדאי להבליט:',
                ...recommendedOffersHe.map((o) => `• ${o}`),
                '',
                '_(חזרנו לתפריט הפעולות — שלח *9* לתפריט ראשי או *0* לסגירה)_',
            ].join('\n'));
            return true;
        }
        if (session.actionId === 'landing_page') {
            if (step === 0) {
                answers.titleHe = cleanText;
                await saveSession({ stage: 'action_step', actionId: 'landing_page', stepIndex: 1, answers });
                await reply([
                    `מעולה! ✨ רשמתי את הכותרת: *${answers.titleHe}*`,
                    'עכשיו ספר לי בקצרה: מה *ההצעה המרכזית, התועלת או היתרונות* שתרצה שיופיעו בעמוד?',
                ].join('\n'));
                return true;
            }
            if (step === 1) {
                answers.subtitleHe = cleanText;
                await saveSession({ stage: 'action_step', actionId: 'landing_page', stepIndex: 2, answers });
                await reply([
                    'אחלה תוכן! 🎯',
                    'מה *הטקסט שיופיע על כפתור ההנעה לפעולה (CTA)*? (לדוגמה: השאירו פרטים לשיחת היכרות, או שלח *דלג* לברירת מחדל)',
                ].join('\n'));
                return true;
            }
            const skipCta = cleanText === 'דלג' || cleanText.toLowerCase() === 'skip';
            let ctaLabelHe = skipCta ? 'השאירו פרטים עכשיו' : cleanText;
            let titleHe = answers.titleHe || 'עמוד נחיתה חדש';
            let subtitleHe = answers.subtitleHe || `פתרון ממותג ומותאם אישית עבור ${titleHe}`;
            let benefitCards = [];
            let stats = [];
            let faqs = [];
            // Polish raw WhatsApp input into high-converting lead-machine copy with Gemini (zero thinking tokens)
            if (input.geminiKey) {
                try {
                    const brand = await resolveTenantBrandSummary(input.db, resolvedTenant);
                    const genAI = new generative_ai_1.GoogleGenerativeAI(input.geminiKey);
                    const prompt = [
                        `שדרג את הטיוטה הבאה של הלקוח לעמוד נחיתה ממיר בעברית תקנית (תקן שגיאות כתיב ופיסוק, שמור על כוונת הלקוח המקורית):`,
                        `עסק: ${brand.companyName}${brand.contextHint ? ` (${brand.contextHint})` : ''}`,
                        `כותרת גולמית: ${titleHe}`,
                        `תיאור/תועלת גולמי: ${subtitleHe}`,
                        `כפתור מבוקש: ${ctaLabelHe}`,
                        'החזר JSON תקין בלבד עם:',
                        'titleHe (כותרת ראשית חדה ומושכת),',
                        'subtitleHe (תת-כותרת מסודרת וברורה),',
                        'ctaLabelHe (טקסט כפתור מניע לפעולה),',
                        'benefitCards (מערך של 3 אובייקטים {title, description} — יתרונות ברורים ללקוח),',
                        'stats (מערך של 3 אובייקטים {value, label} — מדדים קצרים ובולטים, למשל "7 דקות" / "ביום"),',
                        'faqs (מערך של 3 אובייקטים {question, answer} — שאלות נפוצות שמסירות התנגדויות).',
                    ].join('\n');
                    for (const modelName of ['gemini-3.8-flash-lite', 'gemini-3.8-flash']) {
                        try {
                            const model = genAI.getGenerativeModel({
                                model: modelName,
                                generationConfig: {
                                    maxOutputTokens: 900,
                                    temperature: 0.45,
                                    responseMimeType: 'application/json',
                                    thinkingConfig: { thinkingBudget: 0 },
                                },
                            });
                            const res = await model.generateContent(prompt);
                            const parsed = JSON.parse(res.response.text().trim());
                            if (parsed === null || parsed === void 0 ? void 0 : parsed.titleHe)
                                titleHe = String(parsed.titleHe).trim();
                            if (parsed === null || parsed === void 0 ? void 0 : parsed.subtitleHe)
                                subtitleHe = String(parsed.subtitleHe).trim();
                            if ((parsed === null || parsed === void 0 ? void 0 : parsed.ctaLabelHe) && !skipCta)
                                ctaLabelHe = String(parsed.ctaLabelHe).trim();
                            if (Array.isArray(parsed === null || parsed === void 0 ? void 0 : parsed.benefitCards))
                                benefitCards = parsed.benefitCards.slice(0, 4);
                            if (Array.isArray(parsed === null || parsed === void 0 ? void 0 : parsed.stats))
                                stats = parsed.stats.slice(0, 3);
                            if (Array.isArray(parsed === null || parsed === void 0 ? void 0 : parsed.faqs))
                                faqs = parsed.faqs.slice(0, 3);
                            break;
                        }
                        catch (_z) {
                            // Fallback to next model
                        }
                    }
                }
                catch (_0) {
                    // Keep original strings on error
                }
            }
            const exec = await (0, workerActionExecutor_1.handleExecuteWorkerAction)(input.db, {
                tenantId: resolvedTenant,
                workerId: 'yony_branding',
                actionType: 'landing_page',
                payload: {
                    titleHe,
                    subtitleHe,
                    ctaLabelHe,
                    benefitCards,
                    stats,
                    faqs,
                    benefitsHe: subtitleHe,
                    summaryHe: `עמוד נחיתה ממותג עבור ${titleHe}`,
                },
            });
            if (exec.pageQuotaExceeded) {
                await saveSession({ stage: 'actions_menu' });
                await reply([
                    `⚠️ *הגעת למכסת 5 העמודים החודשית (${exec.monthlyPagesUsed}/${exec.monthlyPageLimit}).*`,
                    'ניתן להרחיב את המכסה מתוך המשרד הדיגיטלי.',
                    '',
                    '_(חזרנו לתפריט הפעולות — שלח *9* לתפריט ראשי או *0* לסגירה)_',
                ].join('\n'));
                return true;
            }
            const createdPageId = String(exec.pageId || '');
            const sections = createdPageId
                ? await (0, whatsappYonyWebEditor_1.getWebPageSectionsSummary)(input.db, resolvedTenant, createdPageId)
                : [];
            const liveLink = exec.pageUrl || `https://${resolvedTenant}.kosun.pro/p/${createdPageId}`;
            await saveSession({
                stage: 'post_landing_page',
                editPageId: createdPageId,
                editPageTitle: titleHe,
                editSections: sections,
                answers: Object.assign(Object.assign({}, answers), { titleHe, subtitleHe }),
            });
            await reply([
                `✅ *עמוד הנחיתה נוצר, לוטש ופורסם בהצלחה!*`,
                `כותרת: *${titleHe}*`,
                `קישור חי לצפייה: ${liveLink}`,
                `מכסה חודשית: ${(_f = exec.monthlyPagesUsed) !== null && _f !== void 0 ? _f : 1} / ${(_g = exec.monthlyPageLimit) !== null && _g !== void 0 ? _g : 5} עמודים`,
                '',
                '📲 *הודעה מוכנה להעברה לקבוצות וסטטוס:*',
                `“${titleHe} — ${subtitleHe.slice(0, 90)}... להרשמה מהירה: ${liveLink}”`,
                '',
                'מה תרצה לעשות עכשיו?',
                '1️⃣ *צרף את העמוד החדש לעמוד הבית של האתר שלך* 🏠',
                '2️⃣ *ערוך תוכן, תמונה או עיצוב בעמוד החדש*',
                '9️⃣ *תפריט ראשי* | 0️⃣ *סגירה*',
            ].join('\n'));
            return true;
        }
    }
    // Stage 4B: Post Landing Page Creation — attach to Home Hub or immediate edit
    if (session.stage === 'post_landing_page') {
        if (cleanText === '1' && session.editPageId) {
            const attached = await (0, whatsappYonyWebEditor_1.attachPageToHomeHub)(input.db, resolvedTenant, {
                pageId: session.editPageId,
                title: session.editPageTitle || 'עמוד חדש',
                subtitle: ((_h = session.answers) === null || _h === void 0 ? void 0 : _h.subtitleHe) || '',
                category: 'דפי נחיתה',
            });
            await reply([
                `🏠 *העמוד "${session.editPageTitle}" צורף בהצלחה לעמוד הבית שלך!*`,
                `צפייה בעמוד הבית: ${attached.homeUrl}`,
                '',
                'שלח *2* לעריכת העמוד החדש, *9* לתפריט הראשי או *0* לסגירה:',
            ].join('\n'));
            return true;
        }
        if (cleanText === '2' && session.editPageId) {
            const sections = session.editSections && session.editSections.length > 0
                ? session.editSections
                : await (0, whatsappYonyWebEditor_1.getWebPageSectionsSummary)(input.db, resolvedTenant, session.editPageId);
            if (!sections.length) {
                await saveSession({ stage: 'actions_menu' });
                await reply('לא נמצאו אזורים לעריכה בעמוד. שלח *4* כדי לבחור עמוד אחר או *9* לתפריט הראשי.');
                return true;
            }
            await saveSession({
                stage: 'edit_select_section',
                editPageId: session.editPageId,
                editPageTitle: session.editPageTitle || 'עמוד נחיתה חדש',
                editSections: sections,
            });
            const secLines = sections.map((s, i) => `${i + 1}. ${s.labelHe}${s.titlePreview ? ` — "${s.titlePreview}"` : ''}${s.visible ? '' : ' (מוסתר)'}`);
            await reply([
                `🧩 *אזורים בעמוד "${session.editPageTitle || 'עמוד נחיתה חדש'}"*`,
                'בחר מספר אזור לעריכה:',
                ...secLines,
                `${sections.length + 1}. ➕ הוספת אזור חדש לעמוד (שירותים / FAQ / תוכן / המלצות / טופס)`,
                `${sections.length + 2}. 🎨 החלפת סגנון על העמוד כולו`,
                `${sections.length + 3}. ↩️ שחזור גרסה קודמת (Undo)`,
            ].join('\n'));
            return true;
        }
        await saveSession({ stage: 'actions_menu' });
        await reply(buildActionsMenuText());
        return true;
    }
    // Stage 4C: Brand Gap Menu (Logo, Vibe Images, Services, Copy/Voice)
    if (session.stage === 'brand_gap_menu') {
        if (cleanText === '1') {
            await saveSession({ stage: 'brand_gap_input', brandGapMode: 'logo' });
            await reply([
                '🎨 *לוגו העסק*',
                'שלח לי כאן תמונה של הלוגו שלך (ואשמור אותו בענן שלך במערכת ואטמיע באתר),',
                'או שלח *1* ואייצר לך עכשיו הצעה ללוגו ממותג בצבעי העסק שלך:',
            ].join('\n'));
            return true;
        }
        if (cleanText === '2') {
            await saveSession({ stage: 'brand_gap_input', brandGapMode: 'vibe_image' });
            await reply('📸 שלח לי עכשיו תמונת אווירה של העסק שלך (או הדבק קישור לתמונה) — אשמור אותה בענן שלך במערכת ואשלב אותה באתר!');
            return true;
        }
        if (cleanText === '3') {
            await saveSession({ stage: 'brand_gap_input', brandGapMode: 'services' });
            await reply('🧩 כתוב לי את *2–4 השירותים או המוצרים המרכזיים* שלך (מופרדים בפסיק או בשורות נפרדות), ואעדכן אותם גם בספר המותג וגם באתר שלך:');
            return true;
        }
        if (cleanText === '4') {
            await saveSession({ stage: 'brand_gap_input', brandGapMode: 'copy_voice' });
            await reply([
                '✍️ *בניית שפה, מילות כוח ושאלות ותשובות של לקוחות*',
                'ספר לי במשפט אחד או שניים למי אתה עוזר ואיך היית רוצה שהעסק יישמע',
                '(או שלח *1* כדי שאבנה את זה אוטומטית לפי פרטי המותג שכבר שמורים אצלי):',
            ].join('\n'));
            return true;
        }
        if (cleanText.length > 3 && input.geminiKey) {
            const turn = await (0, yonyGeminiAgent_1.runYonyGeminiAgentTurn)({
                db: input.db,
                tenantId: resolvedTenant,
                targetChatId: input.targetChatId,
                normPhone: input.normPhone,
                senderName: input.senderName,
                userMessage: cleanText,
                imageUrl: (_j = input.fileMessageData) === null || _j === void 0 ? void 0 : _j.downloadUrl,
                history: Array.isArray(session.chatHistory) ? session.chatHistory : [],
                apiKeys: input.apiKeys,
                geminiKey: input.geminiKey,
                greenApiInstanceId: input.greenApiInstanceId,
                greenApiToken: input.greenApiToken,
            });
            await saveSession({ stage: 'free_chat', brandGapMode: undefined, chatHistory: turn.updatedHistory });
            await reply(turn.replyText);
            return true;
        }
        await reply(await openBrandGapMenuText(input.db, resolvedTenant));
        return true;
    }
    // Stage 4D: Brand Gap Input Execution
    if (session.stage === 'brand_gap_input') {
        const mode = session.brandGapMode;
        if (mode === 'logo') {
            const imgUrl = ((_k = input.fileMessageData) === null || _k === void 0 ? void 0 : _k.downloadUrl) || (cleanText.startsWith('http') ? cleanText : '');
            if (imgUrl) {
                const rep = await (0, yonyBrandCollector_1.computeBrandCompleteness)(input.db, resolvedTenant);
                await (0, yonyBrandCollector_1.saveBrandLogoFromUrl)(input.db, resolvedTenant, imgUrl, rep.companyName);
                await saveSession({ stage: 'brand_gap_menu', brandGapMode: undefined });
                await reply([
                    '✅ *הלוגו נשמר בענן שלך במערכת והוטמע באתר ובספר המותג!*',
                    '',
                    await openBrandGapMenuText(input.db, resolvedTenant),
                ].join('\n'));
                return true;
            }
            if (cleanText === '1') {
                const rep = await (0, yonyBrandCollector_1.computeBrandCompleteness)(input.db, resolvedTenant);
                const gen = await (0, yonyBrandCollector_1.generateAndSaveBrandLogoSvg)(input.db, resolvedTenant, rep.companyName, rep.primaryHex, rep.secondaryHex, rep.accentHex);
                await saveSession({ stage: 'brand_gap_menu', brandGapMode: undefined });
                await reply([
                    '✨ *ייצרתי עבורך לוגו ממותג ושמרתי אותו בענן שלך במערכת ובאתר!*',
                    `קישור ללוגו: ${gen.logoUrl}`,
                    '',
                    await openBrandGapMenuText(input.db, resolvedTenant),
                ].join('\n'));
                return true;
            }
            await reply('שלח תמונה של הלוגו כאן בוואטסאפ, או שלח *1* כדי שאייצר לך לוגו:');
            return true;
        }
        if (mode === 'vibe_image') {
            const imgUrl = ((_l = input.fileMessageData) === null || _l === void 0 ? void 0 : _l.downloadUrl) || (cleanText.startsWith('http') ? cleanText : '');
            if (!imgUrl) {
                await reply('אנא שלח תמונה בוואטסאפ (או הדבק קישור לתמונה):');
                return true;
            }
            const res = await (0, yonyBrandCollector_1.saveBrandVibeImage)(input.db, resolvedTenant, imgUrl);
            await saveSession({ stage: 'brand_gap_menu', brandGapMode: undefined });
            await reply([
                `✅ *תמונת האווירה נשמרה בענן שלך במערכת (סה״כ ${res.count} תמונות מותג) ושולבה באתר!*`,
                '',
                await openBrandGapMenuText(input.db, resolvedTenant),
            ].join('\n'));
            return true;
        }
        if (mode === 'services') {
            const res = await (0, yonyBrandCollector_1.saveBrandServices)(input.db, resolvedTenant, cleanText);
            await saveSession({ stage: 'brand_gap_menu', brandGapMode: undefined });
            await reply([
                `✅ *עודכנו ${res.services.length} שירותים בספר המותג ובאתר שלך:*`,
                ...res.services.map((s) => `• ${s}`),
                '',
                await openBrandGapMenuText(input.db, resolvedTenant),
            ].join('\n'));
            return true;
        }
        if (mode === 'copy_voice') {
            const notes = cleanText === '1' ? 'התאמה מלאה לספר המותג הקיים' : cleanText;
            const res = await (0, yonyBrandCollector_1.generateAndSaveBrandCopyVoice)(input.db, resolvedTenant, notes, input.geminiKey);
            await saveSession({ stage: 'brand_gap_menu', brandGapMode: undefined });
            await reply([
                '✅ *בניתי ושמרתי את השפה השיווקית והשאלות הנפוצות שלך!*',
                `• *הבטחת ערך:* ${res.mainUvp}`,
                `• *מילים שמחזקות את המותג:* ${res.powerWords.join(', ')}`,
                `• *מילים שלא נשתמש בהן:* ${res.forbiddenWords.join(', ')}`,
                `• *שאלות ותשובות שנוספו לאתר:* ${res.faqCount} שאלות`,
                '',
                await openBrandGapMenuText(input.db, resolvedTenant),
            ].join('\n'));
            return true;
        }
    }
    // Stage 5: Data Display Menu
    if (session.stage === 'data_menu') {
        const kindMap = {
            '1': 'views',
            '2': 'brand_dna',
            '3': 'market_research',
            '4': 'storage',
            '5': 'page_quota',
        };
        const kind = kindMap[cleanText];
        if (kind) {
            const report = await buildYonyLiveDataReport(input.db, resolvedTenant, kind);
            await reply(`${report}\n\n_(שלח מספר לדוח נוסף, *9* לתפריט הראשי או *0* לסגירה)_`);
            return true;
        }
        await reply(buildDataMenuText());
        return true;
    }
    async function buildYonyLiveDataReport(db, tenantId, kind) {
        var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k;
        if (kind === 'views') {
            const [kosWebSnap, modPagesSnap, legacyPagesSnap, lpSnap] = await Promise.all([
                db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').limit(25).get(),
                db.collection('tenants').doc(tenantId).collection('mod_pages_documents').limit(25).get(),
                db.collection('tenants').doc(tenantId).collection('pages').limit(25).get(),
                db.collection('tenants').doc(tenantId).collection('landing_pages').limit(25).get(),
            ]);
            const seenIds = new Set();
            const rows = [];
            for (const snap of [kosWebSnap, modPagesSnap, legacyPagesSnap]) {
                snap.forEach((d) => {
                    if (seenIds.has(d.id))
                        return;
                    seenIds.add(d.id);
                    const data = d.data() || {};
                    rows.push({
                        title: String(data.pageTitle || data.title || (d.id === 'home' ? 'עמוד הבית' : d.id)),
                        views: Number(data.views || data.viewCount || 0) || 0,
                    });
                });
            }
            lpSnap.forEach((d) => {
                if (seenIds.has(d.id))
                    return;
                seenIds.add(d.id);
                const data = d.data() || {};
                rows.push({
                    title: String(data.titleHe || data.title || d.id),
                    views: Number(data.views || 0) || 0,
                });
            });
            rows.sort((a, b) => b.views - a.views);
            const totalViews = rows.reduce((sum, r) => sum + r.views, 0);
            const topLines = rows.slice(0, 6).map((r, i) => `${i + 1}. ${r.title} — *${r.views}* צפיות`);
            return [
                `📈 *דוח צפיות ועמודים (${tenantId})*`,
                `סה״כ עמודים: *${rows.length}* | סה״כ צפיות: *${totalViews}*`,
                ...(topLines.length ? topLines : ['עדיין אין עמודים שמורים במשרד.']),
            ].join('\n');
        }
        if (kind === 'brand_dna') {
            const [kosBrandSnap, defSnap, modSnap, setSnap] = await Promise.all([
                db.doc(`tenants/${tenantId}/settings/kos_branding_dna`).get(),
                db.doc(`tenants/${tenantId}/brand_dna/default`).get(),
                db.doc(`tenants/${tenantId}/mod_brand_dna/main`).get(),
                db.doc(`tenants/${tenantId}/settings/brand_dna`).get(),
            ]);
            const kosBrand = kosBrandSnap.exists ? kosBrandSnap.data() : null;
            const def = defSnap.exists ? defSnap.data() : null;
            const legacy = (modSnap.exists ? modSnap.data() : setSnap.exists ? setSnap.data() : null);
            if (!kosBrand && !def && !legacy) {
                return 'עדיין לא הוגדר ספר מותג במשרד. כתוב *מיתוג מחדש* או שלח *1* להקמת Brand DNA.';
            }
            const company = ((_a = kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.identity) === null || _a === void 0 ? void 0 : _a.companyName) || (def === null || def === void 0 ? void 0 : def.brandName) || ((_b = legacy === null || legacy === void 0 ? void 0 : legacy.identity) === null || _b === void 0 ? void 0 : _b.companyName) || tenantId;
            const slogan = ((_c = kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.identity) === null || _c === void 0 ? void 0 : _c.slogan) || (def === null || def === void 0 ? void 0 : def.taglineHe) || ((_d = legacy === null || legacy === void 0 ? void 0 : legacy.identity) === null || _d === void 0 ? void 0 : _d.slogan) || '';
            const primary = ((_e = kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.designTokens) === null || _e === void 0 ? void 0 : _e.primaryColor) || ((_f = def === null || def === void 0 ? void 0 : def.palette) === null || _f === void 0 ? void 0 : _f.primaryHex) || ((_g = legacy === null || legacy === void 0 ? void 0 : legacy.designTokens) === null || _g === void 0 ? void 0 : _g.primaryColor) || '';
            const uvp = ((_h = kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.audience) === null || _h === void 0 ? void 0 : _h.mainUvp) || ((_j = def === null || def === void 0 ? void 0 : def.keyMessagesHe) === null || _j === void 0 ? void 0 : _j[0]) || ((_k = legacy === null || legacy === void 0 ? void 0 : legacy.audience) === null || _k === void 0 ? void 0 : _k.mainUvp) || '';
            return [
                '🎨 *ספר המותג הפעיל (Brand DNA)*',
                `חברה: *${company}*`,
                slogan ? `סלוגן: “${slogan}”` : '',
                primary ? `צבע ראשי: ${primary}` : '',
                uvp ? `הצעת ערך: ${uvp}` : '',
                `סטודיו המותג: https://${tenantId}.kosun.pro/brand-dna`,
            ]
                .filter(Boolean)
                .join('\n');
        }
        if (kind === 'market_research') {
            const mrSnap = await db
                .collection('tenants')
                .doc(tenantId)
                .collection('market_research_reports')
                .orderBy('createdAtMs', 'desc')
                .limit(5)
                .get()
                .catch(() => null);
            const lines = mrSnap
                ? mrSnap.docs.map((d, i) => {
                    const r = d.data() || {};
                    return `${i + 1}. ${r.nicheHe || r.title || d.id}`;
                })
                : [];
            return [
                '🔍 *דוחות מחקר שוק שמורים*',
                ...(lines.length ? lines : ['לא נמצאו דוחות מחקר שוק שמורים עדיין.']),
            ].join('\n');
        }
        if (kind === 'storage') {
            const mediaSnap = await db
                .collection('tenants')
                .doc(tenantId)
                .collection('sdo_media_items')
                .get();
            let totalBytes = 0;
            mediaSnap.forEach((d) => {
                var _a;
                totalBytes += Number(((_a = d.data()) === null || _a === void 0 ? void 0 : _a.size) || 0) || 0;
            });
            const usedMB = Math.round((totalBytes / (1024 * 1024)) * 10) / 10;
            const pct = Math.min(100, Math.round((usedMB / 1024) * 1000) / 10);
            return [
                '☁️ *ניצולת KosCloud (מכסת 1GB)*',
                `קבצים בענן (כולל ספר מותג וחוזים): *${mediaSnap.size}*`,
                `נפח בשימוש: *${usedMB} MB* מתוך 1,024 MB (${pct}%)`,
            ].join('\n');
        }
        const rosterSnap = await db.doc(`tenants/${tenantId}/settings/staff_roster`).get();
        const r = rosterSnap.exists ? rosterSnap.data() : {};
        const used = Number(r.monthlyPagesUsed || 0);
        const limit = Number(r.monthlyPageLimit || 5);
        return [
            '📄 *מכסת עמודים חודשית — יוני*',
            `נוצרו החודש: *${used}* מתוך *${limit}* עמודים`,
            `נותרו החודש: *${Math.max(0, limit - used)}* עמודים`,
        ].join('\n');
    }
    function matchPayingClientActionOrData(clean) {
        const q = clean.toLowerCase();
        if (/(ערוך עמוד|עריכת עמוד|ערוך אתר|עריכת אתר|שנה עיצוב|עדכן תוכן)/.test(q)) {
            return { type: 'web_edit' };
        }
        if (/(לוגו|תמונת אווירה|תמונות אווירה|מוכנות|השלמת מותג|מילות כוח|קופי למותג|שפה וקופי)/.test(q)) {
            return { type: 'brand_gap' };
        }
        if (/(מיתוג מחדש|שדרוג מותג|שדרוג שפה|זהות מותג)/.test(q)) {
            return { type: 'action', actionId: 'visual_upgrade', prompt: 'מעולה! 🎨 מה *שם המותג / העסק* שתרצה לשדרג?' };
        }
        if (/(מחקר שוק|מתחרים|ניתוח שוק|בידול)/.test(q)) {
            return { type: 'action', actionId: 'market_research', prompt: 'יאללה! 🔍 באיזה *תחום או נישה* העסק פועל?' };
        }
        if (/(צור עמוד|עמוד נחיתה|דף נחיתה|הקמת דף)/.test(q)) {
            return { type: 'action', actionId: 'landing_page', prompt: 'נבנה דף נחיתה חד! 🚀 מה *נושא / הצעת הערך* של עמוד הנחיתה?' };
        }
        if (/(צפיות|כמה צפו|דוח צפיות|סטטיסטיקה|עמודים שלי)/.test(q)) {
            return { type: 'data', kind: 'views' };
        }
        if (/(ספר מותג|brand dna|הצבעים שלי|סלוגן|doc|json)/.test(q)) {
            return { type: 'data', kind: 'brand_dna' };
        }
        if (/(דוחות שוק|דוח מתחרים|מחקרים שמורים)/.test(q)) {
            return { type: 'data', kind: 'market_research' };
        }
        if (/(אחסון|1gb|koscloud|קבצים|חוזה|הסכם|מדיה)/.test(q)) {
            return { type: 'data', kind: 'storage' };
        }
        if (/(מכסה|כמה עמודים נשארו|יתרה|חבילה)/.test(q)) {
            return { type: 'data', kind: 'page_quota' };
        }
        return null;
    }
    function matchZeroTokenYonyReply(clean, tenantId) {
        const q = clean.toLowerCase();
        if (/(כמה עולה|מחיר|עלות|תמחור|199|200)/.test(q)) {
            return [
                '💰 *תמחור יוני:*',
                '• *199 ש״ח/חודש* — עד 5 עמודים בחודש, ספר מותג משולש (JSON + DOC + תיקיית נכסים) ו-*1GB* אחסון מנוהל ב-KosCloud.',
                '• *הטבת השקה:* מענק חודשי של *200 ש״ח חינם* לחודש הראשון.',
                '• *ללא מינוס:* ב-0 יתרה המשרד מוקפא אוטומטית בלי חובות.',
            ].join('\n');
        }
        if (/(קובי|אוטומציה|טופס|טפסים|לידים|וואטסאפ אישי)/.test(q)) {
            return [
                '🔗 *חיבור טפסים, לידים ואוטומציות:*',
                '• *כבר כלול אצלך בחינם:* בכל פעם שליד משאיר פרטים בטופס באתר, המערכת שולחת לך התראה מיידית לוואטסאפ האישי.',
                '• *שדרוג לקובי CRM ואוטומציות:* *100 ש״ח/חודש* לחיבור טפסים ואוטומציות, או *300 ש״ח/חודש* כולל מספר וואטסאפ אישי ובוט שירות לקוחות 24/7.',
            ].join('\n');
        }
        if (/(כל הפעולות|מה אפשר לעשות|עזרה|פקודות|רשימת פעולות)/.test(q)) {
            return [
                '📋 *כל הפעולות והדוחות של יוני בוואטסאפ (זמין מיידית):*',
                '⚡ *פעולות:*',
                '• כתוב *מיתוג מחדש* / *שדרוג מותג* — עדכון Brand DNA',
                '• כתוב *מחקר שוק* / *מתחרים* — הפקת דוח בידול',
                '• כתוב *צור עמוד* / *דף נחיתה* — הקמת עמוד נחיתה ממותג',
                '• כתוב *עמוד בית* — קישור והסבר לעמוד הבית המותאם',
                '📊 *הצגת נתונים (שליפה חיה):*',
                '• כתוב *צפיות* / *סטטיסטיקה* — דוח צפיות ועמודים',
                '• כתוב *ספר מותג* — צפייה ב-Brand DNA הפעיל',
                '• כתוב *דוחות שוק* — דוחות מחקר שוק שמורים',
                '• כתוב *אחסון* / *קבצים* / *חוזה* — ניצולת KosCloud 1GB',
                '• כתוב *מכסה* / *כמה עמודים* — יתרת 5 עמודים לחודש',
            ].join('\n');
        }
        if (/(עמוד בית|בנה עמוד בית|אתר חדש)/.test(q)) {
            return `🏠 להקמת או עדכון *עמוד הבית המותאם קטגוריה* (שירותים בפרונט או קורסים/כתבות בפרונט + טופס לידים): היכנס למשרד בכתובת https://${tenantId}.kosun.pro/yony ובחר *"הקמת עמוד בית מותאם קטגוריה"*.`;
        }
        return null;
    }
    // Stage 6: Natural Gemini Tool-Use Loop (User -> Gemini -> Server -> Gemini -> User)
    if (session.stage === 'free_chat' || (session.stage === 'main_menu' && cleanText.length > 2)) {
        if (input.geminiKey) {
            const turn = await (0, yonyGeminiAgent_1.runYonyGeminiAgentTurn)({
                db: input.db,
                tenantId: resolvedTenant,
                targetChatId: input.targetChatId,
                normPhone: input.normPhone,
                senderName: input.senderName,
                userMessage: cleanText,
                imageUrl: (_m = input.fileMessageData) === null || _m === void 0 ? void 0 : _m.downloadUrl,
                history: Array.isArray(session.chatHistory) ? session.chatHistory : [],
                apiKeys: input.apiKeys,
                geminiKey: input.geminiKey,
                greenApiInstanceId: input.greenApiInstanceId,
                greenApiToken: input.greenApiToken,
            });
            await saveSession({ stage: 'free_chat', chatHistory: turn.updatedHistory });
            await reply(turn.replyText);
            return true;
        }
        const payingIntent = matchPayingClientActionOrData(cleanText);
        if (payingIntent && resolvedTenant !== '_master') {
            if (payingIntent.type === 'brand_gap') {
                await saveSession({ stage: 'brand_gap_menu' });
                await reply(await openBrandGapMenuText(input.db, resolvedTenant));
                return true;
            }
            if (payingIntent.type === 'web_edit') {
                const pages = await (0, whatsappYonyWebEditor_1.listTenantWebPages)(input.db, resolvedTenant);
                if (!pages.length) {
                    await reply('לא נמצאו עמודים שמורים במשרד עדיין. כתוב *צור עמוד* להקמת עמוד ראשון!');
                    return true;
                }
                await saveSession({ stage: 'edit_select_page', editPages: pages });
                const lines = pages.map((p, i) => `${i + 1}. ${p.title} (/${p.slug})${p.category ? ` [${p.category}]` : ''}`);
                await reply([
                    `✏️ *כל הסלאגים והעמודים במשרד (${pages.length}) — שלח מספר או שם סלאג:*`,
                    ...lines,
                    '9️⃣ חזרה | 0️⃣ סגירה',
                ].join('\n'));
                return true;
            }
            if (payingIntent.type === 'data') {
                const report = await buildYonyLiveDataReport(input.db, resolvedTenant, payingIntent.kind);
                await reply(`${report}\n\n_(שלח *9* לתפריט הראשי או *0* לסגירה)_`);
                return true;
            }
            if (payingIntent.actionId === 'market_research') {
                const brand = await resolveTenantBrandSummary(input.db, resolvedTenant);
                if (brand.hasBrand) {
                    const prefilled = brand.contextHint
                        ? `${brand.companyName} (${brand.contextHint})`
                        : brand.companyName;
                    await saveSession({
                        stage: 'action_step',
                        actionId: 'market_research',
                        stepIndex: 0,
                        answers: { prefilledNiche: prefilled },
                    });
                    await reply([
                        `בדקתי ברכיב המיתוג שלך 🔍 — העסק הרשום הוא *${brand.companyName}*${brand.contextHint ? `\n(${brand.contextHint})` : ''}.`,
                        '',
                        'רוצה שאפיק עכשיו דוח מחקר שוק ומתחרים על התחום הזה?',
                        'שלח *1* להרצה מיידית על נתוני המיתוג, או הקלד תת-תחום / מיקוד ספציפי שתרצה לחקור:',
                    ].join('\n'));
                    return true;
                }
            }
            await saveSession({ stage: 'action_step', actionId: payingIntent.actionId, stepIndex: 0, answers: {} });
            await reply(payingIntent.prompt);
            return true;
        }
        const zeroTokenAnswer = matchZeroTokenYonyReply(cleanText, resolvedTenant);
        if (zeroTokenAnswer) {
            await reply(`${zeroTokenAnswer}\n\n_(שלח *9* לתפריט הראשי או *0* לסגירה)_`);
            return true;
        }
        if (!input.geminiKey) {
            await reply('כרגע מפתח ה-AI אינו זמין לשאלה חופשית. תוכל לבחור *1* לפעולות או *2* להצגת נתונים.');
            return true;
        }
        try {
            const [kosBrandSnap, defSnap, modSnap, setSnap, siteIndexContext] = await Promise.all([
                input.db.doc(`tenants/${resolvedTenant}/settings/kos_branding_dna`).get(),
                input.db.doc(`tenants/${resolvedTenant}/brand_dna/default`).get(),
                input.db.doc(`tenants/${resolvedTenant}/mod_brand_dna/main`).get(),
                input.db.doc(`tenants/${resolvedTenant}/settings/brand_dna`).get(),
                (0, whatsappYonyWebEditor_1.buildTenantSiteIndexContext)(input.db, resolvedTenant),
            ]);
            const kosBrand = kosBrandSnap.exists ? kosBrandSnap.data() : null;
            const def = defSnap.exists ? defSnap.data() : null;
            const dna = (modSnap.exists ? modSnap.data() : setSnap.exists ? setSnap.data() : null);
            const brandCompany = ((_o = kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.identity) === null || _o === void 0 ? void 0 : _o.companyName) || (def === null || def === void 0 ? void 0 : def.brandName) || ((_p = dna === null || dna === void 0 ? void 0 : dna.identity) === null || _p === void 0 ? void 0 : _p.companyName) || resolvedTenant;
            const brandSlogan = ((_q = kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.identity) === null || _q === void 0 ? void 0 : _q.slogan) || (def === null || def === void 0 ? void 0 : def.taglineHe) || ((_r = dna === null || dna === void 0 ? void 0 : dna.identity) === null || _r === void 0 ? void 0 : _r.slogan) || '';
            const brandUvp = ((_s = kosBrand === null || kosBrand === void 0 ? void 0 : kosBrand.audience) === null || _s === void 0 ? void 0 : _s.mainUvp) || ((_t = def === null || def === void 0 ? void 0 : def.keyMessagesHe) === null || _t === void 0 ? void 0 : _t[0]) || ((_u = dna === null || dna === void 0 ? void 0 : dna.audience) === null || _u === void 0 ? void 0 : _u.mainUvp) || '';
            const brandLine = kosBrand || def || dna
                ? `מותג: ${brandCompany}${brandSlogan ? ` | סלוגן: ${brandSlogan}` : ''}${brandUvp ? ` | ערך: ${brandUvp}` : ''}`
                : `טננט: ${resolvedTenant}`;
            const genAI = new generative_ai_1.GoogleGenerativeAI(input.geminiKey);
            const prompt = [
                'אתה יוני, מעצב קריאייטיב ומנהל מותג ב-KOSUN. ענה קצר, מדויק ויישומי בעברית (עד 6 שורות, בלי להזכיר AI או טוקנים). אם המשתמש רוצה לערוך עמוד או שירות באתר, ציין את שם העמוד והצע לו לשלוח "ערוך אתר".',
                brandLine,
                siteIndexContext ? `סלאגים ותוכן קיים באתר:\n${siteIndexContext}` : '',
                `שאלה: ${cleanText}`,
            ]
                .filter(Boolean)
                .join('\n');
            let answerText = '';
            for (const modelName of ['gemini-3.8-flash-lite', 'gemini-3.8-flash']) {
                try {
                    const model = genAI.getGenerativeModel({
                        model: modelName,
                        generationConfig: {
                            maxOutputTokens: 500,
                            temperature: 0.45,
                            thinkingConfig: { thinkingBudget: 0 },
                        },
                    });
                    const result = await model.generateContent(prompt);
                    answerText = result.response.text().trim();
                    if (answerText)
                        break;
                }
                catch (_1) {
                    // Try next authorized model
                }
            }
            if (!answerText)
                answerText = 'אשמח לעזור במיתוג ובדפי הנחיתה שלך!';
            await reply(`${answerText}\n\n_(שלח *9* לתפריט הראשי או *0* לסגירה)_`);
        }
        catch (_2) {
            await reply('לא הצלחתי לעבד את השאלה כרגע. שלח *9* לתפריט הראשי.');
        }
        return true;
    }
    return false;
}
exports.handleWhatsAppYonyBot = handleWhatsAppYonyBot;
//# sourceMappingURL=whatsappYonyBot.js.map