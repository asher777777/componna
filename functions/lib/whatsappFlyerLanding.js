"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleWhatsAppFlyerLanding = exports.callGeminiJson = exports.downloadAndStoreMedia = exports.matchSelectedTenant = exports.resolveSenderTenantScope = exports.sendGreenApiTenantButtons = exports.sendGreenApiFileByUrl = exports.sendGreenApiText = void 0;
const admin = require("firebase-admin");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const sharpMod = require('sharp');
const sharp = sharpMod.default || sharpMod;
const STORAGE_BUCKET = 'glowmanage.firebasestorage.app';
function sanitizeSlug(raw) {
    return (raw || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9\u0590-\u05ff-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64);
}
function normalizePhoneDigits(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits)
        return '';
    return digits.startsWith('972') ? '0' + digits.slice(3) : digits;
}
async function sendGreenApiText(instanceId, token, chatId, message) {
    const instStr = String(instanceId || '').trim();
    const host = instStr.length >= 4
        ? `https://${instStr.slice(0, 4)}.api.greenapi.com`
        : 'https://api.green-api.com';
    const url = `${host}/waInstance${instStr}/sendMessage/${token}`;
    await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId, message }),
    });
}
exports.sendGreenApiText = sendGreenApiText;
async function sendGreenApiFileByUrl(instanceId, token, chatId, urlFile, fileName, caption) {
    const instStr = String(instanceId || '').trim();
    const host = instStr.length >= 4
        ? `https://${instStr.slice(0, 4)}.api.greenapi.com`
        : 'https://api.green-api.com';
    const url = `${host}/waInstance${instStr}/sendFileByUrl/${token}`;
    await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ chatId,
            urlFile,
            fileName }, (caption ? { caption } : {}))),
    });
}
exports.sendGreenApiFileByUrl = sendGreenApiFileByUrl;
function collectPhonesFromVal(val, targetSet) {
    if (!val)
        return;
    if (Array.isArray(val)) {
        val.forEach((item) => collectPhonesFromVal(item, targetSet));
    }
    else if (typeof val === 'string') {
        val.split(/[,\s;]+/).forEach((part) => {
            const n = normalizePhoneDigits(part);
            if (n.length >= 7)
                targetSet.add(n);
        });
    }
}
async function sendGreenApiTenantButtons(instanceId, token, chatId, question, tenants, buttonPrefix = 'tenant:') {
    const instStr = String(instanceId || '').trim();
    const host = instStr.length >= 4
        ? `https://${instStr.slice(0, 4)}.api.greenapi.com`
        : 'https://api.green-api.com';
    // Split tenants into chunks of 3 (WhatsApp / Green API max clickable buttons per message = 3)
    const chunks = [];
    for (let i = 0; i < tenants.length; i += 3) {
        chunks.push(tenants.slice(i, i + 3));
    }
    let allButtonsSent = chunks.length > 0;
    for (let idx = 0; idx < chunks.length; idx++) {
        const chunk = chunks[idx];
        const bodyText = idx === 0
            ? question
            : `אפשרויות נוספות (${idx + 1}/${chunks.length}):`;
        const buttonsPayload = chunk.map((t) => ({
            buttonId: `${buttonPrefix}${t.id}`,
            buttonText: t.label.slice(0, 20),
        }));
        let sentChunk = false;
        try {
            const resp = await fetch(`${host}/waInstance${instStr}/sendInteractiveButtonsReply/${token}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    chatId,
                    body: bodyText,
                    buttons: buttonsPayload,
                }),
            });
            if (resp.ok) {
                sentChunk = true;
            }
        }
        catch (err) {
            console.warn('[waFlyerLanding] sendInteractiveButtonsReply failed:', err);
        }
        if (!sentChunk) {
            try {
                const resp2 = await fetch(`${host}/waInstance${instStr}/sendButtons/${token}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        chatId,
                        message: bodyText,
                        buttons: buttonsPayload,
                    }),
                });
                if (resp2.ok) {
                    sentChunk = true;
                }
            }
            catch (err) {
                console.warn('[waFlyerLanding] sendButtons failed:', err);
            }
        }
        if (!sentChunk) {
            allButtonsSent = false;
            break;
        }
    }
    if (allButtonsSent)
        return;
    const numbered = tenants.map((t, i) => `${i + 1}. *${t.label}* (${t.id})`).join('\n');
    await sendGreenApiText(instanceId, token, chatId, `${question}\n\n${numbered}\n\nניתן להשיב עם שם הטננט, המזהה שלו או המספר הסידורי.`);
}
exports.sendGreenApiTenantButtons = sendGreenApiTenantButtons;
async function resolveSenderTenantScope(db, normPhone, apiKeys) {
    var _a;
    const masterPhones = new Set();
    collectPhonesFromVal('0526968008', masterPhones);
    collectPhonesFromVal(apiKeys.whatsappAdminPhones, masterPhones);
    collectPhonesFromVal(apiKeys.adminPhones, masterPhones);
    collectPhonesFromVal(apiKeys.whatsappSupportNumber, masterPhones);
    collectPhonesFromVal(apiKeys.contactPhone, masterPhones);
    try {
        const [masterTenantDoc, masterKeysDoc] = await Promise.all([
            db.collection('tenants').doc('_master').get(),
            db.collection('tenants').doc('_master').collection('settings').doc('api_keys').get(),
        ]);
        if (masterTenantDoc.exists) {
            const m = masterTenantDoc.data() || {};
            collectPhonesFromVal([m.ownerPhone, m.whatsapp, m.phone, m.adminPhone, m.contactPhone], masterPhones);
        }
        if (masterKeysDoc.exists) {
            const mk = masterKeysDoc.data() || {};
            collectPhonesFromVal([mk.whatsappAdminPhones, mk.adminPhones, mk.whatsappSupportNumber, mk.contactPhone], masterPhones);
        }
    }
    catch (err) {
        console.warn('[waFlyerLanding] Master lookup notice:', err);
    }
    const isMaster = masterPhones.has(normPhone);
    const allTenantsSnap = await db.collection('tenants').get();
    const allTenants = [];
    const ownedTenants = [];
    for (const tDoc of allTenantsSnap.docs) {
        const tId = tDoc.id;
        const tData = tDoc.data() || {};
        const label = String(tData.displayName ||
            tData.name ||
            tData.companyName ||
            tData.subdomain ||
            (tId === '_master' ? 'ראשי (_master)' : tId)).trim() || tId;
        allTenants.push({ id: tId, label });
        if (isMaster || tId === '_master') {
            continue;
        }
        const tenantPhones = new Set();
        collectPhonesFromVal([tData.ownerPhone, tData.whatsapp, tData.phone, tData.adminPhone, tData.contactPhone], tenantPhones);
        if (!tenantPhones.has(normPhone)) {
            try {
                const [keysDoc, brandDoc] = await Promise.all([
                    db.collection('tenants').doc(tId).collection('settings').doc('api_keys').get(),
                    db.collection('tenants').doc(tId).collection('brand_dna').doc('settings').get(),
                ]);
                if (keysDoc.exists) {
                    const kd = keysDoc.data() || {};
                    collectPhonesFromVal([kd.whatsappAdminPhones, kd.adminPhones, kd.whatsappSupportNumber, kd.contactPhone], tenantPhones);
                }
                if (brandDoc.exists) {
                    const trust = (_a = brandDoc.data()) === null || _a === void 0 ? void 0 : _a.trust;
                    collectPhonesFromVal([trust === null || trust === void 0 ? void 0 : trust.contactPhone, trust === null || trust === void 0 ? void 0 : trust.whatsappSupportNumber], tenantPhones);
                }
            }
            catch (_b) {
                // ignore per-tenant lookup errors
            }
        }
        if (tenantPhones.has(normPhone)) {
            ownedTenants.push({ id: tId, label });
        }
    }
    if (isMaster) {
        // Ensure _master is first or present even if not materialized as a doc
        if (!allTenants.some((t) => t.id === '_master')) {
            allTenants.unshift({ id: '_master', label: 'ראשי (_master)' });
        }
        return { isMaster: true, authorized: true, tenants: allTenants };
    }
    return {
        isMaster: false,
        authorized: ownedTenants.length > 0,
        tenants: ownedTenants,
    };
}
exports.resolveSenderTenantScope = resolveSenderTenantScope;
function matchSelectedTenant(inputText, options, buttonPrefix = 'tenant:') {
    const clean = (inputText || '').trim();
    if (!clean)
        return null;
    // Handle buttonId format "<prefix><id>"
    if (clean.startsWith(buttonPrefix)) {
        const targetId = clean.slice(buttonPrefix.length).trim();
        const byBtn = options.find((t) => t.id === targetId);
        if (byBtn)
            return byBtn;
    }
    // Handle Poll option format "Label (id)"
    const parenMatch = clean.match(/\(([^()]+)\)\s*$/);
    if (parenMatch) {
        const insideId = parenMatch[1].trim();
        const byParen = options.find((t) => t.id.toLowerCase() === insideId.toLowerCase());
        if (byParen)
            return byParen;
    }
    // Handle numeric choice "1", "2", ...
    if (/^\d+$/.test(clean)) {
        const idx = parseInt(clean, 10) - 1;
        if (idx >= 0 && idx < options.length) {
            return options[idx];
        }
    }
    const lower = clean.toLowerCase();
    return (options.find((t) => t.id.toLowerCase() === lower ||
        t.label.toLowerCase() === lower ||
        t.label.toLowerCase().includes(lower)) || null);
}
exports.matchSelectedTenant = matchSelectedTenant;
async function fetchExistingKosWebSlugs(db, tenantId) {
    const slugs = new Set([
        'home',
        'p',
        'lp',
        'ksf',
        'smart-forms',
        'smart-form',
        'kosass',
        'kosvidio',
        'kosinfo',
        'kosevent',
        'koscheckout',
        'koscommunity',
        'kosfunrise',
        'koscourse',
        'login',
        'admin',
        'workbench',
    ]);
    const collections = [
        'kos_web_ai_documents',
        'mod_pages_documents',
        'mod_pagebuilder_pages',
        'pages',
        'custom_html_landing_pages',
    ];
    const effTenant = tenantId && tenantId !== '_master' ? tenantId : '_master';
    for (const col of collections) {
        try {
            const snap = await db.collection('tenants').doc(effTenant).collection(col).get();
            snap.forEach((d) => {
                var _a;
                const s = sanitizeSlug(String(((_a = d.data()) === null || _a === void 0 ? void 0 : _a.slug) || ''));
                if (s)
                    slugs.add(s);
            });
        }
        catch (_a) {
            // ignore missing collection
        }
    }
    return slugs;
}
function ensureUniqueSlug(candidate, takenSlugs) {
    const base = sanitizeSlug(candidate) || `lp-${Date.now().toString().slice(-5)}`;
    if (!takenSlugs.has(base))
        return base;
    let idx = 2;
    while (takenSlugs.has(`${base}-${idx}`) && idx < 100)
        idx++;
    return `${base}-${idx}`;
}
async function downloadAndStoreMedia(downloadUrl, tenantId, fileName, mimeTypeHint) {
    const resp = await fetch(downloadUrl);
    if (!resp.ok) {
        throw new Error(`Failed to download media from Green API (${resp.status})`);
    }
    const arrayBuf = await resp.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const mimeType = mimeTypeHint ||
        (resp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
    const ext = mimeType.includes('pdf')
        ? 'pdf'
        : mimeType.includes('png')
            ? 'png'
            : mimeType.includes('webp')
                ? 'webp'
                : 'jpg';
    const safeName = (fileName || `flyer_${Date.now()}.${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `tenants/${tenantId || '_master'}/flyers/${Date.now()}_${safeName}`;
    const bucket = admin.storage().bucket(STORAGE_BUCKET);
    const fileRef = bucket.file(storagePath);
    await fileRef.save(buffer, {
        metadata: { contentType: mimeType },
    });
    await fileRef.makePublic().catch(() => { });
    const publicUrl = `https://storage.googleapis.com/${STORAGE_BUCKET}/${storagePath}`;
    return {
        publicUrl,
        base64: buffer.toString('base64'),
        mimeType,
    };
}
exports.downloadAndStoreMedia = downloadAndStoreMedia;
async function cleanFlyerTextWithGemini(geminiKey, media, tenantId, db) {
    var _a, _b, _c, _d;
    if (!(media === null || media === void 0 ? void 0 : media.base64) || !media.mimeType.startsWith('image/'))
        return null;
    const candidateKeys = [];
    const pushKey = (k) => {
        const clean = String(k || '').trim();
        if (clean.length > 10 && !candidateKeys.includes(clean))
            candidateKeys.push(clean);
    };
    if (db) {
        try {
            const masterSnap = await db.collection('tenants').doc('_master').collection('settings').doc('api_keys').get();
            if (masterSnap.exists) {
                const d = masterSnap.data() || {};
                pushKey(d.googleAiApiKey || d.geminiApiKey);
            }
        }
        catch (_e) { }
    }
    pushKey(process.env.GEMINI_API_KEY);
    pushKey(geminiKey);
    const cleanPrompt = 'Remove ALL text, Hebrew words, English words, letters, numbers, dates, prices, phone numbers, and typography from this flyer image. Keep ONLY the clean decorative background artwork, frame borders, illustrations, lighting, and textures with smooth clean empty space where the text used to be. Strictly NO text, NO letters, NO numbers.';
    const imageModels = ['gemini-3.1-flash-image', 'gemini-2.5-flash-image'];
    for (const effectiveKey of candidateKeys) {
        for (const model of imageModels) {
            try {
                const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
                const res = await fetch(endpoint, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-goog-api-key': effectiveKey,
                    },
                    body: JSON.stringify({
                        contents: [
                            {
                                role: 'user',
                                parts: [
                                    { inlineData: { mimeType: media.mimeType, data: media.base64 } },
                                    { text: cleanPrompt },
                                ],
                            },
                        ],
                    }),
                });
                if (!res.ok)
                    continue;
                const data = await res.json();
                const candidateParts = ((_c = (_b = (_a = data === null || data === void 0 ? void 0 : data.candidates) === null || _a === void 0 ? void 0 : _a[0]) === null || _b === void 0 ? void 0 : _b.content) === null || _c === void 0 ? void 0 : _c.parts) || [];
                const imgPart = candidateParts.find((p) => { var _a, _b; return (_b = (_a = p.inlineData) === null || _a === void 0 ? void 0 : _a.mimeType) === null || _b === void 0 ? void 0 : _b.startsWith('image/'); });
                if ((_d = imgPart === null || imgPart === void 0 ? void 0 : imgPart.inlineData) === null || _d === void 0 ? void 0 : _d.data) {
                    const outMime = imgPart.inlineData.mimeType || 'image/png';
                    const outExt = outMime.includes('jpeg') || outMime.includes('jpg') ? 'jpg' : 'png';
                    const storagePath = `tenants/${tenantId || '_master'}/flyers/cleaned_${Date.now()}.${outExt}`;
                    const bucket = admin.storage().bucket(STORAGE_BUCKET);
                    const fileRef = bucket.file(storagePath);
                    await fileRef.save(Buffer.from(imgPart.inlineData.data, 'base64'), {
                        metadata: { contentType: outMime },
                    });
                    await fileRef.makePublic().catch(() => { });
                    return `https://storage.googleapis.com/${STORAGE_BUCKET}/${storagePath}`;
                }
            }
            catch (err) {
                console.warn(`[waFlyerLanding] cleanFlyerTextWithGemini (${model}) notice:`, err);
            }
        }
    }
    return null;
}
async function generateDesignedFlyerFromScratch(geminiKey, report, tenantId, db) {
    var _a, _b, _c, _d;
    const candidateKeys = [];
    const pushKey = (k) => {
        const clean = String(k || '').trim();
        if (clean.length > 10 && !candidateKeys.includes(clean))
            candidateKeys.push(clean);
    };
    if (db) {
        try {
            const masterSnap = await db.collection('tenants').doc('_master').collection('settings').doc('api_keys').get();
            if (masterSnap.exists) {
                const d = masterSnap.data() || {};
                pushKey(d.googleAiApiKey || d.geminiApiKey);
            }
        }
        catch (_e) { }
    }
    pushKey(process.env.GEMINI_API_KEY);
    pushKey(geminiKey);
    const design = (report === null || report === void 0 ? void 0 : report.designDirection) || {};
    const details = (report === null || report === void 0 ? void 0 : report.eventDetails) || {};
    const flyerPrompt = `Create a luxury, modern, vertical Israeli promotional flyer poster (3:4 portrait aspect ratio) with clean editorial Hebrew typography and rich decorative artwork.
Title in Hebrew: "${(report === null || report === void 0 ? void 0 : report.title) || ''}"
Subtitle: "${(report === null || report === void 0 ? void 0 : report.subtitle) || ''}"
${details.date ? `Date: "${details.date}"` : ''} ${details.time ? `Time: "${details.time}"` : ''}
${details.location ? `Location: "${details.location}"` : ''}
${details.price ? `Price: "${details.price}"` : ''}
Visual style: ${design.visualStyle || 'יוקרתי ומזמין'}, primary accent ${design.primaryColor || '#d4a24c'}, background mood ${design.backgroundColor || '#fdf9ef'}.
Make sure the Hebrew text is crisp, legible, balanced, and centered in a refined frame.`;
    const imageModels = ['gemini-3.1-flash-image', 'gemini-2.5-flash-image'];
    for (const effectiveKey of candidateKeys) {
        for (const model of imageModels) {
            try {
                const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
                const res = await fetch(endpoint, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-goog-api-key': effectiveKey,
                    },
                    body: JSON.stringify({
                        contents: [{ role: 'user', parts: [{ text: flyerPrompt }] }],
                    }),
                });
                if (!res.ok)
                    continue;
                const data = await res.json();
                const candidateParts = ((_c = (_b = (_a = data === null || data === void 0 ? void 0 : data.candidates) === null || _a === void 0 ? void 0 : _a[0]) === null || _b === void 0 ? void 0 : _b.content) === null || _c === void 0 ? void 0 : _c.parts) || [];
                const imgPart = candidateParts.find((p) => { var _a, _b; return (_b = (_a = p.inlineData) === null || _a === void 0 ? void 0 : _a.mimeType) === null || _b === void 0 ? void 0 : _b.startsWith('image/'); });
                if ((_d = imgPart === null || imgPart === void 0 ? void 0 : imgPart.inlineData) === null || _d === void 0 ? void 0 : _d.data) {
                    const outMime = imgPart.inlineData.mimeType || 'image/png';
                    const outExt = outMime.includes('jpeg') || outMime.includes('jpg') ? 'jpg' : 'png';
                    const storagePath = `tenants/${tenantId || '_master'}/flyers/designed_${Date.now()}.${outExt}`;
                    const bucket = admin.storage().bucket(STORAGE_BUCKET);
                    const fileRef = bucket.file(storagePath);
                    await fileRef.save(Buffer.from(imgPart.inlineData.data, 'base64'), {
                        metadata: { contentType: outMime },
                    });
                    await fileRef.makePublic().catch(() => { });
                    const designedFlyerUrl = `https://storage.googleapis.com/${STORAGE_BUCKET}/${storagePath}`;
                    const cleaned = await cleanFlyerTextWithGemini(geminiKey, { base64: imgPart.inlineData.data, mimeType: outMime }, tenantId, db);
                    return {
                        designedFlyerUrl,
                        cleanBackdropUrl: cleaned || designedFlyerUrl,
                    };
                }
            }
            catch (err) {
                console.warn(`[waFlyerLanding] generateDesignedFlyerFromScratch (${model}) notice:`, err);
            }
        }
    }
    return null;
}
async function callGeminiJson(geminiKey, prompt, media, db, options) {
    var _a, _b, _c, _d, _e, _f;
    const parts = [{ text: prompt }];
    if ((media === null || media === void 0 ? void 0 : media.base64) && (media === null || media === void 0 ? void 0 : media.mimeType)) {
        parts.push({
            inlineData: {
                mimeType: media.mimeType,
                data: media.base64,
            },
        });
    }
    const candidateKeys = [];
    const pushKey = (k) => {
        const clean = String(k || '').trim();
        if (clean.length > 10 && !candidateKeys.includes(clean)) {
            candidateKeys.push(clean);
        }
    };
    // Prefer master tenant key & server env key (same authoritative order as resolveServerGeminiKey in geminiAiProxy)
    if (db) {
        try {
            const masterSnap = await db
                .collection('tenants')
                .doc('_master')
                .collection('settings')
                .doc('api_keys')
                .get();
            if (masterSnap.exists) {
                const d = masterSnap.data() || {};
                pushKey(d.googleAiApiKey || d.geminiApiKey);
            }
        }
        catch (_g) {
            // ignore
        }
    }
    pushKey(process.env.GEMINI_API_KEY);
    pushKey(geminiKey);
    const models = (options === null || options === void 0 ? void 0 : options.model)
        ? Array.from(new Set([options.model, 'gemini-3.8-flash', 'gemini-2.5-flash']))
        : ['gemini-3.8-flash', 'gemini-2.5-flash'];
    const maxOutputTokens = (options === null || options === void 0 ? void 0 : options.maxOutputTokens) || 8192;
    let lastError = 'Gemini request failed';
    for (const effectiveKey of candidateKeys) {
        for (const model of models) {
            const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
            const res = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': effectiveKey,
                },
                body: JSON.stringify({
                    contents: [{ role: 'user', parts }],
                    generationConfig: {
                        temperature: 0.4,
                        maxOutputTokens,
                        responseMimeType: 'application/json',
                    },
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                lastError = ((_a = data === null || data === void 0 ? void 0 : data.error) === null || _a === void 0 ? void 0 : _a.message) || `HTTP ${res.status}`;
                continue;
            }
            const rawText = ((_f = (_e = (_d = (_c = (_b = data === null || data === void 0 ? void 0 : data.candidates) === null || _b === void 0 ? void 0 : _b[0]) === null || _c === void 0 ? void 0 : _c.content) === null || _d === void 0 ? void 0 : _d.parts) === null || _e === void 0 ? void 0 : _e[0]) === null || _f === void 0 ? void 0 : _f.text) || '';
            const cleaned = rawText
                .replace(/^```json\s*/i, '')
                .replace(/^```\s*/i, '')
                .replace(/```\s*$/i, '')
                .trim();
            return JSON.parse(cleaned);
        }
    }
    throw new Error(lastError);
}
exports.callGeminiJson = callGeminiJson;
function formatReportForWhatsApp(report, slug, tenantId) {
    const details = report.eventDetails || {};
    const detailsLines = [
        details.date ? `תאריך: ${details.date}` : '',
        details.time ? `שעה: ${details.time}` : '',
        details.location ? `מיקום: ${details.location}` : '',
        details.price ? `מחיר: ${details.price}` : '',
        details.audience ? `קהל יעד: ${details.audience}` : '',
    ]
        .filter(Boolean)
        .join('\n');
    const highlights = (report.highlights || [])
        .slice(0, 5)
        .map((h) => `- ${h.title}${h.description ? `: ${h.description}` : ''}`)
        .join('\n');
    const formPlan = report.formPlan || {};
    const host = tenantId && tenantId !== '_master' ? `${tenantId}.kosun.pro` : 'kosun.pro';
    return [
        `*דוח עמוד נחיתה מוכן לעריכה:*`,
        `*כותרת:* ${report.title || ''}`,
        report.subtitle ? `*תת-כותרת:* ${report.subtitle}` : '',
        report.description ? `\n${report.description}` : '',
        detailsLines ? `\n*פרטים מרכזיים:*\n${detailsLines}` : '',
        highlights ? `\n*יתרונות ודגשים:*\n${highlights}` : '',
        `\n*טופס משולב:* ${formPlan.formTitle || 'טופס הרשמה'} (${[
            formPlan.includeTickets ? 'כרטיסים' : '',
            formPlan.includeCoupons ? 'קופונים' : '',
            formPlan.includePayment ? 'סליקה' : '',
        ]
            .filter(Boolean)
            .join(', ') || 'לידים'})`,
        `*כתובת מתוכננת (תיווצר רק לאחר שתכתוב "אשר"):* https://${host}/p/${slug}`,
        `\n*מה תרצה לעשות עכשיו?*`,
        `- כתוב הוראות עריכה ודיוק (למשל: "שנה כותרת ל...", "הוסף קוד קופון VIP20")`,
        `- שלח תמונה נוספת אם תרצה להחליף את תמונת ה-Hero`,
        `- כתוב *"אשר"* או *"צור דף"* כדי לבנות את העמוד מכמה אזורים + הטופס ב-KOSWEB`,
        `- כתוב *"בטל"* לביטול`,
    ]
        .filter(Boolean)
        .join('\n');
}
/**
 * Handles WhatsApp Green API flyer -> report -> refine -> KOSAI HTML + SmartForm flow for authorized admins.
 * Returns true if the message was handled by this flow, false to fall through to normal bot logic.
 */
async function handleWhatsAppFlyerLanding(input) {
    var _a, _b, _c, _d, _e;
    const { db, tenantId, targetChatId, normPhone, cleanDigits, messageText, fileData, apiKeys, geminiKey, greenApiInstanceId, greenApiToken, logStep, } = input;
    const trimmed = (messageText || '').trim();
    const lower = trimmed.toLowerCase();
    const sessionRef = db
        .collection('wa_flyer_landing_sessions')
        .doc(`${tenantId}_${cleanDigits}`);
    const sessionSnap = await sessionRef.get();
    const sessionExists = sessionSnap.exists;
    const sessionData = sessionExists ? sessionSnap.data() : null;
    const isSessionFresh = sessionData &&
        typeof sessionData.updatedAtMs === 'number' &&
        Date.now() - sessionData.updatedAtMs < 60 * 60 * 1000;
    const isStartTrigger = /^קושאן[\s,:-]+(צריך|צור\s*לי|תכין\s*לי|בנה\s*לי)?\s*(עמוד|דף)\s+נחיתה/.test(lower);
    if (!isSessionFresh && !isStartTrigger) {
        return false;
    }
    const { isMaster, authorized, tenants: scopedTenants } = await resolveSenderTenantScope(db, normPhone, apiKeys);
    if (logStep) {
        await logStep('FlyerLanding: Auth Check', {
            tenantId,
            normPhone,
            authorized,
            isMaster,
            scopedTenantsCount: scopedTenants.length,
            isStartTrigger,
            isSessionFresh,
            sessionStage: (sessionData === null || sessionData === void 0 ? void 0 : sessionData.stage) || null,
        });
    }
    if (!authorized) {
        return false;
    }
    // Cancel command
    if (isSessionFresh && /^(בטל|ביטול|סגור)$/.test(lower)) {
        await sessionRef.delete();
        await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, 'תהליך בניית עמוד הנחיתה בוטל.');
        return true;
    }
    const processFlyerAndSendReport = async (params) => {
        const { effectiveTenantId, promptText, mediaFile } = params;
        await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, 'קיבלתי את הפלייר וההנחיות. מפיק דוח אפיון מפורט לעמוד נחיתה...');
        let storedMedia;
        if (mediaFile === null || mediaFile === void 0 ? void 0 : mediaFile.downloadUrl) {
            storedMedia = await downloadAndStoreMedia(mediaFile.downloadUrl, effectiveTenantId, mediaFile.fileName, mediaFile.mimeType);
        }
        const takenSlugs = await fetchExistingKosWebSlugs(db, effectiveTenantId);
        const reportPrompt = `אתה אדריכל דפי נחיתה במערכת KOSAI.
המנהל שלח פלייר והנחיות בוואטסאפ: "${promptText || 'צור דוח לעמוד נחיתה ממיר מהפלייר'}".
סלאגים תפוסים שאסור להשתמש בהם: [${Array.from(takenSlugs).slice(0, 50).join(', ')}].
החזר JSON תקני בלבד (ללא אימוג'ים):
{
  "title": "כותרת ראשית",
  "subtitle": "תת-כותרת",
  "description": "תיאור מלא",
  "ctaText": "טקסט לכפתור הרשמה",
  "suggestedSlug": "unique-english-slug",
  "eventDetails": { "date": "", "time": "", "location": "", "price": "", "audience": "", "contactInfo": "" },
  "highlights": [{ "title": "נקודה", "description": "פירוט" }],
  "faqs": [{ "question": "שאלה", "answer": "תשובה" }],
  "designDirection": { "primaryColor": "#f59e0b", "secondaryColor": "#6366f1", "backgroundColor": "#090a0f", "textColor": "#f8fafc", "visualStyle": "יוקרתי" },
  "formPlan": { "formTitle": "טופס הרשמה", "formCategory": "אירועים", "includeTickets": false, "includeCoupons": false, "includePayment": false, "suggestedStepsSummary": ["שם מלא", "טלפון נייד", "דוא\"ל"] }
}`;
        const report = await callGeminiJson(geminiKey, reportPrompt, storedMedia, db);
        const uniqueSlug = ensureUniqueSlug(report.suggestedSlug || report.title, takenSlugs);
        const heroImageUrl = storedMedia && storedMedia.mimeType.startsWith('image/') ? storedMedia.publicUrl : '';
        if (heroImageUrl)
            report.heroImageUrl = heroImageUrl;
        await sessionRef.set({
            stage: 'report_ready',
            tenantId,
            targetTenantId: effectiveTenantId,
            report,
            slug: uniqueSlug,
            heroImageUrl,
            flyerPreviewUrl: (storedMedia === null || storedMedia === void 0 ? void 0 : storedMedia.publicUrl) || '',
            cleanedFlyerDone: false,
            createdFromScratch: !storedMedia,
            updatedAtMs: Date.now(),
        });
        await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, formatReportForWhatsApp(report, uniqueSlug, effectiveTenantId));
    };
    try {
        // STEP 0: Start trigger -> ask tenant first if Master OR admin owns >1 tenant; skip question if admin owns 1 tenant
        if (isStartTrigger) {
            const needsTenantSelection = isMaster || scopedTenants.length > 1;
            if (needsTenantSelection && scopedTenants.length > 0) {
                await sessionRef.set({
                    stage: 'awaiting_tenant',
                    tenantId,
                    availableTenants: scopedTenants,
                    pendingFileData: (fileData === null || fileData === void 0 ? void 0 : fileData.downloadUrl) ? fileData : null,
                    pendingText: trimmed || '',
                    updatedAtMs: Date.now(),
                });
                await sendGreenApiTenantButtons(greenApiInstanceId, greenApiToken, targetChatId, 'באיזה טננט תרצה שנפתח את העמוד?', scopedTenants);
                return true;
            }
            // Single-tenant manager: skip tenant question and proceed directly under their tenant
            const singleTenantId = ((_a = scopedTenants[0]) === null || _a === void 0 ? void 0 : _a.id) || tenantId;
            if (fileData === null || fileData === void 0 ? void 0 : fileData.downloadUrl) {
                await processFlyerAndSendReport({
                    effectiveTenantId: singleTenantId,
                    promptText: trimmed,
                    mediaFile: fileData,
                });
                return true;
            }
            await sessionRef.set({
                stage: 'awaiting_flyer',
                tenantId,
                targetTenantId: singleTenantId,
                updatedAtMs: Date.now(),
            });
            await sendGreenApiTenantButtons(greenApiInstanceId, greenApiToken, targetChatId, 'אין בעיה בוס! איך נתחיל לבנות את העמוד?', [
                { id: 'has_flyer', label: 'יש לי פלייר' },
                { id: 'from_scratch', label: 'צור מ-0 (ללא פלייר)' },
            ], 'flyermode:');
            return true;
        }
        // STEP 0.5: User clicked a tenant button / poll option or typed tenant name/number
        if (isSessionFresh && (sessionData === null || sessionData === void 0 ? void 0 : sessionData.stage) === 'awaiting_tenant') {
            const options = Array.isArray(sessionData.availableTenants) && sessionData.availableTenants.length > 0
                ? sessionData.availableTenants
                : scopedTenants;
            const matched = matchSelectedTenant(trimmed, options);
            if (!matched) {
                await sendGreenApiTenantButtons(greenApiInstanceId, greenApiToken, targetChatId, 'לא זיהיתי את הטננט שנבחר. באיזה טננט תרצה שנפתח את העמוד?', options);
                return true;
            }
            if ((_b = sessionData.pendingFileData) === null || _b === void 0 ? void 0 : _b.downloadUrl) {
                await processFlyerAndSendReport({
                    effectiveTenantId: matched.id,
                    promptText: sessionData.pendingText || '',
                    mediaFile: sessionData.pendingFileData,
                });
                return true;
            }
            await sessionRef.set({
                stage: 'awaiting_flyer',
                tenantId,
                targetTenantId: matched.id,
                updatedAtMs: Date.now(),
            });
            await sendGreenApiTenantButtons(greenApiInstanceId, greenApiToken, targetChatId, `מעולה, נמשיך תחת *${matched.label}*.\nאיך נתחיל לבנות את העמוד?`, [
                { id: 'has_flyer', label: 'יש לי פלייר' },
                { id: 'from_scratch', label: 'צור מ-0 (ללא פלייר)' },
            ], 'flyermode:');
            return true;
        }
        const effectiveTenantId = (sessionData === null || sessionData === void 0 ? void 0 : sessionData.targetTenantId) ||
            (scopedTenants.length === 1 && !isMaster ? scopedTenants[0].id : tenantId);
        // CASE A: Admin sends flyer/instructions or clicks mode button while in awaiting_flyer
        if (isSessionFresh && (sessionData === null || sessionData === void 0 ? void 0 : sessionData.stage) === 'awaiting_flyer') {
            if (!(fileData === null || fileData === void 0 ? void 0 : fileData.downloadUrl) &&
                (trimmed === 'flyermode:from_scratch' ||
                    /^(צור מ-0|צור מ0|מ-0|מ0|ללא פלייר|אין לי פלייר)/.test(lower))) {
                await sessionRef.set({
                    stage: 'awaiting_scratch_details',
                    updatedAtMs: Date.now(),
                }, { merge: true });
                await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, 'בשמחה! ספר לי בקצרה על העמוד שנבנה מ-0:\nמה הנושא או שם האירוע/השירות, למי הוא מיועד, תאריך/שעה/מיקום/מחיר (אם יש), ומה תרצה שהגולש יעשה (הרשמה/תשלום).\n\nבסיום אפיק לך גם *פלייר מעוצב לשיתוף* וגם *עמוד נחיתה חדש*!');
                return true;
            }
            if (!(fileData === null || fileData === void 0 ? void 0 : fileData.downloadUrl) &&
                (trimmed === 'flyermode:has_flyer' || /^(יש לי פלייר|אעלה פלייר)$/.test(lower))) {
                await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, 'מצוין! שלח לי עכשיו את הפלייר (תמונה או PDF) ואפשר לצרף גם הערות.');
                return true;
            }
            if (!(fileData === null || fileData === void 0 ? void 0 : fileData.downloadUrl) && !trimmed) {
                return false;
            }
            await processFlyerAndSendReport({
                effectiveTenantId,
                promptText: trimmed,
                mediaFile: fileData,
            });
            return true;
        }
        // CASE A2: Admin describes the page from scratch -> generate report
        if (isSessionFresh && (sessionData === null || sessionData === void 0 ? void 0 : sessionData.stage) === 'awaiting_scratch_details') {
            if (!trimmed && !(fileData === null || fileData === void 0 ? void 0 : fileData.downloadUrl))
                return false;
            await processFlyerAndSendReport({
                effectiveTenantId,
                promptText: trimmed,
                mediaFile: fileData,
            });
            return true;
        }
        // CASE B: Active session -> Approve & Generate Multi-Section Page + Form with KOSAI
        if (sessionData.stage === 'report_ready' &&
            /^(אשר|אישור|צור דף|בנה דף|פרסם|קדימה)$/.test(lower)) {
            await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, 'שולח ל-KOSAI לבניית תבנית מרובת-אזורים ב-KOSWEB + הטופס החכם...');
            let finalHeroImageUrl = sessionData.heroImageUrl || '';
            let designedFlyerToSendUrl = '';
            if (!finalHeroImageUrl && sessionData.createdFromScratch) {
                const scratchMedia = await generateDesignedFlyerFromScratch(geminiKey, sessionData.report, effectiveTenantId, db);
                if (scratchMedia) {
                    designedFlyerToSendUrl = scratchMedia.designedFlyerUrl;
                    finalHeroImageUrl = scratchMedia.cleanBackdropUrl;
                }
            }
            else if (finalHeroImageUrl && !sessionData.cleanedFlyerDone) {
                try {
                    const imgResp = await fetch(finalHeroImageUrl);
                    if (imgResp.ok) {
                        const imgBuf = Buffer.from(await imgResp.arrayBuffer());
                        const imgMime = (imgResp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
                        if (imgMime.startsWith('image/')) {
                            const cleanedBgUrl = await cleanFlyerTextWithGemini(geminiKey, { base64: imgBuf.toString('base64'), mimeType: imgMime }, effectiveTenantId, db);
                            if (cleanedBgUrl) {
                                finalHeroImageUrl = cleanedBgUrl;
                            }
                        }
                    }
                }
                catch (cleanErr) {
                    console.warn('[waFlyerLanding] Deferred flyer clean notice:', cleanErr);
                }
            }
            const takenSlugs = await fetchExistingKosWebSlugs(db, effectiveTenantId);
            const finalSlug = ensureUniqueSlug(sessionData.slug || ((_c = sessionData.report) === null || _c === void 0 ? void 0 : _c.title), takenSlugs);
            const result = await generateAndPersistLanding({
                db,
                tenantId: effectiveTenantId,
                geminiKey,
                report: sessionData.report,
                refinements: '',
                slug: finalSlug,
                heroImageUrl: finalHeroImageUrl,
                flyerPreviewUrl: designedFlyerToSendUrl || sessionData.flyerPreviewUrl || '',
            });
            await sessionRef.set({
                stage: 'published',
                targetTenantId: effectiveTenantId,
                slug: finalSlug,
                heroImageUrl: finalHeroImageUrl,
                flyerPreviewUrl: designedFlyerToSendUrl || sessionData.flyerPreviewUrl || '',
                cleanedFlyerDone: true,
                pageId: result.pageId,
                formId: result.formId,
                sections: result.sections,
                updatedAtMs: Date.now(),
            }, { merge: true });
            if (designedFlyerToSendUrl) {
                await sendGreenApiFileByUrl(greenApiInstanceId, greenApiToken, targetChatId, designedFlyerToSendUrl, `flyer_${finalSlug}.png`, `הנה הפלייר המעוצב שלך לשיתוף עבור *${((_d = sessionData.report) === null || _d === void 0 ? void 0 : _d.title) || finalSlug}*`).catch((err) => console.warn('[waFlyerLanding] send designed flyer notice:', err));
            }
            const host = effectiveTenantId && effectiveTenantId !== '_master'
                ? `${effectiveTenantId}.kosun.pro`
                : 'kosun.pro';
            await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, `העמוד מרובה-האזורים והטופס פורסמו בהצלחה ב-KOSWEB!\n\n*קישור חי:* https://${host}/p/${finalSlug}\n\nניתן לערוך כל אזור בעורך העמודים, או לשלוח לי כאן הודעת תיקון ואעדכן מיד.`);
            return true;
        }
        // CASE C: Active session -> Refine Report or Update Published Page
        if (sessionData.stage === 'report_ready') {
            let nextHeroUrl = sessionData.heroImageUrl || '';
            if (fileData === null || fileData === void 0 ? void 0 : fileData.downloadUrl) {
                const stored = await downloadAndStoreMedia(fileData.downloadUrl, effectiveTenantId, fileData.fileName, fileData.mimeType);
                if (stored.mimeType.startsWith('image/')) {
                    nextHeroUrl = stored.publicUrl;
                }
            }
            let updatedReport = sessionData.report;
            let nextSlug = sessionData.slug;
            if (trimmed) {
                const refinePrompt = `עדכן את דוח עמוד הנחיתה הבא לפי הוראות המנהל:
הדוח הנוכחי:
${JSON.stringify(sessionData.report, null, 2)}

הוראות המנהל: "${trimmed}"
החזר JSON תקני בלבד באותו מבנה בדיוק (ללא אימוג'ים).`;
                updatedReport = await callGeminiJson(geminiKey, refinePrompt, undefined, db);
                if (nextHeroUrl)
                    updatedReport.heroImageUrl = nextHeroUrl;
                if (updatedReport.suggestedSlug && updatedReport.suggestedSlug !== ((_e = sessionData.report) === null || _e === void 0 ? void 0 : _e.suggestedSlug)) {
                    const takenSlugs = await fetchExistingKosWebSlugs(db, effectiveTenantId);
                    nextSlug = ensureUniqueSlug(updatedReport.suggestedSlug, takenSlugs);
                }
            }
            else if (nextHeroUrl) {
                updatedReport = Object.assign(Object.assign({}, updatedReport), { heroImageUrl: nextHeroUrl });
            }
            await sessionRef.set({
                report: updatedReport,
                slug: nextSlug,
                heroImageUrl: nextHeroUrl,
                updatedAtMs: Date.now(),
            }, { merge: true });
            await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, formatReportForWhatsApp(updatedReport, nextSlug, effectiveTenantId));
            return true;
        }
        if (sessionData.stage === 'published') {
            let nextHeroUrl = sessionData.heroImageUrl || '';
            if (fileData === null || fileData === void 0 ? void 0 : fileData.downloadUrl) {
                const stored = await downloadAndStoreMedia(fileData.downloadUrl, effectiveTenantId, fileData.fileName, fileData.mimeType);
                if (stored.mimeType.startsWith('image/')) {
                    nextHeroUrl = stored.publicUrl;
                }
            }
            await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, 'מעדכן את אזורי העמוד והטופס ב-KOSWEB לפי ההנחיה החדשה...');
            const result = await generateAndPersistLanding({
                db,
                tenantId: effectiveTenantId,
                geminiKey,
                report: sessionData.report,
                refinements: trimmed || 'שלב את תמונת ה-Hero החדשה באזור העליון',
                existingSections: sessionData.sections,
                slug: sessionData.slug,
                existingPageId: sessionData.pageId,
                existingFormId: sessionData.formId,
                heroImageUrl: nextHeroUrl,
                flyerPreviewUrl: sessionData.flyerPreviewUrl || '',
            });
            await sessionRef.set({
                heroImageUrl: nextHeroUrl,
                sections: result.sections,
                updatedAtMs: Date.now(),
            }, { merge: true });
            const host = effectiveTenantId && effectiveTenantId !== '_master'
                ? `${effectiveTenantId}.kosun.pro`
                : 'kosun.pro';
            await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, `העמוד עודכן בהצלחה!\n*קישור חי:* https://${host}/p/${sessionData.slug}`);
            return true;
        }
    }
    catch (err) {
        console.error('[waFlyerLanding] Error:', err);
        await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, `חלה שגיאה בתהליך: ${(err === null || err === void 0 ? void 0 : err.message) || 'שגיאה לא צפויה'}`);
        return true;
    }
    return false;
}
exports.handleWhatsAppFlyerLanding = handleWhatsAppFlyerLanding;
async function publishSeoDualHeroImages(params) {
    const { sourceUrl, tenantId, focusSlug, altDescription } = params;
    if (!sourceUrl)
        return null;
    try {
        const resp = await fetch(sourceUrl);
        if (!resp.ok)
            return null;
        const rawBuf = Buffer.from(await resp.arrayBuffer());
        const effTenant = tenantId && tenantId !== '_master' ? tenantId : '_master';
        const cleanFocus = sanitizeSlug(focusSlug) || 'landing-hero';
        const shortId = Date.now().toString().slice(-5);
        const bucket = admin.storage().bucket(STORAGE_BUCKET);
        // 1. Lightweight WebP for fast page display
        const webpBuf = await sharp(rawBuf)
            .resize({ width: 1280, withoutEnlargement: true })
            .webp({ quality: 82 })
            .toBuffer();
        const webpPath = `tenants/${effTenant}/media/${cleanFocus}-${shortId}.webp`;
        const webpRef = bucket.file(webpPath);
        await webpRef.save(webpBuf, {
            metadata: {
                contentType: 'image/webp',
                metadata: { alt: altDescription, focusKeyword: cleanFocus },
            },
        });
        await webpRef.makePublic().catch(() => { });
        // 2. Lightweight 1200x630 JPG for OpenGraph (WhatsApp / Facebook link preview)
        const ogJpgBuf = await sharp(rawBuf)
            .resize(1200, 630, { fit: 'cover', position: 'center' })
            .jpeg({ quality: 78, mozjpeg: true })
            .toBuffer();
        const ogPath = `tenants/${effTenant}/media/${cleanFocus}-${shortId}-og.jpg`;
        const ogRef = bucket.file(ogPath);
        await ogRef.save(ogJpgBuf, {
            metadata: {
                contentType: 'image/jpeg',
                metadata: { alt: altDescription, focusKeyword: cleanFocus, role: 'og_image' },
            },
        });
        await ogRef.makePublic().catch(() => { });
        return {
            webpUrl: `https://storage.googleapis.com/${STORAGE_BUCKET}/${webpPath}`,
            ogJpgUrl: `https://storage.googleapis.com/${STORAGE_BUCKET}/${ogPath}`,
        };
    }
    catch (err) {
        console.warn('[waFlyerLanding] publishSeoDualHeroImages notice:', err);
        return null;
    }
}
async function fetchTenantAssetsForAi(db, tenantId) {
    const effTenant = tenantId && tenantId !== '_master' ? tenantId : '_master';
    const iconNames = [];
    const mediaItems = [];
    try {
        const iconsSnap = await db.collection('tenants').doc(effTenant).collection('brand_icons').limit(25).get();
        iconsSnap.forEach((d) => {
            var _a, _b;
            const n = String(((_a = d.data()) === null || _a === void 0 ? void 0 : _a.name) || ((_b = d.data()) === null || _b === void 0 ? void 0 : _b.iconName) || d.id).trim();
            if (n)
                iconNames.push(n);
        });
    }
    catch (_a) { }
    for (const colName of ['media_items', 'cloud_store_media']) {
        if (mediaItems.length >= 10)
            break;
        try {
            const mSnap = await db.collection('tenants').doc(effTenant).collection(colName).limit(10).get();
            mSnap.forEach((d) => {
                const data = d.data() || {};
                const url = String(data.url || data.downloadUrl || '').trim();
                if (url && !mediaItems.some((m) => m.url === url)) {
                    mediaItems.push({
                        id: d.id,
                        name: String(data.name || data.title || data.description || d.id).slice(0, 60),
                        url,
                    });
                }
            });
        }
        catch (_b) { }
    }
    return { iconNames, mediaItems };
}
async function generateAndPersistLanding(params) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    const { db, tenantId, geminiKey, report, refinements, existingSections, slug, existingPageId, existingFormId, heroImageUrl, } = params;
    const design = (report === null || report === void 0 ? void 0 : report.designDirection) || {};
    const primaryColor = design.primaryColor || '#0f5c66';
    const backgroundColor = design.backgroundColor || '#fdf9ef';
    const textColor = design.textColor || '#0f172a';
    const effTenant = tenantId && tenantId !== '_master' ? tenantId : '_master';
    const [{ iconNames, mediaItems }, tenantDoc] = await Promise.all([
        fetchTenantAssetsForAi(db, effTenant),
        db.collection('tenants').doc(effTenant).get().catch(() => null),
    ]);
    const companyName = String(((_a = tenantDoc === null || tenantDoc === void 0 ? void 0 : tenantDoc.data()) === null || _a === void 0 ? void 0 : _a.displayName) || ((_b = tenantDoc === null || tenantDoc === void 0 ? void 0 : tenantDoc.data()) === null || _b === void 0 ? void 0 : _b.name) || (effTenant === '_master' ? 'KOSUN' : effTenant)).trim();
    const aiPrompt = `אתה KOSAI – מעצב דפי נחיתה 2026 ואדריכל טפסים חכמים (KSF) ו-SEO של KOSWEB עבור "${companyName}".
הדוח הערוך: ${JSON.stringify(report, null, 2)}
${heroImageUrl ? `תמונה זמינה: ${heroImageUrl}` : ''}
${mediaItems.length > 0 ? `מדיה קיימת ב-KOSCLOUD של הטננט: ${JSON.stringify(mediaItems.slice(0, 8))}` : ''}
${iconNames.length > 0 ? `אייקונים זמינים בקולקציית המותג: [${iconNames.join(', ')}]` : ''}
${refinements ? `דיוקים נוספים מהמנהל: "${refinements}"` : ''}
${existingSections ? `קונפיגורציה קודמת לעדכון:\n${JSON.stringify(existingSections).slice(0, 6000)}` : ''}

משימתך: להפיק תוכן שיווקי ממוקד ומבנה לאזור החדש ("editorialLanding") + טופס KFS + נתוני SEO מלאים.
אסור להשתמש באימוג'ים.

החזר JSON תקני בלבד:
{
  "editorialConfig": {
    "mode": "landing|article|field_update",
    "archetype": "conversion_split|editorial_article|field_journal|hero_immersive",
    "stylePreset": "standard|feminine|masculine|spiritual|sharp|analytical",
    "badge": "תגית קצרה וממוקדת",
    "headline": "כותרת ראשית חדה וממירה",
    "subtitle": "תת-כותרת ערך ברורה",
    "bodyText": "2-3 פסקאות קצרות של תוכן שיווקי/עיתונאי משכנע בעברית טבעית",
    "publishDate": "תאריך אם קיים",
    "timeLabel": "שעה אם קיימת",
    "locationLabel": "מיקום אם קיים",
    "priceLabel": "עלות / כניסה",
    "ctaText": "לשמירת מקום והרשמה",
    "selectedKoscloudMediaUrl": "אם מתאימה תמונה מתוך המדיה של הטננט, החזר URL שלה, אחרת ריק",
    "highlights": [
      { "id": "hl_1", "title": "יתרון / נקודה", "description": "הסבר קצר ומניע", "iconName": "שם אייקון מהרשימה" }
    ],
    "semanticStyle": {
      "primaryColor": "${primaryColor}",
      "accentColor": "${design.secondaryColor || '#d4a24c'}",
      "surfaceColor": "${backgroundColor}",
      "cardBgColor": "#ffffff",
      "textColor": "${textColor}",
      "frameBorderColor": "${design.secondaryColor || '#cbd5e1'}"
    }
  },
  "seo": {
    "focusSlug": "short-english-focus-keyword-slug",
    "metaTitle": "כותרת SEO ממוקדת | ${companyName}",
    "metaDescription": "תיאור מטא שיווקי נקי באורך 120-155 תווים ללא כוכביות",
    "keywords": ["מילת מפתח 1", "מילת מפתח 2", "מילת מפתח 3", "מילת מפתח 4", "מילת מפתח 5"],
    "heroImageAlt": "תיאור מדויק של התמונה בעברית הכולל את מילת המיקוד"
  },
  "form": {
    "title": "כותרת הטופס",
    "description": "תיאור קצר",
    "category": "דפי נחיתה",
    "tone": "executive_luxury",
    "steps": [
      { "id": "step_1", "order": 1, "title": "מהו שמך המלא?", "fieldType": "text", "iconName": "User", "required": true, "mappingKey": "kosun_crm_name" }
    ],
    "completion": { "title": "תודה רבה!", "subtitle": "פרטיך נקלטו בהצלחה.", "iconName": "CheckCircle2", "showRedirectButton": false }
  }
}`;
    const generated = await callGeminiJson(geminiKey, aiPrompt, undefined, db);
    const now = new Date().toISOString();
    const formId = existingFormId || `form_lp_${Date.now()}`;
    const formsColl = db.collection('tenants').doc(effTenant).collection('mod_forms');
    const rawForm = generated.form || {};
    const formDoc = {
        id: formId,
        title: rawForm.title || ((_c = report === null || report === void 0 ? void 0 : report.formPlan) === null || _c === void 0 ? void 0 : _c.formTitle) || (report === null || report === void 0 ? void 0 : report.title) || 'טופס הרשמה',
        slug: `${slug}-form`,
        description: rawForm.description || (report === null || report === void 0 ? void 0 : report.subtitle) || '',
        category: rawForm.category || 'דפי נחיתה',
        tone: rawForm.tone || 'executive_luxury',
        steps: Array.isArray(rawForm.steps) ? rawForm.steps : [],
        completion: rawForm.completion || {
            title: 'תודה רבה! ההרשמה התקבלה',
            subtitle: 'פרטיך נקלטו בהצלחה.',
            iconName: 'CheckCircle2',
            showRedirectButton: false,
        },
        status: 'published',
        isCrmSyncEnabled: true,
        crmDefaultTags: ['דף נחיתה וואטסאפ', (report === null || report === void 0 ? void 0 : report.title) || 'KSF'],
        createdAt: now,
        updatedAt: now,
        createdBy: 'KOSAI WhatsApp Agent',
    };
    await formsColl.doc(formId).set(formDoc, { merge: true });
    const e = generated.editorialConfig || {};
    const seo = generated.seo || {};
    const focusSlug = sanitizeSlug(seo.focusSlug || slug) || slug;
    const heroAlt = String(seo.heroImageAlt || e.headline || (report === null || report === void 0 ? void 0 : report.title) || '').trim();
    const chosenSourceImage = heroImageUrl || String(e.selectedKoscloudMediaUrl || '').trim();
    let webpHeroUrl = chosenSourceImage;
    let ogJpgUrl = chosenSourceImage;
    if (chosenSourceImage) {
        const dual = await publishSeoDualHeroImages({
            sourceUrl: chosenSourceImage,
            tenantId: effTenant,
            focusSlug,
            altDescription: heroAlt,
        });
        if (dual) {
            webpHeroUrl = dual.webpUrl;
            ogJpgUrl = dual.ogJpgUrl;
        }
    }
    const editorialSecId = `sec_editorialLanding_${Date.now()}`;
    const editorialSection = {
        id: editorialSecId,
        type: 'editorialLanding',
        visible: true,
        anchorId: 'editorial-landing',
        mode: e.mode || 'landing',
        archetype: e.archetype || 'conversion_split',
        stylePreset: e.stylePreset || 'standard',
        widthMode: 'boxed',
        semanticStyle: e.semanticStyle || {
            primaryColor,
            accentColor: design.secondaryColor || '#d4a24c',
            surfaceColor: backgroundColor,
            cardBgColor: '#ffffff',
            textColor,
            frameBorderColor: design.secondaryColor || '#cbd5e1',
        },
        badge: e.badge || ((_d = report === null || report === void 0 ? void 0 : report.eventDetails) === null || _d === void 0 ? void 0 : _d.date) || '',
        headline: e.headline || (report === null || report === void 0 ? void 0 : report.title) || 'דף נחיתה',
        subtitle: e.subtitle || (report === null || report === void 0 ? void 0 : report.subtitle) || '',
        bodyText: e.bodyText || (report === null || report === void 0 ? void 0 : report.description) || '',
        publishDate: e.publishDate || ((_e = report === null || report === void 0 ? void 0 : report.eventDetails) === null || _e === void 0 ? void 0 : _e.date) || '',
        timeLabel: e.timeLabel || ((_f = report === null || report === void 0 ? void 0 : report.eventDetails) === null || _f === void 0 ? void 0 : _f.time) || '',
        locationLabel: e.locationLabel || ((_g = report === null || report === void 0 ? void 0 : report.eventDetails) === null || _g === void 0 ? void 0 : _g.location) || '',
        priceLabel: e.priceLabel || ((_h = report === null || report === void 0 ? void 0 : report.eventDetails) === null || _h === void 0 ? void 0 : _h.price) || '',
        ctaText: e.ctaText || (report === null || report === void 0 ? void 0 : report.ctaText) || 'לשמירת מקום והרשמה',
        heroImageUrl: webpHeroUrl || '',
        heroImageAlt: heroAlt,
        backdropImageUrl: webpHeroUrl || '',
        backdropOpacity: 0.14,
        highlights: Array.isArray(e.highlights) ? e.highlights : [],
        mediaGallery: [],
        formId,
        showEmbeddedForm: true,
        formTitle: formDoc.title,
        formSubtitle: formDoc.description,
        submitButtonText: e.ctaText || (report === null || report === void 0 ? void 0 : report.ctaText) || 'שליחה והרשמה',
    };
    const normalizedSections = [editorialSection];
    const pageId = existingPageId || `page_${Date.now()}`;
    const pagesColl = db.collection('tenants').doc(effTenant).collection('kos_web_ai_documents');
    const cleanMetaDesc = String(seo.metaDescription || e.subtitle || (report === null || report === void 0 ? void 0 : report.description) || '')
        .replace(/[*_`#]+/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 160);
    await pagesColl.doc(pageId).set({
        pageId,
        slug,
        pageTitle: editorialSection.headline,
        description: (report === null || report === void 0 ? void 0 : report.description) || '',
        published: true,
        isHomePage: false,
        category: editorialSection.mode === 'article' ? 'כתבות ומידע' : editorialSection.mode === 'field_update' ? 'עדכונים מהשטח' : 'דפי נחיתה',
        sectionOrder: [editorialSecId],
        sections: {
            [editorialSecId]: editorialSection,
        },
        globalSettings: {
            theme: editorialSection.stylePreset || 'standard',
            primaryColor: editorialSection.semanticStyle.primaryColor || primaryColor,
            backgroundColor: editorialSection.semanticStyle.surfaceColor || backgroundColor,
            textColor: editorialSection.semanticStyle.textColor || textColor,
            fontFamily: 'Heebo',
        },
        seoSettings: Object.assign(Object.assign({ title: String(seo.metaTitle || `${editorialSection.headline} | ${companyName}`).trim(), description: cleanMetaDesc, keywords: Array.isArray(seo.keywords) ? seo.keywords.filter(Boolean).slice(0, 8) : [] }, (ogJpgUrl ? { ogImage: ogJpgUrl } : {})), { googleAuditRecommendations: [] }),
        createdAt: now,
        updatedAt: now,
        createdBy: 'KOSAI WhatsApp Agent',
    }, { merge: true });
    return { pageId, formId, sections: normalizedSections };
}
//# sourceMappingURL=whatsappFlyerLanding.js.map