import * as admin from 'firebase-admin';
import { GoogleGenerativeAI } from '@google/generative-ai';

export interface ServiceTreeLink {
  label: string;
  url: string;
  type: 'payment' | 'showcase' | 'support' | 'other';
}

export interface ServiceTreeNode {
  id: string;
  category: 'marketing' | 'sales' | 'tech_support' | 'customer_service';
  parentId: string | null;
  title: string;
  buttonText: string;
  replyText: string;
  links?: ServiceTreeLink[];
  childrenIds: string[];
  semanticKeywords: string[];
  semanticIntents: string[];
  synonyms: string[];
}

export interface TenantServiceTreeDoc {
  id: string;
  tenantId: string;
  companyName: string;
  isActive: boolean;
  keyword: string;
  waMeLink: string;
  managerGatewayPhone: string;
  managerPhones: string[];
  welcomeMessage: string;
  branches: Record<
    string,
    {
      category: string;
      title: string;
      buttonText: string;
      description: string;
      rootNodeId: string;
    }
  >;
  nodes: Record<string, ServiceTreeNode>;
}

export interface ServiceTreeRouterInput {
  db: admin.firestore.Firestore;
  targetChatId: string;
  normPhone: string;
  senderName: string;
  messageText: string;
  selectedButtonId?: string;
  selectedRowId?: string;
  geminiKey: string;
  managerInstanceId: string;
  managerToken: string;
  logStep?: (status: string, detail?: any) => Promise<void>;
}

