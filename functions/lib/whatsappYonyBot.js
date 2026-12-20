"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleWhatsAppYonyBot = exports.isYonyTriggerMessage = void 0;
const generative_ai_1 = require("@google/generative-ai");
const whatsappFlyerLanding_1 = require("./whatsappFlyerLanding");
const workerActionExecutor_1 = require("./workerActionExecutor");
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
function isBackToMenuCommand(clean) {
    const lower = clean.toLowerCase();
    return lower === 'תפריט' || lower === 'ראשי' || lower === 'תפריט ראשי';
}
function buildMainMenuText(senderName, tenantId) {
    const greeting = senderName ? `שלום ${senderName}! ` : 'שלום! ';
    return [
        `${greeting}כאן *יוני* — מעצב הקריאייטיב ומנהל המותג הדיגיטלי שלך 🎨✨`,
        `משרד פעיל: *${tenantId}.kosun.pro*`,
        '',
        'במה נתקדם עכשיו? שלח מספר:',
        '1️⃣ *מצב פעולות* (שדרוג Brand DNA, מחקר שוק ומתחרים, הקמת עמוד נחיתה)',
        '2️⃣ *מצב הצגת נתונים* (צפיות בעמודים, ספר המותג, דוחות שוק, אחסון 1GB, מכסת עמודים)',
        '3️⃣ *שאלה חופשית ליוני* (ייעוץ מיתוגי, קופי ושיווק)',
        '0️⃣ *סגירה*',
    ].join('\n');
}
function buildActionsMenuText() {
    return [
        '⚡ *מצב פעולות — יוני*',
        'בחר פעולה לביצוע (שלח מספר):',
        '1️⃣ שדרוג שפה חזותית וזהות מותג (Brand DNA)',
        '2️⃣ מחקר שוק ומתחרים למותג',
        '3️⃣ הקמת עמוד נחיתה ממותג (עד 5 עמודים בחודש)',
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
    var _a, _b, _c, _d, _e, _f, _g;
    const cleanText = normalizeInput(input.messageText);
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
    const saveSession = async (next) => {
        const merged = Object.assign(Object.assign(Object.assign({}, (existing && isFresh ? existing : { stage: 'main_menu', tenantId: input.resolvedTenantId })), next), { updatedAtMs: Date.now() });
        await sessionRef.set(merged, { merge: true });
        return merged;
    };
    // Trigger Entry
    if (isTrigger) {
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
            stage: 'main_menu',
            tenantId: activeTenant,
            updatedAtMs: Date.now(),
        });
        await reply(buildMainMenuText(input.senderName, activeTenant));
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
        await saveSession({ stage: 'main_menu', tenantId: chosen.id });
        await reply(buildMainMenuText(input.senderName, chosen.id));
        return true;
    }
    if (isBackToMenuCommand(cleanText) || (cleanText === '9' && session.stage !== 'main_menu')) {
        await saveSession({ stage: 'main_menu', actionId: undefined, stepIndex: undefined, answers: {} });
        await reply(buildMainMenuText(input.senderName, resolvedTenant));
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
            await saveSession({ stage: 'action_step', actionId: 'market_research', stepIndex: 0, answers: {} });
            await reply('יאללה! 🔍 באיזה *תחום או נישה* העסק פועל?');
            return true;
        }
        if (cleanText === '3') {
            await saveSession({ stage: 'action_step', actionId: 'landing_page', stepIndex: 0, answers: {} });
            await reply('נבנה דף נחיתה חד! 🚀 מה *נושא / הצעת הערך* של עמוד הנחיתה?');
            return true;
        }
        await reply(buildActionsMenuText());
        return true;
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
                const taglineHe = `${brandName} — נוכחות מותגית חדה בסגנון ${styleHe}`;
                await (0, workerActionExecutor_1.handleExecuteWorkerAction)(input.db, {
                    tenantId: resolvedTenant,
                    workerId: 'yony_branding',
                    actionType: 'visual_upgrade',
                    payload: {
                        brandName,
                        taglineHe,
                        palette: { primaryHex: '#0f172a', secondaryHex: '#1e3a8a', accentHex: '#f59e0b' },
                        toneOfVoiceHe: `שפה ברורה, מקצועית וממוקדת תוצאות בסגנון ${styleHe}.`,
                        keyMessagesHe: [
                            `${brandName} מביאה חוויית לקוח מובילה עם תוצאות מדידות.`,
                            'שילוב של אסתטיקה, אמינות ובידול אמיתי בשוק.',
                        ],
                    },
                });
                await saveSession({ stage: 'actions_menu' });
                await reply([
                    `✅ *ה-Brand DNA של ${brandName} עודכן ונשמר במשרד!*`,
                    `סלוגן: “${taglineHe}”`,
                    `צפייה בסטודיו: https://${resolvedTenant}.kosun.pro/brand-dna`,
                    '',
                    '_(חזרנו לתפריט הפעולות — שלח *9* לתפריט ראשי או *0* לסגירה)_',
                ].join('\n'));
                return true;
            }
        }
        if (session.actionId === 'market_research') {
            const nicheHe = cleanText;
            await (0, workerActionExecutor_1.handleExecuteWorkerAction)(input.db, {
                tenantId: resolvedTenant,
                workerId: 'yony_branding',
                actionType: 'market_research',
                payload: {
                    nicheHe,
                    competitorsHe: [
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
                    ],
                    differentiatorsHe: [
                        `נראות פרימיום ואוטומציה חכמה בתחום ${nicheHe}`,
                        'שקיפות מלאה וזמני תגובה מהירים',
                    ],
                    recommendedOffersHe: ['פגישת אבחון ממוקדת', 'חבילת השקה וצמיחה'],
                    summaryHe: `דוח מחקר שוק לתחום ${nicheHe}`,
                },
            });
            await saveSession({ stage: 'actions_menu' });
            await reply([
                `✅ *דוח מחקר השוק לתחום "${nicheHe}" הופק ונשמר במשרד!*`,
                'נקודות בידול מומלצות:',
                `• נראות פרימיום ואוטומציה חכמה בתחום ${nicheHe}`,
                '• שקיפות מלאה וזמני תגובה מהירים',
                '',
                '_(חזרנו לתפריט הפעולות — שלח *9* לתפריט ראשי או *0* לסגירה)_',
            ].join('\n'));
            return true;
        }
        if (session.actionId === 'landing_page') {
            const titleHe = cleanText;
            const exec = await (0, workerActionExecutor_1.handleExecuteWorkerAction)(input.db, {
                tenantId: resolvedTenant,
                workerId: 'yony_branding',
                actionType: 'landing_page',
                payload: {
                    titleHe,
                    summaryHe: `עמוד נחיתה ממותג עבור ${titleHe}`,
                },
            });
            await saveSession({ stage: 'actions_menu' });
            if (exec.pageQuotaExceeded) {
                await reply([
                    `⚠️ *הגעת למכסת 5 העמודים החודשית (${exec.monthlyPagesUsed}/${exec.monthlyPageLimit}).*`,
                    'ניתן להרחיב את המכסה מתוך המשרד הדיגיטלי.',
                    '',
                    '_(חזרנו לתפריט הפעולות — שלח *9* לתפריט ראשי או *0* לסגירה)_',
                ].join('\n'));
            }
            else {
                await reply([
                    `✅ *עמוד הנחיתה נוצר ונשמר!*`,
                    `כותרת: ${titleHe}`,
                    `קישור: https://${resolvedTenant}.kosun.pro${exec.pageUrl || ''}`,
                    `מכסה חודשית: ${(_c = exec.monthlyPagesUsed) !== null && _c !== void 0 ? _c : 1} / ${(_d = exec.monthlyPageLimit) !== null && _d !== void 0 ? _d : 5} עמודים`,
                    '',
                    '_(חזרנו לתפריט הפעולות — שלח *9* לתפריט ראשי או *0* לסגירה)_',
                ].join('\n'));
            }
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
        var _a, _b, _c, _d;
        if (kind === 'views') {
            const [pagesSnap, lpSnap] = await Promise.all([
                db.collection('tenants').doc(tenantId).collection('pages').limit(20).get(),
                db.collection('tenants').doc(tenantId).collection('landing_pages').limit(20).get(),
            ]);
            const rows = [];
            pagesSnap.forEach((d) => {
                const data = d.data() || {};
                rows.push({
                    title: String(data.pageTitle || data.title || d.id),
                    views: Number(data.views || data.viewCount || 0) || 0,
                });
            });
            lpSnap.forEach((d) => {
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
            const [modSnap, setSnap] = await Promise.all([
                db.doc(`tenants/${tenantId}/mod_brand_dna/main`).get(),
                db.doc(`tenants/${tenantId}/settings/brand_dna`).get(),
            ]);
            const dna = (modSnap.exists ? modSnap.data() : setSnap.exists ? setSnap.data() : null);
            if (!dna) {
                return 'עדיין לא הוגדר ספר מותג במשרד. כתוב *מיתוג מחדש* או שלח *1* להקמת Brand DNA.';
            }
            return [
                '🎨 *ספר המותג הפעיל (Brand DNA)*',
                `חברה: *${((_a = dna.identity) === null || _a === void 0 ? void 0 : _a.companyName) || tenantId}*`,
                ((_b = dna.identity) === null || _b === void 0 ? void 0 : _b.slogan) ? `סלוגן: “${dna.identity.slogan}”` : '',
                ((_c = dna.designTokens) === null || _c === void 0 ? void 0 : _c.primaryColor) ? `צבע ראשי: ${dna.designTokens.primaryColor}` : '',
                ((_d = dna.audience) === null || _d === void 0 ? void 0 : _d.mainUvp) ? `הצעת ערך: ${dna.audience.mainUvp}` : '',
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
        if (/(מיתוג מחדש|שדרוג מותג|שדרוג שפה|זהות מותג|לוגו חדש)/.test(q)) {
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
    // Stage 6: Free Chat with Zero-Token Paying-Client Actions/Data + Minimal-Token Gemini
    if (session.stage === 'free_chat' || (session.stage === 'main_menu' && cleanText.length > 2)) {
        const payingIntent = matchPayingClientActionOrData(cleanText);
        if (payingIntent && resolvedTenant !== '_master') {
            if (payingIntent.type === 'data') {
                const report = await buildYonyLiveDataReport(input.db, resolvedTenant, payingIntent.kind);
                await reply(`${report}\n\n_(שלח *9* לתפריט הראשי או *0* לסגירה)_`);
                return true;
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
            const [modSnap, setSnap] = await Promise.all([
                input.db.doc(`tenants/${resolvedTenant}/mod_brand_dna/main`).get(),
                input.db.doc(`tenants/${resolvedTenant}/settings/brand_dna`).get(),
            ]);
            const dna = (modSnap.exists ? modSnap.data() : setSnap.exists ? setSnap.data() : null);
            const brandLine = dna
                ? `מותג: ${((_e = dna.identity) === null || _e === void 0 ? void 0 : _e.companyName) || resolvedTenant}${((_f = dna.identity) === null || _f === void 0 ? void 0 : _f.slogan) ? ` | סלוגן: ${dna.identity.slogan}` : ''}${((_g = dna.audience) === null || _g === void 0 ? void 0 : _g.mainUvp) ? ` | ערך: ${dna.audience.mainUvp}` : ''}`
                : `טננט: ${resolvedTenant}`;
            const genAI = new generative_ai_1.GoogleGenerativeAI(input.geminiKey);
            const prompt = [
                'אתה יוני, מעצב קריאייטיב ומנהל מותג ב-KOSUN. ענה קצר, מדויק ויישומי בעברית (עד 5 שורות, בלי להזכיר AI או טוקנים).',
                brandLine,
                `שאלה: ${cleanText}`,
            ].join('\n');
            let answerText = '';
            for (const modelName of ['gemini-3.8-flash-lite', 'gemini-3.8-flash']) {
                try {
                    const model = genAI.getGenerativeModel({
                        model: modelName,
                        generationConfig: {
                            maxOutputTokens: 220,
                            temperature: 0.45,
                        },
                    });
                    const result = await model.generateContent(prompt);
                    answerText = result.response.text().trim();
                    if (answerText)
                        break;
                }
                catch (_h) {
                    // Try next authorized model
                }
            }
            if (!answerText)
                answerText = 'אשמח לעזור במיתוג ובדפי הנחיתה שלך!';
            await reply(`${answerText}\n\n_(שלח *9* לתפריט הראשי או *0* לסגירה)_`);
        }
        catch (_j) {
            await reply('לא הצלחתי לעבד את השאלה כרגע. שלח *9* לתפריט הראשי.');
        }
        return true;
    }
    return false;
}
exports.handleWhatsAppYonyBot = handleWhatsAppYonyBot;
//# sourceMappingURL=whatsappYonyBot.js.map