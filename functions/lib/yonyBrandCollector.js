"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateAndSaveBrandCopyVoice = exports.saveBrandServices = exports.saveBrandVibeImage = exports.generateAndSaveBrandLogoSvg = exports.saveBrandLogoFromUrl = exports.computeBrandCompleteness = void 0;
const admin = require("firebase-admin");
const generative_ai_1 = require("@google/generative-ai");
const crypto = require("crypto");
const STORAGE_BUCKET = 'glowmanage.firebasestorage.app';
async function computeBrandCompleteness(db, tenantId) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q;
    const [kosBrandSnap, defSnap, tenantSnap] = await Promise.all([
        db.doc(`tenants/${tenantId}/settings/kos_branding_dna`).get(),
        db.doc(`tenants/${tenantId}/brand_dna/default`).get(),
        db.collection('tenants').doc(tenantId).get(),
    ]);
    const kb = kosBrandSnap.exists ? kosBrandSnap.data() : {};
    const def = defSnap.exists ? defSnap.data() : {};
    const tenant = tenantSnap.exists ? tenantSnap.data() : {};
    const companyName = String(((_a = kb === null || kb === void 0 ? void 0 : kb.identity) === null || _a === void 0 ? void 0 : _a.companyName) || (def === null || def === void 0 ? void 0 : def.brandName) || (tenant === null || tenant === void 0 ? void 0 : tenant.companyName) || (tenant === null || tenant === void 0 ? void 0 : tenant.clientName) || tenantId).trim();
    const slogan = String(((_b = kb === null || kb === void 0 ? void 0 : kb.identity) === null || _b === void 0 ? void 0 : _b.slogan) || (def === null || def === void 0 ? void 0 : def.taglineHe) || '').trim();
    const primaryHex = String(((_c = kb === null || kb === void 0 ? void 0 : kb.designTokens) === null || _c === void 0 ? void 0 : _c.primaryColor) || ((_d = def === null || def === void 0 ? void 0 : def.palette) === null || _d === void 0 ? void 0 : _d.primaryHex) || '#4c1d95').trim();
    const secondaryHex = String(((_e = kb === null || kb === void 0 ? void 0 : kb.designTokens) === null || _e === void 0 ? void 0 : _e.secondaryColor) || ((_f = def === null || def === void 0 ? void 0 : def.palette) === null || _f === void 0 ? void 0 : _f.secondaryHex) || '#7c3aed').trim();
    const accentHex = String(((_g = kb === null || kb === void 0 ? void 0 : kb.designTokens) === null || _g === void 0 ? void 0 : _g.accentColor) || ((_h = def === null || def === void 0 ? void 0 : def.palette) === null || _h === void 0 ? void 0 : _h.accentHex) || '#d97706').trim();
    const logoUrl = String(((_j = kb === null || kb === void 0 ? void 0 : kb.identity) === null || _j === void 0 ? void 0 : _j.logoUrl) || '').trim();
    const vibeImages = Array.isArray((_k = kb === null || kb === void 0 ? void 0 : kb.identity) === null || _k === void 0 ? void 0 : _k.vibeImages) ? kb.identity.vibeImages.filter(Boolean) : [];
    const services = Array.isArray((_l = kb === null || kb === void 0 ? void 0 : kb.ecosystem) === null || _l === void 0 ? void 0 : _l.services) ? kb.ecosystem.services.filter(Boolean) : [];
    const powerWords = Array.isArray((_m = kb === null || kb === void 0 ? void 0 : kb.voice) === null || _m === void 0 ? void 0 : _m.powerWords) ? kb.voice.powerWords.filter(Boolean) : [];
    const objections = Array.isArray((_o = kb === null || kb === void 0 ? void 0 : kb.audience) === null || _o === void 0 ? void 0 : _o.commonObjections) ? kb.audience.commonObjections : [];
    const hasIdentity = Boolean(companyName && companyName !== tenantId && slogan);
    const hasColors = Boolean(((_p = kb === null || kb === void 0 ? void 0 : kb.designTokens) === null || _p === void 0 ? void 0 : _p.primaryColor) || ((_q = def === null || def === void 0 ? void 0 : def.palette) === null || _q === void 0 ? void 0 : _q.primaryHex));
    const hasLogo = Boolean(logoUrl);
    const hasLogoOrVibe = hasLogo || vibeImages.length > 0;
    const hasServices = services.length > 0;
    const hasVoiceAndFaq = powerWords.length > 0 && objections.length > 0;
    let scorePct = 0;
    if (hasIdentity)
        scorePct += 20;
    if (hasColors)
        scorePct += 20;
    if (hasLogoOrVibe)
        scorePct += 20;
    if (hasServices)
        scorePct += 20;
    if (hasVoiceAndFaq)
        scorePct += 20;
    const lines = [
        `📊 *מוכנות המותג של ${companyName}: ${scorePct}%*`,
        `${hasIdentity ? '✅' : '⬜'} שם העסק וסלוגן`,
        `${hasColors ? '✅' : '⬜'} צבעי המותג והאווירה`,
        `${hasLogo ? '✅' : '⬜'} לוגו (${vibeImages.length} תמונות אווירה בענן)`,
        `${hasServices ? '✅' : '⬜'} שירותים מרכזיים (${services.length})`,
        `${hasVoiceAndFaq ? '✅' : '⬜'} שפה, מילות כוח ושאלות נפוצות של לקוחות`,
    ];
    return {
        scorePct,
        companyName,
        hasIdentity,
        hasColors,
        hasLogoOrVibe,
        hasLogo,
        hasServices,
        hasVoiceAndFaq,
        primaryHex,
        secondaryHex,
        accentHex,
        slogan,
        summaryTextHe: lines.join('\n'),
    };
}
exports.computeBrandCompleteness = computeBrandCompleteness;
async function saveMediaAssetToCloud(db, tenantId, name, url, mimeType, tags) {
    const id = `brand_${Date.now()}`;
    const nowMs = Date.now();
    await db
        .collection('tenants')
        .doc(tenantId)
        .collection('sdo_media_items')
        .doc(id)
        .set({
        id,
        name,
        url,
        mimeType,
        type: 'image',
        tags,
        size: 24000,
        createdAt: nowMs,
        updatedAt: nowMs,
    });
}
async function saveBrandLogoFromUrl(db, tenantId, logoUrl, companyName) {
    const nowIso = new Date().toISOString();
    await Promise.all([
        saveMediaAssetToCloud(db, tenantId, `לוגו — ${companyName}`, logoUrl, 'image/png', ['לוגו', 'מיתוג']),
        db.doc(`tenants/${tenantId}/settings/kos_branding_dna`).set({
            identity: { logoUrl },
            updatedAt: nowIso,
            updatedAtIso: nowIso,
        }, { merge: true }),
    ]);
    const homeRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc('home');
    const homeSnap = await homeRef.get();
    if (homeSnap.exists) {
        await homeRef.set({
            globalSettings: { logoUrl },
            updatedAt: nowIso,
        }, { merge: true });
    }
}
exports.saveBrandLogoFromUrl = saveBrandLogoFromUrl;
async function generateAndSaveBrandLogoSvg(db, tenantId, companyName, primaryHex, secondaryHex, accentHex) {
    const cleanName = companyName.trim() || tenantId;
    const initials = cleanName
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0] || '')
        .join('')
        .toUpperCase() || 'K';
    const svg = [
        `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">`,
        `<defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">`,
        `<stop offset="0%" stop-color="${primaryHex}"/>`,
        `<stop offset="100%" stop-color="${secondaryHex}"/>`,
        `</linearGradient></defs>`,
        `<rect width="512" height="512" rx="112" fill="url(#g)"/>`,
        `<circle cx="256" cy="210" r="110" fill="none" stroke="${accentHex}" stroke-width="10" opacity="0.9"/>`,
        `<text x="256" y="236" text-anchor="middle" font-family="Arial, sans-serif" font-size="96" font-weight="bold" fill="#ffffff">${initials}</text>`,
        `<text x="256" y="405" text-anchor="middle" font-family="Arial, sans-serif" font-size="36" font-weight="bold" fill="#ffffff" opacity="0.95">${cleanName.slice(0, 18).replace(/[<>&"]/g, '')}</text>`,
        `</svg>`,
    ].join('');
    const token = crypto.randomUUID();
    const storagePath = `tenants/${tenantId}/branding/logo_${Date.now()}.svg`;
    const bucket = admin.storage().bucket(STORAGE_BUCKET);
    await bucket.file(storagePath).save(Buffer.from(svg, 'utf-8'), {
        metadata: {
            contentType: 'image/svg+xml',
            metadata: { firebaseStorageDownloadTokens: token },
        },
    });
    const encodedPath = encodeURIComponent(storagePath);
    const logoUrl = `https://firebasestorage.googleapis.com/v0/b/${STORAGE_BUCKET}/o/${encodedPath}?alt=media&token=${token}`;
    await saveBrandLogoFromUrl(db, tenantId, logoUrl, cleanName);
    return { logoUrl };
}
exports.generateAndSaveBrandLogoSvg = generateAndSaveBrandLogoSvg;
async function saveBrandVibeImage(db, tenantId, imageUrl) {
    var _a, _b, _c, _d;
    const nowIso = new Date().toISOString();
    const brandRef = db.doc(`tenants/${tenantId}/settings/kos_branding_dna`);
    const snap = await brandRef.get();
    const prev = Array.isArray((_b = (_a = snap.data()) === null || _a === void 0 ? void 0 : _a.identity) === null || _b === void 0 ? void 0 : _b.vibeImages)
        ? snap.data().identity.vibeImages
        : [];
    const nextImages = [imageUrl, ...prev.filter((u) => u !== imageUrl)].slice(0, 10);
    await Promise.all([
        saveMediaAssetToCloud(db, tenantId, `תמונת אווירה (${nextImages.length})`, imageUrl, 'image/jpeg', ['אווירה', 'מיתוג']),
        brandRef.set({
            identity: { vibeImages: nextImages },
            updatedAt: nowIso,
            updatedAtIso: nowIso,
        }, { merge: true }),
    ]);
    const homeRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc('home');
    const homeSnap = await homeRef.get();
    if (homeSnap.exists) {
        const hero = (_d = (_c = homeSnap.data()) === null || _c === void 0 ? void 0 : _c.sections) === null || _d === void 0 ? void 0 : _d['hero-1'];
        if (hero && !hero.bgImageUrl) {
            await homeRef.set({
                sections: {
                    'hero-1': Object.assign(Object.assign({}, hero), { bgImageUrl: imageUrl, imageUrl }),
                },
                updatedAt: nowIso,
            }, { merge: true });
        }
    }
    return { count: nextImages.length };
}
exports.saveBrandVibeImage = saveBrandVibeImage;
async function saveBrandServices(db, tenantId, rawServicesText) {
    var _a, _b;
    const services = rawServicesText
        .split(/\n|,|•|-/)
        .map((s) => s.trim())
        .filter((s) => s.length > 1)
        .slice(0, 8);
    const finalServices = services.length ? services : [rawServicesText.trim()];
    const nowIso = new Date().toISOString();
    await db.doc(`tenants/${tenantId}/settings/kos_branding_dna`).set({
        ecosystem: { services: finalServices },
        updatedAt: nowIso,
        updatedAtIso: nowIso,
    }, { merge: true });
    const homeRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc('home');
    const homeSnap = await homeRef.get();
    if (homeSnap.exists) {
        const existingSrv = ((_b = (_a = homeSnap.data()) === null || _a === void 0 ? void 0 : _a.sections) === null || _b === void 0 ? void 0 : _b['services-1']) || {
            id: 'services-1',
            type: 'services',
            visible: true,
            layout: 'grid-3',
            title: 'השירותים שלנו',
        };
        await homeRef.set({
            sections: {
                'services-1': Object.assign(Object.assign({}, existingSrv), { items: finalServices.map((s, idx) => ({
                        id: `srv_${idx + 1}`,
                        title: s.length > 48 ? `${s.slice(0, 45)}...` : s,
                        description: s,
                    })) }),
            },
            updatedAt: nowIso,
        }, { merge: true });
    }
    return { services: finalServices };
}
exports.saveBrandServices = saveBrandServices;
async function generateAndSaveBrandCopyVoice(db, tenantId, userNotes, geminiKey) {
    const report = await computeBrandCompleteness(db, tenantId);
    let powerWords = ['ליווי אישי', 'תוצאות', 'שקיפות', 'דיוק', 'ביטחון'];
    let forbiddenWords = ['זול', 'חובבני', 'סתם'];
    let mainUvp = `${report.companyName} — ליווי מקצועי ומדויק שמביא שקט נפשי ותוצאות אמיתיות.`;
    let commonObjections = [
        {
            id: 'obj_1',
            objection: 'איך יודעים שזה מתאים לי?',
            rebuttal: 'מתחילים בשיחת אבחון קצרה ומדויקת לצרכים שלך, בלי התחייבות מראש.',
        },
        {
            id: 'obj_2',
            objection: 'כמה זמן לוקח לראות התקדמות?',
            rebuttal: 'כבר במפגשים הראשונים מקבלים בהירות מלאה ותוכנית פעולה ברורה.',
        },
    ];
    if (geminiKey) {
        try {
            const genAI = new generative_ai_1.GoogleGenerativeAI(geminiKey);
            const prompt = [
                `עבור העסק "${report.companyName}" (${report.slogan || 'ללא סלוגן'}). הערות הלקוח: "${userNotes}".`,
                'החזר JSON תקין בלבד בעברית פשוטה ויומיומית עם:',
                'powerWords (5 מילים/ביטויים שמחזקים את המותג),',
                'forbiddenWords (3 מילים שלא מתאימות למותג),',
                'mainUvp (משפט הבטחת ערך חד ומושך),',
                'commonObjections (מערך של 3 אובייקטים {objection, rebuttal} — שאלות נפוצות של לקוחות ותשובה משכנעת).',
            ].join('\n');
            for (const modelName of ['gemini-3.8-flash-lite', 'gemini-3.8-flash']) {
                try {
                    const model = genAI.getGenerativeModel({
                        model: modelName,
                        generationConfig: {
                            maxOutputTokens: 700,
                            temperature: 0.55,
                            responseMimeType: 'application/json',
                            thinkingConfig: { thinkingBudget: 0 },
                        },
                    });
                    const res = await model.generateContent(prompt);
                    const parsed = JSON.parse(res.response.text().trim());
                    if (Array.isArray(parsed === null || parsed === void 0 ? void 0 : parsed.powerWords) && parsed.powerWords.length) {
                        powerWords = parsed.powerWords.map((w) => String(w).trim()).filter(Boolean).slice(0, 6);
                    }
                    if (Array.isArray(parsed === null || parsed === void 0 ? void 0 : parsed.forbiddenWords) && parsed.forbiddenWords.length) {
                        forbiddenWords = parsed.forbiddenWords.map((w) => String(w).trim()).filter(Boolean).slice(0, 5);
                    }
                    if (parsed === null || parsed === void 0 ? void 0 : parsed.mainUvp) {
                        mainUvp = String(parsed.mainUvp).trim();
                    }
                    if (Array.isArray(parsed === null || parsed === void 0 ? void 0 : parsed.commonObjections) && parsed.commonObjections.length) {
                        commonObjections = parsed.commonObjections.slice(0, 4).map((o, i) => ({
                            id: `obj_${i + 1}`,
                            objection: String((o === null || o === void 0 ? void 0 : o.objection) || '').trim(),
                            rebuttal: String((o === null || o === void 0 ? void 0 : o.rebuttal) || '').trim(),
                        })).filter((o) => o.objection && o.rebuttal);
                    }
                    break;
                }
                catch (_a) {
                    // Try next model
                }
            }
        }
        catch (_b) {
            // Keep fallback
        }
    }
    const nowIso = new Date().toISOString();
    await db.doc(`tenants/${tenantId}/settings/kos_branding_dna`).set({
        voice: { powerWords, forbiddenWords },
        audience: { mainUvp, commonObjections },
        updatedAt: nowIso,
        updatedAtIso: nowIso,
    }, { merge: true });
    // Sync commonObjections into home page FAQ section
    const homeRef = db.collection('tenants').doc(tenantId).collection('kos_web_ai_documents').doc('home');
    const homeSnap = await homeRef.get();
    if (homeSnap.exists) {
        const data = homeSnap.data() || {};
        const prevOrder = Array.isArray(data.sectionOrder) ? data.sectionOrder : [];
        const nextOrder = prevOrder.includes('faq-1') ? prevOrder : [...prevOrder, 'faq-1'];
        await homeRef.set({
            sectionOrder: nextOrder,
            sections: {
                'faq-1': {
                    id: 'faq-1',
                    type: 'faq',
                    visible: true,
                    title: 'שאלות ותשובות נפוצות',
                    subtitle: 'כל מה שחשוב לדעת',
                    items: commonObjections.map((o) => ({
                        id: o.id,
                        question: o.objection,
                        answer: o.rebuttal,
                    })),
                },
            },
            updatedAt: nowIso,
        }, { merge: true });
    }
    return { powerWords, forbiddenWords, mainUvp, faqCount: commonObjections.length };
}
exports.generateAndSaveBrandCopyVoice = generateAndSaveBrandCopyVoice;
//# sourceMappingURL=yonyBrandCollector.js.map