"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isRepeatedModelReply = exports.handleMasterLearningCommand = exports.escalateToMasterAndRecordLearning = exports.loadLearnedYonyRules = exports.resolveMasterWhatsAppChatId = void 0;
const whatsappFlyerLanding_1 = require("./whatsappFlyerLanding");
function toGreenApiChatId(rawPhone) {
    const digits = String(rawPhone || '').replace(/\D/g, '');
    if (!digits)
        return '';
    if (digits.startsWith('972'))
        return `${digits}@c.us`;
    if (digits.startsWith('0'))
        return `972${digits.slice(1)}@c.us`;
    return `${digits}@c.us`;
}
async function resolveMasterWhatsAppChatId(db, apiKeys) {
    const candidates = [];
    const pushVal = (v) => {
        if (!v)
            return;
        if (Array.isArray(v))
            v.forEach(pushVal);
        else if (typeof v === 'string') {
            v.split(/[,;\s]+/).forEach((p) => {
                if (p.replace(/\D/g, '').length >= 9)
                    candidates.push(p);
            });
        }
    };
    pushVal(apiKeys === null || apiKeys === void 0 ? void 0 : apiKeys.whatsappAdminPhones);
    pushVal(apiKeys === null || apiKeys === void 0 ? void 0 : apiKeys.adminPhones);
    pushVal(apiKeys === null || apiKeys === void 0 ? void 0 : apiKeys.whatsappSupportNumber);
    try {
        const [masterDoc, masterKeysDoc] = await Promise.all([
            db.collection('tenants').doc('_master').get(),
            db.doc('tenants/_master/settings/api_keys').get(),
        ]);
        if (masterDoc.exists) {
            const m = masterDoc.data() || {};
            pushVal([m.ownerPhone, m.whatsapp, m.adminPhone, m.phone]);
        }
        if (masterKeysDoc.exists) {
            const mk = masterKeysDoc.data() || {};
            pushVal([mk.whatsappAdminPhones, mk.adminPhones, mk.whatsappSupportNumber]);
        }
    }
    catch (_a) {
        // Fallback below
    }
    candidates.push('0526968008');
    for (const c of candidates) {
        const chatId = toGreenApiChatId(c);
        if (chatId)
            return chatId;
    }
    return '972526968008@c.us';
}
exports.resolveMasterWhatsAppChatId = resolveMasterWhatsAppChatId;
async function loadLearnedYonyRules(db) {
    try {
        const snap = await db
            .collection('tenants')
            .doc('_master')
            .collection('yony_learned_rules')
            .orderBy('createdAtMs', 'desc')
            .limit(20)
            .get();
        const rules = [];
        snap.forEach((d) => {
            var _a;
            const r = String(((_a = d.data()) === null || _a === void 0 ? void 0 : _a.ruleText) || '').trim();
            if (r)
                rules.push(r);
        });
        return rules;
    }
    catch (_a) {
        return [];
    }
}
exports.loadLearnedYonyRules = loadLearnedYonyRules;
async function escalateToMasterAndRecordLearning(input) {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const queueId = `learn_${nowMs}`;
    await input.db
        .collection('tenants')
        .doc('_master')
        .collection('yony_learning_queue')
        .doc(queueId)
        .set({
        id: queueId,
        status: 'pending_review',
        tenantId: input.tenantId,
        userChatId: input.userChatId,
        userPhone: input.userPhone,
        senderName: input.senderName || '',
        requestedCapability: input.requestedCapability,
        reasonHe: input.reasonHe,
        recentMessages: (input.recentMessages || []).slice(-6),
        createdAtIso: nowIso,
        createdAtMs: nowMs,
    });
    await input.db.doc('tenants/_master/settings/yony_latest_escalation').set({
        queueId,
        tenantId: input.tenantId,
        userChatId: input.userChatId,
        userPhone: input.userPhone,
        senderName: input.senderName || '',
        requestedCapability: input.requestedCapability,
        updatedAtMs: nowMs,
    });
    let notifiedMaster = false;
    try {
        const masterChatId = await resolveMasterWhatsAppChatId(input.db, input.apiKeys);
        if (masterChatId && masterChatId !== input.userChatId) {
            const alertText = [
                '🧠 *יוני נתקע וצריך ללמוד יכולת חדשה!*',
                `• טננט: *${input.tenantId}*`,
                `• לקוח/ה: ${input.senderName || 'לא ידוע'} (${input.userPhone})`,
                `• הבקשה: ${input.requestedCapability}`,
                `• סיבה: ${input.reasonHe}`,
                '',
                'אפשר להגיב לי ישר מכאן:',
                '• *למד <הנחיה או תשובה קבועה>* — ילמד את יוני להבא',
                '• *ענה <הודעה ללקוח>* — ישלח תשובה ישירות ללקוחה בשם יוני',
            ].join('\n');
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(input.greenApiInstanceId, input.greenApiToken, masterChatId, alertText);
            notifiedMaster = true;
        }
    }
    catch (err) {
        console.warn('[YonyLearningEngine] Failed to notify master:', err);
    }
    return { queueId, notifiedMaster };
}
exports.escalateToMasterAndRecordLearning = escalateToMasterAndRecordLearning;
async function handleMasterLearningCommand(params) {
    const clean = String(params.messageText || '').trim();
    const isLearn = /^למד[:\s]+/i.test(clean);
    const isReply = /^ענה[:\s]+/i.test(clean);
    if (!isLearn && !isReply)
        return false;
    const rawDigits = String(params.normPhone || '').replace(/\D/g, '');
    const localPhone = rawDigits.startsWith('972') ? `0${rawDigits.slice(3)}` : rawDigits;
    const scope = await (0, whatsappFlyerLanding_1.resolveSenderTenantScope)(params.db, localPhone, params.apiKeys);
    if (!scope.isMaster && localPhone !== '0526968008')
        return false;
    const latestSnap = await params.db.doc('tenants/_master/settings/yony_latest_escalation').get();
    const latest = latestSnap.exists ? latestSnap.data() : null;
    if (isLearn) {
        const ruleText = clean.replace(/^למד[:\s]+/i, '').trim();
        if (!ruleText)
            return false;
        const nowMs = Date.now();
        await params.db
            .collection('tenants')
            .doc('_master')
            .collection('yony_learned_rules')
            .doc(`rule_${nowMs}`)
            .set({
            ruleText,
            sourceQueueId: (latest === null || latest === void 0 ? void 0 : latest.queueId) || null,
            createdAtIso: new Date(nowMs).toISOString(),
            createdAtMs: nowMs,
        });
        if (latest === null || latest === void 0 ? void 0 : latest.queueId) {
            await params.db
                .collection('tenants')
                .doc('_master')
                .collection('yony_learning_queue')
                .doc(String(latest.queueId))
                .set({ status: 'learned', learnedRule: ruleText, updatedAtMs: nowMs }, { merge: true });
        }
        await (0, whatsappFlyerLanding_1.sendGreenApiText)(params.greenApiInstanceId, params.greenApiToken, params.targetChatId, `✅ *נלמד ונשמר בזיכרון של יוני!*\n"${ruleText}"\nמעכשיו יוני יישם את הכלל הזה בכל השיחות.`);
        return true;
    }
    if (isReply) {
        const replyBody = clean.replace(/^ענה[:\s]+/i, '').trim();
        if (!replyBody || !(latest === null || latest === void 0 ? void 0 : latest.userChatId)) {
            await (0, whatsappFlyerLanding_1.sendGreenApiText)(params.greenApiInstanceId, params.greenApiToken, params.targetChatId, 'לא נמצאה פנייה פתוחה להעברת תשובה.');
            return true;
        }
        await (0, whatsappFlyerLanding_1.sendGreenApiText)(params.greenApiInstanceId, params.greenApiToken, String(latest.userChatId), replyBody);
        if (latest === null || latest === void 0 ? void 0 : latest.queueId) {
            await params.db
                .collection('tenants')
                .doc('_master')
                .collection('yony_learning_queue')
                .doc(String(latest.queueId))
                .set({ status: 'answered_by_master', masterReply: replyBody, updatedAtMs: Date.now() }, { merge: true });
        }
        await (0, whatsappFlyerLanding_1.sendGreenApiText)(params.greenApiInstanceId, params.greenApiToken, params.targetChatId, `✅ *התשובה נשלחה ל-${latest.senderName || latest.userPhone} בשם יוני!*`);
        return true;
    }
    return false;
}
exports.handleMasterLearningCommand = handleMasterLearningCommand;
function isRepeatedModelReply(newReply, lastModelText) {
    const norm = (s) => String(s || '')
        .replace(/[^\u0590-\u05FFa-zA-Z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
    const a = norm(newReply);
    const b = norm(lastModelText || '');
    if (!a || !b)
        return false;
    if (a === b)
        return true;
    if (a.length > 25 && (a.includes(b.slice(0, 40)) || b.includes(a.slice(0, 40))))
        return true;
    return false;
}
exports.isRepeatedModelReply = isRepeatedModelReply;
//# sourceMappingURL=yonyLearningEngine.js.map