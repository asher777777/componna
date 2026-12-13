"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runDailyBillingAndLifecycleCron = exports.chargeKesherAndTopupWallet = exports.meterAndChargeAiAction = exports.purchaseOfficeOrAgent = exports.getTenantOfficeOverview = void 0;
const admin = require("firebase-admin");
const crypto = require("crypto");
const pricingCatalog_1 = require("./pricingCatalog");
const contractPdfService_1 = require("./contractPdfService");
const whatsappFlyerLanding_1 = require("./whatsappFlyerLanding");
const AGENT_TO_MODULES = {
    branding_agent: ['KosBranding', 'KosWebAi'],
    crm_agent: ['KosCrm', 'KosForms', 'KosWhatsUp'],
    private_whatsapp_addon: ['KosWhatsUp'],
    accounting_agent: ['KosPay', 'KosNedarim'],
    expenses_addon: ['KosPay'],
    product_agent: ['KosBranding', 'KosWebAi'],
    projects_agent: ['KosCrm'],
};
function normalizeTelToChatId(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (!digits)
        return '';
    const intl = digits.startsWith('972')
        ? digits
        : digits.startsWith('0') && digits.length >= 9
            ? `972${digits.slice(1)}`
            : digits;
    return `${intl}@c.us`;
}
async function getTenantOfficeOverview(db, tenantId) {
    var _a, _b, _c, _d;
    const cleanTenant = String(tenantId || '').trim().toLowerCase();
    const [tenantSnap, walletSnap, rosterSnap, ledgerSnap, contractsSnap] = await Promise.all([
        db.collection('tenants').doc(cleanTenant).get(),
        db.collection('tenants').doc(cleanTenant).collection('settings').doc('wallet').get(),
        db.collection('tenants').doc(cleanTenant).collection('settings').doc('staff_roster').get(),
        db.collection('tenants').doc(cleanTenant).collection('ledger').orderBy('createdAtMs', 'desc').limit(25).get().catch(() => null),
        db.collection('tenants').doc(cleanTenant).collection('contracts').orderBy('createdAtMs', 'desc').limit(15).get().catch(() => null),
    ]);
    const tenantData = tenantSnap.exists ? (tenantSnap.data() || {}) : {};
    const walletData = walletSnap.exists ? (walletSnap.data() || {}) : {};
    const balanceCoins = Number((_d = (_c = (_b = (_a = walletData.balance) !== null && _a !== void 0 ? _a : walletData.coins) !== null && _b !== void 0 ? _b : tenantData.coinBalance) !== null && _c !== void 0 ? _c : tenantData.coins) !== null && _d !== void 0 ? _d : 0);
    return {
        tenantId: cleanTenant,
        fullDomain: tenantData.fullDomain || `${cleanTenant}.kosun.pro`,
        clientName: tenantData.clientName || cleanTenant,
        ownerPhone: tenantData.ownerPhone || '',
        wallet: {
            balanceCoins,
            officeStatus: walletData.officeStatus || (tenantData.status === 'suspended' ? 'suspended' : 'active'),
            allowNegative: false,
            nextBillingAtIso: walletData.nextBillingAtIso || null,
        },
        staffRoster: rosterSnap.exists
            ? rosterSnap.data()
            : {
                activeBundleId: 'custom',
                officeRentActive: true,
                storageQuotaGB: pricingCatalog_1.OFFICE_BASE_RENT.includedStorageGB,
                storageUsedMB: 0,
                hiredAgents: {},
            },
        ledger: ledgerSnap ? ledgerSnap.docs.map((d) => (Object.assign({ id: d.id }, d.data()))) : [],
        contracts: contractsSnap ? contractsSnap.docs.map((d) => (Object.assign({ id: d.id }, d.data()))) : [],
    };
}
exports.getTenantOfficeOverview = getTenantOfficeOverview;
async function purchaseOfficeOrAgent(params) {
    const { db, kind, itemId, signatureDataUrl, enableOvertime, testSkipPayment = false, fallbackClientName, fallbackOwnerPhone, fallbackFullDomain, } = params;
    const cleanTenant = String(params.tenantId || '').trim().toLowerCase();
    if (!cleanTenant || (cleanTenant === '_master' && !testSkipPayment)) {
        throw new Error('Invalid tenantId for purchase');
    }
    let priceILS = 0;
    let purchaseTitleHe = '';
    let purchasedItemsHe = [];
    let highlightsHe = [];
    let agentIdsToActivate = [];
    let storageBonusGB = 0;
    let overtimeBonusBudgetILS = 0;
    let targetBundleId;
    if (kind === 'bundle') {
        const bundle = pricingCatalog_1.BUNDLES_CATALOG[itemId];
        if (!bundle)
            throw new Error(`Unknown bundle: ${itemId}`);
        priceILS = bundle.monthlyPriceILS;
        purchaseTitleHe = bundle.titleHe;
        purchasedItemsHe = [
            `${pricingCatalog_1.OFFICE_BASE_RENT.titleHe} — כלול`,
            ...bundle.includedAgentIds.map((aid) => `${pricingCatalog_1.AGENTS_CATALOG[aid].titleHe} — ${pricingCatalog_1.AGENTS_CATALOG[aid].includedActionsLabelHe}`),
        ];
        highlightsHe = [
            ...bundle.highlightsHe,
            'ללא התחייבות מתמשכת וללא מינוס — שליטה מלאה בתקציב המשרד',
            'כל אינטרקציה, ליד ומסמך נרשמים כנכס בבעלותך המלאה',
        ];
        agentIdsToActivate = [...bundle.includedAgentIds];
        targetBundleId = bundle.id;
        storageBonusGB = bundle.includedAgentIds.reduce((sum, aid) => sum + pricingCatalog_1.AGENTS_CATALOG[aid].storageBonusGB, 0);
    }
    else if (kind === 'agent') {
        const agent = pricingCatalog_1.AGENTS_CATALOG[itemId];
        if (!agent)
            throw new Error(`Unknown agent: ${itemId}`);
        priceILS = agent.monthlyPriceILS;
        purchaseTitleHe = `גיוס עובד דיגיטלי: ${agent.titleHe}`;
        purchasedItemsHe = [
            `${agent.titleHe}: ${agent.roleSummaryHe}`,
            `מכסת עבודה חודשית: ${agent.includedActionsLabelHe}`,
        ];
        highlightsHe = [
            'העובד משתלב מיידית במשרד הדיגיטלי שלך (ללא צורך בהטמעה)',
            'ללא התחייבות — ניתן לשחרר בסוף החודש בלחיצה',
        ];
        agentIdsToActivate = [agent.id];
        storageBonusGB = agent.storageBonusGB;
    }
    else if (kind === 'office_rent') {
        priceILS = pricingCatalog_1.OFFICE_BASE_RENT.monthlyPriceILS;
        purchaseTitleHe = pricingCatalog_1.OFFICE_BASE_RENT.titleHe;
        purchasedItemsHe = pricingCatalog_1.OFFICE_BASE_RENT.highlightsHe;
        highlightsHe = [
            'בעלות מלאה על הנכסים והתוכן שלך',
            'סאב-דומיין פעיל 24/7 + הגנת יתרה אוטומטית',
        ];
    }
    else if (kind === 'overtime_pack') {
        const pack = pricingCatalog_1.OVERTIME_PACKS[itemId];
        if (!pack)
            throw new Error(`Unknown overtime pack: ${itemId}`);
        priceILS = pack.priceILS;
        purchaseTitleHe = pack.titleHe;
        purchasedItemsHe = [pack.descriptionHe];
        highlightsHe = [
            'הגדלת קיבולת מיידית לעובדי המשרד',
            `תוספת ${pack.extraStorageGB}GB שטח אחסון מדיה`,
        ];
        storageBonusGB = pack.extraStorageGB;
        overtimeBonusBudgetILS = pack.extraOvertimeBudgetILS;
    }
    else {
        throw new Error(`Unsupported purchase kind: ${kind}`);
    }
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const nextBillingAtIso = new Date(nowMs + 30 * 24 * 60 * 60 * 1000).toISOString();
    const tenantRef = db.collection('tenants').doc(cleanTenant);
    const walletRef = tenantRef.collection('settings').doc('wallet');
    const rosterRef = tenantRef.collection('settings').doc('staff_roster');
    const ledgerRef = tenantRef.collection('ledger').doc(`ldg_${nowMs}_${crypto.randomBytes(3).toString('hex')}`);
    const txResult = await db.runTransaction(async (tx) => {
        var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o;
        const [tenantSnap, walletSnap, rosterSnap] = await Promise.all([
            tx.get(tenantRef),
            tx.get(walletRef),
            tx.get(rosterRef),
        ]);
        if (!tenantSnap.exists && !testSkipPayment) {
            throw new Error(`Tenant "${cleanTenant}" not found`);
        }
        const tenantData = tenantSnap.exists ? (tenantSnap.data() || {}) : {};
        const walletData = walletSnap.exists ? (walletSnap.data() || {}) : {};
        const currentBalance = Number((_d = (_c = (_b = (_a = walletData.balance) !== null && _a !== void 0 ? _a : walletData.coins) !== null && _b !== void 0 ? _b : tenantData.coinBalance) !== null && _c !== void 0 ? _c : tenantData.coins) !== null && _d !== void 0 ? _d : 0);
        const effectiveChargeILS = testSkipPayment ? 0 : priceILS;
        if (!testSkipPayment && currentBalance < effectiveChargeILS) {
            throw new Error(`INSUFFICIENT_BALANCE: יתרתך (${currentBalance} ₪) אינה מספיקה לרכישה (${priceILS} ₪). נא לטעון מטבעות.`);
        }
        const prevRoster = rosterSnap.exists
            ? rosterSnap.data()
            : {
                officeRentActive: true,
                storageQuotaGB: pricingCatalog_1.OFFICE_BASE_RENT.includedStorageGB,
                storageUsedMB: 0,
                hiredAgents: {},
                updatedAtIso: nowIso,
            };
        // Validate add-on dependency
        if (!testSkipPayment && kind === 'agent') {
            const reqId = (_e = pricingCatalog_1.AGENTS_CATALOG[itemId]) === null || _e === void 0 ? void 0 : _e.requiresAgentId;
            if (reqId && ((_g = (_f = prevRoster.hiredAgents) === null || _f === void 0 ? void 0 : _f[reqId]) === null || _g === void 0 ? void 0 : _g.status) !== 'active') {
                throw new Error(`MISSING_DEPENDENCY: תוספת זו דורשת שקודם יגויס ${pricingCatalog_1.AGENTS_CATALOG[reqId].titleHe}.`);
            }
        }
        const nextBalance = Number((currentBalance - effectiveChargeILS).toFixed(2));
        const nextHiredAgents = Object.assign({}, (prevRoster.hiredAgents || {}));
        for (const aid of agentIdsToActivate) {
            const cfg = pricingCatalog_1.AGENTS_CATALOG[aid];
            nextHiredAgents[aid] = {
                agentId: aid,
                titleHe: cfg.titleHe,
                status: 'active',
                monthlyPriceILS: cfg.monthlyPriceILS,
                includedCostBudgetILS: cfg.maxInternalCostILS + (overtimeBonusBudgetILS > 0 ? overtimeBonusBudgetILS : 0),
                usedCostILS: ((_h = nextHiredAgents[aid]) === null || _h === void 0 ? void 0 : _h.usedCostILS) || 0,
                workUsedPct: ((_j = nextHiredAgents[aid]) === null || _j === void 0 ? void 0 : _j.workUsedPct) || 0,
                overtimeEnabled: typeof enableOvertime === 'boolean' ? enableOvertime : ((_l = (_k = nextHiredAgents[aid]) === null || _k === void 0 ? void 0 : _k.overtimeEnabled) !== null && _l !== void 0 ? _l : false),
                overtimeSpentILS: ((_m = nextHiredAgents[aid]) === null || _m === void 0 ? void 0 : _m.overtimeSpentILS) || 0,
                hiredAtIso: ((_o = nextHiredAgents[aid]) === null || _o === void 0 ? void 0 : _o.hiredAtIso) || nowIso,
            };
        }
        // Distribute overtime pack budget across active agents if applicable
        if (kind === 'overtime_pack' && overtimeBonusBudgetILS > 0) {
            const activeKeys = Object.keys(nextHiredAgents);
            if (activeKeys.length > 0) {
                const share = Number((overtimeBonusBudgetILS / activeKeys.length).toFixed(2));
                for (const k of activeKeys) {
                    if (nextHiredAgents[k]) {
                        nextHiredAgents[k].includedCostBudgetILS += share;
                        const b = Math.max(1, nextHiredAgents[k].includedCostBudgetILS);
                        nextHiredAgents[k].workUsedPct = Math.min(100, Math.round((nextHiredAgents[k].usedCostILS / b) * 100));
                    }
                }
            }
        }
        const activeAgentIds = Object.keys(nextHiredAgents).filter((k) => { var _a; return ((_a = nextHiredAgents[k]) === null || _a === void 0 ? void 0 : _a.status) === 'active'; });
        const activeModulesSet = new Set(Array.isArray(tenantData.activeModules) ? tenantData.activeModules : ['KosBranding', 'KosWebAi']);
        for (const aid of activeAgentIds) {
            (AGENT_TO_MODULES[aid] || []).forEach((m) => activeModulesSet.add(m));
        }
        tx.set(walletRef, {
            balance: nextBalance,
            coins: nextBalance,
            allowNegative: false,
            autoCloseOnZero: true,
            officeStatus: nextBalance > 0 ? 'active' : 'active',
            nextBillingAtIso: walletData.nextBillingAtIso || nextBillingAtIso,
            updatedAt: nowIso,
        }, { merge: true });
        tx.set(rosterRef, {
            activeBundleId: targetBundleId || prevRoster.activeBundleId || 'custom',
            officeRentActive: true,
            storageQuotaGB: Number(prevRoster.storageQuotaGB || pricingCatalog_1.OFFICE_BASE_RENT.includedStorageGB) + storageBonusGB,
            storageUsedMB: Number(prevRoster.storageUsedMB || 0),
            hiredAgents: nextHiredAgents,
            updatedAtIso: nowIso,
        }, { merge: true });
        tx.set(tenantRef, {
            coins: nextBalance,
            coinBalance: nextBalance,
            status: 'active',
            activeModules: Array.from(activeModulesSet),
            updatedAt: nowIso,
        }, { merge: true });
        tx.set(ledgerRef, {
            id: ledgerRef.id,
            type: kind === 'bundle' || kind === 'office_rent' ? 'office_rent' : kind === 'overtime_pack' ? 'overtime' : 'agent_salary',
            itemId,
            amountILS: -effectiveChargeILS,
            balanceAfterILS: nextBalance,
            descriptionHe: testSkipPayment ? `[טסט] ${purchaseTitleHe}` : purchaseTitleHe,
            createdAtIso: nowIso,
            createdAtMs: nowMs,
        });
        return {
            clientName: String(fallbackClientName || tenantData.clientName || cleanTenant),
            ownerPhone: String(fallbackOwnerPhone || tenantData.ownerPhone || ''),
            fullDomain: String(fallbackFullDomain || tenantData.fullDomain || `${cleanTenant}.kosun.pro`),
            nextBalance,
            activeAgentIds,
        };
    });
    // Generate signed PDF contract + deliver to WhatsApp
    const contract = await (0, contractPdfService_1.generateAndDeliverContractPdf)({
        db,
        tenantId: cleanTenant,
        clientName: txResult.clientName,
        ownerPhone: txResult.ownerPhone,
        fullDomain: txResult.fullDomain,
        purchaseTitleHe: testSkipPayment ? `[טסט] ${purchaseTitleHe}` : purchaseTitleHe,
        amountILS: testSkipPayment ? 0 : priceILS,
        paymentMethodHe: testSkipPayment ? 'מצב טסט (ללא חיוב)' : 'ארנק מטבעות המשרד',
        transactionId: ledgerRef.id,
        purchasedItemsHe,
        highlightsHe,
        hiredAgentIds: txResult.activeAgentIds,
        signatureDataUrl,
        whatsappChatId: normalizeTelToChatId(txResult.ownerPhone),
        startedAtIso: nowIso,
        nextBillingAtIso,
    });
    return {
        success: true,
        balanceCoins: txResult.nextBalance,
        contract,
    };
}
exports.purchaseOfficeOrAgent = purchaseOfficeOrAgent;
/**
 * Server-side metering & overtime deduction for every AI/Storage action.
 * Never exposes "token" wording to client; tracks percentage of agent work capacity
 * and deducts overtime from wallet only when enabled.
 */
