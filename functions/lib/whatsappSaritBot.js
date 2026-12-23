"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleWhatsAppSaritBot = exports.fetchKesherReceiptDetailsAfterTx = exports.isSaritTriggerMessage = void 0;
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
function isSaritTriggerMessage(rawText) {
    const clean = normalizeInput(rawText)
        .replace(/[?!.,״"']/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
    if (!clean)
        return false;
    return (clean === 'שרית מה המצב' ||
        clean === 'היי שרית מה המצב' ||
        clean === 'שלום שרית מה המצב' ||
        clean === 'שרית' ||
        clean === 'תפריט שרית');
}
exports.isSaritTriggerMessage = isSaritTriggerMessage;
function isCancelCommand(clean) {
    const lower = clean.toLowerCase();
    return (lower === '0' ||
        lower === 'בטל' ||
        lower === 'ביטול' ||
        lower === 'חזור' ||
        lower === 'חזרה' ||
        lower === 'סגור' ||
        lower === 'יציאה');
}
function isBackToMenuCommand(clean) {
    const lower = clean.toLowerCase();
    return lower === 'תפריט' || lower === 'ראשי' || lower === 'תפריט ראשי';
}
async function resolveTenantPaymentProvider(db, tenantId, apiKeys) {
    var _a;
    try {
        const tDoc = await db.collection('tenants').doc(tenantId).get();
        const activeModules = Array.isArray((_a = tDoc.data()) === null || _a === void 0 ? void 0 : _a.activeModules)
            ? tDoc.data().activeModules.map((m) => String(m || '').trim().toLowerCase())
            : [];
        const hasNedarim = activeModules.includes('kosnedarim');
        const hasKesher = activeModules.includes('kospay') || activeModules.includes('kesher-payments-hub');
        const keysDoc = await db
            .collection('tenants')
            .doc(tenantId)
            .collection('settings')
            .doc('api_keys')
            .get();
        const tKeys = keysDoc.exists ? keysDoc.data() || {} : apiKeys || {};
        if (tKeys.paymentProvider === 'kesher')
            return 'kesher';
        if (tKeys.paymentProvider === 'nedarim' && (tKeys.nedarimMosadId || hasNedarim))
            return 'nedarim';
        if (hasNedarim && !hasKesher)
            return 'nedarim';
        if (hasKesher && !hasNedarim)
            return 'kesher';
        if (tKeys.nedarimMosadId && !tKeys.kesherUserName)
            return 'nedarim';
    }
    catch (_b) {
        // Fallback
    }
    return 'kesher';
}
function buildMainMenuText(senderName, _activeProvider) {
    const greeting = senderName ? `שלום ${senderName}! ` : 'שלום! ';
    return [
        `${greeting}כאן *שרית* — מנהלת החשבונות הדיגיטלית שלך 📊✨`,
        '',
        'במה נטפל עכשיו? שלח מספר:',
        '1️⃣ *גביית תשלום* (יצירת קישור תשלום ללקוח)',
        '2️⃣ *הוצאת קבלה* (מזומן, העברה, ביט או צילום צ׳ק)',
        '3️⃣ *מצב הצגת נתונים* (הכנסות, הוצאות, צ׳קים, CRM)',
        '4️⃣ *עוד פעולות* (הוצאה, CRM, בדיקת כרטיס, שליחת מסמך)',
        '5️⃣ *שאלה חופשית לשרית*',
        '0️⃣ *סגירה*',
        '',
        '💡 _אפשר גם לכתוב ישר בהודעה אחת, למשל: "קבלה לאשר 500 מזומן" — או פשוט לשלוח תמונת צ׳ק!_',
    ].join('\n');
}
function buildActionsMenuText(_activeProvider) {
    return [
        `⚡ *מצב פעולות — שרית*`,
        'בחר פעולה לביצוע (שלח מספר):',
        '1️⃣ יצירת קישור תשלום וגבייה',
        '2️⃣ הפקת קבלה / חשבונית (כולל צילום צ׳ק + תזכורת)',
        '3️⃣ תיעוד הוצאה עסקית',
        '4️⃣ סיכום ופילוח לקוחות CRM',
        '5️⃣ בדיקת כרטיס אשראי (Luhn) / פירוש קוד שגיאה',
        '6️⃣ שליחת קבלה / מסמך ללקוח מה-CRM',
        '9️⃣ חזרה לתפריט הראשי | 0️⃣ סגירה',
    ].join('\n');
}
function buildDataMenuText() {
    return [
        '📊 *מצב הצגת נתונים — שרית*',
        'בחר דוח לצפייה (או כתוב שאלה חופשית על הנתונים):',
        '1️⃣ פעולות שבוצעו לאחרונה',
        '2️⃣ דרישות תשלום וקבלות שהופקו',
        '3️⃣ ספר הוצאות עסקיות',
        '4️⃣ תזכורות הפקדת צ׳קים ממתינות',
        '5️⃣ תמונת מצב לקוחות CRM',
        '9️⃣ חזרה לתפריט הראשי | 0️⃣ סגירה',
    ].join('\n');
}
async function recordSaritOfficeConversation(params) {
    try {
        const nowIso = new Date().toISOString();
        const docId = `wa_${params.actionId}_${Date.now()}`;
        await params.db
            .collection('tenants')
            .doc(params.tenantId)
            .collection('worker_conversations')
            .doc(docId)
            .set({
            workerId: 'sarit_accounting',
            actionId: params.actionId,
            actionTitle: params.actionTitle,
            completed: true,
            outputSummary: params.outputSummary,
            answers: params.answers,
            channel: 'whatsapp',
            updatedAtIso: nowIso,
            createdAtIso: nowIso,
        });
    }
    catch (err) {
        console.warn('[whatsappSaritBot] Failed to record worker_conversation:', err);
    }
}
async function searchContactsByName(db, tenantId, nameQuery) {
    const cleanQ = nameQuery.trim().toLowerCase();
    if (!cleanQ)
        return [];
    const snap = await db.collection('tenants').doc(tenantId).collection('contacts').limit(200).get();
    const qTokens = cleanQ.split(/\s+/).filter((t) => t.length >= 2);
    return snap.docs
        .map((d) => {
        const cd = d.data() || {};
        const name = String(cd.full_name || cd.name || cd.conta_name || '').trim();
        const phone = String(cd.phone || cd.conta_phone || cd.kosun_crm_phone || '').trim();
        const email = String(cd.email || cd.conta_email || '').trim();
        const bankName = String(cd.bank_name || '').trim() || undefined;
        const bankBranch = String(cd.bank_branch || '').trim() || undefined;
        const bankAccount = String(cd.bank_account || '').trim() || undefined;
        return { id: d.id, name, phone, email, bankName, bankBranch, bankAccount };
    })
        .filter((c) => {
        if (!c.name)
            return false;
        const lower = c.name.toLowerCase();
        if (lower.includes(cleanQ))
            return true;
        return qTokens.length > 0 && qTokens.every((t) => lower.includes(t));
    })
        .slice(0, 8);
}
function parsePaymentMethodFromText(text) {
    const t = text.trim();
    if (!t)
        return undefined;
    if (/(מזומן)/.test(t))
        return 'מזומן';
    if (/(העברה|בנקאית|העברה בנקאית)/.test(t))
        return 'העברה בנקאית';
    if (/(ביט|\bbit\b)/i.test(t))
        return 'ביט';
    if (/(צ׳ק|צ'ק|ציק|שיק)/.test(t))
        return 'צ׳ק';
    if (/(אשראי|כרטיס)/.test(t))
        return 'אשראי';
    return undefined;
}
function parseAmountAndDetails(text) {
    var _a;
    const amtMatch = text.match(/(\d+(?:\.\d{1,2})?)/);
    const amount = amtMatch ? Number(amtMatch[1]) : undefined;
    const paymentMethodHe = parsePaymentMethodFromText(text);
    const docTypeHe = /(חשבונית מס קבלה|חשבונית)/.test(text) ? 'חשבונית מס קבלה' : undefined;
    const descMatch = text.match(/(?:^|\s)(?:על|עבור|בגין)\s+(.+)$/);
    const descriptionHe = ((_a = descMatch === null || descMatch === void 0 ? void 0 : descMatch[1]) === null || _a === void 0 ? void 0 : _a.replace(/(\d+(?:\.\d{1,2})?)\s*(?:ש["׳']?ח|שקל(?:ים)?|₪)?/g, '').replace(/\s+/g, ' ').trim()) || undefined;
    // Extract potential client name before amount/method/keywords (using word boundaries so Hebrew letters inside names like מ/ל are NEVER stripped!)
    let namePart = text
        .replace(/(?:^|\s)(?:על|עבור|בגין)\s+.+$/, '')
        .replace(/(\d+(?:\.\d{1,2})?)\s*(?:ש["׳']?ח|שקל(?:ים)?|₪)?/g, '')
        .replace(/(?:^|\s)(?:מזומן|העברה בנקאית|העברה|בנקאית|ביט|צ׳ק|צ'ק|ציק|שיק|אשראי|חשבונית מס קבלה|חשבונית|קבלה|קישור תשלום|גביית תשלום|תגבי|לגבות|הוצאת|הפקת|הוצא|הפק|להוציא|להפיק|בבקשה|עבור|ל-)(?=\s|$)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^(?:ל-|מ-|ל(?=[א-ת]{2,}\s))/, '')
        .trim();
    if (namePart.length < 2)
        namePart = '';
    return Object.assign(Object.assign(Object.assign(Object.assign(Object.assign({}, (amount && Number.isFinite(amount) && amount > 0 ? { amount } : {})), (paymentMethodHe ? { paymentMethodHe } : {})), (descriptionHe ? { descriptionHe } : {})), (docTypeHe ? { docTypeHe } : {})), (namePart ? { remainderName: namePart } : {}));
}
function validateLuhn(rawCard) {
    const clean = rawCard.replace(/\D/g, '');
    if (clean.length < 13 || clean.length > 19)
        return { isValid: false, brand: 'לא ידוע' };
    let sum = 0;
    let alt = false;
    for (let i = clean.length - 1; i >= 0; i--) {
        let n = parseInt(clean[i], 10);
        if (alt) {
            n *= 2;
            if (n > 9)
                n -= 9;
        }
        sum += n;
        alt = !alt;
    }
    let brand = 'כרטיס אשראי';
    if (/^4/.test(clean))
        brand = 'Visa';
    else if (/^5[1-5]/.test(clean))
        brand = 'Mastercard';
    else if (/^3[47]/.test(clean))
        brand = 'American Express';
    else if (clean.length === 8 || clean.length === 9)
        brand = 'Isracard';
    return { isValid: sum % 10 === 0, brand };
}
function lookupShvaError(code) {
    const map = {
        '000': 'עסקה מאושרת.',
        '003': 'יש לפנות לחברת האשראי (קוד 003).',
        '004': 'סירוב רגיל / חריגה ממסגרת או חשד (קוד 004). מומלץ לנסות כרטיס אחר או לפצל תשלומים.',
        '006': 'מספר תעודת זהות או CVV שגוי (קוד 006).',
        '033': 'כרטיס לא תקין או שגוי (קוד 033). יש לוודא ספרות ותוקף.',
        '036': 'כרטיס פג תוקף (קוד 036).',
        '039': 'ספרת ביקורת שגויה במספר הכרטיס (קוד 039).',
        '057': 'לא הוגדרה הרשאה לסוג עסקה זה במסוף (קוד 057).',
    };
    return map[code] || `קוד ${code}: בדוק תוקף, מסגרת ופרטי כרטיס מול חברת האשראי.`;
}
async function extractCheckFromUrlWithGemini(geminiKey, downloadUrl, mimeType = 'image/jpeg') {
    if (!geminiKey || !downloadUrl)
        return {};
    const imgResp = await fetch(downloadUrl);
    if (!imgResp.ok)
        throw new Error('לא ניתן להוריד את תמונת הצ׳ק.');
    const arrBuf = await imgResp.arrayBuffer();
    const base64Data = Buffer.from(arrBuf).toString('base64');
    const genAI = new generative_ai_1.GoogleGenerativeAI(geminiKey);
    const model = genAI.getGenerativeModel({
        model: 'gemini-3.8-flash',
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
    });
    const prompt = `אתה מנוע OCR פיננסי לצ׳קים בישראל. חלץ מתמונת הצ׳ק את השדות הבאים ב-JSON בלבד:
{
  "checkNumber": "",
  "bankName": "",
  "branchNumber": "",
  "accountNumber": "",
  "accountOwner": "",
  "amount": 0,
  "dueDate": ""
}`;
    const result = await model.generateContent([
        { text: prompt },
        { inlineData: { mimeType, data: base64Data } },
    ]);
    const raw = result.response.text().trim();
    const first = raw.indexOf('{');
    const last = raw.lastIndexOf('}');
    if (first !== -1 && last > first) {
        return JSON.parse(raw.slice(first, last + 1));
    }
    return {};
}
async function extractPaymentPhotoWithGemini(geminiKey, downloadUrl, mimeType = 'image/jpeg') {
    if (!geminiKey || !downloadUrl)
        return {};
    const imgResp = await fetch(downloadUrl);
    if (!imgResp.ok)
        throw new Error('לא ניתן להוריד את התמונה.');
    const arrBuf = await imgResp.arrayBuffer();
    const base64Data = Buffer.from(arrBuf).toString('base64');
    const genAI = new generative_ai_1.GoogleGenerativeAI(geminiKey);
    const model = genAI.getGenerativeModel({
        model: 'gemini-3.8-flash',
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
    });
    const prompt = `אתה מנוע OCR פיננסי ישראלי. זהה האם התמונה היא צ'ק ("check") או אישור העברה בנקאית ("bank_transfer") וחלץ JSON בלבד:
{
  "docKind": "check",
  "checkNumber": "",
  "transferRef": "",
  "bankName": "",
  "branchNumber": "",
  "accountNumber": "",
  "accountOwner": "",
  "amount": 0,
  "dueDate": ""
}`;
    const result = await model.generateContent([
        { text: prompt },
        { inlineData: { mimeType, data: base64Data } },
    ]);
    const raw = result.response.text().trim();
    const first = raw.indexOf('{');
    const last = raw.lastIndexOf('}');
    if (first !== -1 && last > first) {
        return JSON.parse(raw.slice(first, last + 1));
    }
    return {};
}
async function extractExpenseInvoiceWithGemini(geminiKey, downloadUrl, mimeType = 'image/jpeg') {
    if (!geminiKey || !downloadUrl)
        return {};
    const imgResp = await fetch(downloadUrl);
    if (!imgResp.ok)
        throw new Error('לא ניתן להוריד את תמונת החשבונית.');
    const arrBuf = await imgResp.arrayBuffer();
    const base64Data = Buffer.from(arrBuf).toString('base64');
    const genAI = new generative_ai_1.GoogleGenerativeAI(geminiKey);
    const model = genAI.getGenerativeModel({
        model: 'gemini-3.8-flash',
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
    });
    const prompt = `אתה מנוע OCR לחשבוניות הוצאה בישראל. חלץ JSON בלבד:
{
  "supplierName": "",
  "amount": 0,
  "categoryHe": "הוצאות תפעול שוטפות",
  "notesHe": ""
}`;
    const result = await model.generateContent([
        { text: prompt },
        { inlineData: { mimeType, data: base64Data } },
    ]);
    const raw = result.response.text().trim();
    const first = raw.indexOf('{');
    const last = raw.lastIndexOf('}');
    if (first !== -1 && last > first) {
        return JSON.parse(raw.slice(first, last + 1));
    }
    return {};
}
async function fetchRecentKesherGatewayRows(db, tenantId) {
    var _a, _b, _c;
    try {
        const keysSnap = await db.collection('tenants').doc(tenantId).collection('settings').doc('api_keys').get();
        const keys = keysSnap.exists ? keysSnap.data() || {} : {};
        const userName = String(keys.kesherUserName || '').trim();
        const password = String(keys.kesherApiKey || '').trim();
        if (!userName || !password)
            return [];
        const now = new Date();
        const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
        const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        const fmt = (d) => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
        const resp = await fetch('https://kesherhk.info/ConnectToKesher/ConnectToKesher', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                Json: { userName, password, func: 'GetTrans', format: 'json', fromDate: fmt(monthAgo), toDate: fmt(tomorrow) },
                format: 'json',
            }),
        });
        const txt = await resp.text();
        if (!txt || txt === 'null')
            return [];
        const parsed = JSON.parse(txt);
        const rawTx = (_c = (_b = (_a = parsed === null || parsed === void 0 ? void 0 : parsed.Transaction) !== null && _a !== void 0 ? _a : parsed === null || parsed === void 0 ? void 0 : parsed.Transactions) !== null && _b !== void 0 ? _b : parsed === null || parsed === void 0 ? void 0 : parsed.Data) !== null && _c !== void 0 ? _c : parsed;
        const list = Array.isArray(rawTx) ? rawTx : rawTx && typeof rawTx === 'object' && (rawTx.DocNumber || rawTx.TransactionId || rawTx.Total || rawTx.Amount) ? [rawTx] : [];
        return list.slice(0, 8).map((tx, idx) => {
            var _a, _b, _c, _d, _e, _f;
            const txId = String(tx.DocNumber || tx.TransactionId || tx.NumTransaction || tx.Id || idx + 1);
            const client = [tx.FirstName, tx.LastName].filter(Boolean).join(' ').trim() ||
                String(tx.ClientName || tx.CompanyName || 'לקוח');
            const rawTotal = Number(tx.Total || tx.Amount || 0);
            const amtILS = rawTotal > 0 ? (rawTotal >= 100 && !tx.Amount ? rawTotal / 100 : rawTotal) : 0;
            const docUrl = String(((_c = (_b = (_a = tx === null || tx === void 0 ? void 0 : tx.DocumentsDetails) === null || _a === void 0 ? void 0 : _a.DocumentDetails) === null || _b === void 0 ? void 0 : _b[0]) === null || _c === void 0 ? void 0 : _c.PdfLink) ||
                ((_f = (_e = (_d = tx === null || tx === void 0 ? void 0 : tx.DocumentsDetails) === null || _d === void 0 ? void 0 : _d.DocumentDetails) === null || _e === void 0 ? void 0 : _e[0]) === null || _f === void 0 ? void 0 : _f.PdfLinkCopy) ||
                tx.CopyDoc ||
                tx.DocUrl ||
                tx.Url ||
                tx.PdfLink ||
                '').trim() || undefined;
            return Object.assign({ id: `tx_live_${txId}`, titleHe: `מסמך #${txId} — ${client}${amtILS > 0 ? ` (₪${amtILS.toLocaleString('he-IL')})` : ''}`, detailHe: `${tx.ChargeOptionType ? `אמצעי תשלום: ${tx.ChargeOptionType}\n` : ''}${amtILS > 0 ? `סכום: ₪${amtILS.toLocaleString('he-IL')}\n` : ''}${tx.Comment ? `פירוט: ${tx.Comment}\n` : ''}${tx.Date ? `תאריך: ${tx.Date}\n` : ''}${docUrl ? `קישור למסמך: ${docUrl}` : ''}`.trim(), badgeHe: 'סונכרן' }, (docUrl ? { url: docUrl } : {}));
        });
    }
    catch (_d) {
        return [];
    }
}
async function loadDataCategory(db, tenantId, category, activeProvider = 'kesher') {
    const tRef = db.collection('tenants').doc(tenantId);
    const txCollectionName = activeProvider === 'nedarim' ? 'nedarim_transactions' : 'kesher_transactions';
    if (category === 'completed') {
        const [docsSnap, txSnap, prSnap, expSnap, liveGatewayRows] = await Promise.all([
            tRef.collection('accounting_documents').orderBy('createdAtIso', 'desc').limit(4).get().catch(() => null),
            tRef.collection(txCollectionName).limit(4).get().catch(() => null),
            tRef.collection('payment_requests').orderBy('createdAtIso', 'desc').limit(3).get().catch(() => null),
            tRef.collection('business_expenses').orderBy('createdAtIso', 'desc').limit(3).get().catch(() => null),
            activeProvider === 'kesher' ? fetchRecentKesherGatewayRows(db, tenantId) : Promise.resolve([]),
        ]);
        const rows = [];
        docsSnap === null || docsSnap === void 0 ? void 0 : docsSnap.docs.forEach((d) => {
            const x = d.data();
            rows.push(Object.assign({ id: d.id, titleHe: `${x.docTypeHe || 'קבלה'} #${x.docNumber || d.id} — ${x.clientNameHe || x.clientName || 'לקוח'}`, detailHe: `סכום: ₪${Number(x.amountILS || 0).toLocaleString('he-IL')}\nאמצעי תשלום: ${x.paymentMethodHe || '—'}\nפירוט: ${x.descriptionHe || '—'}`, badgeHe: 'הושלם' }, (x.docUrl || x.receiptUrl ? { url: String(x.docUrl || x.receiptUrl) } : {})));
        });
        txSnap === null || txSnap === void 0 ? void 0 : txSnap.docs.forEach((d) => {
            const x = d.data();
            const txId = String(x.transactionId || x.achnasotId || d.id);
            if (rows.some((r) => r.titleHe.includes(`#${txId}`)))
                return;
            rows.push(Object.assign({ id: `tx_${d.id}`, titleHe: `מסמך #${txId} — ${x.clientName || 'לקוח'}`, detailHe: `סכום: ₪${Number(x.amount || 0).toLocaleString('he-IL')}\nאמצעי תשלום: ${x.paymentMethod || x.paymentType || '—'}`, badgeHe: 'הופק' }, (x.receiptUrl || x.docUrl ? { url: String(x.receiptUrl || x.docUrl) } : {})));
        });
        liveGatewayRows.forEach((r) => {
            if (!rows.some((existing) => existing.titleHe.includes(r.id.replace('tx_live_', '')))) {
                rows.push(r);
            }
        });
        prSnap === null || prSnap === void 0 ? void 0 : prSnap.docs.forEach((d) => {
            const x = d.data();
            rows.push({
                id: d.id,
                titleHe: `דרישת תשלום — ${x.clientNameHe || x.serviceTitleHe || 'לקוח'}`,
                detailHe: `שירות: ${x.serviceTitleHe || '—'}\nסכום: ₪${Number(x.amountILS || 0).toLocaleString('he-IL')}\nקישור: ${x.paymentUrl || '—'}`,
                badgeHe: 'פעיל',
                url: x.paymentUrl,
            });
        });
        expSnap === null || expSnap === void 0 ? void 0 : expSnap.docs.forEach((d) => {
            const x = d.data();
            rows.push({
                id: d.id,
                titleHe: `הוצאה — ${x.supplierName || 'ספק'}`,
                detailHe: `קטגוריה: ${x.categoryHe || '—'}\nסכום: ₪${Number(x.amountILS || 0).toLocaleString('he-IL')}\nהערות: ${x.notesHe || '—'}`,
                badgeHe: 'נרשם',
            });
        });
        return { headerText: '✅ *פעולות שבוצעו לאחרונה*', rows: rows.slice(0, 8) };
    }
    if (category === 'payments_receipts') {
        const [docsSnap, txSnap, prSnap, liveGatewayRows] = await Promise.all([
            tRef.collection('accounting_documents').orderBy('createdAtIso', 'desc').limit(5).get().catch(() => null),
            tRef.collection(txCollectionName).limit(5).get().catch(() => null),
            tRef.collection('payment_requests').orderBy('createdAtIso', 'desc').limit(5).get().catch(() => null),
            activeProvider === 'kesher' ? fetchRecentKesherGatewayRows(db, tenantId) : Promise.resolve([]),
        ]);
        const rows = [];
        let totalDocs = 0;
        docsSnap === null || docsSnap === void 0 ? void 0 : docsSnap.docs.forEach((d) => {
            const x = d.data();
            totalDocs += Number(x.amountILS || 0);
            rows.push(Object.assign({ id: d.id, titleHe: `${x.docTypeHe || 'קבלה'} #${x.docNumber || ''} — ${x.clientNameHe || x.clientName || 'לקוח'} (₪${Number(x.amountILS || 0).toLocaleString('he-IL')})`, detailHe: `אמצעי תשלום: ${x.paymentMethodHe || '—'}\nתיאור: ${x.descriptionHe || '—'}`, badgeHe: 'מסמך' }, (x.docUrl || x.receiptUrl ? { url: String(x.docUrl || x.receiptUrl) } : {})));
        });
        txSnap === null || txSnap === void 0 ? void 0 : txSnap.docs.forEach((d) => {
            const x = d.data();
            const txId = String(x.transactionId || x.achnasotId || d.id);
            if (rows.some((r) => r.titleHe.includes(`#${txId}`)))
                return;
            totalDocs += Number(x.amount || 0);
            rows.push(Object.assign({ id: `tx_${d.id}`, titleHe: `מסמך #${txId} — ${x.clientName || 'לקוח'} (₪${Number(x.amount || 0).toLocaleString('he-IL')})`, detailHe: `אמצעי תשלום: ${x.paymentMethod || x.paymentType || '—'}`, badgeHe: 'מסמך' }, (x.receiptUrl || x.docUrl ? { url: String(x.receiptUrl || x.docUrl) } : {})));
        });
        liveGatewayRows.forEach((r) => rows.push(r));
        prSnap === null || prSnap === void 0 ? void 0 : prSnap.docs.forEach((d) => {
            const x = d.data();
            rows.push({
                id: d.id,
                titleHe: `קישור תשלום: ${x.serviceTitleHe || ''} (₪${Number(x.amountILS || 0).toLocaleString('he-IL')})`,
                detailHe: `לקוח: ${x.clientNameHe || 'כללי'}\nקישור: ${x.paymentUrl || '—'}`,
                badgeHe: 'גבייה',
                url: x.paymentUrl,
            });
        });
        return {
            headerText: `💳 *דרישות תשלום וקבלות* (סה״כ מסמכים אחרונים: ₪${totalDocs.toLocaleString('he-IL')})`,
            rows: rows.slice(0, 8),
        };
    }
    if (category === 'expenses') {
        const expSnap = await tRef.collection('business_expenses').orderBy('createdAtIso', 'desc').limit(8).get().catch(() => null);
        let total = 0;
        const rows = [];
        expSnap === null || expSnap === void 0 ? void 0 : expSnap.docs.forEach((d) => {
            const x = d.data();
            total += Number(x.amountILS || 0);
            rows.push({
                id: d.id,
                titleHe: `${x.supplierName || 'ספק'} — ₪${Number(x.amountILS || 0).toLocaleString('he-IL')}`,
                detailHe: `קטגוריה: ${x.categoryHe || '—'}\nהערות: ${x.notesHe || '—'}`,
                badgeHe: x.categoryHe || 'הוצאה',
            });
        });
        return {
            headerText: `🧾 *ספר הוצאות עסקיות* (סה״כ אחרונות: ₪${total.toLocaleString('he-IL')})`,
            rows,
        };
    }
    if (category === 'checks') {
        const chkSnap = await tRef.collection('check_deposit_reminders').orderBy('createdAtIso', 'desc').limit(8).get().catch(() => null);
        const rows = [];
        chkSnap === null || chkSnap === void 0 ? void 0 : chkSnap.docs.forEach((d) => {
            const x = d.data();
            rows.push({
                id: d.id,
                titleHe: `צ׳ק #${x.checkNumber || '—'} מ-${x.clientName || 'לקוח'} (₪${Number(x.amountILS || 0).toLocaleString('he-IL')})`,
                detailHe: `בנק: ${x.bankName || '—'} | סניף: ${x.branchNumber || '—'} | חשבון: ${x.accountNumber || '—'}\nתאריך פירעון/הפקדה: ${x.dueDate || 'לא צוין'}`,
                badgeHe: x.status === 'pending' ? 'להפקדה' : String(x.status || ''),
            });
        });
        return { headerText: '🏦 *תזכורות הפקדת צ׳קים*', rows };
    }
    // crm
    const contactsSnap = await tRef.collection('contacts').limit(50).get().catch(() => null);
    let totalSpent = 0;
    let leads = 0;
    const rows = [];
    contactsSnap === null || contactsSnap === void 0 ? void 0 : contactsSnap.docs.forEach((d) => {
        const x = d.data();
        totalSpent += Number(x.total_spent || 0);
        if (x.is_lead || x.contact_type === 'lead')
            leads++;
        if (rows.length < 6) {
            rows.push({
                id: d.id,
                titleHe: `${x.conta_name || x.kosun_crm_name || x.name || 'איש קשר'}`,
                detailHe: `טלפון: ${x.conta_phone || x.phone || '—'}\nעיר: ${x.mh_crm_city || x.city || '—'}\nסה״כ: ₪${Number(x.total_spent || 0).toLocaleString('he-IL')}`,
                badgeHe: x.is_lead ? 'ליד' : 'לקוח',
            });
        }
    });
    return {
        headerText: `👥 *סיכום CRM*: ${(contactsSnap === null || contactsSnap === void 0 ? void 0 : contactsSnap.size) || 0} אנשי קשר | ${leads} לידים | ₪${totalSpent.toLocaleString('he-IL')} הכנסות`,
        rows,
    };
}
async function askSaritGemini(geminiKey, userQuestion, contextSummary) {
    if (!geminiKey) {
        return 'מפתח Gemini לא מוגדר כרגע בטננט. אפשר להשתמש בתפריט המספרי.';
    }
    const genAI = new generative_ai_1.GoogleGenerativeAI(geminiKey);
    const prompt = `את שרית, מנהלת החשבונות, הגבייה והסליקה הדיגיטלית של KOSUN.
עני בעברית ברורה, אדיבה ותמציתית (2–5 שורות) לוואטסאפ, ללא כוכביות Markdown מיותרות.
חשוב מאוד: לעולם אל תבטיחי "אשלח לך" או "תיכף אשלח קובץ/מסמך" — הציגי רק את המידע והקישורים שכבר מופיעים בנתונים למטה, או הנחי את המשתמש לשלוח את מספר השורה מהרשימה לצפייה בפרטים.
${contextSummary ? `\nנתונים חיים מהמשרד:\n${contextSummary}` : ''}

בקשת / שאלת הלקוח:
${userQuestion}`;
    for (const modelName of ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest']) {
        try {
            const model = genAI.getGenerativeModel({ model: modelName });
            const res = await model.generateContent(prompt);
            const txt = res.response.text().trim();
            if (txt)
                return txt;
        }
        catch (err) {
            console.warn(`[whatsappSaritBot] Model ${modelName} failed:`, (err === null || err === void 0 ? void 0 : err.message) || err);
        }
    }
    return 'קיבלתי! כרגע מנוע ה-AI עמוס, אבל אפשר לבצע את כל הפעולות והדוחות דרך התפריט המספרי (שלח *תפריט*).';
}
/**
 * Nedarim Plus API rejects requests containing HTML-like sequences (<, >, &#).
 * Values must be UTF-8 URL-encoded (via URLSearchParams), never Windows-1255.
 */
function sanitizeNedarimText(str) {
    return String(str || '')
        .replace(/</g, '(')
        .replace(/>/g, ')')
        .replace(/&#/g, '')
        .trim();
}
function extractKesherDocUrl(obj) {
    var _a, _b, _c, _d, _e, _f;
    if (!obj || typeof obj !== 'object')
        return '';
    const direct = String(((_c = (_b = (_a = obj === null || obj === void 0 ? void 0 : obj.DocumentsDetails) === null || _a === void 0 ? void 0 : _a.DocumentDetails) === null || _b === void 0 ? void 0 : _b[0]) === null || _c === void 0 ? void 0 : _c.PdfLink) ||
        ((_f = (_e = (_d = obj === null || obj === void 0 ? void 0 : obj.DocumentsDetails) === null || _d === void 0 ? void 0 : _d.DocumentDetails) === null || _e === void 0 ? void 0 : _e[0]) === null || _f === void 0 ? void 0 : _f.PdfLinkCopy) ||
        (obj === null || obj === void 0 ? void 0 : obj.OriginalDoc) ||
        (obj === null || obj === void 0 ? void 0 : obj.CopyDoc) ||
        (obj === null || obj === void 0 ? void 0 : obj.DocUrl) ||
        (obj === null || obj === void 0 ? void 0 : obj.Url) ||
        (obj === null || obj === void 0 ? void 0 : obj.PdfLink) ||
        (typeof (obj === null || obj === void 0 ? void 0 : obj.Data) === 'string' && obj.Data.startsWith('http') ? obj.Data : '') ||
        '').trim();
    return direct;
}
function extractKesherTxList(resp) {
    if (!resp)
        return [];
    if (typeof resp === 'string') {
        const trimmed = resp.trim();
        if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
            try {
                return extractKesherTxList(JSON.parse(trimmed));
            }
            catch (_a) {
                return [];
            }
        }
        return [];
    }
    if (Array.isArray(resp))
        return resp.filter((x) => x && typeof x === 'object');
    for (const field of ['Data', 'data', 'GetTransResult', 'Result', 'd']) {
        if (typeof resp[field] === 'string' && resp[field].trim().length > 1) {
            const trimmed = resp[field].trim();
            if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                try {
                    const parsed = JSON.parse(trimmed);
                    const extracted = extractKesherTxList(parsed);
                    if (extracted.length > 0)
                        return extracted;
                }
                catch (_b) { }
            }
        }
    }
    for (const candidate of [
        resp.GetTransResult,
        resp.Result,
        resp.d,
        resp.Transaction,
        resp.Transactions,
        resp.trans,
        resp.Trans,
        resp.Table,
        resp.Rows,
        resp.Items,
        resp.List,
        resp.docs,
        resp.Documents,
        resp.data,
        resp.Data,
    ]) {
        if (Array.isArray(candidate) && candidate.length > 0)
            return candidate;
        if (candidate && typeof candidate === 'object' && (candidate.DocNumber || candidate.TransactionId || candidate.Total || candidate.Amount || candidate.NumTransaction)) {
            return [candidate];
        }
    }
    if (resp.DocNumber || resp.TransactionId || resp.Total || resp.Amount || resp.NumTransaction) {
        return [resp];
    }
    return [];
}
async function fetchKesherReceiptDetailsAfterTx(params) {
    try {
        if (!params.skipInitialDelay) {
            // Give Kesher / EZcount a moment to finalize the PDF document link
            await new Promise((r) => setTimeout(r, 1500));
        }
        const now = new Date();
        const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
        const fmtSlash = (d) => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
        const queryGetTrans = async (funcName, extra = {}, includeFromToDate = true) => {
            const jsonPayload = Object.assign(Object.assign({ userName: params.userName, password: params.apiKey, func: funcName, format: 'json' }, (includeFromToDate
                ? {
                    fromDate: fmtSlash(monthAgo),
                    toDate: fmtSlash(tomorrow),
                }
                : {})), extra);
            const resp = await fetch('https://kesherhk.info/ConnectToKesher/ConnectToKesher', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    Json: jsonPayload,
                    format: 'json',
                }),
            });
            const txt = await resp.text();
            if (!txt || txt === 'null')
                return [];
            try {
                const extracted = extractKesherTxList(JSON.parse(txt));
                if (extracted.length === 0) {
                    console.log(`[whatsappSaritBot] ${funcName} empty extract. raw=`, txt.slice(0, 350));
                }
                return extracted;
            }
            catch (_a) {
                console.log(`[whatsappSaritBot] ${funcName} non-json raw=`, txt.slice(0, 250));
                return [];
            }
        };
        // 0. GetTranData by exact transactionNum (returns OriginalDoc / CopyDoc / DocumentsDetails for any tx ID!)
        let list = [];
        if (params.refId) {
            const byTranData = await queryGetTrans('GetTranData', { transactionNum: params.refId }, false);
            if (byTranData.length > 0)
                list = [...list, ...byTranData];
        }
        // 1. Standard GetTrans by date range
        if (list.length === 0) {
            list = await queryGetTrans('GetTrans');
        }
        // 2. GetTrans by fromTranId: "0"
        if (list.length === 0) {
            const byIdList = await queryGetTrans('GetTrans', { fromTranId: '0' }, false);
            if (byIdList.length > 0)
                list = [...list, ...byIdList];
        }
        // 3. GetTransSite (portal / all transactions)
        if (list.length === 0) {
            const siteList = await queryGetTrans('GetTransSite', {
                from: fmtSlash(monthAgo),
                to: fmtSlash(tomorrow),
            }, false);
            if (siteList.length > 0)
                list = [...list, ...siteList];
        }
        const targetAgorot = Math.round(params.amountILS * 100);
        const match = list.find((tx) => {
            const txIds = [
                tx.TransactionId,
                tx.NumTransaction,
                tx.DocNumber,
                tx.doc_number,
                tx.ReceiptNumber,
                tx.CompanyTranId,
                tx.ApprovalNumber,
                tx.Id,
            ].map((v) => String(v || '').trim());
            return params.refId && txIds.includes(params.refId);
        }) ||
            list.find((tx) => {
                const rawTotal = Number(tx.Total || tx.Amount || tx.price || tx.total || 0);
                const sameAmount = rawTotal === targetAgorot ||
                    rawTotal === params.amountILS ||
                    Math.round(rawTotal * 100) === targetAgorot;
                const txName = `${tx.FirstName || ''} ${tx.LastName || ''} ${tx.ClientName || ''} ${tx.customer_name || ''}`.trim();
                const sameName = params.firstName && txName.includes(params.firstName);
                return sameAmount && sameName;
            });
        if (!match) {
            console.log('[whatsappSaritBot] GetTrans no match found. count=', list.length, 'refId=', params.refId, 'hasEzToken=', Boolean(params.ezCountToken), 'sample=', list[0] ? JSON.stringify(list[0]).slice(0, 300) : 'none');
            return { docUrl: '', docNumber: '' };
        }
        const docUrl = extractKesherDocUrl(match) ||
            String(match.pdf_link || match.pdf_link_copy || match.doc_url || match.url || '').trim();
        const docNumber = String(match.DocNumber || match.doc_number || match.ReceiptNumber || match.TransactionId || match.NumTransaction || '').trim();
        console.log('[whatsappSaritBot] GetTrans matched tx:', JSON.stringify({ docNumber, hasDocUrl: Boolean(docUrl), keys: Object.keys(match) }));
        return { docUrl, docNumber };
    }
    catch (err) {
        console.warn('[whatsappSaritBot] GetTrans lookup error:', err);
        return { docUrl: '', docNumber: '' };
    }
}
exports.fetchKesherReceiptDetailsAfterTx = fetchKesherReceiptDetailsAfterTx;
async function issueLiveManualReceiptForTenant(params) {
    const keysSnap = await params.db
        .collection('tenants')
        .doc(params.tenantId)
        .collection('settings')
        .doc('api_keys')
        .get();
    const keys = keysSnap.exists ? keysSnap.data() || {} : {};
    const methodKey = params.paymentMethodHe === 'צ׳ק'
        ? 'Check'
        : params.paymentMethodHe === 'העברה בנקאית'
            ? 'BankTransfer'
            : params.paymentMethodHe === 'ביט'
                ? 'Bit'
                : params.paymentMethodHe === 'אשראי'
                    ? 'Credit'
                    : 'Cash';
    if (params.activeProvider === 'nedarim') {
        const mosadid = String(keys.nedarimMosadId || '').trim();
        const apipassword = String(keys.nedarimApiPassword || '').trim();
        if (!mosadid || !apipassword) {
            return { issued: false, provider: 'nedarim', note: 'חסרים פרטי התחברות למערכת הסליקה בהגדרות המשרד.' };
        }
        // Per Nedarim Plus API docs (p.118): 1=מזומן, 2=צ'ק, 3=העברה בנקאית, 4=אשראי חיצוני, 7=אפליקציה (ביט)
        const typeMap = {
            Cash: '1',
            Check: '2',
            BankTransfer: '3',
            Credit: '4',
            Bit: '7',
        };
        const payTypeCode = typeMap[methodKey] || '1';
        const now = new Date();
        const dateStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
        const asmahta = methodKey === 'Bit'
            ? 'ביט'
            : methodKey === 'Check' && params.checkNumber
                ? String(params.checkNumber).replace(/\D/g, '')
                : '';
        const asmahta2 = methodKey === 'Check' && params.bankName && params.branchNumber && params.accountNumber
            ? `${params.bankName}-${params.branchNumber}-${params.accountNumber}`
            : '';
        const saveBody = new URLSearchParams();
        saveBody.append('Action', 'SaveAchnasot');
        saveBody.append('MosadId', mosadid);
        saveBody.append('ApiPassword', apipassword);
        saveBody.append('Type', payTypeCode);
        saveBody.append('Amount', String(params.amountILS));
        saveBody.append('Date', dateStr);
        saveBody.append('Currency', '1');
        if (asmahta)
            saveBody.append('Asmahta', asmahta);
        if (asmahta2)
            saveBody.append('Asmahta2', sanitizeNedarimText(asmahta2));
        saveBody.append('SpecialName', sanitizeNedarimText(params.clientName || 'לקוח'));
        if (params.descriptionHe) {
            saveBody.append('Avour', sanitizeNedarimText(params.descriptionHe));
        }
        try {
            // 1. Record external income (SaveAchnasot) with UTF-8 URL encoding
            const resp = await fetch('https://matara.pro/nedarimplus/Reports/Manage3.aspx', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
                body: saveBody.toString(),
            });
            const txt = await resp.text();
            let parsed;
            try {
                parsed = JSON.parse(txt);
            }
            catch (_a) {
                return { issued: false, provider: 'nedarim', note: `תשובה לא תקינה מהשרת: ${txt.slice(0, 120)}` };
            }
            if ((parsed === null || parsed === void 0 ? void 0 : parsed.Result) === 'Error' || (parsed === null || parsed === void 0 ? void 0 : parsed.Status) === 'Error' || !(parsed === null || parsed === void 0 ? void 0 : parsed.ID)) {
                return {
                    issued: false,
                    provider: 'nedarim',
                    note: String((parsed === null || parsed === void 0 ? void 0 : parsed.Message) || (parsed === null || parsed === void 0 ? void 0 : parsed.Error) || 'שגיאה ברישום ההכנסה במערכת.'),
                };
            }
            const achnasotId = String(parsed.ID).trim();
            // 2. Issue actual receipt via Tamal3.aspx (CreateInvoice)
            const preferredTamalType = params.docTypeHe === 'חשבונית מס קבלה'
                ? '320'
                : String(keys.nedarimDefaultTamalType || keys.nedarimReceiptType || '405').trim();
            const tamalCandidates = Array.from(new Set([preferredTamalType, preferredTamalType === '405' ? '400' : '405']));
            await new Promise((r) => setTimeout(r, 1200));
            let invoiceCreated = false;
            let lastInvError = '';
            for (const tamalType of tamalCandidates) {
                const invBody = new URLSearchParams();
                invBody.append('Action', 'CreateInvoice');
                invBody.append('MosadId', mosadid);
                invBody.append('ApiPassword', apipassword);
                invBody.append('ID', achnasotId);
                invBody.append('Type', 'Achnasot');
                invBody.append('TamalType', tamalType);
                let retries = 3;
                while (retries > 0) {
                    const invRes = await fetch('https://matara.pro/nedarimplus/Reports/Tamal3.aspx', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
                        body: invBody.toString(),
                    });
                    const invTxt = await invRes.text();
                    let invData = {};
                    try {
                        invData = JSON.parse(invTxt);
                    }
                    catch (_b) {
                        lastInvError = invTxt.slice(0, 150);
                        break;
                    }
                    if ((invData === null || invData === void 0 ? void 0 : invData.Status) === 'OK' || (invData === null || invData === void 0 ? void 0 : invData.Result) === 'OK') {
                        invoiceCreated = true;
                        break;
                    }
                    lastInvError = String((invData === null || invData === void 0 ? void 0 : invData.Message) || (invData === null || invData === void 0 ? void 0 : invData.Error) || 'שגיאה בהפקת הקבלה');
                    if (lastInvError.includes('איתור הכנסה') && retries > 1) {
                        retries--;
                        await new Promise((r) => setTimeout(r, 1500));
                        continue;
                    }
                    break;
                }
                if (invoiceCreated)
                    break;
            }
            if (!invoiceCreated) {
                console.warn('[whatsappSaritBot] Nedarim CreateInvoice warning:', { achnasotId, lastInvError });
            }
            // 3. Retrieve direct receipt URL via Tamal3.aspx (ShowInvoice)
            let docUrl = '';
            if (invoiceCreated) {
                for (let attempt = 0; attempt < 3; attempt++) {
                    if (attempt > 0)
                        await new Promise((r) => setTimeout(r, 1200));
                    const showBody = new URLSearchParams();
                    showBody.append('Action', 'ShowInvoice');
                    showBody.append('MosadId', mosadid);
                    showBody.append('ApiPassword', apipassword);
                    showBody.append('AchnasotId', achnasotId);
                    try {
                        const showRes = await fetch('https://matara.pro/nedarimplus/Reports/Tamal3.aspx', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
                            body: showBody.toString(),
                        });
                        const showTxt = await showRes.text();
                        const showData = JSON.parse(showTxt);
                        const candidateUrl = String((showData === null || showData === void 0 ? void 0 : showData.Message) || '').trim();
                        if (((showData === null || showData === void 0 ? void 0 : showData.Result) === 'OK' || (showData === null || showData === void 0 ? void 0 : showData.Status) === 'OK') && candidateUrl.startsWith('http')) {
                            docUrl = candidateUrl;
                            break;
                        }
                    }
                    catch (showErr) {
                        console.warn('[whatsappSaritBot] Nedarim ShowInvoice attempt failed:', showErr);
                    }
                }
            }
            return Object.assign(Object.assign({ issued: true, provider: 'nedarim', refId: achnasotId, docNumber: achnasotId }, (docUrl ? { docUrl } : {})), (!invoiceCreated && lastInvError ? { note: lastInvError } : {}));
        }
        catch (err) {
            return { issued: false, provider: 'nedarim', note: (err === null || err === void 0 ? void 0 : err.message) || 'שגיאת תקשורת מול מערכת הסליקה.' };
        }
    }
    function normalizeIsraeliBankCode(rawBank) {
        const s = String(rawBank || '').trim();
        if (!s)
            return '';
        const digitsMatch = s.match(/\b(\d{1,3})\b/);
        if (digitsMatch)
            return digitsMatch[1];
        if (s.includes('מרכנתיל'))
            return '17';
        if (s.includes('פועלים'))
            return '12';
        if (s.includes('לאומי'))
            return '10';
        if (s.includes('דיסקונט'))
            return '11';
        if (s.includes('מזרחי'))
            return '20';
        if (s.includes('בינלאומי'))
            return '31';
        if (s.includes('אוצר החייל'))
            return '14';
        if (s.includes('יהב'))
            return '4';
        if (s.includes('ירושלים'))
            return '54';
        if (s.includes('פאג') || s.includes('אגודת ישראל'))
            return '52';
        if (s.includes('דואר'))
            return '9';
        return s;
    }
    // Kesher (for Cash / Check / BankTransfer)
    if (methodKey === 'Credit' || methodKey === 'Bit') {
        return { issued: false, provider: 'kesher', note: 'חיוב אשראי או ביט דורש יצירת קישור תשלום.' };
    }
    const userName = String(keys.kesherUserName || '').trim();
    const apiKey = String(keys.kesherApiKey || '').trim();
    const bearerToken = String(keys.kesherBearerToken || '').trim();
    if (!userName || !apiKey) {
        return { issued: false, provider: 'kesher', note: 'מסוף הסליקה אינו מוגדר בהגדרות המשרד.' };
    }
    const cleanName = (params.clientName || 'לקוח').trim();
    const firstName = cleanName.split(' ')[0] || 'לקוח';
    const lastName = cleanName.includes(' ') ? cleanName.split(' ').slice(1).join(' ') : 'ללא';
    try {
        const headers = { 'Content-Type': 'application/json' };
        if (bearerToken) {
            headers.Authorization = `Bearer ${bearerToken}`;
        }
        const resp = await fetch('https://kesherhk.info/ConnectToKesher/ConnectToKesher', {
            method: 'POST',
            headers,
            body: JSON.stringify({
                Json: {
                    userName,
                    password: apiKey,
                    func: 'SendCashTransaction',
                    format: 'json',
                    cashTran: {
                        Bank: normalizeIsraeliBankCode(params.bankName),
                        Phone: '',
                        Total: Math.round(params.amountILS * 100),
                        Branch: params.branchNumber || '',
                        Account: params.accountNumber || '',
                        Currency: 1,
                        LastName: lastName,
                        FirstName: firstName,
                        CheckNumber: params.checkNumber || null,
                        ProjectNumber: String(keys.kesherProjectNumber || keys.kesherPaymentPageId || '000'),
                        TransactionType: 'debit',
                        ChargeOptionType: methodKey,
                        Tz: '',
                    },
                },
                format: 'json',
            }),
        });
        const data = (await resp.json());
        const ok = Boolean((data === null || data === void 0 ? void 0 : data.Status) === true ||
            (data === null || data === void 0 ? void 0 : data.Code) === 0 ||
            (data === null || data === void 0 ? void 0 : data.Success) === true ||
            (data === null || data === void 0 ? void 0 : data.success) === true ||
            (data === null || data === void 0 ? void 0 : data.Status) === '000' ||
            (data === null || data === void 0 ? void 0 : data.TransactionId));
        const refId = String((data === null || data === void 0 ? void 0 : data.ReceiptNumber) ||
            (data === null || data === void 0 ? void 0 : data.DocNumber) ||
            (data === null || data === void 0 ? void 0 : data.TransactionId) ||
            (data === null || data === void 0 ? void 0 : data.NumTransaction) ||
            (typeof (data === null || data === void 0 ? void 0 : data.Data) === 'string' && !data.Data.startsWith('http') ? data.Data : '') ||
            '').trim();
        if (!ok) {
            return {
                issued: false,
                provider: 'kesher',
                note: String((data === null || data === void 0 ? void 0 : data.Description) || (data === null || data === void 0 ? void 0 : data.Message) || 'הפקת הקבלה לא אושרה במערכת הסליקה.'),
            };
        }
        let docUrl = extractKesherDocUrl(data);
        let docNumber = String((data === null || data === void 0 ? void 0 : data.DocNumber) || (data === null || data === void 0 ? void 0 : data.ReceiptNumber) || refId || '').trim();
        if (!docUrl) {
            const fetched = await fetchKesherReceiptDetailsAfterTx({
                userName,
                apiKey,
                bearerToken,
                ezCountToken: String(keys.kesherEzCountToken || '').trim() || undefined,
                refId,
                firstName,
                lastName,
                amountILS: params.amountILS,
            });
            if (fetched.docUrl)
                docUrl = fetched.docUrl;
            if (fetched.docNumber)
                docNumber = fetched.docNumber;
        }
        return Object.assign({ issued: true, provider: 'kesher', refId: refId || docNumber, docNumber: docNumber || refId }, (docUrl ? { docUrl } : {}));
    }
    catch (err) {
        return { issued: false, provider: 'kesher', note: (err === null || err === void 0 ? void 0 : err.message) || 'שגיאת תקשורת מול מערכת הסליקה.' };
    }
}
function stripUndefinedDeep(value) {
    if (Array.isArray(value)) {
        return value.map((item) => stripUndefinedDeep(item));
    }
    if (value !== null && typeof value === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(value)) {
            if (v !== undefined) {
                out[k] = stripUndefinedDeep(v);
            }
        }
        return out;
    }
    return value;
}
async function handleWhatsAppSaritBot(input) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j;
    const cleanText = normalizeInput(input.messageText);
    const hasImage = Boolean((_a = input.fileMessageData) === null || _a === void 0 ? void 0 : _a.downloadUrl);
    if (!cleanText && !hasImage)
        return false;
    const isTrigger = isSaritTriggerMessage(cleanText);
    const senderScope = await (0, whatsappFlyerLanding_1.resolveSenderTenantScope)(input.db, input.normPhone, input.apiKeys);
    if (isTrigger && !senderScope.authorized) {
        await (0, whatsappFlyerLanding_1.sendGreenApiText)(input.greenApiInstanceId, input.greenApiToken, input.targetChatId, 'שירות שרית בוואטסאפ זמין למנהלי ובעלי המשרד המורשים.');
        return true;
    }
    if (!senderScope.authorized) {
        return false;
    }
    const sessionRef = input.db
        .collection('whatsapp_sarit_sessions')
        .doc(input.normPhone || 'unknown');
    const sessionSnap = await sessionRef.get();
    const existingSession = sessionSnap.exists ? sessionSnap.data() : null;
    const isSessionAlive = Boolean(existingSession && Date.now() - Number(existingSession.updatedAtMs || 0) < SESSION_TTL_MS);
    if (!isTrigger && !isSessionAlive) {
        return false;
    }
    const isMasterPhone = senderScope.isMaster || input.normPhone.replace(/\D/g, '').endsWith('526968008');
    let resolvedTenant = input.preselectedTenantId ||
        (isMasterPhone ? '_master' : '') ||
        (isSessionAlive && (existingSession === null || existingSession === void 0 ? void 0 : existingSession.tenantId)) ||
        ((_c = (_b = senderScope.tenants) === null || _b === void 0 ? void 0 : _b[0]) === null || _c === void 0 ? void 0 : _c.id) ||
        input.resolvedTenantId ||
        '_master';
    let activeProvider = await resolveTenantPaymentProvider(input.db, resolvedTenant, input.apiKeys);
    // Resolve user's preferred nickname from worker_user_profiles for warm personal replies
    let personalName = (input.senderName || '').trim();
    try {
        const profSnap = await input.db
            .collection('tenants')
            .doc(resolvedTenant)
            .collection('worker_user_profiles')
            .limit(3)
            .get();
        for (const pDoc of profSnap.docs) {
            const pName = String((pDoc.data() || {}).preferredName || '').trim();
            if (pName) {
                personalName = pName;
                break;
            }
        }
    }
    catch (_k) { }
    const reply = async (text) => {
        await (0, whatsappFlyerLanding_1.sendGreenApiText)(input.greenApiInstanceId, input.greenApiToken, input.targetChatId, text);
    };
    const saveSession = async (next) => {
        const targetStage = next.stage || (existingSession === null || existingSession === void 0 ? void 0 : existingSession.stage) || 'main_menu';
        const isResetToMenu = targetStage === 'main_menu' || targetStage === 'actions_menu' || targetStage === 'data_menu';
        await sessionRef.set(stripUndefinedDeep({
            stage: targetStage,
            tenantId: next.tenantId || resolvedTenant,
            activeProvider: next.activeProvider || activeProvider,
            availableTenants: next.availableTenants,
            actionId: isResetToMenu ? undefined : next.actionId,
            stepIndex: isResetToMenu ? 0 : next.stepIndex,
            answers: isResetToMenu ? {} : next.answers,
            contactsSnapshot: isResetToMenu ? undefined : next.contactsSnapshot,
            docsSnapshot: isResetToMenu ? undefined : next.docsSnapshot,
            dataCategory: next.dataCategory,
            dataRows: next.dataRows,
            updatedAtMs: Date.now(),
        }));
    };
    if (isCancelCommand(cleanText) && !isTrigger) {
        if (isSessionAlive && existingSession && existingSession.stage !== 'main_menu') {
            await saveSession({ stage: 'main_menu', tenantId: resolvedTenant, activeProvider });
            await reply(`עצרתי את הפעולה ${personalName ? `${personalName} ` : ''}👍\n\n${buildMainMenuText(personalName, activeProvider)}`);
            return true;
        }
        await sessionRef.delete().catch(() => { });
        await reply(`סגור ${personalName ? `${personalName} ` : ''}👍 מוזמן לכתוב *"שרית מה המצב"* בכל רגע שתרצה לחזור.`);
        return true;
    }
    if (isTrigger || isBackToMenuCommand(cleanText)) {
        await saveSession({ stage: 'main_menu', tenantId: resolvedTenant, activeProvider });
        await reply(buildMainMenuText(personalName, activeProvider));
        return true;
    }
    const session = existingSession;
    // 0. If an older session was on select_tenant, jump straight to main_menu
    if (session.stage === 'select_tenant') {
        await saveSession({ stage: 'main_menu', tenantId: resolvedTenant, activeProvider });
        await reply(buildMainMenuText(personalName, activeProvider));
        return true;
    }
    // 1. MAIN MENU (Flat, kid-friendly + One-Shot & Check Photo support)
    if (session.stage === 'main_menu') {
        const startPaymentRequest = async (prefill) => {
            await saveSession({
                stage: 'action_step',
                actionId: 'payment_request',
                stepIndex: 0,
                answers: prefill || {},
            });
            await reply('💳 *יצירת קישור תשלום וסליקה*\nמה שם השירות והסכום? (למשל: *ייעוץ עסקי 450* או *תרומה 180*)');
        };
        const startReceiptIssue = async (prefill) => {
            await saveSession({
                stage: 'action_step',
                actionId: 'receipt_issue',
                stepIndex: 0,
                answers: prefill || {},
            });
            await reply('🧾 *הוצאת קבלה*\nמה שם הלקוח? (או כתוב ישר: *שם + סכום + מזומן/העברה/צ׳ק*, או שלח *תמונת צ׳ק / אישור העברה*)');
        };
        // Direct Check OR Bank Transfer Photo at Main Menu!
        if (hasImage && ((_d = input.fileMessageData) === null || _d === void 0 ? void 0 : _d.downloadUrl)) {
            const answers = {
                docTypeHe: 'קבלה',
                paymentMethodHe: 'צ׳ק',
                checkDepositReminder: 'yes',
            };
            let isBankTransfer = false;
            try {
                const extracted = await extractPaymentPhotoWithGemini(input.geminiKey, input.fileMessageData.downloadUrl, input.fileMessageData.mimeType || 'image/jpeg');
                isBankTransfer = extracted.docKind === 'bank_transfer';
                answers.paymentMethodHe = isBankTransfer ? 'העברה בנקאית' : 'צ׳ק';
                if (isBankTransfer)
                    answers.checkDepositReminder = 'no';
                if (extracted.checkNumber)
                    answers.checkNumber = String(extracted.checkNumber);
                if (extracted.transferRef)
                    answers.transferRef = String(extracted.transferRef);
                if (extracted.bankName)
                    answers.bankName = String(extracted.bankName);
                if (extracted.branchNumber)
                    answers.branchNumber = String(extracted.branchNumber);
                if (extracted.accountNumber)
                    answers.accountNumber = String(extracted.accountNumber);
                if (extracted.accountOwner)
                    answers.accountOwner = String(extracted.accountOwner);
                if (extracted.dueDate)
                    answers.checkDueDate = String(extracted.dueDate);
                if (extracted.amount && Number(extracted.amount) > 0)
                    answers.amount = String(extracted.amount);
            }
            catch (err) {
                console.warn('[whatsappSaritBot] Direct payment photo OCR failed:', err);
            }
            const candidateName = cleanText || answers.accountOwner || '';
            const photoLabel = isBankTransfer
                ? `אישור העברה${answers.transferRef ? ` #${answers.transferRef}` : ''}`
                : `צ׳ק${answers.checkNumber ? ` #${answers.checkNumber}` : ''}`;
            if (candidateName) {
                answers.pendingPhotoOwner = candidateName;
                answers.nextAfterContact = isBankTransfer ? 'receipt_after_photo' : 'receipt_confirm_check';
                await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 54, answers });
                await reply([
                    `📸 *זיהיתי ${photoLabel}*${answers.amount ? ` על *₪${answers.amount}*` : ''}`,
                    `השם שמופיע: *${candidateName}*`,
                    '',
                    `להוציא את הקבלה על שם *${candidateName}*?`,
                    `1️⃣ כן — על שם ${candidateName}`,
                    `2️⃣ על שם לקוח אחר (הקלד שם)`,
                ].join('\n'));
                return true;
            }
            await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 0, answers });
            await reply(`📸 זיהיתי ${photoLabel}${answers.amount ? ` על *₪${answers.amount}*` : ''}! על שם איזה לקוח להפיק את הקבלה?`);
            return true;
        }
        if (cleanText === '1') {
            await startPaymentRequest();
            return true;
        }
        if (cleanText === '2') {
            await startReceiptIssue();
            return true;
        }
        if (cleanText === '3' || cleanText.includes('נתונ') || cleanText.includes('דוח')) {
            await saveSession({ stage: 'data_menu' });
            await reply(buildDataMenuText());
            return true;
        }
        if (cleanText === '4' || cleanText.includes('פעול')) {
            await saveSession({ stage: 'actions_menu' });
            await reply(buildActionsMenuText(activeProvider));
            return true;
        }
        if (cleanText === '5' || cleanText.includes('שאל')) {
            await saveSession({ stage: 'free_chat' });
            await reply('אני כאן! כתוב לי כל שאלה או בקשה פיננסית (לחזרה כתוב *תפריט*, לסגירה *0*).');
            return true;
        }
        // One-Shot natural language intent from main_menu
        if (/(קבלה|חשבונית)/.test(cleanText)) {
            const parsed = parseAmountAndDetails(cleanText);
            const answers = Object.assign(Object.assign(Object.assign({ docTypeHe: parsed.docTypeHe || 'קבלה' }, (parsed.amount ? { amount: String(parsed.amount) } : {})), (parsed.paymentMethodHe ? { paymentMethodHe: parsed.paymentMethodHe } : {})), (parsed.descriptionHe ? { descriptionHe: parsed.descriptionHe } : {}));
            if (parsed.remainderName) {
                const matches = await searchContactsByName(input.db, resolvedTenant, parsed.remainderName);
                if (matches.length > 1) {
                    answers.pendingQueryName = parsed.remainderName;
                    answers.nextAfterContact = 'receipt_after_name';
                    const lines = matches.map((m, i) => `${i + 1}️⃣ ${m.name}${m.phone ? ` (${m.phone})` : ''}`);
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 50, answers, contactsSnapshot: matches });
                    await reply([`מצאתי כמה לקוחות תואמים ל-*"${parsed.remainderName}"*, בחר מספר:`, ...lines, `0️⃣ לקוח חדש בשם "${parsed.remainderName}"`].join('\n'));
                    return true;
                }
                if (matches.length === 1) {
                    answers.clientId = matches[0].id;
                    answers.clientName = matches[0].name;
                }
                else {
                    answers.pendingQueryName = parsed.remainderName;
                    answers.nextAfterContact = 'receipt_after_name';
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 52, answers });
                    await reply([
                        `לא מצאתי את *${parsed.remainderName}* ברשימת הלקוחות.`,
                        `1️⃣ לקוח חדש — להמשיך עם "${parsed.remainderName}" _(אפשר גם לכתוב טלפון / ת״ז / מייל בשורה אחת)_`,
                        `2️⃣ לקוח קיים בשם אחר — הקלד שם לחיפוש`,
                    ].join('\n'));
                    return true;
                }
                if (answers.amount && answers.paymentMethodHe) {
                    if (answers.paymentMethodHe === 'צ׳ק') {
                        await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 21, answers });
                        await reply(`לקוח: *${answers.clientName}* · *₪${answers.amount}* (צ׳ק)\n📸 שלח *תמונת צ׳ק* (או כתוב *דלג* להפקה מיידית):`);
                        return true;
                    }
                    if (answers.paymentMethodHe === 'העברה בנקאית') {
                        await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 21, answers });
                        await reply(`לקוח: *${answers.clientName}* · *₪${answers.amount}* (העברה בנקאית)\n📸 שלח *צילום אישור העברה* (או כתוב *דלג* להפקה מיידית):`);
                        return true;
                    }
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 99, answers });
                    await reply(`🧾 מוכנה להפיק *${answers.docTypeHe}* ל-*${answers.clientName}* על *₪${answers.amount}* (${answers.paymentMethodHe}).\nשלח *1* לאישור והפקה (או *0* לביטול):`);
                    return true;
                }
                if (answers.amount && !answers.paymentMethodHe) {
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 2, answers });
                    await reply(`לקוח: *${answers.clientName}* · *₪${answers.amount}*\nאיך שילם?\n1️⃣ מזומן\n2️⃣ העברה בנקאית\n3️⃣ צ׳ק`);
                    return true;
                }
                await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 1, answers });
                await reply(`לקוח: *${answers.clientName}*\nכמה שילם ואיך? (למשל: *500 מזומן*, או שלח *תמונת צ׳ק / אישור העברה*)`);
                return true;
            }
            await startReceiptIssue(answers);
            return true;
        }
        if (/(גבי|תגב|לגבות|קישור תשלום|דרישת תשלום)/.test(cleanText)) {
            const parsed = parseAmountAndDetails(cleanText);
            const cleanService = (parsed.descriptionHe || parsed.remainderName || '')
                .replace(/^(?:עבור|על|בגין)\s+/, '')
                .trim();
            const answers = Object.assign(Object.assign({}, (parsed.amount ? { amount: String(parsed.amount) } : {})), (cleanService ? { serviceTitleHe: cleanService } : {}));
            if (answers.amount && answers.serviceTitleHe) {
                await saveSession({ stage: 'action_step', actionId: 'payment_request', stepIndex: 10, answers });
                await reply([
                    `💳 *עמוד סליקה מוכן להפקה:*`,
                    `שירות: *${answers.serviceTitleHe}*`,
                    `סכום: *₪${answers.amount}*`,
                    '',
                    'האם לייעד אותו לקהילה או לאיש קשר מסוים?',
                    '1️⃣ *לא — הקלד 1 לאישור והפקת עמוד סליקה כללי*',
                    '2️⃣ לייעד ל*איש קשר* מסוים',
                    '3️⃣ לייעד ל*קהילה / קבוצה*',
                ].join('\n'));
                return true;
            }
            if (answers.serviceTitleHe && !answers.amount) {
                await saveSession({ stage: 'action_step', actionId: 'payment_request', stepIndex: 1, answers });
                await reply(`שירות: *${answers.serviceTitleHe}*\nמה הסכום לתשלום בש״ח? (למשל: *450*)`);
                return true;
            }
            if (answers.amount && !answers.serviceTitleHe) {
                await saveSession({ stage: 'action_step', actionId: 'payment_request', stepIndex: 2, answers });
                await reply(`סכום: *₪${answers.amount}*\nמה שם השירות או המוצר?`);
                return true;
            }
            await startPaymentRequest(answers);
            return true;
        }
        // Natural language fallback from main menu
        const ans = await askSaritGemini(input.geminiKey, cleanText, '');
        await reply(`${ans}\n\n_(שלח *1* לגבייה, *2* לקבלה, *3* לנתונים, *0* לסגירה)_`);
        return true;
    }
    // 2. FREE CHAT
    if (session.stage === 'free_chat') {
        const completed = await loadDataCategory(input.db, resolvedTenant, 'completed', activeProvider);
        const summaryCtx = completed.rows.map((r) => `${r.titleHe}: ${r.detailHe}`).join('\n');
        const ans = await askSaritGemini(input.geminiKey, cleanText, summaryCtx);
        await saveSession({ stage: 'free_chat' });
        await reply(`${ans}\n\n_(כתוב *תפריט* לחזרה או *0* לסגירה)_`);
        return true;
    }
    // 3. DATA MENU & DETAIL VIEW (Never jumps to creating an action!)
    if (session.stage === 'data_menu' || session.stage === 'data_list' || session.stage === 'data_detail') {
        if (cleanText === '9' || cleanText === 'חזרה') {
            if (session.stage === 'data_detail' && session.dataCategory) {
                const res = await loadDataCategory(input.db, resolvedTenant, session.dataCategory, activeProvider);
                await saveSession({ stage: 'data_list', dataCategory: session.dataCategory, dataRows: res.rows });
                const listLines = res.rows.map((r, i) => `${i + 1}. ${r.titleHe}${r.badgeHe ? ` [${r.badgeHe}]` : ''}`);
                await reply([res.headerText, '', ...listLines, '', 'שלח מספר לצפייה בפרטים, *9* לתפריט הנתונים, או *0* לסגירה.'].join('\n'));
                return true;
            }
            await saveSession({ stage: session.stage === 'data_list' ? 'data_menu' : 'main_menu' });
            await reply(session.stage === 'data_list' ? buildDataMenuText() : buildMainMenuText(input.senderName, activeProvider));
            return true;
        }
        if (session.stage === 'data_list' && ((_e = session.dataRows) === null || _e === void 0 ? void 0 : _e.length)) {
            const idx = Number(cleanText) - 1;
            if (Number.isInteger(idx) && idx >= 0 && idx < session.dataRows.length) {
                const row = session.dataRows[idx];
                await saveSession({
                    stage: 'data_detail',
                    dataCategory: session.dataCategory,
                    dataRows: session.dataRows,
                });
                await reply([
                    `📄 *פרטי הרשומה שנשמרה:*`,
                    `*${row.titleHe}*`,
                    row.badgeHe ? `סטטוס: ${row.badgeHe}` : '',
                    '',
                    row.detailHe,
                    row.url ? `\n🔗 קישור: ${row.url}` : '',
                    '',
                    'שלח *9* חזרה לרשימה, *תפריט* לראשי, או *0* לסגירה.',
                ]
                    .filter(Boolean)
                    .join('\n'));
                return true;
            }
        }
        const catMap = {
            '1': 'completed',
            '2': 'payments_receipts',
            '3': 'expenses',
            '4': 'checks',
            '5': 'crm',
        };
        const chosenCat = catMap[cleanText];
        if (chosenCat) {
            const res = await loadDataCategory(input.db, resolvedTenant, chosenCat, activeProvider);
            await saveSession({ stage: 'data_list', dataCategory: chosenCat, dataRows: res.rows });
            if (res.rows.length === 0) {
                await reply(`${res.headerText}\n\nאין עדיין רשומות בקטגוריה זו.\n_(שלח *9* לחזרה או *0* לסגירה)_`);
                return true;
            }
            const listLines = res.rows.map((r, i) => `${i + 1}. ${r.titleHe}${r.badgeHe ? ` [${r.badgeHe}]` : ''}`);
            await reply([
                res.headerText,
                '',
                ...listLines,
                '',
                'שלח מספר לצפייה בפרטים המלאים (או שאל שאלה חופשית), *9* לחזרה, *0* לסגירה.',
            ].join('\n'));
            return true;
        }
        // Actionable send/copy of a receipt/document directly from data_list / data_detail
        const wantsSendDoc = /(שלח|תשלח|תשלחי|העתק|מסמך|קבלה|pdf|קישור|כן)/i.test(cleanText);
        const activeRows = session.dataRows || [];
        if (wantsSendDoc && activeRows.length > 0) {
            const tokens = cleanText
                .replace(/[?!.,״"']/g, ' ')
                .split(/\s+/)
                .filter((w) => w.length >= 2 && !['כן', 'שלח', 'תשלח', 'תשלחי', 'לי', 'את', 'הקבלה', 'המסמך', 'העתק', 'בבקשה'].includes(w));
            const matched = activeRows.find((r) => tokens.some((t) => `${r.titleHe} ${r.detailHe}`.includes(t))) ||
                activeRows[0];
            await saveSession({
                stage: 'data_detail',
                dataCategory: session.dataCategory,
                dataRows: activeRows,
            });
            await reply([
                `📄 *הנה פרטי המסמך מהמערכת:*`,
                `*${matched.titleHe}*`,
                matched.badgeHe ? `סטטוס: ${matched.badgeHe}` : '',
                '',
                matched.detailHe,
                matched.url ? `\n🔗 *קישור ישיר למסמך:* ${matched.url}` : '',
                '',
                '_(שלח *9* חזרה לרשימה, *תפריט* לראשי, או *0* לסגירה)_',
            ]
                .filter(Boolean)
                .join('\n'));
            return true;
        }
        // Free-text Q&A inside Data Display mode!
        const snapshot = await loadDataCategory(input.db, resolvedTenant, session.dataCategory || 'completed', activeProvider);
        const ctxText = [snapshot.headerText, ...snapshot.rows.map((r) => `${r.titleHe}: ${r.detailHe}`)].join('\n');
        const aiReply = await askSaritGemini(input.geminiKey, cleanText, ctxText);
        await saveSession({
            stage: session.stage,
            dataCategory: session.dataCategory,
            dataRows: session.dataRows,
        });
        await reply(`${aiReply}\n\n_(שלח *9* לחזרה, *תפריט* לראשי, או *0* לסגירה)_`);
        return true;
    }
    // 4. ACTIONS MENU
    if (session.stage === 'actions_menu') {
        if (cleanText === '9' || cleanText === 'חזרה') {
            await saveSession({ stage: 'main_menu' });
            await reply(buildMainMenuText(input.senderName, activeProvider));
            return true;
        }
        if (cleanText === '1') {
            await saveSession({
                stage: 'action_step',
                actionId: 'payment_request',
                stepIndex: 0,
                answers: {},
            });
            await reply('💳 *יצירת קישור תשלום וסליקה*\nמה שם השירות והסכום? (למשל: *ייעוץ עסקי 450* או *תרומה 180*)');
            return true;
        }
        if (cleanText === '2') {
            await saveSession({
                stage: 'action_step',
                actionId: 'receipt_issue',
                stepIndex: 0,
                answers: {},
            });
            await reply('🧾 *הוצאת קבלה*\nמה שם הלקוח? (או כתוב ישר: *שם + סכום + אמצעי תשלום*, או שלח *תמונת צ׳ק*)');
            return true;
        }
        if (cleanText === '3') {
            await saveSession({
                stage: 'action_step',
                actionId: 'expenses_tracker',
                stepIndex: 0,
                answers: {},
            });
            await reply('💸 *תיעוד הוצאה / חשבונית*\n📸 שלח *צילום חשבונית* לחילוץ אוטומטי, או הקלד את כל הפרטים בשורה אחת (למשל: *בזק 240 אינטרנט*), או כתוב רק את שם הספק לשאלה-אחר-שאלה:');
            return true;
        }
        if (cleanText === '4') {
            const crmRes = await loadDataCategory(input.db, resolvedTenant, 'crm', activeProvider);
            const lines = crmRes.rows.map((r, i) => `${i + 1}. ${r.titleHe} — ${r.detailHe.replace(/\n/g, ' | ')}`);
            await saveSession({ stage: 'actions_menu' });
            await reply([crmRes.headerText, '', ...lines, '', '_(שלח מספר פעולה או *9* לתפריט הראשי)_'].join('\n'));
            return true;
        }
        if (cleanText === '5') {
            await saveSession({
                stage: 'action_step',
                actionId: 'card_or_error',
                stepIndex: 0,
                answers: {},
            });
            await reply('🔍 *בדיקת כרטיס אשראי / קוד שגיאה*\nשלח מספר כרטיס אשראי (לבדיקת Luhn) או קוד שגיאה בן 3 ספרות (למשל 004):');
            return true;
        }
        if (cleanText === '6') {
            const recentData = await loadDataCategory(input.db, resolvedTenant, 'payments_receipts', activeProvider);
            const docsSnapshot = recentData.rows.map((r) => (Object.assign({ id: r.id, title: r.titleHe, body: `${r.titleHe}\n${r.detailHe}` }, (r.url ? { url: r.url } : {}))));
            await saveSession({
                stage: 'action_step',
                actionId: 'crm_send_receipt_doc',
                stepIndex: 0,
                answers: {},
                docsSnapshot,
            });
            await reply('📨 *שליחת קבלה / מסמך ללקוח מה-CRM*\nמה שם הלקוח?');
            return true;
        }
        // Free-text fallback in actions_menu -> answer via Gemini instead of rejecting
        const completed = await loadDataCategory(input.db, resolvedTenant, 'completed', activeProvider);
        const summaryCtx = completed.rows.map((r) => `${r.titleHe}: ${r.detailHe}`).join('\n');
        const ans = await askSaritGemini(input.geminiKey, cleanText, summaryCtx);
        await saveSession({ stage: 'actions_menu' });
        await reply(`${ans}\n\n_(שלח מספר *1–5* לפעולה, *9* לתפריט ראשי או *0* לסגירה)_`);
        return true;
    }
    // 5. ACTION STEPS WIZARD
    if (session.stage === 'action_step' && session.actionId) {
        const answers = Object.assign({}, (session.answers || {}));
        const step = Number(session.stepIndex || 0);
        const contacts = session.contactsSnapshot || [];
        // 5A. PAYMENT REQUEST (Default Checkout Page: Service + Amount -> Optional Target Audience -> 1-Click Confirm)
        if (session.actionId === 'payment_request') {
            const askAudienceAndConfirm = async (a) => {
                await saveSession({ stage: 'action_step', actionId: 'payment_request', stepIndex: 10, answers: a });
                await reply([
                    `💳 *עמוד סליקה מוכן להפקה:*`,
                    `שירות: *${a.serviceTitleHe || 'תשלום עבור שירות'}*`,
                    `סכום: *₪${a.amount}*`,
                    '',
                    'האם לייעד אותו לקהילה או לאיש קשר מסוים?',
                    '1️⃣ *לא — הקלד 1 לאישור והפקת עמוד סליקה כללי*',
                    '2️⃣ לייעד ל*איש קשר* מסוים',
                    '3️⃣ לייעד ל*קהילה / קבוצה*',
                ].join('\n'));
                return true;
            };
            const finishPaymentRequest = async (finalAnswers) => {
                const service = finalAnswers.serviceTitleHe || 'תשלום עבור שירות';
                const amountNum = Number(finalAnswers.amount);
                const exec = await (0, workerActionExecutor_1.handleExecuteWorkerAction)(input.db, {
                    tenantId: resolvedTenant,
                    workerId: 'sarit_accounting',
                    actionType: 'payment_request',
                    payload: {
                        serviceTitleHe: service,
                        amountILS: amountNum,
                        clientNameHe: finalAnswers.clientName || undefined,
                        phone: finalAnswers.phone || undefined,
                        contactId: finalAnswers.clientId || undefined,
                        communityName: finalAnswers.communityName || undefined,
                    },
                });
                const targetLabel = finalAnswers.clientName
                    ? `עבור: ${finalAnswers.clientName}`
                    : finalAnswers.communityName
                        ? `קהילה/קבוצה: ${finalAnswers.communityName}`
                        : 'עמוד סליקה כללי';
                await recordSaritOfficeConversation({
                    db: input.db,
                    tenantId: resolvedTenant,
                    actionId: 'qa_sarit_payment_request',
                    actionTitle: 'יצירת קישור תשלום וגבייה',
                    outputSummary: `${targetLabel} · ₪${amountNum.toLocaleString('he-IL')} (${service})`,
                    answers: Object.assign(Object.assign({}, finalAnswers), { serviceTitleHe: service }),
                });
                const basePayUrl = String(exec.paymentUrl || '');
                const enrichedPayUrl = basePayUrl
                    ? `${basePayUrl}${basePayUrl.includes('?') ? '&' : '?'}amount=${encodeURIComponent(String(amountNum))}&service=${encodeURIComponent(service)}${finalAnswers.clientName ? `&clientName=${encodeURIComponent(finalAnswers.clientName)}` : ''}${finalAnswers.communityName ? `&communityName=${encodeURIComponent(finalAnswers.communityName)}` : ''}`
                    : '';
                const waShare = enrichedPayUrl
                    ? `https://wa.me/?text=${encodeURIComponent(`מצורף קישור מאובטח לתשלום בסך ₪${amountNum.toLocaleString('he-IL')} עבור "${service}":\n${enrichedPayUrl}`)}`
                    : exec.whatsappShareUrl;
                await saveSession({ stage: 'main_menu' });
                await reply([
                    `✅ ${personalName ? `${personalName}, ` : ''}*עמוד הסליקה נוצר ומוכן לשליחה!*`,
                    targetLabel,
                    `שירות: ${service}`,
                    `סכום: ₪${amountNum.toLocaleString('he-IL')}`,
                    enrichedPayUrl ? `\n🔗 *קישור לעמוד הסליקה:* ${enrichedPayUrl}` : '',
                    waShare ? `📲 *קישור שיתוף בוואטסאפ:* ${waShare}` : '',
                    '',
                    '_(חזרנו לתפריט הראשי — שלח *תפריט* או *0* לסגירה)_',
                ]
                    .filter(Boolean)
                    .join('\n'));
            };
            // Step 50: Disambiguate overlapping contact names
            if (step === 50) {
                const pickedIdx = Number(cleanText) - 1;
                if (cleanText === '9' || cleanText.includes('חדש')) {
                    answers.clientName = answers.pendingQueryName || 'לקוח';
                    delete answers.clientId;
                }
                else if (Number.isInteger(pickedIdx) && pickedIdx >= 0 && pickedIdx < contacts.length) {
                    answers.clientId = contacts[pickedIdx].id;
                    answers.clientName = contacts[pickedIdx].name;
                    answers.phone = contacts[pickedIdx].phone;
                }
                else {
                    await reply('אנא בחר מספר מהרשימה, *9* לשם חדש, או *0* לביטול:');
                    return true;
                }
                await finishPaymentRequest(answers);
                return true;
            }
            // Step 10: Optional Target Audience (1 = General Checkout, 2 = Specific Contact, 3 = Community/Group)
            if (step === 10) {
                if (cleanText === '1' || cleanText.includes('אישור') || cleanText === 'לא' || cleanText.includes('כללי')) {
                    await finishPaymentRequest(answers);
                    return true;
                }
                if (cleanText === '2' || cleanText.includes('איש קשר')) {
                    await saveSession({ stage: 'action_step', actionId: 'payment_request', stepIndex: 11, answers });
                    await reply('הקלד את שם איש הקשר לחיפוש ב-CRM:');
                    return true;
                }
                if (cleanText === '3' || cleanText.includes('קהילה') || cleanText.includes('קבוצה')) {
                    await saveSession({ stage: 'action_step', actionId: 'payment_request', stepIndex: 12, answers });
                    await reply('מה שם הקהילה או הקבוצה לייעד אליה את עמוד הסליקה?');
                    return true;
                }
                await reply('אנא שלח *1* להפקת עמוד סליקה כללי, *2* לייעוד לאיש קשר, או *3* לקהילה/קבוצה:');
                return true;
            }
            // Step 11: Lookup Contact for Payment Page
            if (step === 11) {
                const matches = await searchContactsByName(input.db, resolvedTenant, cleanText);
                if (matches.length > 1) {
                    answers.pendingQueryName = cleanText;
                    const lines = matches.map((m, i) => `${i + 1}️⃣ ${m.name}${m.phone ? ` (${m.phone})` : ''}`);
                    await saveSession({ stage: 'action_step', actionId: 'payment_request', stepIndex: 50, answers, contactsSnapshot: matches });
                    await reply([`מצאתי כמה לקוחות תואמים ל-*"${cleanText}"*, בחר מספר:`, ...lines, `9️⃣ לקוח חדש בשם "${cleanText}"`, `0️⃣ ביטול וחזרה לתפריט`].join('\n'));
                    return true;
                }
                if (matches.length === 1) {
                    answers.clientId = matches[0].id;
                    answers.clientName = matches[0].name;
                    answers.phone = matches[0].phone;
                }
                else {
                    answers.clientName = cleanText;
                }
                await finishPaymentRequest(answers);
                return true;
            }
            // Step 12: Community / Group name for Payment Page
            if (step === 12) {
                answers.communityName = cleanText;
                await finishPaymentRequest(answers);
                return true;
            }
            // Step 0: Service Title + Amount (one shot or step by step)
            if (step === 0) {
                const parsed = parseAmountAndDetails(cleanText);
                const extractedService = (parsed.descriptionHe || parsed.remainderName || '').trim();
                if (parsed.amount && parsed.amount > 0)
                    answers.amount = String(parsed.amount);
                if (extractedService)
                    answers.serviceTitleHe = extractedService;
                if (answers.amount && answers.serviceTitleHe) {
                    return askAudienceAndConfirm(answers);
                }
                if (answers.serviceTitleHe && !answers.amount) {
                    await saveSession({ stage: 'action_step', actionId: 'payment_request', stepIndex: 1, answers });
                    await reply(`שירות: *${answers.serviceTitleHe}*\nמה הסכום לתשלום בש״ח? (למשל: *450*)`);
                    return true;
                }
                if (answers.amount && !answers.serviceTitleHe) {
                    await saveSession({ stage: 'action_step', actionId: 'payment_request', stepIndex: 2, answers });
                    await reply(`סכום: *₪${answers.amount}*\nמה שם השירות או המוצר?`);
                    return true;
                }
                await saveSession({ stage: 'action_step', actionId: 'payment_request', stepIndex: 0, answers });
                await reply('אנא כתוב את שם השירות והסכום (למשל: *ייעוץ עסקי 450*):');
                return true;
            }
            if (step === 1) {
                const amt = Number(cleanText.replace(/[^\d.]/g, ''));
                if (!Number.isFinite(amt) || amt <= 0) {
                    await reply('אנא הזן סכום תקין במספרים (למשל: *450*):');
                    return true;
                }
                answers.amount = String(amt);
                if (answers.serviceTitleHe) {
                    return askAudienceAndConfirm(answers);
                }
                await saveSession({ stage: 'action_step', actionId: 'payment_request', stepIndex: 2, answers });
                await reply('מה שם השירות או המוצר?');
                return true;
            }
            if (step === 2) {
                answers.serviceTitleHe = cleanText;
                return askAudienceAndConfirm(answers);
            }
        }
        // 5B. RECEIPT ISSUE (Smart Contact Search + One-Shot + Direct Check Photo + 1-min Auto Sync)
        if (session.actionId === 'receipt_issue') {
            const finalizeAndIssueReceipt = async (finalAnswers) => {
                const amountILS = Number(finalAnswers.amount || 0);
                const docTypeHe = finalAnswers.docTypeHe || 'קבלה';
                const paymentMethodHe = finalAnswers.paymentMethodHe || 'מזומן';
                const descriptionHe = finalAnswers.descriptionHe || 'שירותים מקצועיים';
                // 1. Send request to active payment provider FIRST and wait for confirmation (no dummy KOS receipt!)
                const liveGateway = await issueLiveManualReceiptForTenant({
                    db: input.db,
                    tenantId: resolvedTenant,
                    activeProvider,
                    clientName: finalAnswers.clientName,
                    amountILS,
                    paymentMethodHe,
                    descriptionHe,
                    docTypeHe,
                    checkNumber: finalAnswers.checkNumber,
                    bankName: finalAnswers.bankName,
                    branchNumber: finalAnswers.branchNumber,
                    accountNumber: finalAnswers.accountNumber,
                });
                if (!liveGateway.issued) {
                    await saveSession({ stage: 'main_menu' });
                    await reply([
                        `❌ *הפקת הקבלה לא אושרה*`,
                        liveGateway.note ? `סיבה: ${liveGateway.note}` : '',
                        'לא נוצרה קבלה במערכת.',
                        '',
                        '_(חזרנו לתפריט הראשי — שלח *תפריט* או *0* לסגירה)_',
                    ]
                        .filter(Boolean)
                        .join('\n'));
                    return true;
                }
                const ts = Date.now();
                const nowIso = new Date().toISOString();
                const realDocNumber = String(liveGateway.docNumber || liveGateway.refId || ts).trim();
                const realDocUrl = String(liveGateway.docUrl || '').trim();
                const docId = `doc_${ts}`;
                const txDocId = `tx_${realDocNumber}_${ts}`;
                // 2. Save confirmed real receipt to accounting_documents & provider transactions collection
                const tRef = input.db.collection('tenants').doc(resolvedTenant);
                const providerTxCollection = activeProvider === 'nedarim' ? 'nedarim_transactions' : 'kesher_transactions';
                await Promise.all([
                    tRef.collection('accounting_documents').doc(docId).set({
                        id: docId,
                        docNumber: realDocNumber,
                        docTypeHe,
                        clientNameHe: finalAnswers.clientName || 'לקוח',
                        contactId: finalAnswers.clientId || null,
                        amountILS,
                        descriptionHe,
                        paymentMethodHe,
                        provider: activeProvider,
                        providerTransactionId: liveGateway.refId || realDocNumber,
                        docUrl: realDocUrl,
                        receiptUrl: realDocUrl,
                        status: 'issued_live',
                        createdAtIso: nowIso,
                        createdByWorkerId: 'sarit_accounting',
                    }),
                    tRef.collection(providerTxCollection).doc(txDocId).set(Object.assign(Object.assign({ id: txDocId, transactionId: realDocNumber }, (activeProvider === 'nedarim' ? { achnasotId: realDocNumber } : {})), { date: nowIso, amount: amountILS, clientName: finalAnswers.clientName || 'לקוח', contactId: finalAnswers.clientId || null, paymentMethod: paymentMethodHe, paymentType: paymentMethodHe, documentType: docTypeHe === 'חשבונית מס קבלה' ? '320' : '400', status: activeProvider === 'nedarim' ? 'approved' : 'Success', receiptUrl: realDocUrl, docUrl: realDocUrl, provider: activeProvider, createdAtIso: nowIso })),
                ]);
                // 3. Store the original receipt on the Contact Card in CRM
                let resolvedContactId = finalAnswers.clientId || '';
                if (!resolvedContactId && finalAnswers.clientName) {
                    try {
                        const cSnap = await tRef.collection('contacts').limit(80).get();
                        const targetName = finalAnswers.clientName.trim().toLowerCase();
                        const found = cSnap.docs.find((d) => {
                            const cd = d.data() || {};
                            const n = String(cd.full_name || cd.name || cd.conta_name || '').trim().toLowerCase();
                            return n && n === targetName;
                        });
                        if (found)
                            resolvedContactId = found.id;
                    }
                    catch (_a) { }
                }
                if (resolvedContactId) {
                    try {
                        const contactRef = tRef.collection('contacts').doc(resolvedContactId);
                        const contactSnap = await contactRef.get();
                        const cData = contactSnap.exists ? contactSnap.data() || {} : {};
                        const existingPayments = Array.isArray(cData.payments) ? cData.payments : [];
                        const newPaymentRecord = {
                            id: `pay_${ts}`,
                            date: nowIso.slice(0, 10),
                            amount: amountILS,
                            paymentType: paymentMethodHe + (finalAnswers.checkNumber ? ` (${finalAnswers.checkNumber})` : ''),
                            receiptType: docTypeHe === 'חשבונית מס קבלה' ? '320' : '400',
                            kesherStatus: 'Success',
                            receiptLink: realDocUrl,
                            receiptNumber: realDocNumber,
                        };
                        await contactRef.set(Object.assign(Object.assign({ payments: [newPaymentRecord, ...existingPayments], total_spent: (Number(cData.total_spent) || 0) + amountILS, order_count: (Number(cData.order_count) || 0) + 1, last_order_date: nowIso.slice(0, 10), last_receipt_number: realDocNumber }, (realDocUrl ? { last_receipt_url: realDocUrl } : {})), { updatedAtIso: nowIso }), { merge: true });
                    }
                    catch (err) {
                        console.warn('[whatsappSaritBot] Failed to store receipt on contact card:', err);
                    }
                }
                if (paymentMethodHe === 'צ׳ק' && finalAnswers.checkDepositReminder === 'yes') {
                    await tRef.collection('check_deposit_reminders').add({
                        clientName: finalAnswers.clientName,
                        contactId: resolvedContactId || null,
                        amountILS,
                        checkNumber: finalAnswers.checkNumber || '',
                        bankName: finalAnswers.bankName || '',
                        branchNumber: finalAnswers.branchNumber || '',
                        accountNumber: finalAnswers.accountNumber || '',
                        dueDate: finalAnswers.checkDueDate || '',
                        receiptRefId: realDocNumber,
                        status: 'pending',
                        createdAtIso: nowIso,
                        createdByWorkerId: 'sarit_accounting',
                    });
                }
                await recordSaritOfficeConversation({
                    db: input.db,
                    tenantId: resolvedTenant,
                    actionId: 'qa_sarit_receipt_issue',
                    actionTitle: 'הפקת קבלה או חשבונית אוטומטית',
                    outputSummary: `${docTypeHe} #${realDocNumber} עבור ${finalAnswers.clientName} בסך ₪${amountILS.toLocaleString('he-IL')} (${paymentMethodHe})`,
                    answers: Object.assign(Object.assign({}, finalAnswers), { docTypeHe, paymentMethodHe, descriptionHe }),
                });
                let managerChatId = input.targetChatId;
                try {
                    const [tDoc, keysDoc] = await Promise.all([
                        tRef.get(),
                        tRef.collection('settings').doc('api_keys').get(),
                    ]);
                    const tData = tDoc.exists ? tDoc.data() || {} : {};
                    const kData = keysDoc.exists ? keysDoc.data() || {} : {};
                    const candidateRaw = tData.ownerPhone ||
                        tData.whatsapp ||
                        tData.adminPhone ||
                        tData.contactPhone ||
                        (Array.isArray(kData.whatsappAdminPhones) ? kData.whatsappAdminPhones[0] : kData.whatsappAdminPhones) ||
                        (Array.isArray(kData.adminPhones) ? kData.adminPhones[0] : kData.adminPhones) ||
                        '';
                    const digits = String(candidateRaw || '').replace(/\D/g, '');
                    const normMgr = digits.startsWith('0') ? `972${digits.slice(1)}` : digits;
                    if (normMgr.length >= 9) {
                        managerChatId = `${normMgr}@c.us`;
                    }
                }
                catch (_b) { }
                const docCaption = [
                    `🧾 *${docTypeHe} מקורית #${realDocNumber}*`,
                    `לקוח: ${finalAnswers.clientName}`,
                    `סכום: ₪${amountILS.toLocaleString('he-IL')} (${paymentMethodHe})`,
                    `פירוט: ${descriptionHe}`,
                    resolvedContactId ? '📁 נשמר בכרטיס איש הקשר' : '',
                ]
                    .filter(Boolean)
                    .join('\n');
                let docSentToManager = false;
                if (realDocUrl) {
                    try {
                        await (0, whatsappFlyerLanding_1.sendGreenApiFileByUrl)(input.greenApiInstanceId, input.greenApiToken, managerChatId, realDocUrl, `receipt_${realDocNumber}.pdf`, docCaption);
                        docSentToManager = true;
                    }
                    catch (err) {
                        console.warn('[whatsappSaritBot] sendGreenApiFileByUrl failed, falling back to text link:', err);
                        try {
                            await (0, whatsappFlyerLanding_1.sendGreenApiText)(input.greenApiInstanceId, input.greenApiToken, managerChatId, `${docCaption}\n\n🔗 *קישור לקבלה המקורית:* ${realDocUrl}`);
                            docSentToManager = true;
                        }
                        catch (_c) { }
                    }
                }
                else if (activeProvider === 'kesher') {
                    await tRef.collection('pending_kesher_receipts').doc(docId).set({
                        tenantId: resolvedTenant,
                        docId,
                        txDocId,
                        refId: liveGateway.refId || realDocNumber,
                        docNumber: realDocNumber,
                        contactId: resolvedContactId || null,
                        clientName: finalAnswers.clientName || 'לקוח',
                        amountILS,
                        paymentMethodHe,
                        descriptionHe,
                        docTypeHe,
                        managerChatId,
                        greenApiInstanceId: input.greenApiInstanceId,
                        greenApiToken: input.greenApiToken,
                        readyAtMs: Date.now() + 60000,
                        attempts: 0,
                        status: 'pending',
                        createdAtIso: nowIso,
                    });
                    if (managerChatId !== input.targetChatId) {
                        try {
                            await (0, whatsappFlyerLanding_1.sendGreenApiText)(input.greenApiInstanceId, input.greenApiToken, managerChatId, docCaption);
                        }
                        catch (_d) { }
                    }
                }
                else if (managerChatId !== input.targetChatId) {
                    try {
                        await (0, whatsappFlyerLanding_1.sendGreenApiText)(input.greenApiInstanceId, input.greenApiToken, managerChatId, docCaption);
                    }
                    catch (_e) { }
                }
                await saveSession({ stage: 'main_menu' });
                await reply([
                    `✅ *המסמך המקורי הופק ואושר!*`,
                    `סוג: ${docTypeHe} #${realDocNumber}`,
                    `לקוח: ${finalAnswers.clientName}`,
                    `סכום: ₪${amountILS.toLocaleString('he-IL')} (${paymentMethodHe})`,
                    resolvedContactId ? '📁 הקבלה נשמרה בכרטיס איש הקשר' : '',
                    realDocUrl
                        ? `🔗 *קישור לקבלה המקורית:* ${realDocUrl}`
                        : activeProvider === 'kesher'
                            ? '⏳ *הקבלה המקורית תישלף אוטומטית בעוד כדקה ותישלח לוואטסאפ של מנהל המשרד*'
                            : liveGateway.note
                                ? `⚠️ *ההכנסה נרשמה, אך הפקת קובץ הקבלה ממתינה:* ${liveGateway.note}`
                                : '📄 *המסמך נרשם בהצלחה במערכת.*',
                    docSentToManager ? '📲 *המסמך נשלח לוואטסאפ של מנהל המשרד*' : '',
                    finalAnswers.checkNumber ? `צ׳ק #${finalAnswers.checkNumber} · בנק ${finalAnswers.bankName || '—'}` : '',
                    finalAnswers.checkDepositReminder === 'yes' ? `🔔 נשמרה תזכורת להפקדת הצ׳ק!` : '',
                    '',
                    '_(חזרנו לתפריט הראשי — שלח *תפריט* או *0* לסגירה)_',
                ]
                    .filter(Boolean)
                    .join('\n'));
                return true;
            };
            // Step 99: One-Shot confirmation
            if (step === 99) {
                if (cleanText === '1' || cleanText.includes('אשר') || cleanText.includes('כן')) {
                    return finalizeAndIssueReceipt(answers);
                }
                await saveSession({ stage: 'main_menu' });
                await reply(buildMainMenuText(input.senderName, activeProvider));
                return true;
            }
            // Helper to continue receipt flow once clientId + clientName are resolved
            const continueReceiptAfterClientResolved = async (a) => {
                if (a.nextAfterContact === 'receipt_confirm_check') {
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 22, answers: a });
                    await reply([
                        `לקוח: *${a.clientName}* ✓`,
                        a.amount ? `סכום: *₪${a.amount}*` : '',
                        '1️⃣ אשר והפק קבלה + תזכורת הפקדה',
                        '2️⃣ אשר והפק קבלה ללא תזכורת',
                    ]
                        .filter(Boolean)
                        .join('\n'));
                    return true;
                }
                if (a.nextAfterContact === 'receipt_after_photo') {
                    if (a.amount) {
                        return finalizeAndIssueReceipt(a);
                    }
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 3, answers: a });
                    await reply(`לקוח: *${a.clientName}* ✓\nמה הסכום בש״ח? (למשל: 500)`);
                    return true;
                }
                if (a.amount && a.paymentMethodHe) {
                    if (a.paymentMethodHe === 'צ׳ק' && !a.checkNumber) {
                        await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 21, answers: a });
                        await reply(`לקוח: *${a.clientName}* ✓ · *₪${a.amount}* (צ׳ק)\n📸 שלח *תמונת צ׳ק* (או כתוב *דלג* להפקה מיידית):`);
                        return true;
                    }
                    if (a.paymentMethodHe === 'העברה בנקאית' && !a.transferRef) {
                        await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 21, answers: a });
                        await reply(`לקוח: *${a.clientName}* ✓ · *₪${a.amount}* (העברה בנקאית)\n📸 שלח *צילום אישור העברה* (או כתוב *דלג* להפקה מיידית):`);
                        return true;
                    }
                    return finalizeAndIssueReceipt(a);
                }
                if (a.amount && !a.paymentMethodHe) {
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 2, answers: a });
                    await reply(`לקוח: *${a.clientName}* ✓ · *₪${a.amount}*\nאיך שילם?\n1️⃣ מזומן\n2️⃣ העברה בנקאית\n3️⃣ צ׳ק`);
                    return true;
                }
                await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 1, answers: a });
                await reply(`מעולה, *${a.clientName}* ✓\nכמה שילם ואיך? (למשל: *500 מזומן*, או שלח *תמונת צ׳ק / אישור העברה*)`);
                return true;
            };
            // Step 54: Confirm whether to issue receipt on photo payer name or another name
            if (step === 54) {
                const chosenName = cleanText === '1' || cleanText.includes('כן')
                    ? answers.pendingPhotoOwner || answers.accountOwner || ''
                    : cleanText === '2'
                        ? ''
                        : cleanText;
                if (!chosenName) {
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 53, answers });
                    await reply('על שם איזה לקוח להפיק את הקבלה? הקלד שם:');
                    return true;
                }
                const matches = await searchContactsByName(input.db, resolvedTenant, chosenName);
                if (matches.length === 1) {
                    answers.clientId = matches[0].id;
                    answers.clientName = matches[0].name;
                    return continueReceiptAfterClientResolved(answers);
                }
                if (matches.length > 1) {
                    answers.pendingQueryName = chosenName;
                    const lines = matches.map((m, i) => `${i + 1}️⃣ ${m.name}${m.phone ? ` (${m.phone})` : ''}`);
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 50, answers, contactsSnapshot: matches });
                    await reply([`מצאתי כמה לקוחות תואמים ל-*"${chosenName}"*, בחר מספר:`, ...lines, `0️⃣ לקוח חדש בשם "${chosenName}"`].join('\n'));
                    return true;
                }
                answers.pendingQueryName = chosenName;
                await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 52, answers });
                await reply([
                    `לא מצאתי את *${chosenName}* ברשימת הלקוחות.`,
                    `1️⃣ לקוח חדש — להמשיך עם "${chosenName}" _(אפשר גם לכתוב טלפון / ת״ז / מייל בשורה אחת)_`,
                    `2️⃣ לקוח קיים בשם אחר — הקלד שם לחיפוש`,
                ].join('\n'));
                return true;
            }
            // Step 53: Alternate name search
            if (step === 53) {
                const matches = await searchContactsByName(input.db, resolvedTenant, cleanText);
                if (matches.length === 1) {
                    answers.clientId = matches[0].id;
                    answers.clientName = matches[0].name;
                    return continueReceiptAfterClientResolved(answers);
                }
                if (matches.length > 1) {
                    answers.pendingQueryName = cleanText;
                    const lines = matches.map((m, i) => `${i + 1}️⃣ ${m.name}${m.phone ? ` (${m.phone})` : ''}`);
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 50, answers, contactsSnapshot: matches });
                    await reply([`מצאתי כמה לקוחות תואמים ל-*"${cleanText}"*, בחר מספר:`, ...lines, `0️⃣ לקוח חדש בשם "${cleanText}"`].join('\n'));
                    return true;
                }
                answers.pendingQueryName = cleanText;
                await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 52, answers });
                await reply([
                    `לא מצאתי את *${cleanText}* ברשימת הלקוחות.`,
                    `1️⃣ לקוח חדש — להמשיך עם "${cleanText}" _(אפשר גם לכתוב טלפון / ת״ז / מייל בשורה אחת)_`,
                    `2️⃣ לקוח קיים בשם אחר — הקלד שם לחיפוש`,
                ].join('\n'));
                return true;
            }
            // Step 52: Confirm new client (with optional one-line phone/tz/email) or search alternate name
            if (step === 52) {
                if (cleanText === '2') {
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 53, answers });
                    await reply('הקלד את שם הלקוח לחיפוש ב-CRM:');
                    return true;
                }
                const newName = answers.pendingQueryName || 'לקוח חדש';
                const phoneMatch = cleanText.match(/(05\d[\d-]{7,9}|\+?972\d{8,9})/);
                const emailMatch = cleanText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
                const tzMatch = cleanText.replace((phoneMatch === null || phoneMatch === void 0 ? void 0 : phoneMatch[0]) || '', '').match(/\b\d{8,9}\b/);
                const contactPayload = {
                    conta_name: newName,
                    conta_phone: phoneMatch ? phoneMatch[1].replace(/\D/g, '') : '',
                    email: emailMatch ? emailMatch[0] : '',
                    tg1: tzMatch ? tzMatch[0] : '',
                    created_at: new Date().toISOString(),
                    source: 'whatsapp_sarit',
                };
                try {
                    const createdRef = await input.db
                        .collection('tenants')
                        .doc(resolvedTenant)
                        .collection('contacts')
                        .add(contactPayload);
                    answers.clientId = createdRef.id;
                }
                catch (err) {
                    console.warn('[whatsappSaritBot] Auto-create contact notice:', err);
                }
                answers.clientName = newName;
                if (contactPayload.conta_phone)
                    answers.phone = contactPayload.conta_phone;
                if (contactPayload.email)
                    answers.email = contactPayload.email;
                if (contactPayload.tg1)
                    answers.tz = contactPayload.tg1;
                return continueReceiptAfterClientResolved(answers);
            }
            // Step 50: Disambiguate overlapping contact names
            if (step === 50) {
                const pickedIdx = Number(cleanText) - 1;
                if (cleanText === '0') {
                    answers.clientName = answers.pendingQueryName || 'לקוח';
                    delete answers.clientId;
                }
                else if (Number.isInteger(pickedIdx) && pickedIdx >= 0 && pickedIdx < contacts.length) {
                    answers.clientId = contacts[pickedIdx].id;
                    answers.clientName = contacts[pickedIdx].name;
                    if (contacts[pickedIdx].bankName)
                        answers.bankName = contacts[pickedIdx].bankName;
                    if (contacts[pickedIdx].bankBranch)
                        answers.branchNumber = contacts[pickedIdx].bankBranch;
                    if (contacts[pickedIdx].bankAccount)
                        answers.accountNumber = contacts[pickedIdx].bankAccount;
                }
                else {
                    await reply('אנא בחר מספר מהרשימה (או *0* לשם חדש):');
                    return true;
                }
                return continueReceiptAfterClientResolved(answers);
            }
            // Step 0: Client Name (with smart search, or direct Check Photo)
            if (step === 0) {
                if (hasImage && ((_f = input.fileMessageData) === null || _f === void 0 ? void 0 : _f.downloadUrl)) {
                    answers.paymentMethodHe = 'צ׳ק';
                    answers.docTypeHe = answers.docTypeHe || 'קבלה';
                    try {
                        const extracted = await extractCheckFromUrlWithGemini(input.geminiKey, input.fileMessageData.downloadUrl, input.fileMessageData.mimeType || 'image/jpeg');
                        if (extracted.checkNumber)
                            answers.checkNumber = String(extracted.checkNumber);
                        if (extracted.bankName)
                            answers.bankName = String(extracted.bankName);
                        if (extracted.branchNumber)
                            answers.branchNumber = String(extracted.branchNumber);
                        if (extracted.accountNumber)
                            answers.accountNumber = String(extracted.accountNumber);
                        if (extracted.accountOwner)
                            answers.accountOwner = String(extracted.accountOwner);
                        if (extracted.dueDate)
                            answers.checkDueDate = String(extracted.dueDate);
                        if (extracted.amount && Number(extracted.amount) > 0)
                            answers.amount = String(extracted.amount);
                    }
                    catch (_l) { }
                    const candidateName = cleanText || answers.accountOwner || '';
                    if (candidateName) {
                        const matches = await searchContactsByName(input.db, resolvedTenant, candidateName);
                        if (matches.length === 1) {
                            answers.clientId = matches[0].id;
                            answers.clientName = matches[0].name;
                        }
                        else if (matches.length > 1) {
                            answers.pendingQueryName = candidateName;
                            answers.nextAfterContact = 'receipt_confirm_check';
                            const lines = matches.map((m, i) => `${i + 1}️⃣ ${m.name}${m.phone ? ` (${m.phone})` : ''}`);
                            await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 50, answers, contactsSnapshot: matches });
                            await reply([`📸 זיהיתי צ׳ק. מצאתי כמה לקוחות תואמים ל-*"${candidateName}"*:`, ...lines, `0️⃣ לקוח חדש בשם "${candidateName}"`].join('\n'));
                            return true;
                        }
                        else {
                            answers.clientName = candidateName;
                        }
                        await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 22, answers });
                        await reply(`📸 *זיהיתי צ׳ק #${answers.checkNumber || '—'}* (${answers.clientName}${answers.amount ? `, ₪${answers.amount}` : ''})\n1️⃣ אשר והפק קבלה + תזכורת\n2️⃣ אשר והפק קבלה ללא תזכורת`);
                        return true;
                    }
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 0, answers });
                    await reply('📸 זיהיתי את פרטי הצ׳ק! על שם איזה לקוח להפיק?');
                    return true;
                }
                const parsed = parseAmountAndDetails(cleanText);
                const nameToSearch = parsed.remainderName || cleanText;
                if (parsed.docTypeHe)
                    answers.docTypeHe = parsed.docTypeHe;
                if (parsed.amount)
                    answers.amount = String(parsed.amount);
                if (parsed.paymentMethodHe)
                    answers.paymentMethodHe = parsed.paymentMethodHe;
                if (parsed.descriptionHe)
                    answers.descriptionHe = parsed.descriptionHe;
                const matches = await searchContactsByName(input.db, resolvedTenant, nameToSearch);
                if (matches.length > 1) {
                    answers.pendingQueryName = nameToSearch;
                    const lines = matches.map((m, i) => `${i + 1}️⃣ ${m.name}${m.phone ? ` (${m.phone})` : ''}`);
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 50, answers, contactsSnapshot: matches });
                    await reply([`מצאתי כמה לקוחות תואמים ל-*"${nameToSearch}"*, בחר מספר:`, ...lines, `0️⃣ לקוח חדש בשם "${nameToSearch}"`].join('\n'));
                    return true;
                }
                if (matches.length === 1) {
                    answers.clientId = matches[0].id;
                    answers.clientName = matches[0].name;
                    if (matches[0].bankName)
                        answers.bankName = matches[0].bankName;
                    if (matches[0].bankBranch)
                        answers.branchNumber = matches[0].bankBranch;
                    if (matches[0].bankAccount)
                        answers.accountNumber = matches[0].bankAccount;
                }
                else {
                    answers.pendingQueryName = nameToSearch;
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 52, answers });
                    await reply([
                        `לא מצאתי את *${nameToSearch}* ברשימת הלקוחות.`,
                        `1️⃣ לקוח חדש — להמשיך עם "${nameToSearch}" _(אפשר גם לכתוב טלפון / ת״ז / מייל בשורה אחת)_`,
                        `2️⃣ לקוח קיים בשם אחר — הקלד שם לחיפוש`,
                    ].join('\n'));
                    return true;
                }
                if (answers.amount && answers.paymentMethodHe) {
                    if (answers.paymentMethodHe === 'צ׳ק' && !answers.checkNumber) {
                        await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 21, answers });
                        await reply(`לקוח: *${answers.clientName}* · *₪${answers.amount}* (צ׳ק)\n📸 שלח *תמונת צ׳ק* (או כתוב *דלג* להפקה מיידית):`);
                        return true;
                    }
                    if (answers.paymentMethodHe === 'העברה בנקאית' && !answers.transferRef) {
                        await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 21, answers });
                        await reply(`לקוח: *${answers.clientName}* · *₪${answers.amount}* (העברה בנקאית)\n📸 שלח *צילום אישור העברה* (או כתוב *דלג* להפקה מיידית):`);
                        return true;
                    }
                    return finalizeAndIssueReceipt(answers);
                }
                if (answers.amount && !answers.paymentMethodHe) {
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 2, answers });
                    await reply(`לקוח: *${answers.clientName}* · *₪${answers.amount}*\nאיך שילם?\n1️⃣ מזומן\n2️⃣ העברה בנקאית\n3️⃣ צ׳ק`);
                    return true;
                }
                await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 1, answers });
                await reply(`לקוח: *${answers.clientName}* ✓\nכמה שילם ואיך? (למשל: *500 מזומן*, או שלח *תמונת צ׳ק / אישור העברה*)`);
                return true;
            }
            // Step 1: Amount + optional Method + optional Description in one message (or Check Photo)
            if (step === 1) {
                if (hasImage && ((_g = input.fileMessageData) === null || _g === void 0 ? void 0 : _g.downloadUrl)) {
                    answers.paymentMethodHe = 'צ׳ק';
                    try {
                        const extracted = await extractCheckFromUrlWithGemini(input.geminiKey, input.fileMessageData.downloadUrl, input.fileMessageData.mimeType || 'image/jpeg');
                        if (extracted.checkNumber)
                            answers.checkNumber = String(extracted.checkNumber);
                        if (extracted.bankName)
                            answers.bankName = String(extracted.bankName);
                        if (extracted.branchNumber)
                            answers.branchNumber = String(extracted.branchNumber);
                        if (extracted.accountNumber)
                            answers.accountNumber = String(extracted.accountNumber);
                        if (extracted.dueDate)
                            answers.checkDueDate = String(extracted.dueDate);
                        if (extracted.amount && Number(extracted.amount) > 0)
                            answers.amount = String(extracted.amount);
                    }
                    catch (_m) { }
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 22, answers });
                    const checkSummary = answers.checkNumber
                        ? `📸 זוהה צ׳ק #${answers.checkNumber}${answers.amount ? ` על *₪${answers.amount}*` : ''}.\n`
                        : '📸 תמונת הצ׳ק התקבלה.\n';
                    await reply(`${checkSummary}1️⃣ הפק קבלה + שמור תזכורת הפקדה\n2️⃣ הפק קבלה ללא תזכורת`);
                    return true;
                }
                const parsed = parseAmountAndDetails(cleanText);
                if (parsed.docTypeHe)
                    answers.docTypeHe = parsed.docTypeHe;
                if (parsed.descriptionHe)
                    answers.descriptionHe = parsed.descriptionHe;
                if (parsed.paymentMethodHe)
                    answers.paymentMethodHe = parsed.paymentMethodHe;
                if (!parsed.amount || parsed.amount <= 0) {
                    await reply('אנא הזן סכום תקין במספרים (למשל: *500 מזומן* או *500*):');
                    return true;
                }
                answers.amount = String(parsed.amount);
                if (answers.paymentMethodHe) {
                    if (answers.paymentMethodHe === 'צ׳ק') {
                        await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 21, answers });
                        await reply('📸 שלח כעת *תמונת צ׳ק* לזיהוי אוטומטי (או כתוב *דלג* להפקה מיידית):');
                        return true;
                    }
                    if (answers.paymentMethodHe === 'העברה בנקאית') {
                        await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 21, answers });
                        await reply('📸 שלח כעת *צילום אישור העברה* לזיהוי אוטומטי (או כתוב *דלג* להפקה מיידית):');
                        return true;
                    }
                    return finalizeAndIssueReceipt(answers);
                }
                await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 2, answers });
                await reply(`סכום: *₪${answers.amount}*\nאיך שילם?\n1️⃣ מזומן\n2️⃣ העברה בנקאית\n3️⃣ צ׳ק`);
                return true;
            }
            // Step 2: Payment Method -> issue immediately (or photo if צ׳ק / העברה בנקאית)
            if (step === 2) {
                const methodMap = {
                    '1': 'מזומן',
                    '2': 'העברה בנקאית',
                    '3': 'צ׳ק',
                };
                const chosen = methodMap[cleanText] || parsePaymentMethodFromText(cleanText) || cleanText;
                answers.paymentMethodHe = chosen;
                if (chosen === 'צ׳ק') {
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 21, answers });
                    await reply('📸 שלח כעת *תמונת צ׳ק* לזיהוי אוטומטי (או כתוב *דלג* להפקה מיידית):');
                    return true;
                }
                if (chosen === 'העברה בנקאית') {
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 21, answers });
                    await reply('📸 שלח כעת *צילום אישור העברה* לזיהוי אוטומטי (או כתוב *דלג* להפקה מיידית):');
                    return true;
                }
                if (!answers.amount) {
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 3, answers });
                    await reply('מה הסכום בש״ח? (למשל: 500)');
                    return true;
                }
                return finalizeAndIssueReceipt(answers);
            }
            if (step === 21) {
                const isTransferMethod = answers.paymentMethodHe === 'העברה בנקאית';
                if (hasImage && ((_h = input.fileMessageData) === null || _h === void 0 ? void 0 : _h.downloadUrl)) {
                    try {
                        const extracted = await extractPaymentPhotoWithGemini(input.geminiKey, input.fileMessageData.downloadUrl, input.fileMessageData.mimeType || 'image/jpeg');
                        if (extracted.checkNumber)
                            answers.checkNumber = String(extracted.checkNumber);
                        if (extracted.transferRef)
                            answers.transferRef = String(extracted.transferRef);
                        if (extracted.bankName)
                            answers.bankName = String(extracted.bankName);
                        if (extracted.branchNumber)
                            answers.branchNumber = String(extracted.branchNumber);
                        if (extracted.accountNumber)
                            answers.accountNumber = String(extracted.accountNumber);
                        if (extracted.accountOwner)
                            answers.accountOwner = String(extracted.accountOwner);
                        if (extracted.dueDate)
                            answers.checkDueDate = String(extracted.dueDate);
                        if (extracted.amount && Number(extracted.amount) > 0)
                            answers.amount = String(extracted.amount);
                        if (answers.clientId) {
                            const updateFields = {};
                            if (answers.bankName)
                                updateFields.bank_name = answers.bankName;
                            if (answers.branchNumber)
                                updateFields.bank_branch = answers.branchNumber;
                            if (answers.accountNumber)
                                updateFields.bank_account = answers.accountNumber;
                            if (answers.checkNumber)
                                updateFields.last_check_number = answers.checkNumber;
                            if (Object.keys(updateFields).length > 0) {
                                await input.db
                                    .collection('tenants')
                                    .doc(resolvedTenant)
                                    .collection('contacts')
                                    .doc(answers.clientId)
                                    .set(updateFields, { merge: true });
                            }
                        }
                    }
                    catch (err) {
                        console.warn('[whatsappSaritBot] Payment photo OCR failed:', err);
                    }
                }
                if (isTransferMethod) {
                    answers.checkDepositReminder = 'no';
                    if (answers.amount) {
                        return finalizeAndIssueReceipt(answers);
                    }
                    await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 3, answers });
                    await reply('מה הסכום בש״ח? (למשל: 500)');
                    return true;
                }
                await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 22, answers });
                const checkSummary = answers.checkNumber
                    ? `זוהה צ׳ק #${answers.checkNumber} (בנק ${answers.bankName || '—'}, סניף ${answers.branchNumber || '—'}, חשבון ${answers.accountNumber || '—'}${answers.checkDueDate ? `, פירעון: ${answers.checkDueDate}` : ''}).\n`
                    : '';
                await reply(`${checkSummary}1️⃣ הפק קבלה + שמור תזכורת הפקדה\n2️⃣ הפק קבלה ללא תזכורת`);
                return true;
            }
            if (step === 22) {
                answers.checkDepositReminder = cleanText === '1' || cleanText.includes('כן') ? 'yes' : 'no';
                if (answers.amount) {
                    return finalizeAndIssueReceipt(answers);
                }
                await saveSession({ stage: 'action_step', actionId: 'receipt_issue', stepIndex: 3, answers });
                await reply('מה הסכום בש״ח? (למשל: 500)');
                return true;
            }
            if (step === 3) {
                const amt = Number(cleanText.replace(/[^\d.]/g, ''));
                if (!Number.isFinite(amt) || amt <= 0) {
                    await reply('אנא הזן סכום תקין במספרים:');
                    return true;
                }
                answers.amount = String(amt);
                return finalizeAndIssueReceipt(answers);
            }
            if (step === 4) {
                answers.descriptionHe = cleanText;
                return finalizeAndIssueReceipt(answers);
            }
        }
        // 5C. EXPENSES TRACKER (Photo OCR OR One-Shot Text OR Step-by-Step)
        if (session.actionId === 'expenses_tracker') {
            const saveExpenseNow = async (exp) => {
                await (0, workerActionExecutor_1.handleExecuteWorkerAction)(input.db, {
                    tenantId: resolvedTenant,
                    workerId: 'sarit_accounting',
                    actionType: 'expenses_tracker',
                    payload: {
                        supplierName: exp.supplierName,
                        amountILS: exp.amountILS,
                        categoryHe: exp.categoryHe || 'הוצאות תפעול שוטפות',
                        notesHe: exp.notesHe || exp.supplierName,
                    },
                });
                await recordSaritOfficeConversation({
                    db: input.db,
                    tenantId: resolvedTenant,
                    actionId: 'qa_sarit_expenses_suppliers',
                    actionTitle: 'תיעוד הוצאות ומעקב ספקים',
                    outputSummary: `הוצאה אצל ${exp.supplierName} בסך ₪${exp.amountILS.toLocaleString('he-IL')} (${exp.notesHe || ''})`,
                    answers: { supplierName: exp.supplierName, amount: String(exp.amountILS), notesHe: exp.notesHe || '' },
                });
                await saveSession({ stage: 'main_menu' });
                await reply([
                    `✅ *ההוצאה נרשמה בספר ההוצאות!*`,
                    `ספק: ${exp.supplierName}`,
                    `סכום: ₪${exp.amountILS.toLocaleString('he-IL')}`,
                    exp.notesHe ? `פירוט: ${exp.notesHe}` : '',
                    '',
                    '_(חזרנו לתפריט הראשי — שלח *תפריט* או *0* לסגירה)_',
                ]
                    .filter(Boolean)
                    .join('\n'));
                return true;
            };
            if (step === 0) {
                if (hasImage && ((_j = input.fileMessageData) === null || _j === void 0 ? void 0 : _j.downloadUrl)) {
                    try {
                        const inv = await extractExpenseInvoiceWithGemini(input.geminiKey, input.fileMessageData.downloadUrl, input.fileMessageData.mimeType || 'image/jpeg');
                        if (inv.supplierName && inv.amount && Number(inv.amount) > 0) {
                            return saveExpenseNow({
                                supplierName: inv.supplierName,
                                amountILS: Number(inv.amount),
                                categoryHe: inv.categoryHe,
                                notesHe: inv.notesHe || inv.supplierName,
                            });
                        }
                        if (inv.supplierName)
                            answers.supplierName = inv.supplierName;
                        if (inv.amount && Number(inv.amount) > 0)
                            answers.amount = String(inv.amount);
                        if (inv.notesHe)
                            answers.notesHe = inv.notesHe;
                    }
                    catch (err) {
                        console.warn('[whatsappSaritBot] Expense invoice OCR failed:', err);
                    }
                    if (answers.supplierName && !answers.amount) {
                        await saveSession({ stage: 'action_step', actionId: 'expenses_tracker', stepIndex: 1, answers });
                        await reply(`📸 זיהיתי ספק: *${answers.supplierName}*\nמה סכום ההוצאה בש״ח?`);
                        return true;
                    }
                    await saveSession({ stage: 'action_step', actionId: 'expenses_tracker', stepIndex: 0, answers });
                    await reply('📸 קיבלתי את התמונה. מה שם הספק והסכום? (למשל: *בזק 240 אינטרנט*)');
                    return true;
                }
                const amtMatch = cleanText.match(/(\d+(?:\.\d{1,2})?)/);
                if (amtMatch && Number(amtMatch[1]) > 0) {
                    const amountILS = Number(amtMatch[1]);
                    const withoutAmt = cleanText.replace(amtMatch[0], ' ').replace(/\s+/g, ' ').trim();
                    const words = withoutAmt.split(' ').filter(Boolean);
                    const supplierName = words[0] || 'ספק כללי';
                    const notesHe = words.slice(1).join(' ') || withoutAmt || supplierName;
                    return saveExpenseNow({ supplierName, amountILS, notesHe });
                }
                answers.supplierName = cleanText;
                await saveSession({ stage: 'action_step', actionId: 'expenses_tracker', stepIndex: 1, answers });
                await reply(`ספק: *${answers.supplierName}*\nמה סכום ההוצאה בש״ח?`);
                return true;
            }
            if (step === 1) {
                const amt = Number(cleanText.replace(/[^\d.]/g, ''));
                if (!Number.isFinite(amt) || amt <= 0) {
                    await reply('אנא הזן סכום תקין במספרים:');
                    return true;
                }
                answers.amount = String(amt);
                if (answers.notesHe) {
                    return saveExpenseNow({
                        supplierName: answers.supplierName || 'ספק',
                        amountILS: amt,
                        notesHe: answers.notesHe,
                    });
                }
                await saveSession({ stage: 'action_step', actionId: 'expenses_tracker', stepIndex: 2, answers });
                await reply('מה פירוט ההוצאה? (למשל: מנוי ענן חודשי / דלק / ציוד משרדי)');
                return true;
            }
            if (step === 2) {
                return saveExpenseNow({
                    supplierName: answers.supplierName || 'ספק',
                    amountILS: Number(answers.amount || 0),
                    notesHe: cleanText,
                });
            }
        }
        // 5D. CARD / ERROR CHECK
        if (session.actionId === 'card_or_error') {
            const digits = cleanText.replace(/\D/g, '');
            await saveSession({ stage: 'actions_menu' });
            if (digits.length >= 13) {
                const res = validateLuhn(digits);
                await reply(`${res.isValid ? '✅ כרטיס תקין (Luhn)' : '❌ מספר כרטיס שגוי (Luhn)'}\nמותג: ${res.brand}\n\n_(חזרנו לתפריט הפעולות — שלח *9* לראשי)_`);
            }
            else {
                const msg = lookupShvaError(cleanText.trim());
                await reply(`🔎 *פירוש קוד שגיאה:*\n${msg}\n\n_(חזרנו לתפריט הפעולות — שלח *9* לראשי)_`);
            }
            return true;
        }
        // 5E. SEND RECEIPT / DOC TO CRM CONTACT
        if (session.actionId === 'crm_send_receipt_doc') {
            const docs = session.docsSnapshot || [];
            if (step === 0) {
                const pickedIdx = Number(cleanText) - 1;
                if (Number.isInteger(pickedIdx) && pickedIdx >= 0 && pickedIdx < contacts.length) {
                    answers.clientName = contacts[pickedIdx].name;
                    answers.phone = contacts[pickedIdx].phone;
                }
                else {
                    answers.clientName = cleanText;
                }
                if (!answers.phone) {
                    await saveSession({
                        stage: 'action_step',
                        actionId: 'crm_send_receipt_doc',
                        stepIndex: 10,
                        answers,
                        contactsSnapshot: contacts,
                        docsSnapshot: docs,
                    });
                    await reply(`לקוח: *${answers.clientName}*\nמה מספר הטלפון הנייד של הלקוח לשליחה בוואטסאפ?`);
                    return true;
                }
                await saveSession({
                    stage: 'action_step',
                    actionId: 'crm_send_receipt_doc',
                    stepIndex: 1,
                    answers,
                    contactsSnapshot: contacts,
                    docsSnapshot: docs,
                });
                if (!docs.length) {
                    await reply(`לקוח: *${answers.clientName}* (${answers.phone})\nהקלד את פרטי הקבלה או הקישור למסמך לשליחה:`);
                    return true;
                }
                const docLines = docs.map((d, i) => `${i + 1}. ${d.title}`);
                await reply([`לקוח: *${answers.clientName}* (${answers.phone})`, 'בחר קבלה / מסמך לשליחה (שלח מספר או הקלד טקסט חופשי):', ...docLines].join('\n'));
                return true;
            }
            if (step === 10) {
                answers.phone = cleanText.replace(/\D/g, '');
                await saveSession({
                    stage: 'action_step',
                    actionId: 'crm_send_receipt_doc',
                    stepIndex: 1,
                    answers,
                    contactsSnapshot: contacts,
                    docsSnapshot: docs,
                });
                if (!docs.length) {
                    await reply(`הקלד את פרטי הקבלה או הקישור למסמך לשליחה ל-${answers.clientName}:`);
                    return true;
                }
                const docLines = docs.map((d, i) => `${i + 1}. ${d.title}`);
                await reply([`בחר קבלה / מסמך לשליחה ל-*${answers.clientName}*:`, ...docLines].join('\n'));
                return true;
            }
            if (step === 1) {
                const docIdx = Number(cleanText) - 1;
                const chosenDoc = Number.isInteger(docIdx) && docIdx >= 0 && docIdx < docs.length ? docs[docIdx] : null;
                const docBody = chosenDoc ? chosenDoc.body : cleanText;
                const msgForClient = `שלום ${answers.clientName},\nמצורפים פרטי המסמך שלך:\n${docBody}`;
                const phoneDigits = String(answers.phone || '').replace(/\D/g, '');
                const waDigits = phoneDigits.startsWith('0') ? `972${phoneDigits.slice(1)}` : phoneDigits;
                let sentDirect = false;
                if (waDigits.length >= 9) {
                    try {
                        await (0, whatsappFlyerLanding_1.sendGreenApiText)(input.greenApiInstanceId, input.greenApiToken, `${waDigits}@c.us`, msgForClient);
                        sentDirect = true;
                    }
                    catch (_o) {
                        sentDirect = false;
                    }
                }
                await saveSession({ stage: 'actions_menu' });
                await reply(sentDirect
                    ? `✅ *המסמך נשלח בהצלחה ל-${answers.clientName} (${answers.phone}) בוואטסאפ!*\n\n_(חזרנו לתפריט הפעולות — שלח *9* לראשי)_`
                    : `📲 *מוכן לשליחה ל-${answers.clientName}:*\nhttps://wa.me/${waDigits}?text=${encodeURIComponent(msgForClient)}\n\n_(חזרנו לתפריט הפעולות — שלח *9* לראשי)_`);
                return true;
            }
        }
    }
    return false;
}
exports.handleWhatsAppSaritBot = handleWhatsAppSaritBot;
//# sourceMappingURL=whatsappSaritBot.js.map