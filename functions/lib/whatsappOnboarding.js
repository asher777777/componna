"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleWhatsAppOnboarding = exports.isOnboardingTriggerMessage = void 0;
const admin = require("firebase-admin");
const crypto = require("crypto");
const whatsappFlyerLanding_1 = require("./whatsappFlyerLanding");
function normalizeHebrewInput(text) {
    return String(text || '')
        .trim()
        .replace(/[\u0591-\u05C7]/g, '')
        .replace(/[?!.,:;"'״׳\-_/\\()[\]{}]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
}
function isOnboardingTriggerMessage(text) {
    const norm = normalizeHebrewInput(text);
    if (!norm)
        return false;
    if (norm.includes('קושאן') && norm.includes('נכס') && (norm.includes('אנטרקציה') || norm.includes('אינטרקציה'))) {
        return true;
    }
    return norm === 'קושאן זה נכון שאנטרקציה זה נכס' || norm === 'קושאן זה נכון שאינטרקציה זה נכס';
}
exports.isOnboardingTriggerMessage = isOnboardingTriggerMessage;
function isYesResponse(text, expectedPrefix) {
    const raw = String(text || '').trim().toLowerCase();
    if (expectedPrefix && (raw === `${expectedPrefix}yes` || raw === `${expectedPrefix}כן`)) {
        return true;
    }
    const norm = normalizeHebrewInput(text);
    if (['כן', '1', 'בטח', 'רוצה', 'אשמח', 'יאללה', 'כמובן', 'מעולה', 'yes', 'y'].includes(norm)) {
        return true;
    }
    if (!norm.includes('לא') && (norm.startsWith('כן ') || norm.includes('רוצה נכס') || norm.includes('אני רוצה'))) {
        return true;
    }
    return false;
}
function isNoResponse(text, expectedPrefix) {
    const raw = String(text || '').trim().toLowerCase();
    if (expectedPrefix && (raw === `${expectedPrefix}no` || raw === `${expectedPrefix}לא`)) {
        return true;
    }
    const norm = normalizeHebrewInput(text);
    return ['לא', '2', 'לא תודה', 'פעם אחרת', 'no', 'n'].includes(norm);
}
function isNotYetSavedResponse(text) {
    const norm = normalizeHebrewInput(text);
    return (norm.includes('עדיין לא') ||
        norm.includes('עדין לא') ||
        norm.includes('לא עדכנתי') ||
        norm === 'לא' ||
        norm === 'רגע' ||
        norm === 'חכה' ||
        norm === 'עוד רגע');
}
function cleanUserName(raw) {
    let cleaned = String(raw || '').trim();
    cleaned = cleaned.replace(/^(שמי|קוראים לי|אני|השם שלי הוא|השם שלי)\s+/i, '').trim();
    cleaned = cleaned.replace(/[?!.,:;]+$/g, '').trim();
    return cleaned.slice(0, 60);
}
function toInternationalIsraelDigits(rawPhone) {
    const digits = String(rawPhone || '').replace(/\D/g, '');
    if (!digits)
        return '972544567299';
    if (digits.startsWith('972'))
        return digits;
    if (digits.startsWith('0') && digits.length >= 9)
        return `972${digits.slice(1)}`;
    return digits;
}
async function fetchGreenApiInstancePhone(instanceId, token) {
    const instStr = String(instanceId || '').trim();
    if (!instStr || !token)
        return '';
    const host = instStr.length >= 4
        ? `https://${instStr.slice(0, 4)}.api.greenapi.com`
        : 'https://api.green-api.com';
    try {
        const resp = await fetch(`${host}/waInstance${instStr}/getWaSettings/${token}`, {
            method: 'GET',
        });
        if (!resp.ok)
            return '';
        const data = (await resp.json().catch(() => null));
        const raw = String((data === null || data === void 0 ? void 0 : data.phone) || '').replace(/\D/g, '');
        return raw.length >= 9 ? raw : '';
    }
    catch (_a) {
        return '';
    }
}
async function resolveOnboardingConfig(db, apiKeys, greenApiInstanceId, greenApiToken) {
    let videoUrl = String((apiKeys === null || apiKeys === void 0 ? void 0 : apiKeys.onboardingVideoUrl) || (apiKeys === null || apiKeys === void 0 ? void 0 : apiKeys.kosunOnboardingVideoUrl) || '').trim();
    let kosunPhoneRaw = String((apiKeys === null || apiKeys === void 0 ? void 0 : apiKeys.kosunOnboardingPhone) || '').trim();
    try {
        const onboardingSnap = await db.doc('tenants/_master/settings/onboarding').get();
        if (onboardingSnap.exists) {
            const data = onboardingSnap.data() || {};
            if (!videoUrl && data.videoUrl)
                videoUrl = String(data.videoUrl).trim();
            if (!kosunPhoneRaw && data.kosunPhone)
                kosunPhoneRaw = String(data.kosunPhone).trim();
        }
    }
    catch (_a) { }
    if (!kosunPhoneRaw) {
        kosunPhoneRaw = await fetchGreenApiInstancePhone(greenApiInstanceId, greenApiToken);
    }
    const DEFAULT_ONBOARDING_INTRO_VIDEO_URL = 'https://firebasestorage.googleapis.com/v0/b/glowmanage.firebasestorage.app/o/tenants%2F_public%2Fwhatsup%2Fvideo_20261202_192054_kosun_KosWhatsUp_scene_4.mp4?alt=media&token=e17059d3-afb7-4e05-9682-b714827b79dc';
    return {
        kosunPhoneDigits: toInternationalIsraelDigits(kosunPhoneRaw || '972544567299'),
        videoUrl: videoUrl || DEFAULT_ONBOARDING_INTRO_VIDEO_URL,
    };
}
async function recordOnboardingInteractionToCrm(params) {
    var _a, _b;
    const { db, tenantId, sessionId, chatId, normPhone, cleanDigits, name, stage, entries, contactSavedVerified, greenApiCheckDetail, } = params;
    try {
        const nowIso = new Date().toISOString();
        const nowMs = Date.now();
        const targetTenant = tenantId && tenantId !== '_master' ? tenantId : '';
        const phoneCandidates = Array.from(new Set([normPhone, cleanDigits, chatId.replace(/\D/g, '')].filter(Boolean)));
        const phoneFields = ['conta_phone', 'kosun_crm_phone', 'phone', 'normalizedPhone', 'mobile', 'phoneNumber'];
        let matchedDocId = null;
        let existingData = null;
        // 1. Find existing contact in tenant scope or global contacts
        if (targetTenant) {
            for (const f of phoneFields) {
                if (matchedDocId)
                    break;
                const snap = await db.collection('tenants').doc(targetTenant).collection('contacts').where(f, 'in', phoneCandidates).limit(1).get();
                if (!snap.empty) {
                    matchedDocId = snap.docs[0].id;
                    existingData = snap.docs[0].data() || {};
                }
            }
        }
        if (!matchedDocId) {
            for (const f of phoneFields) {
                if (matchedDocId)
                    break;
                const snap = await db.collection('contacts').where(f, 'in', phoneCandidates).limit(1).get();
                if (!snap.empty) {
                    matchedDocId = snap.docs[0].id;
                    existingData = snap.docs[0].data() || {};
                }
            }
        }
        const lastMsg = entries.length > 0 ? entries[entries.length - 1].text.slice(0, 500) : '';
        const contactUpdates = {
            conta_phone: (existingData === null || existingData === void 0 ? void 0 : existingData.conta_phone) || normPhone,
            kosun_crm_phone: (existingData === null || existingData === void 0 ? void 0 : existingData.kosun_crm_phone) || normPhone,
            phone: (existingData === null || existingData === void 0 ? void 0 : existingData.phone) || normPhone,
            normalizedPhone: (existingData === null || existingData === void 0 ? void 0 : existingData.normalizedPhone) || normPhone,
            mobile: (existingData === null || existingData === void 0 ? void 0 : existingData.mobile) || normPhone,
            phoneNumber: (existingData === null || existingData === void 0 ? void 0 : existingData.phoneNumber) || normPhone,
            last_message: lastMsg || (existingData === null || existingData === void 0 ? void 0 : existingData.last_message) || '',
            last_channel: 'whatsapp',
            last_conversation_date: nowIso,
            onboardingStage: stage,
            group: 'לידים מהוואטספ',
            groupName: 'לידים מהוואטספ',
            sourceGroupName: 'לידים מהוואטספ',
            kosun_crm_group: (existingData === null || existingData === void 0 ? void 0 : existingData.kosun_crm_group) || 'לידים מהוואטספ',
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };
        if (name && name.trim()) {
            contactUpdates.name = name.trim();
            contactUpdates.fullName = name.trim();
            contactUpdates.conta_name = name.trim();
            contactUpdates.kosun_crm_name = name.trim();
        }
        if (typeof contactSavedVerified === 'boolean') {
            contactUpdates.contactSavedVerified = contactSavedVerified;
            contactUpdates.contactSavedCheckedAt = nowIso;
        }
        if (greenApiCheckDetail) {
            contactUpdates.greenApiVerificationDetail = Object.assign(Object.assign({}, greenApiCheckDetail), { checkedAtIso: nowIso });
        }
        const existingGroups = Array.isArray(existingData === null || existingData === void 0 ? void 0 : existingData.groups) ? existingData.groups : [];
        if (!existingGroups.includes('לידים מהוואטספ')) {
            contactUpdates.groups = [...existingGroups, 'לידים מהוואטספ'];
        }
        const existingTags = Array.isArray(existingData === null || existingData === void 0 ? void 0 : existingData.tags) ? existingData.tags : [];
        if (!existingTags.includes('אונבורדינג וואטסאפ')) {
            contactUpdates.tags = [...existingTags, 'אונבורדינג וואטסאפ'];
        }
        if (!matchedDocId) {
            contactUpdates.name = (name === null || name === void 0 ? void 0 : name.trim()) || `ליד ${normPhone}`;
            contactUpdates.fullName = contactUpdates.name;
            contactUpdates.conta_name = contactUpdates.name;
            contactUpdates.kosun_crm_name = contactUpdates.name;
            contactUpdates.status = 'active';
            contactUpdates.contact_type = 'lead';
            contactUpdates.lead_source = 'WhatsApp Onboarding Webhook';
            contactUpdates.tenantId = tenantId || '_master';
            contactUpdates.createdAt = admin.firestore.FieldValue.serverTimestamp();
            const added = await db.collection('contacts').add(contactUpdates);
            matchedDocId = added.id;
        }
        else {
            await db.collection('contacts').doc(matchedDocId).set(contactUpdates, { merge: true });
        }
        if (targetTenant) {
            await db.collection('tenants').doc(targetTenant).collection('contacts').doc(matchedDocId).set(contactUpdates, { merge: true }).catch(() => { });
        }
        await db.collection('tenants').doc('_master').collection('contacts').doc(matchedDocId).set(contactUpdates, { merge: true }).catch(() => { });
        // 2. Append messages to wa_bot_chats AND contact's conversations subcollection (read by ContactWhatsAppTab)
        const botChatRef = db.collection('wa_bot_chats').doc(`onb_${sessionId}`);
        const botChatSnap = await botChatRef.get();
        const prevBotMsgs = botChatSnap.exists && Array.isArray((_a = botChatSnap.data()) === null || _a === void 0 ? void 0 : _a.messages)
            ? botChatSnap.data().messages
            : [];
        const normalizedNewMsgs = entries.map((e, idx) => ({
            id: `onb_${nowMs}_${idx}`,
            sender: e.sender === 'user' ? 'user' : 'bot',
            role: e.sender === 'user' ? 'user' : 'assistant',
            text: e.text,
            timestamp: e.timestampMs || nowMs + idx,
            createdAt: nowIso,
            channel: 'whatsapp',
        }));
        const mergedMsgs = [...prevBotMsgs, ...normalizedNewMsgs].slice(-120);
        await botChatRef.set({
            id: `onb_${sessionId}`,
            phone: normPhone,
            chatId,
            contactId: matchedDocId,
            contactName: (name === null || name === void 0 ? void 0 : name.trim()) || (existingData === null || existingData === void 0 ? void 0 : existingData.name) || normPhone,
            botName: 'אונבורדינג קושאן (Webhook)',
            tenantId: tenantId || '_master',
            lastUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
            messages: mergedMsgs,
        }, { merge: true });
        const convPayload = {
            id: `conv_${normPhone}`,
            contactId: matchedDocId,
            channel: 'whatsapp',
            title: 'אונבורדינג קושאן (Webhook)',
            botName: 'אונבורדינג קושאן (Webhook)',
            group: 'לידים מהוואטספ',
            phone: normPhone,
            contactPhone: normPhone,
            conta_phone: normPhone,
            contactSavedVerified: typeof contactSavedVerified === 'boolean' ? contactSavedVerified : ((_b = existingData === null || existingData === void 0 ? void 0 : existingData.contactSavedVerified) !== null && _b !== void 0 ? _b : null),
            lastUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
            messages: mergedMsgs,
        };
        await db.collection('contacts').doc(matchedDocId).collection('conversations').doc(`conv_${normPhone}`).set(convPayload, { merge: true });
        if (targetTenant) {
            await db.collection('tenants').doc(targetTenant).collection('contacts').doc(matchedDocId).collection('conversations').doc(`conv_${normPhone}`).set(convPayload, { merge: true }).catch(() => { });
        }
        await db.collection('tenants').doc('_master').collection('contacts').doc(matchedDocId).collection('conversations').doc(`conv_${normPhone}`).set(convPayload, { merge: true }).catch(() => { });
    }
    catch (err) {
        console.warn('[WhatsAppOnboarding] CRM logging failed (non-blocking):', err);
    }
}
async function handleWhatsAppOnboarding(params) {
    const { db, tenantId, targetChatId, normPhone, cleanDigits, messageText, apiKeys, greenApiInstanceId, greenApiToken, } = params;
    const trimmed = String(messageText || '').trim();
    if (!trimmed)
        return false;
    const canonicalPhone = toInternationalIsraelDigits(cleanDigits || normPhone || targetChatId.replace(/\D/g, ''));
    const sessionId = `${tenantId}_${cleanDigits || targetChatId.replace(/\D/g, '')}`;
    const sessionRef = db.collection('wa_onboarding_sessions').doc(sessionId);
    const findExistingGrant = async () => {
        try {
            const grantSnap = await db.collection('wa_coin_grants').doc(canonicalPhone).get();
            if (grantSnap.exists) {
                const g = grantSnap.data() || {};
                if (g.subdomain) {
                    return { subdomain: String(g.subdomain), fullDomain: String(g.fullDomain || `${g.subdomain}.kosun.pro`) };
                }
            }
            if (normPhone) {
                const tenantSnap = await db
                    .collection('tenants')
                    .where('ownerPhone', '==', normPhone)
                    .where('createdVia', '==', 'whatsapp_onboarding')
                    .limit(1)
                    .get();
                if (!tenantSnap.empty) {
                    const t = tenantSnap.docs[0].data() || {};
                    const sub = String(t.subdomain || tenantSnap.docs[0].id);
                    return { subdomain: sub, fullDomain: String(t.fullDomain || `${sub}.kosun.pro`) };
                }
            }
        }
        catch (_a) { }
        return null;
    };
    // 1. Check explicit trigger phrase -> guard against duplicate 100-coin grants per phone
    if (isOnboardingTriggerMessage(trimmed)) {
        const existingGrant = await findExistingGrant();
        if (existingGrant) {
            const alreadyMsg = `המספר שלך כבר מימש את מענק 100 המטבעות ופתח משרד דיגיטלי בכתובת:\nhttps://${existingGrant.fullDomain}\n\nניתן לקבל את מענק הפתיחה פעם אחת בלבד לכל מספר טלפון.`;
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, alreadyMsg);
            await recordOnboardingInteractionToCrm({
                db,
                tenantId,
                sessionId,
                chatId: targetChatId,
                normPhone,
                cleanDigits,
                stage: 'completed',
                entries: [
                    { sender: 'user', text: trimmed },
                    { sender: 'bot', text: `🛡️ חסימת כפילות: המספר כבר מימש בעבר 100 מטבעות (${existingGrant.fullDomain}).` },
                ],
            });
            return true;
        }
        const now = Date.now();
        const { kosunPhoneDigits } = await resolveOnboardingConfig(db, apiKeys, greenApiInstanceId, greenApiToken);
        const newSession = {
            sessionId,
            tenantId,
            chatId: targetChatId,
            normPhone,
            cleanDigits,
            stage: 'awaiting_name',
            kosunPhone: kosunPhoneDigits,
            createdAtMs: now,
            updatedAtMs: now,
        };
        await sessionRef.set(newSession);
        const introPrompt = 'כל עוד אנחנו לא מכירים זה נכס שלי. בשביל שהאינטרקציה הזו תהיה נכס גם עבורך, ספר לי מה שמך?';
        await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, introPrompt);
        await recordOnboardingInteractionToCrm({
            db,
            tenantId,
            sessionId,
            chatId: targetChatId,
            normPhone,
            cleanDigits,
            stage: 'awaiting_name',
            entries: [
                { sender: 'user', text: trimmed },
                { sender: 'bot', text: introPrompt },
            ],
        });
        return true;
    }
    // 2. Check if there is an active onboarding session for this sender
    const sessionSnap = await sessionRef.get();
    if (!sessionSnap.exists)
        return false;
    const session = sessionSnap.data();
    if (!session || session.stage === 'completed' || session.stage === 'declined') {
        return false;
    }
    // Expire stale onboarding sessions after 24 hours
    if (Date.now() - Number(session.updatedAtMs || 0) > 24 * 60 * 60 * 1000) {
        return false;
    }
    // Allow user to cancel onboarding cleanly
    const normCmd = normalizeHebrewInput(trimmed);
    if (['ביטול', 'בטל', 'עצור', 'יציאה', 'תפריט'].includes(normCmd)) {
        await sessionRef.set({ stage: 'declined', updatedAtMs: Date.now() }, { merge: true });
        return false;
    }
    // Stage A: awaiting_name -> greet, send vCard, ask to notify after saving
    if (session.stage === 'awaiting_name') {
        const name = cleanUserName(trimmed);
        if (!name || name.length < 2) {
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'אשמח לדעת איך לקרוא לך — כתוב לי בבקשה את שמך הפרטי.');
            return true;
        }
        const { kosunPhoneDigits } = await resolveOnboardingConfig(db, apiKeys, greenApiInstanceId, greenApiToken);
        await sessionRef.set({
            name,
            kosunPhone: kosunPhoneDigits,
            stage: 'awaiting_contact_save',
            updatedAtMs: Date.now(),
        }, { merge: true });
        await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `נעים מאוד ${name}! בכדי שנוכל להמשיך, אנא הכנס את המספר שלי לזיכרון.`);
        await (0, whatsappFlyerLanding_1.sendGreenApiContact)(greenApiInstanceId, greenApiToken, targetChatId, {
            phoneContact: Number(kosunPhoneDigits),
            firstName: 'Kosun',
            lastName: 'קושאן',
            company: 'KOSUN',
        });
        await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'ברגע שעדכנת אותי, ספר לי שאבצע בדיקה.');
        await recordOnboardingInteractionToCrm({
            db,
            tenantId,
            sessionId,
            chatId: targetChatId,
            normPhone,
            cleanDigits,
            name,
            stage: 'awaiting_contact_save',
            entries: [
                { sender: 'user', text: trimmed },
                {
                    sender: 'bot',
                    text: `נעים מאוד ${name}! נשלח כרטיס איש קשר (vCard: ${kosunPhoneDigits}) ובקשה לעדכון בזיכרון.`,
                },
            ],
        });
        return true;
    }
    // Stage B: awaiting_contact_save -> verify with Green API, send video + asset question
    if (session.stage === 'awaiting_contact_save') {
        if (isNotYetSavedResponse(trimmed)) {
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'עדיין לא עודכן, תודיע לי בבקשה');
            return true;
        }
        const presence = await (0, whatsappFlyerLanding_1.verifyGreenApiContactPresence)(greenApiInstanceId, greenApiToken, targetChatId);
        await sessionRef.set({
            lastGreenApiCheckAtMs: Date.now(),
            lastGreenApiCheckOk: Boolean(presence === null || presence === void 0 ? void 0 : presence.ok),
            updatedAtMs: Date.now(),
        }, { merge: true });
        if (!presence.ok) {
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'עדיין לא עודכן, תודיע לי בבקשה');
            await recordOnboardingInteractionToCrm({
                db,
                tenantId,
                sessionId,
                chatId: targetChatId,
                normPhone,
                cleanDigits,
                name: session.name,
                stage: 'awaiting_contact_save',
                contactSavedVerified: false,
                greenApiCheckDetail: {
                    ok: presence.ok,
                    existsWhatsapp: Boolean(presence === null || presence === void 0 ? void 0 : presence.existsWhatsapp),
                    isBlocked: Boolean(presence === null || presence === void 0 ? void 0 : presence.isBlocked),
                },
                entries: [
                    { sender: 'user', text: trimmed },
                    {
                        sender: 'bot',
                        text: `🔍 בדיקת אימות אנשי קשר (Green API): עדיין לא עודכן ❌ — נשלחה הודעה: "עדיין לא עודכן, תודיע לי בבקשה"`,
                    },
                ],
            });
            return true;
        }
        await sessionRef.set({
            stage: 'awaiting_asset_decision',
            updatedAtMs: Date.now(),
        }, { merge: true });
        const { videoUrl } = await resolveOnboardingConfig(db, apiKeys, greenApiInstanceId, greenApiToken);
        if (videoUrl) {
            await (0, whatsappFlyerLanding_1.sendGreenApiFileByUrl)(greenApiInstanceId, greenApiToken, targetChatId, videoUrl, 'kosun-onboarding.mp4', 'הנה סרטון קצר שמסביר איך זה עובד 👇');
        }
        else {
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'מעולה! זיהינו שעדכנת אותנו. הנה הצצה קצרה לעולם הנכסים הדיגיטליים של קושאן ✨');
        }
        await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, 'רוצה שהאינטרקציה הזו תהפוך לנכס עבורך?', [
            { id: 'yes', label: 'כן' },
            { id: 'no', label: 'לא' },
        ], 'onb_asset:');
        await recordOnboardingInteractionToCrm({
            db,
            tenantId,
            sessionId,
            chatId: targetChatId,
            normPhone,
            cleanDigits,
            name: session.name,
            stage: 'awaiting_asset_decision',
            contactSavedVerified: true,
            greenApiCheckDetail: {
                ok: presence.ok,
                existsWhatsapp: Boolean(presence === null || presence === void 0 ? void 0 : presence.existsWhatsapp),
                isBlocked: Boolean(presence === null || presence === void 0 ? void 0 : presence.isBlocked),
            },
            entries: [
                { sender: 'user', text: trimmed },
                {
                    sender: 'bot',
                    text: `🔍 בדיקת אימות אנשי קשר (Green API): אומת בהצלחה ✅ (existsWhatsapp=${presence.existsWhatsapp}, isBlocked=${presence.isBlocked}). נשלח סרטון היכרות + השאלה "רוצה שהאינטרקציה הזו תהפוך לנכס עבורך?"`,
                },
            ],
        });
        return true;
    }
    // Stage C: awaiting_asset_decision -> offer 100 coins + digital office
    if (session.stage === 'awaiting_asset_decision') {
        if (isNoResponse(trimmed, 'onb_asset:')) {
            await sessionRef.set({ stage: 'declined', updatedAtMs: Date.now() }, { merge: true });
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `הכל בסדר גמור ${session.name || ''}. אם תרצה בעתיד להפוך את האינטרקציה לנכס — אנחנו כאן.`);
            return true;
        }
        if (!isYesResponse(trimmed, 'onb_asset:')) {
            await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, 'רוצה שהאינטרקציה הזו תהפוך לנכס עבורך?', [
                { id: 'yes', label: 'כן' },
                { id: 'no', label: 'לא' },
            ], 'onb_asset:');
            return true;
        }
        await sessionRef.set({
            stage: 'awaiting_coins_decision',
            updatedAtMs: Date.now(),
        }, { merge: true });
        const coinsOfferVideoUrl = 'https://firebasestorage.googleapis.com/v0/b/glowmanage.firebasestorage.app/o/tenants%2F_public%2Fwhatsup%2Fvideo_20261202_192054_kosun_KosWhatsUp_scene_3.mp4?alt=media&token=f71af02e-714b-4b2e-9bd9-726017e0752e';
        const coinsOfferCaption = [
            'אצלנו בקושאן כל לקוח זה נכס וכל נכס הוא בהשבחה תמידית.',
            'לכן אנחנו מוכנים להעניק לך *100 מטבעות* איתם תוכל לשכור משרד דיגיטלי עם כתובת משלך.',
            'במשרד תוכל לנהל את סוכני המיתוג והשיווק, לקיים מחקרי שוק, לפתוח אתר בית, להציב מזכירה חכמה עבור שירות הלקוחות שלך ועוד ועוד.',
            'אנחנו לא דורשים התחייבות, אך אצלנו אין מינוס וברגע שהחשבון מתרוקן המשרד נסגר — כי נכס לא רווחי זה לא נכס שלנו.',
        ].join('\n\n');
        await (0, whatsappFlyerLanding_1.sendGreenApiFileByUrl)(greenApiInstanceId, greenApiToken, targetChatId, coinsOfferVideoUrl, 'kosun-100-coins-offer.mp4', coinsOfferCaption);
        await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, 'תרצה לקבל את ה-100 מטבעות?', [
            { id: 'yes', label: 'כן' },
            { id: 'no', label: 'לא' },
        ], 'onb_coins:');
        await recordOnboardingInteractionToCrm({
            db,
            tenantId,
            sessionId,
            chatId: targetChatId,
            normPhone,
            cleanDigits,
            name: session.name,
            stage: 'awaiting_coins_decision',
            entries: [
                { sender: 'user', text: trimmed },
                { sender: 'bot', text: 'נשלח סרטון ההצעה + 100 מטבעות למשרד דיגיטלי + כפתורי אישור.' },
            ],
        });
        return true;
    }
    // Stage D: awaiting_coins_decision -> generate onboarding token link
    if (session.stage === 'awaiting_coins_decision') {
        if (isNoResponse(trimmed, 'onb_coins:')) {
            await sessionRef.set({ stage: 'declined', updatedAtMs: Date.now() }, { merge: true });
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, 'מובן לגמרי! נשמח לעמוד לרשותך בכל עת שתבחר לפתוח משרד דיגיטלי.');
            return true;
        }
        if (!isYesResponse(trimmed, 'onb_coins:')) {
            await (0, whatsappFlyerLanding_1.sendGreenApiTenantButtons)(greenApiInstanceId, greenApiToken, targetChatId, 'תרצה לקבל את ה-100 מטבעות?', [
                { id: 'yes', label: 'כן' },
                { id: 'no', label: 'לא' },
            ], 'onb_coins:');
            return true;
        }
        const existingGrantBeforeToken = await findExistingGrant();
        if (existingGrantBeforeToken) {
            await sessionRef.set({ stage: 'completed', updatedAtMs: Date.now() }, { merge: true });
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `המספר שלך כבר מימש את מענק 100 המטבעות ופתח משרד דיגיטלי בכתובת:\nhttps://${existingGrantBeforeToken.fullDomain}\n\nניתן לקבל את מענק הפתיחה פעם אחת בלבד לכל מספר טלפון.`);
            return true;
        }
        const token = crypto.randomBytes(18).toString('hex');
        const now = Date.now();
        const { kosunPhoneDigits } = await resolveOnboardingConfig(db, apiKeys, greenApiInstanceId, greenApiToken);
        await db.collection('wa_onboarding_tokens').doc(token).set({
            token,
            sessionId,
            tenantId,
            name: session.name || '',
            phone: normPhone,
            cleanDigits,
            chatId: targetChatId,
            kosunPhone: kosunPhoneDigits,
            coins: 100,
            status: 'pending',
            createdAtMs: now,
            expiresAtMs: now + 7 * 24 * 60 * 60 * 1000,
        });
        await sessionRef.set({
            stage: 'awaiting_web_completion',
            token,
            updatedAtMs: now,
        }, { merge: true });
        const onboardingUrl = `https://kosun.pro/onboarding?token=${token}`;
        await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `מעולה ${session.name || ''}! 🎉 הנה הקישור האישי שלך לפתיחת המשרד הדיגיטלי עם 100 מטבעות:\n${onboardingUrl}\n\nבקישור יופיעו הפרטים שלך, תבחר שם משתמש וסיסמה, ובאישור תחזור לכאן לוואטסאפ.`);
        await recordOnboardingInteractionToCrm({
            db,
            tenantId,
            sessionId,
            chatId: targetChatId,
            normPhone,
            cleanDigits,
            name: session.name,
            stage: 'awaiting_web_completion',
            entries: [
                { sender: 'user', text: trimmed },
                { sender: 'bot', text: `נשלח קישור להשלמת הרשמה: ${onboardingUrl}` },
            ],
        });
        return true;
    }
    // Stage E: awaiting_web_completion -> resend link if user types in WhatsApp before completing web form
    if (session.stage === 'awaiting_web_completion' && session.token) {
        const onboardingUrl = `https://kosun.pro/onboarding?token=${session.token}`;
        await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenApiInstanceId, greenApiToken, targetChatId, `אנחנו מחכים לך להשלמת פתיחת המשרד הדיגיטלי בקישור הבא:\n${onboardingUrl}`);
        return true;
    }
    return false;
}
exports.handleWhatsAppOnboarding = handleWhatsAppOnboarding;
//# sourceMappingURL=whatsappOnboarding.js.map