async function meterAndChargeAiAction(params) {
    const { db, tenantId, agentId, actionLabelHe, metering } = params;
    const cleanTenant = String(tenantId || '').trim().toLowerCase();
    if (!cleanTenant || cleanTenant === '_master') {
        const cost = (0, pricingCatalog_1.calculateActionCostILS)(metering);
        return { ok: true, workUsedPct: 0, overtimeChargedILS: 0, actualCostILS: cost.actualCostILS };
    }
    const cost = (0, pricingCatalog_1.calculateActionCostILS)(metering);
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const tenantRef = db.collection('tenants').doc(cleanTenant);
    const walletRef = tenantRef.collection('settings').doc('wallet');
    const rosterRef = tenantRef.collection('settings').doc('staff_roster');
    const usageRef = tenantRef.collection('settings').doc('token_usage');
    const res = await db.runTransaction(async (tx) => {
        var _a, _b, _c;
        const [walletSnap, rosterSnap] = await Promise.all([
            tx.get(walletRef),
            tx.get(rosterRef),
        ]);
        const walletData = walletSnap.exists ? (walletSnap.data() || {}) : {};
        if (walletData.officeStatus === 'suspended') {
            throw new Error('OFFICE_FROZEN: המשרד מוקפא עקב יתרת 0. יש לטעון יתרה להמשך עבודה.');
        }
        const roster = rosterSnap.exists
            ? rosterSnap.data()
            : {
                officeRentActive: true,
                storageQuotaGB: pricingCatalog_1.OFFICE_BASE_RENT.includedStorageGB,
                storageUsedMB: 0,
                hiredAgents: {},
                updatedAtIso: nowIso,
            };
        const agentState = (_a = roster.hiredAgents) === null || _a === void 0 ? void 0 : _a[agentId];
        const currentBalance = Number((_c = (_b = walletData.balance) !== null && _b !== void 0 ? _b : walletData.coins) !== null && _c !== void 0 ? _c : 0);
        let overtimeChargedILS = 0;
        let nextWorkPct = (agentState === null || agentState === void 0 ? void 0 : agentState.workUsedPct) || 0;
        if (agentState && agentState.status === 'active') {
            const newUsedCost = Number((Number(agentState.usedCostILS || 0) + cost.actualCostILS).toFixed(4));
            const budget = Math.max(0.5, Number(agentState.includedCostBudgetILS || pricingCatalog_1.AGENTS_CATALOG[agentId].maxInternalCostILS));
            nextWorkPct = Math.min(100, Math.round((newUsedCost / budget) * 100));
            if (newUsedCost > budget) {
                if (!agentState.overtimeEnabled) {
                    throw new Error(`OVERTIME_APPROVAL_REQUIRED: ${agentState.titleHe} סיים 100% ממכסת השעות החודשית. יש לאשר שעות נוספות.`);
                }
                if (currentBalance < cost.retailPriceILS) {
                    throw new Error('INSUFFICIENT_BALANCE: היתרה בארנק אינה מספיקה לשעות נוספות.');
                }
                overtimeChargedILS = cost.retailPriceILS;
                const nextBalance = Number((currentBalance - overtimeChargedILS).toFixed(2));
                tx.set(walletRef, {
                    balance: nextBalance,
                    coins: nextBalance,
                    officeStatus: nextBalance <= 0 ? 'suspended' : 'active',
                    updatedAt: nowIso,
                }, { merge: true });
                tx.set(tenantRef, {
                    coins: nextBalance,
                    coinBalance: nextBalance,
                    status: nextBalance <= 0 ? 'suspended' : 'active',
                    updatedAt: nowIso,
                }, { merge: true });
                const ledgerRef = tenantRef.collection('ledger').doc(`ot_${nowMs}_${crypto.randomBytes(2).toString('hex')}`);
                tx.set(ledgerRef, {
                    id: ledgerRef.id,
                    type: 'overtime',
                    agentId,
                    amountILS: -overtimeChargedILS,
                    balanceAfterILS: nextBalance,
                    descriptionHe: `שעות נוספות (${agentState.titleHe}): ${actionLabelHe}`,
                    createdAtIso: nowIso,
                    createdAtMs: nowMs,
                });
            }
            const updatedAgent = Object.assign(Object.assign({}, agentState), { usedCostILS: newUsedCost, workUsedPct: nextWorkPct, overtimeSpentILS: Number((Number(agentState.overtimeSpentILS || 0) + overtimeChargedILS).toFixed(2)) });
            tx.set(rosterRef, {
                hiredAgents: Object.assign(Object.assign({}, roster.hiredAgents), { [agentId]: updatedAgent }),
                updatedAtIso: nowIso,
            }, { merge: true });
        }
        // Always record internal profitability metrics (for Master Back Office only)
        tx.set(usageRef, {
            subdomain: cleanTenant,
            totalCostUSD: admin.firestore.FieldValue.increment(cost.actualCostUSD),
            totalCostILS: admin.firestore.FieldValue.increment(cost.actualCostILS),
            retailBilledILS: admin.firestore.FieldValue.increment(overtimeChargedILS || cost.retailPriceILS),
            grossProfitILS: admin.firestore.FieldValue.increment(cost.netProfitILS),
            lastUsedAt: nowIso,
            updatedAt: nowIso,
        }, { merge: true });
        return { workUsedPct: nextWorkPct, overtimeChargedILS };
    });
    return {
        ok: true,
        workUsedPct: res.workUsedPct,
        overtimeChargedILS: res.overtimeChargedILS,
        actualCostILS: cost.actualCostILS,
    };
}
exports.meterAndChargeAiAction = meterAndChargeAiAction;
/**
 * Charges a tenant's credit card via Master Kesher credentials (server-only),
 * credits tenants/{tenantId}/settings/wallet atomically, and issues a signed PDF contract/receipt.
 */
