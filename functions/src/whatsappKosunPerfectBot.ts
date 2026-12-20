import * as admin from 'firebase-admin';
import { resolveSenderTenantScope, sendGreenApiText } from './whatsappFlyerLanding';
import { handleWhatsAppSaritBot } from './whatsappSaritBot';
import { handleWhatsAppYonyBot } from './whatsappYonyBot';
import { handleWhatsAppCustomerServiceBot } from './whatsappCustomerServiceBot';

export interface WhatsAppKosunPerfectInput {
  db: admin.firestore.Firestore;
  resolvedTenantId: string;
  targetChatId: string;
  normPhone: string;
  senderName: string;
  messageText: string;
  fileMessageData?: {
    downloadUrl?: string;
    mimeType?: string;
    fileName?: string;
    caption?: string;
  } | null;
  apiKeys: Record<string, any>;
  geminiKey: string;
  greenApiInstanceId: string;
  greenApiToken: string;
}

export type HubWorkerKey = 'yony' | 'sarit' | 'itay' | 'koby';

interface HubWorkerOption {
  key: HubWorkerKey;
  nameHe: string;
  roleHe: string;
  badgeHe: string;
}

interface KosunPerfectSession {
  stage: 'select_tenant' | 'select_worker';
  tenantId: string;
  availableTenants?: Array<{ id: string; label: string }>;
  workers?: HubWorkerOption[];
  updatedAtMs: number;
}

const SESSION_TTL_MS = 20 * 60 * 1000;

