import * as admin from 'firebase-admin';
import {
  TenantOption,
  resolveSenderTenantScope,
  sendGreenApiText,
  sendGreenApiTenantButtons,
} from './whatsappFlyerLanding';

export interface WaCapabilityItem {
  id: string;
  title: string;
  description: string;
  keywords: string[];
  buttonLabel: string;
  triggerCommand: string;
  requiredRole: 'all' | 'admin' | 'master';
}

/**
 * Single Source of Truth for all WhatsApp AI capabilities and their trigger keywords.
 */
export const WHATSAPP_CAPABILITY_REGISTRY: WaCapabilityItem[] = [
  {
    id: 'flyer_landing',
    title: 'יצירת עמוד נחיתה מפלייר',
    description: 'סריקת פלייר (תמונה/PDF), הפקת דוח עיצוב, ניקוי רקע ובניית עמוד + טופס KSF.',
    keywords: ['קושאן צור לי עמוד נחיתה', 'קושאן צריך עמוד נחיתה', 'קושאן בנה דף נחיתה'],
    buttonLabel: 'צור עמוד נחיתה',
    triggerCommand: 'קושאן צור לי עמוד נחיתה',
    requiredRole: 'admin',
  },
  {
    id: 'edit_page',
    title: 'עריכת עמוד קיים',
    description: 'בחירת עמוד קיים ועדכון כותרות, טקסטים, עיצוב או תמונות מבלי למחוק אזורים.',
    keywords: ['קושאן ערוך עמוד', 'קושאן עדכן עמוד', 'קושאן שנה דף'],
    buttonLabel: 'ערוך עמוד קיים',
    triggerCommand: 'קושאן ערוך עמוד',
    requiredRole: 'admin',
  },
  {
    id: 'edit_form',
    title: 'עריכת טופס מבונה הטפסים (KSF)',
    description: 'הוספה או שינוי של שדות CRM, כותרות וכפתור שליחה בטופס קיים.',
    keywords: ['קושאן ערוך טופס', 'קושאן עדכן טופס', 'קושאן שנה טופס'],
    buttonLabel: 'ערוך טופס קיים',
    triggerCommand: 'קושאן ערוך טופס',
    requiredRole: 'admin',
  },
  {
    id: 'add_form_to_page',
    title: 'הוספת אזור טופס לעמוד',
    description: 'חיבור טופס KSF קיים או יצירת טופס חדש והטמעתו כאזור בעמוד קיים.',
    keywords: ['קושאן הוסף טופס לעמוד', 'קושאן חבר טופס לעמוד', 'קושאן הוסף אזור טופס'],
    buttonLabel: 'הוסף טופס לעמוד',
    triggerCommand: 'קושאן הוסף טופס לעמוד',
    requiredRole: 'admin',
  },
  {
    id: 'cancel_session',
    title: 'ביטול או סגירת תהליך פעיל',
    description: 'סוגר את תהליך היצירה או העריכה הפתוח כרגע.',
    keywords: ['בטל', 'ביטול', 'סגור'],
    buttonLabel: 'סגור תהליך',
    triggerCommand: 'סגור',
    requiredRole: 'all',
  },
];

/**
 * If the incoming message is a quick-action button click from the discovery menu (`cap:<id>`),
 * resolves it into the matching trigger command string so downstream handlers process it seamlessly.
 */
export function resolveCapabilityQuickActionCommand(rawMessageText: string): string | null {
  const clean = (rawMessageText || '').trim();
  if (!clean) return null;

  if (clean.startsWith('cap:')) {
    const capId = clean.slice('cap:'.length).trim();
    const found = WHATSAPP_CAPABILITY_REGISTRY.find((c) => c.id === capId);
    return found ? found.triggerCommand : null;
  }

  const byLabel = WHATSAPP_CAPABILITY_REGISTRY.find(
    (c) => c.buttonLabel === clean && c.id !== 'cancel_session'
  );
  return byLabel ? byLabel.triggerCommand : null;
}