async function chargeKesherAndTopupWallet(params) {
    var _a;
    const { db, amountILS, kesherPayload, signatureDataUrl, purchaseDescriptionHe } = params;
    const cleanTenant = String(params.tenantId || '').trim().toLowerCase();
    if (!cleanTenant || cleanTenant === '_master') {
        throw new Error('Invalid tenantId for Kesher wallet topup');
    }
    if (!amountILS || amountILS <= 0) {
        throw new Error('Amount must be greater than 0');
    }
    const masterKeysSnap = await db.collection('tenants').doc('_master').collection('settings').doc('api_keys').get();
    const masterKeys = masterKeysSnap.exists ? (masterKeysSnap.data() || {}) : {};
    const masterUserName = String(masterKeys.kesherUserName || '').trim();
    const masterApiKey = String(masterKeys.kesherApiKey || '').trim();
    const masterPaymentPageId = String(masterKeys.kesherPaymentPageId || '').trim();
    if (!masterUserName || !masterApiKey) {
        throw new Error('Master Kesher credentials are not configured in tenants/_master/settings/api_keys');
    }
    const enrichedPayload = Object.assign(Object.assign({}, (kesherPayload || {})), { Json: Object.assign(Object.assign(Object.assign({}, ((kesherPayload && kesherPayload.Json) || {})), { userName: masterUserName, password: masterApiKey }), (masterPaymentPageId && !((_a = kesherPayload === null || kesherPayload === void 0 ? void 0 : kesherPayload.Json) === null || _a === void 0 ? void 0 : _a.projectNumber) ? { projectNumber: masterPaymentPageId } : {})) });
    const kesherRes = await fetch('https://kesherhk.info/ConnectToKesher/ConnectToKesher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(enrichedPayload),
    });
    const rawText = await kesherRes.text();
    let parsed = {};
    try {
        parsed = JSON.parse(rawText);
    }
    catch (_b) {
        parsed = { raw: rawText };
    }
    const isSuccess = kesherRes.ok &&
        ((parsed === null || parsed === void 0 ? void 0 : parsed.Error) === '' ||
            (parsed === null || parsed === void 0 ? void 0 : parsed.error) === '' ||
            (parsed === null || parsed === void 0 ? void 0 : parsed.status) === 'ok' ||
            (parsed === null || parsed === void 0 ? void 0 : parsed.Status) === 'OK' ||
            Boolean((parsed === null || parsed === void 0 ? void 0 : parsed.TransactionId) || (parsed === null || parsed === void 0 ? void 0 : parsed.NumTransaction)));
    if (!isSuccess) {
        return {
            success: false,
            error: (parsed === null || parsed === void 0 ? void 0 : parsed.Error) || (parsed === null || parsed === void 0 ? void 0 : parsed.error) || 'החיוב בקשר נדחה',
            kesherResponse: parsed,
        };
    }
    const txId = String((parsed === null || parsed === void 0 ? void 0 : parsed.TransactionId) || (parsed === null || parsed === void 0 ? void 0 : parsed.NumTransaction) || `KSH_${Date.now()}`);
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const tenantRef = db.collection('tenants').doc(cleanTenant);
    const walletRef = tenantRef.collection('settings').doc('wallet');
    const ledgerRef = tenantRef.collection('ledger').doc(`topup_${nowMs}_${crypto.randomBytes(2).toString('hex')}`);
    const txResult = await db.runTransaction(async (tx) => {
        var _a, _b, _c, _d;
        const [tenantSnap, walletSnap] = await Promise.all([tx.get(tenantRef), tx.get(walletRef)]);
        const tenantData = tenantSnap.exists ? (tenantSnap.data() || {}) : {};
        const walletData = walletSnap.exists ? (walletSnap.data() || {}) : {};
        const prevBalance = Number((_d = (_c = (_b = (_a = walletData.balance) !== null && _a !== void 0 ? _a : walletData.coins) !== null && _b !== void 0 ? _b : tenantData.coinBalance) !== null && _c !== void 0 ? _c : tenantData.coins) !== null && _d !== void 0 ? _d : 0);
        const nextBalance = Number((prevBalance + amountILS).toFixed(2));
        tx.set(walletRef, {
            balance: nextBalance,
            coins: nextBalance,
            allowNegative: false,
            autoCloseOnZero: true,
            officeStatus: 'active',
            updatedAt: nowIso,
        }, { merge: true });
        tx.set(tenantRef, {
            coins: nextBalance,
            coinBalance: nextBalance,
            status: 'active',
            paymentTransactionId: txId,
            updatedAt: nowIso,
        }, { merge: true });
        tx.set(ledgerRef, {
            id: ledgerRef.id,
            type: 'topup',
            transactionId: txId,
            amountILS,
            balanceAfterILS: nextBalance,
            descriptionHe: purchaseDescriptionHe || `טעינת יתרה למשרד הדיגיטלי (קשר #${txId})`,
            createdAtIso: nowIso,
            createdAtMs: nowMs,
        });
        return {
            nextBalance,
            clientName: String(tenantData.clientName || cleanTenant),
            ownerPhone: String(tenantData.ownerPhone || ''),
            fullDomain: String(tenantData.fullDomain || `${cleanTenant}.kosun.pro`),
        };
    });
    // Record in Master kesher_transactions
    await db.collection('tenants').doc('_master').collection('kesher_transactions').doc(txId).set({
        id: txId,
        transactionId: txId,
        mode: 'wallet_topup',
        amount: amountILS,
        targetSubdomain: cleanTenant,
        settledTo: '_master',
        createdAt: nowIso,
    }, { merge: true });
    const rosterSnap = await tenantRef.collection('settings').doc('staff_roster').get();
    const roster = rosterSnap.exists ? rosterSnap.data() : null;
    const activeAgentIds = roster
        ? Object.keys(roster.hiredAgents || {}).filter((k) => { var _a, _b; return ((_b = (_a = roster.hiredAgents) === null || _a === void 0 ? void 0 : _a[k]) === null || _b === void 0 ? void 0 : _b.status) === 'active'; })
        : [];
    const contract = await (0, contractPdfService_1.generateAndDeliverContractPdf)({
        db,
        tenantId: cleanTenant,
        clientName: txResult.clientName,
        ownerPhone: txResult.ownerPhone,
        fullDomain: txResult.fullDomain,
        purchaseTitleHe: purchaseDescriptionHe || `טעינת יתרת מטבעות (₪${amountILS})`,
        amountILS,
        paymentMethodHe: 'כרטיס אשראי (קשר)',
        transactionId: txId,
        purchasedItemsHe: [
            `טעינת יתרת משרד בסך ₪${amountILS} (יתרה חדשה: ₪${txResult.nextBalance})`,
            'הפעלה/המשכיות מלאה של המשרד והעובדים הדיגיטליים',
        ],
        highlightsHe: [
            'ללא התחייבות מתמשכת וללא מינוס — תקרה מוגנת',
            'אפשרות להחזר כספי על יתרה שלא נוצלה תוך 14 יום בהתאם לאמנת השירות',
        ],
        hiredAgentIds: activeAgentIds,
        signatureDataUrl,
        whatsappChatId: normalizeTelToChatId(txResult.ownerPhone),
        startedAtIso: nowIso,
    });
    return {
        success: true,
        transactionId: txId,
        balanceCoins: txResult.nextBalance,
        contract,
        kesherResponse: parsed,
    };
}
exports.chargeKesherAndTopupWallet = chargeKesherAndTopupWallet;
/**
 * Daily billing & lifecycle check: warns 3 days before renewal, renews from wallet,
 * or suspends office if balance cannot cover renewal (zero negative balance).
 */