function normalizeText(raw: string): string {
  return String(raw || '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/\u00A0/g, ' ')
    .toLowerCase()
    .trim();
}

function normalizeKeywordKey(raw: string): string {
  return normalizeText(raw)
    .replace(/[^\w\u0590-\u05ff-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizePhoneDigits(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('972') ? '0' + digits.slice(3) : digits;
}

function getGreenApiHost(instanceId: string): string {
  const inst = String(instanceId || '').trim();
  return inst.length >= 4 ? `https://${inst.slice(0, 4)}.api.greenapi.com` : 'https://api.green-api.com';
}

/**
 * Sends an interactive button or list message via the Manager's Green API instance,
 * always falling back cleanly to numbered plain text if interactive buttons fail.
 */
async function sendInteractiveMenu(params: {
  instanceId: string;
  token: string;
  chatId: string;
  bodyText: string;
  footerText?: string;
  pollTitle?: string;
  options: Array<{ id: string; title: string; description?: string }>;
}): Promise<void> {
  const { instanceId, token, chatId, bodyText, footerText, pollTitle, options } = params;
  const inst = String(instanceId || '').trim();
  const host = getGreenApiHost(inst);

  const sendText = async (msg: string) => {
    await fetch(`${host}/waInstance${inst}/sendMessage/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId, message: msg }),
    });
  };

  if (!options || options.length === 0) {
    await sendText(bodyText);
    return;
  }

  // Send interactive reply buttons (max 3 per message per Green API sendInteractiveButtonsReply spec)
  try {
    const endpoint = `${host}/waInstance${inst}/sendInteractiveButtonsReply/${token}`;
    const chunks: Array<Array<{ id: string; title: string }>> = [];
    for (let i = 0; i < options.length; i += 3) {
      chunks.push(options.slice(i, i + 3));
    }

    let allSucceeded = true;
    for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
      const chunk = chunks[cIdx];
      const payload = {
        chatId,
        header: cIdx === 0 ? (footerText || 'שירות לקוחות') : undefined,
        body: cIdx === 0 ? bodyText : (pollTitle || 'אפשרויות נוספות:'),
        footer: cIdx === chunks.length - 1 ? 'לחץ על כפתור לבחירה' : undefined,
        buttons: chunk.map((o) => ({
          buttonId: o.id,
          buttonText: o.title.slice(0, 25),
        })),
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        allSucceeded = false;
        console.warn('[whatsappServiceTreeRouter] sendInteractiveButtonsReply failed:', res.status, await res.text().catch(() => ''));
        break;
      }
    }
    if (allSucceeded) return;
  } catch (err) {
    console.warn('[whatsappServiceTreeRouter] sendInteractiveButtonsReply error:', err);
  }

  // Clean numbered text fallback
  const numberedFallback = `${bodyText}\n\n${options
    .map((o, idx) => `${idx + 1}. ${o.title}`)
    .join('\n')}\n\n_(השיבו במספר האפשרות)_`;
  await sendText(numberedFallback);
}

function resolveChoiceFromSession(
  messageText: string,
  choiceId: string,
  lastMenuOptions: any[]
): string {
  if (choiceId) return choiceId;
  if (!Array.isArray(lastMenuOptions) || lastMenuOptions.length === 0) return '';

  const normMsg = normalizeText(messageText);
  if (!normMsg) return '';

  // 1. Numeric reply ("1", "2", or Poll option "1. אודות ושיווק")
  const leadingNumMatch = normMsg.match(/^(\d+)(?:\.|$|\s)/);
  if (leadingNumMatch) {
    const idx = parseInt(leadingNumMatch[1], 10) - 1;
    if (idx >= 0 && idx < lastMenuOptions.length) {
      const item = lastMenuOptions[idx];
      return typeof item === 'string' ? item : item?.id || '';
    }
  }

  // 2. Exact or partial match on option title (e.g. from Poll vote text)
  for (const item of lastMenuOptions) {
    if (typeof item === 'object' && item?.title) {
      const t = normalizeText(item.title);
      if (t && (normMsg === t || normMsg.endsWith(t) || normMsg.includes(t))) {
        return item.id || '';
      }
    }
  }

  return '';
}

function formatNodeReply(node: ServiceTreeNode): string {
  let msg = `*${node.title}*\n\n${node.replyText}`;
  if (node.links && node.links.length > 0) {
    msg += '\n';
    for (const lnk of node.links) {
      if (!lnk.url) continue;
      const icon = lnk.type === 'payment' ? '💳' : lnk.type === 'support' ? '🛠️' : '🔗';
      msg += `\n${icon} *${lnk.label}:* ${lnk.url}`;
    }
  }
  return msg.trim();
}

/**
 * Local 0-token semantic scorer across semanticKeywords, semanticIntents, synonyms, title & buttonText.
 */
function scoreNodeLocally(query: string, node: ServiceTreeNode): number {
  const normQ = normalizeText(query);
  if (!normQ) return 0;
  const qWords = normQ.replace(/[.,/#!$%^&*;:{}=\-_`~()?"'״׳]/g, ' ').split(/\s+/).filter(Boolean);

  let score = 0;
  const checkPhrase = (phrase: string, weight: number) => {
    const p = normalizeText(phrase);
    if (!p) return;
    if (normQ === p) score += weight * 3;
    else if (normQ.includes(p)) score += weight * 2;
    else {
      const pWords = p.split(/\s+/).filter((w) => w.length > 1);
      for (const pw of pWords) {
        if (qWords.includes(pw)) score += weight;
      }
    }
  };

  (node.semanticKeywords || []).forEach((k) => checkPhrase(k, 5));
  (node.synonyms || []).forEach((s) => checkPhrase(s, 4));
  (node.semanticIntents || []).forEach((i) => checkPhrase(i, 3));
  checkPhrase(node.title, 3);
  checkPhrase(node.buttonText, 3);

  return score;
}

/**
 * Finds the best matching node in the tenant's 4 trees using local semantic scoring first,
 * and Gemini semantic classification if needed.
 */
async function findBestSemanticNode(
  query: string,
  tree: TenantServiceTreeDoc,
  geminiKey: string
): Promise<ServiceTreeNode | null> {
  const allNodes = Object.values(tree.nodes || {});
  if (allNodes.length === 0) return null;

  let bestNode: ServiceTreeNode | null = null;
  let bestScore = 0;

  for (const node of allNodes) {
    const s = scoreNodeLocally(query, node);
    if (s > bestScore) {
      bestScore = s;
      bestNode = node;
    }
  }

  // Strong deterministic match -> 0 tokens spent
  if (bestNode && bestScore >= 5) {
    return bestNode;
  }

  // Ambiguous or free-form question -> semantic match via Gemini against tree nodes
  if (geminiKey) {
    try {
      const genAI = new GoogleGenerativeAI(geminiKey);
      const model = genAI.getGenerativeModel({ model: 'gemini-3.8-flash-lite' });
      const catalog = allNodes.map((n) => ({
        id: n.id,
        title: n.title,
        keywords: n.semanticKeywords,
        intents: n.semanticIntents,
        synonyms: n.synonyms,
      }));
      const prompt = `הלקוח שאל בוואטסאפ: "${query}"
בחר את ה-id המתאים ביותר מתוך עצי השירות הבאים (או החזר "NONE" אם אין שום קשר):
${JSON.stringify(catalog)}
החזר אך ורק את ה-id המדויק (ללא מרכאות או הסברים).`;

      const res = await model.generateContent(prompt);
      const pickedId = res.response.text()?.trim().replace(/['"`]/g, '');
      if (pickedId && pickedId !== 'NONE' && tree.nodes[pickedId]) {
        return tree.nodes[pickedId];
      }
    } catch (err) {
      console.warn('[whatsappServiceTreeRouter] Gemini semantic fallback error:', err);
    }
  }

  return bestNode && bestScore >= 2 ? bestNode : null;
}

/**
 * Resolves whether the incoming phone belongs to a Tenant Manager or Master Super-Admin.
 */
async function resolveManagerIdentity(
  db: admin.firestore.Firestore,
  normPhone: string
): Promise<{ isManager: boolean; isSuperAdmin: boolean; tenantIds: string[] }> {
  const superAdminPhones = new Set<string>(['0526968008']);
  const matchedTenants = new Set<string>();

  try {
    const masterKeys = await db.collection('tenants').doc('_master').collection('settings').doc('api_keys').get();
    if (masterKeys.exists) {
      const d = masterKeys.data() || {};
      [d.adminPhone, d.adminNotificationPhone, d.whatsappAdminPhones, d.adminPhones]
        .flat()
        .filter(Boolean)
        .forEach((raw) => {
          String(raw)
            .split(/[,\s]+/)
            .map(normalizePhoneDigits)
            .filter((p) => p.length >= 7)
            .forEach((p) => superAdminPhones.add(p));
        });
    }
  } catch {}

  const isSuperAdmin = superAdminPhones.has(normPhone);

  try {
    const routingSnap = await db
      .collection('tenants')
      .doc('_master')
      .collection('whatsapp_keyword_routing')
      .where('managerPhones', 'array-contains', normPhone)
      .get();
    routingSnap.forEach((d) => {
      const tId = d.data()?.tenantId;
      if (tId) matchedTenants.add(String(tId));
    });
  } catch {}

  try {
    const tenantsSnap = await db.collection('tenants').get();
    tenantsSnap.forEach((tDoc) => {
      const td = tDoc.data() || {};
      const candidates = [td.ownerPhone, td.whatsapp, td.phone].map(normalizePhoneDigits);
      if (candidates.includes(normPhone)) {
        matchedTenants.add(tDoc.id);
      }
    });
  } catch {}

  return {
    isManager: isSuperAdmin || matchedTenants.size > 0,
    isSuperAdmin,
    tenantIds: Array.from(matchedTenants),
  };
}

/**
 * Handles Manager Mode menu, business data queries, and record creation.
 */

async function persistServiceTreeChat(params: {
  db: admin.firestore.Firestore;
  tenantId: string;
  targetChatId: string;
  normPhone: string;
  senderName: string;
  userText: string;
  replyText: string;
  mode: 'guest' | 'manager';
  matchedKeyword?: string;
  nodeId?: string;
  botName?: string;
  existingMessages?: any[];
}): Promise<void> {
  const {
    db,
    tenantId,
    targetChatId,
    normPhone,
    senderName,
    userText,
    replyText,
    mode,
    matchedKeyword,
    nodeId,
    botName,
    existingMessages = [],
  } = params;

  const now = Date.now();
  const updatedMessages = [
    ...existingMessages.slice(-40),
    { role: 'user', text: userText, timestamp: now },
    { role: 'model', text: replyText, timestamp: now + 50, nodeId: nodeId || null },
  ];

  const payload = {
    id: targetChatId,
    tenantId,
    phone: normPhone,
    contactPhone: normPhone,
    contactName: senderName || normPhone,
    mode,
    matchedKeyword: matchedKeyword || null,
    lastNodeId: nodeId || null,
    botName: botName || `שירות לקוחות (${tenantId})`,
    lastUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
    messages: updatedMessages,
  };

  try {
    // 1. Root session doc
    await db.collection('wa_bot_chats').doc(targetChatId).set(payload, { merge: true });
    // 2. Tenant-scoped chats (all chats under this tenant's keywords/service)
    if (tenantId && tenantId !== '_master') {
      await db
        .collection('tenants')
        .doc(tenantId)
        .collection('kos_whatsup_bot_chats')
        .doc(targetChatId)
        .set(payload, { merge: true });
    }
    // 3. Master-scoped chats (all chats of all tenants under _master)
    const masterDocId = tenantId === '_master' ? targetChatId : `${tenantId}__${targetChatId}`;
    await db
      .collection('tenants')
      .doc('_master')
      .collection('kos_whatsup_bot_chats')
      .doc(masterDocId)
      .set(payload, { merge: true });
  } catch (err) {
    console.warn('[whatsappServiceTreeRouter] Error persisting chat:', err);
  }
}

async function handleManagerMode(params: {
  db: admin.firestore.Firestore;
  targetChatId: string;
  normPhone: string;
  messageText: string;
  choiceId: string;
  sessionData: any;
  managerIdentity: { isSuperAdmin: boolean; tenantIds: string[] };
  managerInstanceId: string;
  managerToken: string;
}): Promise<boolean> {
  const {
    db,
    targetChatId,
    messageText,
    choiceId,
    sessionData,
    managerIdentity,
    managerInstanceId,
    managerToken,
  } = params;

  const activeTenantId =
    sessionData?.managerTenantId ||
    managerIdentity.tenantIds[0] ||
    '_master';

  const chatRef = db.collection('wa_bot_chats').doc(targetChatId);


  const sendManagerRoot = async (tenantId: string, prefix = '') => {
    const options = [
      { id: 'mgr_leads_today', title: 'לידים ואנשי קשר', description: 'הצגת לידים אחרונים בטננט' },
      { id: 'mgr_groups', title: 'קהילות (KosTogether)', description: 'סטטוס קבוצות וקהילות' },
      { id: 'mgr_create_lead', title: 'הוסף איש קשר חדש', description: 'יצירת רשומה מהירה ב-CRM' },
      { id: 'mgr_preview_guest', title: 'בדיקת תפריט לקוחות', description: 'צפייה בעץ השירות של הטננט' },
    ];
    if (managerIdentity.isSuperAdmin) {
      options.push({ id: 'mgr_switch_tenant', title: 'החלף טננט', description: 'שליטה בטננט אחר במערכת' });
    }
    await chatRef.set(
      {
        mode: 'manager',
        managerTenantId: tenantId,
        managerAwaitingInput: null,
        lastMenuOptions: options.map((o) => ({ id: o.id, title: o.title })),
        lastUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    await sendInteractiveMenu({
      instanceId: managerInstanceId,
      token: managerToken,
      chatId: targetChatId,
      bodyText: `${prefix}🛠️ *מצב ניהול — טננט: ${tenantId}*\nבחר פעולה עסקית:`,
      footerText: 'KOSUN26 Manager Gateway',
      options,
    });
  };

  // Handle two-step creation input
  if (sessionData?.managerAwaitingInput === 'create_lead' && messageText && !choiceId.startsWith('mgr_')) {
    const parts = messageText.trim().split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
    const name = parts[0] || 'לקוח חדש';
    const phone = normalizePhoneDigits(parts[1] || parts[0] || '');
    const newContact = {
      name,
      fullName: name,
      conta_name: name,
      kosun_crm_name: name,
      phone: phone || messageText.trim(),
      normalizedPhone: phone || messageText.trim(),
      conta_phone: phone || messageText.trim(),
      lead_source: 'יצירת מנהל בוואטסאפ',
      tags: ['נוצר מוואטסאפ מנהל'],
      tenantId: activeTenantId,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    await db.collection('tenants').doc(activeTenantId).collection('contacts').add(newContact);
    await chatRef.set({ managerAwaitingInput: null }, { merge: true });
    await sendManagerRoot(activeTenantId, `✅ איש הקשר *${name}* נשמר בהצלחה!\n\n`);
    return true;
  }

  let resolvedAction = resolveChoiceFromSession(messageText, choiceId, sessionData?.lastMenuOptions || []);

  const normMsg = normalizeText(messageText);
  if (
    !resolvedAction &&
    (normMsg === 'ניהול' || normMsg === 'מנהל' || normMsg === 'תפריט' || normMsg === 'admin')
  ) {
    await sendManagerRoot(activeTenantId);
    return true;
  }

  if (resolvedAction === 'mgr_leads_today') {
    const snap = await db
      .collection('tenants')
      .doc(activeTenantId)
      .collection('contacts')
      .orderBy('createdAt', 'desc')
      .limit(5)
      .get();
    const lines = snap.docs.map((d, i) => {
      const data = d.data();
      return `${i + 1}. *${data.name || data.conta_name || 'ללא שם'}* — ${data.normalizedPhone || data.phone || ''}`;
    });
    const text =
      lines.length > 0
        ? `📋 *5 אנשי קשר אחרונים (${activeTenantId}):*\n\n${lines.join('\n')}`
        : `אין עדיין אנשי קשר בטננט ${activeTenantId}.`;
    await sendInteractiveMenu({
      instanceId: managerInstanceId,
      token: managerToken,
      chatId: targetChatId,
      bodyText: text,
      options: [{ id: 'mgr_back_root', title: 'חזרה לתפריט ניהול' }],
    });
    await chatRef.set({ lastMenuOptions: [{ id: 'mgr_back_root', title: 'חזרה לתפריט ניהול' }] }, { merge: true });
    return true;
  }

  if (resolvedAction === 'mgr_groups') {
    const snap = await db.collection('tenants').doc(activeTenantId).collection('crm_groups').limit(8).get();
    const lines = snap.docs.map((d, i) => `${i + 1}. *${d.data()?.name || d.id}*`);
    const text =
      lines.length > 0
        ? `👥 *קהילות וקבוצות (${activeTenantId}):*\n\n${lines.join('\n')}`
        : `לא נמצאו קבוצות בטננט ${activeTenantId}.`;
    await sendInteractiveMenu({
      instanceId: managerInstanceId,
      token: managerToken,
      chatId: targetChatId,
      bodyText: text,
      options: [{ id: 'mgr_back_root', title: 'חזרה לתפריט ניהול' }],
    });
    await chatRef.set({ lastMenuOptions: [{ id: 'mgr_back_root', title: 'חזרה לתפריט ניהול' }] }, { merge: true });
    return true;
  }

  if (resolvedAction === 'mgr_create_lead') {
    await chatRef.set({ managerAwaitingInput: 'create_lead' }, { merge: true });
    await sendInteractiveMenu({
      instanceId: managerInstanceId,
      token: managerToken,
      chatId: targetChatId,
      bodyText: `✍️ *יצירת איש קשר חדש (${activeTenantId})*\nשלח עכשיו בהודעה אחת: *שם, טלפון*\n(לדוגמה: דוד כהן, 0501234567)`,
      options: [{ id: 'mgr_back_root', title: 'ביטול וחזרה' }],
    });
    return true;
  }

  if (resolvedAction === 'mgr_switch_tenant' && managerIdentity.isSuperAdmin) {
    const tSnap = await db.collection('tenants').limit(9).get();
    const opts = tSnap.docs.map((d) => ({
      id: `mgr_set_tenant:${d.id}`,
      title: d.data()?.name || d.id,
      description: `מזהה: ${d.id}`,
    }));
    await chatRef.set({ lastMenuOptions: opts.map((o) => ({ id: o.id, title: o.title })) }, { merge: true });
    await sendInteractiveMenu({
      instanceId: managerInstanceId,
      token: managerToken,
      chatId: targetChatId,
      bodyText: '🔄 בחר טננט לניהול:',
      options: opts,
    });
    return true;
  }

  if (resolvedAction.startsWith('mgr_set_tenant:') && managerIdentity.isSuperAdmin) {
    const newTenant = resolvedAction.split(':')[1];
    await sendManagerRoot(newTenant, `✅ עברת לטננט *${newTenant}*.\n\n`);
    return true;
  }

  if (resolvedAction === 'mgr_back_root') {
    await sendManagerRoot(activeTenantId);
    return true;
  }

  // If manager selected 'mgr_preview_guest', fall through to guest service tree for activeTenantId
  if (resolvedAction === 'mgr_preview_guest') {
    await chatRef.set(
      { mode: 'guest', serviceTreeTenantId: activeTenantId, currentNodeId: 'root' },
      { merge: true }
    );
    return false;
  }

  // If manager sent something while already in manager mode without matching a command, show root menu
  if (sessionData?.mode === 'manager') {
    await sendManagerRoot(activeTenantId);
    return true;
  }

  return false;
}

/**
 * Main Entrypoint called from whatsappWebhook.
 * Returns true if the message was handled by the Manager Gateway or Tenant Service Tree.
 */
export async function handleServiceTreeAndManagerGateway(
  input: ServiceTreeRouterInput
): Promise<boolean> {
  const {
    db,
    targetChatId,
    normPhone,
    messageText,
    selectedButtonId,
    selectedRowId,
    geminiKey,
    managerInstanceId,
    managerToken,
    logStep,
  } = input;

  const choiceId = String(selectedButtonId || selectedRowId || '').trim();
  const normMsg = normalizeText(messageText);
  const chatRef = db.collection('wa_bot_chats').doc(targetChatId);
  const chatSnap = await chatRef.get();
  const sessionData = chatSnap.exists ? chatSnap.data() || {} : {};

  // 0. Session & Cache Reset Keyword ("איפוס", "נקה", "נקה מטמון", "התחל מחדש", "reset", "clear")
  const RESET_KEYWORDS = new Set([
    'איפוס',
    'נקה',
    'נקה מטמון',
    'נקה סשן',
    'ניקוי',
    'התחל מחדש',
    'reset',
    '/reset',
    'clear',
  ]);
  if (RESET_KEYWORDS.has(normMsg)) {
    const prevSnap = await chatRef.get();
    const prevData = prevSnap.exists ? prevSnap.data() || {} : {};
    const prevTenant = prevData.serviceTreeTenantId || prevData.managerTenantId || '_master';

    await chatRef.set(
      {
        mode: null,
        serviceTreeTenantId: null,
        managerTenantId: null,
        managerAwaitingInput: null,
        currentNodeId: null,
        lastMenuOptions: [],
        botId: null,
        messages: [],
        lastUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    await db.collection('wa_chat_throttles').doc(targetChatId).delete().catch(() => {});

    const host = getGreenApiHost(managerInstanceId);
    await fetch(`${host}/waInstance${String(managerInstanceId).trim()}/sendMessage/${managerToken}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chatId: targetChatId,
        message: '🧹 *השיחה והמטמון אופסו בהצלחה!*\nניתן לשלוח כעת מילת מפתח חדשה כדי להתחיל מחדש.',
      }),
    });

    if (logStep) {
      await logStep('Session & cache cleared by reset keyword', {
        targetTenantId: prevTenant,
        matchedKeyword: normMsg,
      });
    }
    return true;
  }

  // 1. Check if sender is an authorized Manager (unless explicitly testing guest mode)
  const managerIdentity = await resolveManagerIdentity(db, normPhone);
  const lastSecMgr = sessionData?.lastUpdatedAt?.seconds || 0;
  const hasActiveManagerSession =
    sessionData?.mode === 'manager' &&
    (!lastSecMgr || Date.now() - lastSecMgr * 1000 <= 30 * 60 * 1000);

  const wantsManager =
    choiceId.startsWith('mgr_') ||
    normMsg === 'ניהול' ||
    normMsg === 'מנהל' ||
    normMsg === 'admin' ||
    normMsg === 'תפריט ניהול' ||
    hasActiveManagerSession;

  if (managerIdentity.isManager && wantsManager && choiceId !== 'mgr_preview_guest') {
    const handled = await handleManagerMode({
      db,
      targetChatId,
      normPhone,
      messageText,
      choiceId,
      sessionData,
      managerIdentity,
      managerInstanceId,
      managerToken,
    });
    if (handled) {
      if (logStep) await logStep('Handled by Manager Gateway Mode', { normPhone, targetTenantId: sessionData?.managerTenantId || managerIdentity.tenantIds[0] || '_master' });
      return true;
    }
  }

  // 2. Guest Mode: Check if incoming message matches a tenant's entry keyword in _master routing
  let targetTenantId: string | null = null;
  let isFreshKeywordEntry = false;

  const kwKey = normalizeKeywordKey(messageText);
  if (kwKey) {
    try {
      const routeDoc = await db
        .collection('tenants')
        .doc('_master')
        .collection('whatsapp_keyword_routing')
        .doc(kwKey)
        .get();
      if (routeDoc.exists && routeDoc.data()?.isActive !== false) {
        targetTenantId = routeDoc.data()?.tenantId || null;
        isFreshKeywordEntry = Boolean(targetTenantId);
      }
    } catch (err) {
      console.warn('[whatsappServiceTreeRouter] Keyword routing lookup error:', err);
    }
  }

  // If manager clicked "preview guest", load their tenant
  if (choiceId === 'mgr_preview_guest') {
    targetTenantId = sessionData?.managerTenantId || managerIdentity.tenantIds[0] || '_master';
    isFreshKeywordEntry = true;
  }

  // Otherwise check active guest session (30 min TTL)
  if (!targetTenantId && sessionData?.serviceTreeTenantId) {
    const lastSec = sessionData?.lastUpdatedAt?.seconds || 0;
    if (!lastSec || Date.now() - lastSec * 1000 <= 30 * 60 * 1000) {
      targetTenantId = sessionData.serviceTreeTenantId;
    }
  }

  console.log('[ServiceTreeRouter] State:', { targetChatId, targetTenantId, isFreshKeywordEntry, choiceId, messageText, sessionMode: sessionData?.mode, sessionTenant: sessionData?.serviceTreeTenantId });
  if (!targetTenantId) {
    return false;
  }

  // 3. Load Tenant Service Tree
  const treeSnap = await db
    .collection('tenants')
    .doc(targetTenantId)
    .collection('kos_whatsup_service_trees')
    .doc('default')
    .get();

  if (!treeSnap.exists) {
    return false;
  }

  const tree = treeSnap.data() as TenantServiceTreeDoc;
  if (!tree || tree.isActive === false) {
    return false;
  }

  const sendRootBranches = async () => {
    const branchOrder: Array<'marketing' | 'sales' | 'tech_support' | 'customer_service'> = [
      'marketing',
      'sales',
      'tech_support',
      'customer_service',
    ];
    const options = branchOrder
      .map((cat) => {
        const b = tree.branches?.[cat];
        if (!b) return null;
        return {
          id: `node:${b.rootNodeId}`,
          title: b.buttonText || b.title,
          description: b.description,
        };
      })
      .filter(Boolean) as Array<{ id: string; title: string; description?: string }>;

    await chatRef.set(
      {
        mode: 'guest',
        serviceTreeTenantId: targetTenantId,
        currentNodeId: 'root',
        lastMenuOptions: options.map((o) => ({ id: o.id, title: o.title })),
        lastUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    await sendInteractiveMenu({
      instanceId: managerInstanceId,
      token: managerToken,
      chatId: targetChatId,
      bodyText: tree.welcomeMessage || `ברוכים הבאים ל-*${tree.companyName}*! בחרו נושא מהתפריט או שאלו כל שאלה:`,
      footerText: tree.companyName,
      options,
    });
  };

  if (isFreshKeywordEntry || choiceId === 'node:root' || normMsg === 'תפריט' || normMsg === 'חזרה') {
    await sendRootBranches();
    await persistServiceTreeChat({
      db,
      tenantId: targetTenantId,
      targetChatId,
      normPhone,
      senderName: input.senderName,
      userText: messageText,
      replyText: tree.welcomeMessage || `ברוכים הבאים ל-${tree.companyName}`,
      mode: 'guest',
      matchedKeyword: tree.keyword,
      nodeId: 'root',
      botName: tree.companyName,
      existingMessages: sessionData?.messages || [],
    });
    if (logStep) await logStep('Service Tree: Sent root menu', { targetTenantId, matchedKeyword: tree.keyword });
    return true;
  }

  // 4. Resolve selected node by button/list ID, numeric reply, or semantic matching
  let targetNode: ServiceTreeNode | null = null;

  const resolvedChoice = resolveChoiceFromSession(messageText, choiceId, sessionData?.lastMenuOptions || []);
  if (resolvedChoice === 'node:root') {
    await sendRootBranches();
    return true;
  }
  if (resolvedChoice.startsWith('node:')) {
    const nid = resolvedChoice.slice(5);
    targetNode = tree.nodes?.[nid] || null;
  }

  if (!targetNode && messageText.trim()) {
    targetNode = await findBestSemanticNode(messageText, tree, geminiKey);
  }

  console.log('[ServiceTreeRouter] Resolved node:', { resolvedChoice, foundNodeId: targetNode?.id || null });
  if (!targetNode) {
    return false;
  }

  // 5. Send node reply + child buttons + back to main menu button
  const childOptions = (targetNode.childrenIds || [])
    .map((cid) => tree.nodes?.[cid])
    .filter(Boolean)
    .map((child) => ({
      id: `node:${child.id}`,
      title: child.buttonText || child.title,
    }));

  const menuOptions = [
    ...childOptions,
    { id: 'node:root', title: 'תפריט ראשי' },
  ];

  await chatRef.set(
    {
      mode: 'guest',
      serviceTreeTenantId: targetTenantId,
      currentNodeId: targetNode.id,
      lastMenuOptions: menuOptions.map((o) => ({ id: o.id, title: o.title })),
      lastUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await sendInteractiveMenu({
    instanceId: managerInstanceId,
    token: managerToken,
    chatId: targetChatId,
    bodyText: formatNodeReply(targetNode),
    footerText: tree.companyName,
    options: menuOptions,
  });

  await persistServiceTreeChat({
    db,
    tenantId: targetTenantId,
    targetChatId,
    normPhone,
    senderName: input.senderName,
    userText: messageText,
    replyText: formatNodeReply(targetNode),
    mode: 'guest',
    matchedKeyword: tree.keyword,
    nodeId: targetNode.id,
    botName: tree.companyName,
    existingMessages: sessionData?.messages || [],
  });
  if (logStep) {
    await logStep('Service Tree: Node matched & replied', {
      targetTenantId,
      matchedKeyword: tree.keyword,
      nodeId: targetNode.id,
      viaChoice: Boolean(choiceId),
    });
  }

  return true;
}