export function isCapabilityDiscoveryTrigger(rawMessageText: string): boolean {
  const lower = (rawMessageText || '').trim().toLowerCase();
  if (!lower) return false;
  return /^(קושאן[\s,:-]+)?(עזרה|תפריט|פקודות|יכולות|רשימת פקודות|מדריך|מה אתה יודע(\s+לעשות)?|מה יש לך)\??$/.test(
    lower
  );
}

async function fetchActiveBotKeywordsForTenant(
  db: admin.firestore.Firestore,
  tenantId: string
): Promise<string[]> {
  const lines: string[] = [];
  try {
    const effTenant = tenantId && tenantId !== '_master' ? tenantId : '_master';
    const snap = await db.collection('tenants').doc(effTenant).collection('wa_bot_configs').get();
    snap.forEach((docSnap) => {
      const d = docSnap.data() || {};
      if (d.isActive === false) return;
      const name = String(d.name || d.botName || docSnap.id).trim();
      const kw = Array.isArray(d.triggerKeywords)
        ? d.triggerKeywords.filter(Boolean).slice(0, 4).join(', ')
        : '';
      lines.push(`- *${name}*${kw ? ` (מילות מפתח: ${kw})` : ''}`);
    });
  } catch {
    // ignore missing collection
  }
  return lines.slice(0, 6);
}

export async function handleWhatsAppCapabilityDiscovery(params: {
  db: admin.firestore.Firestore;
  tenantId: string;
  targetChatId: string;
  normPhone: string;
  messageText: string;
  apiKeys: Record<string, any>;
  greenApiInstanceId: string;
  greenApiToken: string;
}): Promise<boolean> {
  const {
    db,
    tenantId,
    targetChatId,
    normPhone,
    messageText,
    apiKeys,
    greenApiInstanceId,
    greenApiToken,
  } = params;

  if (!isCapabilityDiscoveryTrigger(messageText)) {
    return false;
  }

  const { isMaster, authorized, tenants } = await resolveSenderTenantScope(db, normPhone, apiKeys);
  const roleLabel = isMaster ? 'מנהל ראשי (Master)' : authorized ? 'מנהל טננט' : 'משתמש';

  const visibleCapabilities = WHATSAPP_CAPABILITY_REGISTRY.filter((cap) => {
    if (cap.requiredRole === 'all') return true;
    if (cap.requiredRole === 'admin') return authorized || isMaster;
    if (cap.requiredRole === 'master') return isMaster;
    return false;
  });

  const activeBots = await fetchActiveBotKeywordsForTenant(
    db,
    tenants.length === 1 && !isMaster ? tenants[0].id : tenantId
  );

  const capLines = visibleCapabilities
    .map(
      (cap, idx) =>
        `${idx + 1}. *${cap.title}*\n   ${cap.description}\n   מילות מפתח: ${cap.keywords
          .map((k) => `"${k}"`)
          .join(' | ')}`
    )
    .join('\n\n');

  const botsBlock =
    activeBots.length > 0
      ? `\n\n*בוטים אוטומטיים פעילים בטננט:*\n${activeBots.join('\n')}`
      : '';

  const summaryMessage =
    `*יכולות קושאן הזמינות עבורך (${roleLabel}):*\n\n` +
    capLines +
    botsBlock;

  await sendGreenApiText(greenApiInstanceId, greenApiToken, targetChatId, summaryMessage);

  const quickButtons: TenantOption[] = visibleCapabilities
    .filter((c) => c.id !== 'cancel_session')
    .map((c) => ({
      id: c.id,
      label: c.buttonLabel,
    }));

  if (quickButtons.length > 0) {
    await sendGreenApiTenantButtons(
      greenApiInstanceId,
      greenApiToken,
      targetChatId,
      'להפעלה מהירה לחץ על אחת הפעולות:',
      quickButtons,
      'cap:'
    );
  }

  return true;
}