function normalizeInput(raw: string): string {
  return String(raw || '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/\u00A0/g, ' ')
    .trim();
}

export function isKosunPerfectTrigger(rawText: string): boolean {
  const clean = normalizeInput(rawText)
    .replace(/[?!.,״"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!clean) return false;
  return (
    clean === 'קושאן פשוט מושלם' ||
    clean === 'היי קושאן פשוט מושלם' ||
    clean === 'שלום קושאן פשוט מושלם' ||
    clean === 'פשוט מושלם'
  );
}

async function resolveTenantWorkersList(
  db: admin.firestore.Firestore,
  tenantId: string
): Promise<{ companyName: string; workers: HubWorkerOption[] }> {
  const [tenantSnap, rosterSnap] = await Promise.all([
    db.collection('tenants').doc(tenantId).get(),
    db.doc(`tenants/${tenantId}/settings/staff_roster`).get(),
  ]);

  const tenantData = tenantSnap.exists ? tenantSnap.data() || {} : {};
  const companyName = String(tenantData.companyName || tenantData.clientName || tenantId).trim();
  const roster = rosterSnap.exists ? rosterSnap.data() || {} : {};
  const hired = (roster.hiredAgents || {}) as Record<string, any>;
  const activeModules: string[] = Array.isArray(tenantData.activeModules)
    ? tenantData.activeModules.map((m: any) => String(m).toLowerCase())
    : [];

  const workers: HubWorkerOption[] = [];

  const isActive = (agentKey: string) => {
    const a = hired[agentKey];
    return a && (a.status === 'active' || a.status === 'trial');
  };

  if (isActive('branding_agent') || activeModules.includes('kosbranding') || activeModules.includes('koswebai')) {
    const used = Number(roster.monthlyPagesUsed ?? 0);
    const limit = Number(roster.monthlyPageLimit ?? 5);
    workers.push({
      key: 'yony',
      nameHe: 'יוני',
      roleHe: 'מיתוג, אתר, דפי נחיתה ו-KosCloud',
      badgeHe: `${used}/${limit} עמודים החודש`,
    });
  }

  if (isActive('accounting_agent') || isActive('sarit_accounting') || tenantId === '_master') {
    workers.push({
      key: 'sarit',
      nameHe: 'שרית',
      roleHe: 'הנהלת חשבונות, קבלות, הוצאות ודוחות',
      badgeHe: 'כספים וחשבונות',
    });
  }

  if (isActive('crm_agent') || isActive('koby_crm') || activeModules.includes('koscrm') || activeModules.includes('kosforms')) {
    workers.push({
      key: 'koby',
      nameHe: 'קובי',
      roleHe: 'CRM, טפסים, לידים ואוטומציות וואטסאפ',
      badgeHe: 'מכירות ואוטומציה',
    });
  }

  // Itay (Customer Service / Reception) is available for any tenant as reception/CS sprint
  workers.push({
    key: 'itay',
    nameHe: 'איתי',
    roleHe: 'קבלת קהל, שירות לקוחות ושאלות ותשובות',
    badgeHe: 'נציג שירות',
  });

  return { companyName, workers };
}

function buildWorkersMenuMessage(
  senderName: string,
  companyName: string,
  tenantId: string,
  workers: HubWorkerOption[]
): string {
  const greeting = senderName ? `שלום ${senderName}! ` : 'שלום! ';
  const lines = workers.map(
    (w, i) => `${i + 1}️⃣ *${w.nameHe}* — ${w.roleHe} _(${w.badgeHe})_`
  );
  return [
    `${greeting}ברוך הבא ל-*קושאן — פשוט מושלם* ✨`,
    `משרד פעיל: *${companyName}* (${tenantId}.kosun.pro)`,
    '',
    'אלו העובדים הדיגיטליים שלך במשרד — בחר עובד לפתיחת הספרינט שלו (שלח מספר או שם):',
    ...lines,
    '0️⃣ *סגירה*',
  ].join('\n');
}

async function clearWorkerSubSessions(
  db: admin.firestore.Firestore,
  resolvedTenantId: string,
  normPhone: string,
  targetChatId: string
): Promise<void> {
  await Promise.all([
    db.collection('tenants').doc(resolvedTenantId).collection('whatsapp_yony_sessions').doc(normPhone || 'unknown').delete().catch(() => {}),
    db.collection('whatsapp_sarit_sessions').doc(normPhone || 'unknown').delete().catch(() => {}),
    db.collection('whatsapp_cs_bot_sessions').doc(targetChatId).delete().catch(() => {}),
  ]);
}

async function launchWorkerSprint(
  input: WhatsAppKosunPerfectInput,
  chosenTenant: string,
  workerKey: HubWorkerKey
): Promise<boolean> {
  if (workerKey === 'yony') {
    return handleWhatsAppYonyBot({
      ...input,
      preselectedTenantId: chosenTenant,
      messageText: 'יוני מה המצב',
    });
  }
  if (workerKey === 'sarit') {
    return handleWhatsAppSaritBot({
      ...input,
      preselectedTenantId: chosenTenant,
      messageText: 'שרית מה המצב',
    });
  }
  if (workerKey === 'itay') {
    return handleWhatsAppCustomerServiceBot({
      db: input.db,
      tenantId: chosenTenant,
      targetChatId: input.targetChatId,
      normPhone: input.normPhone,
      messageText: 'קושאן שירות לקוחות',
      selectedButtonId: '',
      greenApiInstanceId: input.greenApiInstanceId,
      greenApiToken: input.greenApiToken,
    });
  }
  // Koby CRM sprint quick launch
  const [contactsSnap, formsSnap] = await Promise.all([
    input.db.collection('tenants').doc(chosenTenant).collection('contacts').limit(50).get(),
    input.db.collection('tenants').doc(chosenTenant).collection('mod_forms').limit(20).get(),
  ]);
  await sendGreenApiText(
    input.greenApiInstanceId,
    input.greenApiToken,
    input.targetChatId,
    [
      `🚀 *ספרינט קובי — CRM ואוטומציות (${chosenTenant})*`,
      `• אנשי קשר ולידים ב-CRM: *${contactsSnap.size}*`,
      `• טפסים פעילים באתר: *${formsSnap.size}*`,
      '',
      `לפתיחת המשרד של קובי: https://${chosenTenant}.kosun.pro/koby`,
      '_(שלח *קושאן פשוט מושלם* בכל רגע כדי להחליף עובד)_',
    ].join('\n')
  );
  return true;
}

export async function handleWhatsAppKosunPerfectBot(
  input: WhatsAppKosunPerfectInput
): Promise<boolean> {
  const cleanText = normalizeInput(input.messageText);
  if (!cleanText) return false;

  const sessionRef = input.db
    .collection('whatsapp_kosun_perfect_sessions')
    .doc(input.normPhone || input.targetChatId || 'unknown');

  const isTrigger = isKosunPerfectTrigger(cleanText);
  const snap = await sessionRef.get();
  const existing = snap.exists ? (snap.data() as KosunPerfectSession) : null;
  const isFresh = Boolean(existing && Date.now() - (existing.updatedAtMs || 0) < SESSION_TTL_MS);

  if (!isTrigger && !isFresh) {
    return false;
  }

  const reply = async (text: string) => {
    await sendGreenApiText(input.greenApiInstanceId, input.greenApiToken, input.targetChatId, text);
  };

  if (!isTrigger && (cleanText === '0' || cleanText === 'סגור' || cleanText === 'ביטול')) {
    await sessionRef.delete().catch(() => {});
    await reply('סגור 👍 כתוב *קושאן פשוט מושלם* בכל רגע כדי לבחור עובד ולפתוח ספרינט.');
    return true;
  }

  if (isTrigger) {
    await clearWorkerSubSessions(input.db, input.resolvedTenantId, input.normPhone, input.targetChatId);
    const scope = await resolveSenderTenantScope(input.db, input.normPhone, input.apiKeys);

    if (scope.tenants.length > 1) {
      const mapped = scope.tenants.map((t) => ({ id: t.id, label: t.label }));
      const listLines = mapped.map((t, idx) => `${idx + 1}. ${t.label} (${t.id})`);
      await sessionRef.set({
        stage: 'select_tenant',
        tenantId: mapped[0]?.id || input.resolvedTenantId,
        availableTenants: mapped,
        updatedAtMs: Date.now(),
      } satisfies KosunPerfectSession);
      await reply(
        [
          `היי ${input.senderName || ''}! ברוך הבא ל-*קושאן — פשוט מושלם* ✨`,
          'לאיזה משרד נפתח עכשיו את צוות העובדים? (שלח מספר):',
          ...listLines,
          '0️⃣ סגירה',
        ].join('\n')
      );
      return true;
    }

    const activeTenant = scope.tenants[0]?.id || input.resolvedTenantId;
    const { companyName, workers } = await resolveTenantWorkersList(input.db, activeTenant);
    await sessionRef.set({
      stage: 'select_worker',
      tenantId: activeTenant,
      workers,
      updatedAtMs: Date.now(),
    } satisfies KosunPerfectSession);
    await reply(buildWorkersMenuMessage(input.senderName, companyName, activeTenant, workers));
    return true;
  }

  const session = existing!;

  if (session.stage === 'select_tenant') {
    const idx = parseInt(cleanText, 10) - 1;
    const tenants = session.availableTenants || [];
    const chosen = idx >= 0 && idx < tenants.length ? tenants[idx] : null;
    if (!chosen) {
      await reply('אנא בחר מספר תקין מרשימת המשרדים (או *0* לסגירה):');
      return true;
    }
    const { companyName, workers } = await resolveTenantWorkersList(input.db, chosen.id);
    await sessionRef.set({
      stage: 'select_worker',
      tenantId: chosen.id,
      workers,
      updatedAtMs: Date.now(),
    } satisfies KosunPerfectSession);
    await reply(buildWorkersMenuMessage(input.senderName, companyName, chosen.id, workers));
    return true;
  }

  if (session.stage === 'select_worker') {
    const workers = session.workers || [];
    const idx = parseInt(cleanText, 10) - 1;
    const lower = cleanText.toLowerCase();
    const chosen =
      idx >= 0 && idx < workers.length
        ? workers[idx]
        : workers.find((w) => lower.includes(w.nameHe) || lower.includes(w.key)) || null;

    if (!chosen) {
      await reply('בחר מספר עובד מהרשימה או כתוב את שמו (לדוגמה: יוני / שרית / איתי / קובי):');
      return true;
    }

    await sessionRef.delete().catch(() => {});
    return launchWorkerSprint(input, session.tenantId, chosen.key);
  }

  return false;
}