async function runDailyBillingAndLifecycleCron(db) {
    var _a, _b;
    const tenantsSnap = await db.collection('tenants').where('status', '==', 'active').get();
    const masterKeysSnap = await db.doc('tenants/_master/settings/api_keys').get();
    const masterKeys = masterKeysSnap.exists ? (masterKeysSnap.data() || {}) : {};
    const greenId = String(masterKeys.greenApiInstanceId || '');
    const greenToken = String(masterKeys.greenApiToken || '');
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const threeDaysMs = 3 * 24 * 60 * 60 * 1000;
    let checked = 0;
    let renewed = 0;
    let warned = 0;
    let suspended = 0;
    for (const tDoc of tenantsSnap.docs) {
        const tid = tDoc.id;
        if (tid === '_master' || tid === '_public')
            continue;
        checked++;
        const tData = tDoc.data() || {};
        const walletRef = tDoc.ref.collection('settings').doc('wallet');
        const rosterRef = tDoc.ref.collection('settings').doc('staff_roster');
        const [walletSnap, rosterSnap] = await Promise.all([walletRef.get(), rosterRef.get()]);
        if (!walletSnap.exists)
            continue;
        const wallet = walletSnap.data() || {};
        const nextBillingAtIso = wallet.nextBillingAtIso;
        if (!nextBillingAtIso)
            continue;
        const nextBillingMs = Date.parse(String(nextBillingAtIso));
        if (Number.isNaN(nextBillingMs))
            continue;
        const roster = rosterSnap.exists ? rosterSnap.data() : null;
        let monthlyTotal = pricingCatalog_1.OFFICE_BASE_RENT.monthlyPriceILS;
        if ((roster === null || roster === void 0 ? void 0 : roster.activeBundleId) && roster.activeBundleId !== 'custom' && pricingCatalog_1.BUNDLES_CATALOG[roster.activeBundleId]) {
            monthlyTotal = pricingCatalog_1.BUNDLES_CATALOG[roster.activeBundleId].monthlyPriceILS;
        }
        else if (roster === null || roster === void 0 ? void 0 : roster.hiredAgents) {
            for (const a of Object.values(roster.hiredAgents)) {
                if ((a === null || a === void 0 ? void 0 : a.status) === 'active')
                    monthlyTotal += Number(a.monthlyPriceILS || 0);
            }
        }
        const balance = Number((_b = (_a = wallet.balance) !== null && _a !== void 0 ? _a : wallet.coins) !== null && _b !== void 0 ? _b : 0);
        const chatId = normalizeTelToChatId(String(tData.ownerPhone || ''));
        // Renewal due
        if (nowMs >= nextBillingMs) {
            if (balance >= monthlyTotal) {
                const nextBalance = Number((balance - monthlyTotal).toFixed(2));
                const nextRenewalIso = new Date(nowMs + 30 * 24 * 60 * 60 * 1000).toISOString();
                await walletRef.set({
                    balance: nextBalance,
                    coins: nextBalance,
                    officeStatus: 'active',
                    nextBillingAtIso: nextRenewalIso,
                    updatedAt: nowIso,
                }, { merge: true });
                await tDoc.ref.set({ coins: nextBalance, coinBalance: nextBalance, updatedAt: nowIso }, { merge: true });
                // Reset monthly agent work meters
                if (roster === null || roster === void 0 ? void 0 : roster.hiredAgents) {
                    const resetAgents = {};
                    for (const [k, v] of Object.entries(roster.hiredAgents)) {
                        if (v)
                            resetAgents[k] = Object.assign(Object.assign({}, v), { usedCostILS: 0, workUsedPct: 0, overtimeSpentILS: 0 });
                    }
                    await rosterRef.set({ hiredAgents: resetAgents, updatedAtIso: nowIso }, { merge: true });
                }
                await tDoc.ref.collection('ledger').add({
                    type: 'office_rent',
                    amountILS: -monthlyTotal,
                    balanceAfterILS: nextBalance,
                    descriptionHe: `חידוש חודשי למשרד ולצוות העובדים`,
                    createdAtIso: nowIso,
                    createdAtMs: nowMs,
                });
                renewed++;
            }
            else {
                await walletRef.set({ officeStatus: 'suspended', updatedAt: nowIso }, { merge: true });
                await tDoc.ref.set({ status: 'suspended', updatedAt: nowIso }, { merge: true });
                suspended++;
                if (greenId && greenToken && chatId) {
                    await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenId, greenToken, chatId, `המשרד הדיגיטלי שלך (${tData.fullDomain || `${tid}.kosun.pro`}) הוקפא זמנית כי היתרה (₪${balance}) אינה מספיקה לחידוש החודשי (₪${monthlyTotal}). כל הנכסים שלך שמורים! טען יתרה כדי להחזיר את המשרד לפעולה מיידית.`).catch(() => { });
                }
            }
        }
        else if (nextBillingMs - nowMs <= threeDaysMs && balance < monthlyTotal && !wallet.renewalWarnedForCycle) {
            warned++;
            await walletRef.set({ renewalWarnedForCycle: nextBillingAtIso }, { merge: true });
            if (greenId && greenToken && chatId) {
                await (0, whatsappFlyerLanding_1.sendGreenApiText)(greenId, greenToken, chatId, `תזכורת מהמשרד הדיגיטלי (${tData.fullDomain || `${tid}.kosun.pro`}): בעוד כ-3 ימים יחול מועד החידוש החודשי (₪${monthlyTotal}). יתרתך כרגע היא ₪${balance}. מומלץ לטעון יתרה כדי שהמשרד והסוכנים ימשיכו לעבוד ללא הפסקה.`).catch(() => { });
            }
        }
    }
    return { checked, renewed, warned, suspended };
}
exports.runDailyBillingAndLifecycleCron = runDailyBillingAndLifecycleCron;
//# sourceMappingURL=billingGateway.js.map