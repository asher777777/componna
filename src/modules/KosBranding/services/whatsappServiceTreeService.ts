import {
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  Firestore,
} from 'firebase/firestore';
import { BrandDna, SYSTEM_COLLECTIONS } from '../../../core/contracts';
import {
  ServiceTreeBranch,
  ServiceTreeCategory,
  ServiceTreeNode,
  SERVICE_TREE_CATEGORY_META,
  TenantWhatsAppServiceTreeDoc,
} from '../types/whatsappServiceTree';
import { dispatchWhatsAppServiceTreesToKosai } from '../kosai/promptToKosai';

export function normalizeKeywordKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/[^\w\u0590-\u05ff-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function normalizePhoneDigits(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('972') ? '0' + digits.slice(3) : digits;
}

export function buildWaMeLink(gatewayPhone: string, keyword: string): string {
  const digits = String(gatewayPhone || '').replace(/\D/g, '');
  const intl = digits.startsWith('0') ? `972${digits.slice(1)}` : digits;
  const cleanPhone = intl || '972526968008';
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(keyword.trim())}`;
}

/**
 * Fetches the Master Manager WhatsApp Gateway phone number from _master settings/brand.
 */
export async function resolveManagerGatewayPhone(db: Firestore): Promise<string> {
  try {
    const masterKeysSnap = await getDoc(
      doc(db, 'tenants', '_master', 'settings', 'api_keys')
    );
    if (masterKeysSnap.exists()) {
      const d = masterKeysSnap.data();
      const candidate =
        d?.whatsappGatewayPhone ||
        d?.businessContactPhone ||
        d?.adminNotificationPhone ||
        d?.adminPhone;
      if (candidate) return normalizePhoneDigits(candidate);
    }

    const masterBrandSnap = await getDoc(
      doc(db, 'tenants', '_master', 'settings', 'brand_dna')
    );
    if (masterBrandSnap.exists()) {
      const trust = masterBrandSnap.data()?.trust;
      const candidate = trust?.whatsappSupportNumber || trust?.contactPhone;
      if (candidate) return normalizePhoneDigits(candidate);
    }
  } catch (err) {
    console.warn('[whatsappServiceTree] Could not resolve master gateway phone:', err);
  }
  return '0526968008';
}

/**
 * Fetches existing WhatsApp Service Tree document for a tenant.
 */
export async function loadTenantWhatsAppServiceTree(
  db: Firestore,
  tenantId: string
): Promise<TenantWhatsAppServiceTreeDoc | null> {
  const safeTenant = tenantId || '_master';
  const ref = doc(
    db,
    'tenants',
    safeTenant,
    SYSTEM_COLLECTIONS.KOS_WHATSUP_SERVICE_TREES,
    'default'
  );
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return snap.data() as TenantWhatsAppServiceTreeDoc;
}

/**
 * Saves the Service Tree to the tenant's collection AND updates the _master keyword routing index.
 */
export async function saveTenantWhatsAppServiceTree(
  db: Firestore,
  treeDoc: TenantWhatsAppServiceTreeDoc,
  previousKeyword?: string
): Promise<TenantWhatsAppServiceTreeDoc> {
  const safeTenant = treeDoc.tenantId || '_master';
  const now = Date.now();
  const normalizedKw = normalizeKeywordKey(treeDoc.keyword || safeTenant);
  const waMeLink = buildWaMeLink(treeDoc.managerGatewayPhone, treeDoc.keyword);

  const payload: TenantWhatsAppServiceTreeDoc = {
    ...treeDoc,
    id: 'default',
    tenantId: safeTenant,
    waMeLink,
    updatedAt: now,
    createdAt: treeDoc.createdAt || now,
  };

  // 1. Save in tenant-scoped customer service collection
  await setDoc(
    doc(db, 'tenants', safeTenant, SYSTEM_COLLECTIONS.KOS_WHATSUP_SERVICE_TREES, 'default'),
    payload,
    { merge: true }
  );

  // 2. Register keyword -> tenant routing in _master collection for O(1) webhook lookup
  if (normalizedKw) {
    await setDoc(
      doc(db, 'tenants', '_master', SYSTEM_COLLECTIONS.WHATSAPP_KEYWORD_ROUTING, normalizedKw),
      {
        keyword: treeDoc.keyword.trim(),
        normalizedKeyword: normalizedKw,
        tenantId: safeTenant,
        companyName: treeDoc.companyName,
        isActive: treeDoc.isActive,
        managerPhones: treeDoc.managerPhones || [],
        waMeLink,
        updatedAt: now,
      },
      { merge: true }
    );
  }

  // If keyword changed, deactivate old routing entry so stale links don't collide
  const prevNorm = previousKeyword ? normalizeKeywordKey(previousKeyword) : '';
  if (prevNorm && prevNorm !== normalizedKw) {
    await setDoc(
      doc(db, 'tenants', '_master', SYSTEM_COLLECTIONS.WHATSAPP_KEYWORD_ROUTING, prevNorm),
      { isActive: false, replacedBy: normalizedKw, updatedAt: now },
      { merge: true }
    );
  }

  return payload;
}

/**
 * Deterministic fallback builder if AI fails or returns partial data,
 * ensuring every tenant always gets a complete 4-branch semantic tree from BrandDna.
 */
function buildFallbackNodesFromBrand(
  brand: BrandDna,
  tenantId: string
): { welcomeMessage: string; nodes: Record<string, ServiceTreeNode> } {
  const company = brand.identity?.companyName || tenantId;
  const phone = brand.trust?.contactPhone || '052-6968008';
  const address = brand.trust?.officeAddress || 'משרדי החברה';
  const hours = (brand.trust as any)?.openingHours?.join(', ') || 'א׳-ה׳ 09:00-18:00';
  const servicesList = (brand.ecosystem?.services || []).slice(0, 4).join('\n• ');
  const baseUrl = `https://${tenantId === '_master' ? 'www' : tenantId}.kosun.pro`;

  const nodesList: ServiceTreeNode[] = [
    {
      id: 'marketing_root',
      category: 'marketing',
      parentId: null,
      title: 'אודות ושיווק',
      buttonText: 'אודות ושיווק',
      replyText: `*${company}* — ${brand.identity?.slogan || 'שירות ומצוינות'}\n${brand.identity?.organizationPurpose || ''}`,
      links: [{ label: 'לאתר המותג', url: baseUrl, type: 'showcase' }],
      childrenIds: ['marketing_uvp'],
      semanticKeywords: ['אודות', 'מי אתם', 'מידע', 'חזון', 'שיווק'],
      semanticIntents: ['היכרות עם העסק', 'מידע כללי על המותג'],
      synonyms: ['פרופיל', 'רקע', 'סיפור'],
    },
    {
      id: 'marketing_uvp',
      category: 'marketing',
      parentId: 'marketing_root',
      title: 'למה לבחור בנו',
      buttonText: 'היתרונות שלנו',
      replyText: brand.audience?.mainUvp || `ב-${company} תקבלו שירות אישי ומקצועי ברמה הגבוהה ביותר.`,
      childrenIds: [],
      semanticKeywords: ['יתרונות', 'למה אתם', 'בידול', 'המלצות'],
      semanticIntents: ['השוואה ויתרונות'],
      synonyms: ['איכות', 'ערך'],
    },
    {
      id: 'sales_root',
      category: 'sales',
      parentId: null,
      title: 'מוצרים, שירותים ותשלום',
      buttonText: 'מוצרים ותשלום',
      replyText: servicesList
        ? `השירותים והמוצרים שלנו ב-${company}:\n• ${servicesList}`
        : `נשמח להתאים עבורכם את החבילה המדויקת ב-${company}.`,
      links: [
        { label: 'לדף הזמנה ותשלום', url: `${baseUrl}/koscheckout`, type: 'payment' },
      ],
      childrenIds: ['sales_pricing'],
      semanticKeywords: ['מחיר', 'מכירה', 'מוצרים', 'שירותים', 'תשלום', 'רכישה', 'חבילות'],
      semanticIntents: ['בירור מחירים ורכישה', 'קבלת קישור לתשלום'],
      synonyms: ['עלות', 'להזמין', 'לקנות', 'סליקה'],
    },
    {
      id: 'sales_pricing',
      category: 'sales',
      parentId: 'sales_root',
      title: 'קישור לתשלום והזמנה',
      buttonText: 'תשלום והזמנה',
      replyText: `ניתן להשלים הזמנה ותשלום מאובטח בקישור המצורף, או לכתוב לנו איזה שירות מעניין אתכם.`,
      links: [{ label: 'מעבר לתשלום מאובטח', url: `${baseUrl}/koscheckout`, type: 'payment' }],
      childrenIds: [],
      semanticKeywords: ['תשלום', 'קישור לתשלום', 'סליקה', 'אשראי', 'קבלה'],
      semanticIntents: ['ביצוע תשלום מיידי'],
      synonyms: ['לשלם', 'חשבונית', 'הזמנה'],
    },
    {
      id: 'tech_support_root',
      category: 'tech_support',
      parentId: null,
      title: 'סיוע טכני והדרכה',
      buttonText: 'סיוע טכני',
      replyText: `צוות התמיכה הטכנית של ${company} כאן לעזור. ספרו לנו במה נתקלתם או בחרו נושא:`,
      childrenIds: ['tech_support_guide'],
      semanticKeywords: ['תמיכה', 'טכני', 'תקלה', 'שגיאה', 'לא עובד', 'הדרכה', 'חיבור'],
      semanticIntents: ['פתרון תקלה טכנית', 'קבלת הדרכה'],
      synonyms: ['עזרה טכנית', 'באג', 'מדריך'],
    },
    {
      id: 'tech_support_guide',
      category: 'tech_support',
      parentId: 'tech_support_root',
      title: 'מדריך התחלה מהירה',
      buttonText: 'התחלה מהירה',
      replyText: `תוכלו לצפות במדריכים ובשאלות הנפוצות באתר שלנו, או לכתוב כאן את השאלה המדויקת.`,
      links: [{ label: 'מרכז ההדרכה', url: baseUrl, type: 'support' }],
      childrenIds: [],
      semanticKeywords: ['מדריך', 'איך מתחילים', 'הגדרה', 'התקנה'],
      semanticIntents: ['למידת השימוש במערכת'],
      synonyms: ['הסבר', 'שימוש'],
    },
    {
      id: 'customer_service_root',
      category: 'customer_service',
      parentId: null,
      title: 'שירות לקוחות וזמנים',
      buttonText: 'שירות וזמנים',
      replyText: `שעות פעילות: ${hours}\nטלפון: ${phone}\nכתובת: ${address}`,
      childrenIds: ['customer_service_human'],
      semanticKeywords: ['שעות', 'פתוח', 'כתובת', 'טלפון', 'מיקום', 'שירות לקוחות'],
      semanticIntents: ['בירור שעות פעילות ודרכי הגעה'],
      synonyms: ['זמנים', 'מתי', 'איפה'],
    },
    {
      id: 'customer_service_human',
      category: 'customer_service',
      parentId: 'customer_service_root',
      title: 'דיבור עם נציג',
      buttonText: 'נציג אנושי',
      replyText: `הפנייה שלכם הועברה לנציג אנושי של ${company}. נחזור אליכם בהקדם כאן בוואטסאפ או בטלפון ${phone}.`,
      childrenIds: [],
      semanticKeywords: ['נציג', 'אנושי', 'מנהל', 'לדבר עם מישהו', 'שיחה'],
      semanticIntents: ['בקשה לנציג אנושי'],
      synonyms: ['אדם', 'מוקד', 'תתקשרו'],
    },
  ];

  const nodes: Record<string, ServiceTreeNode> = {};
  for (const n of nodesList) nodes[n.id] = n;

  return {
    welcomeMessage: `שלום וברוכים הבאים לשירות הדיגיטלי של *${company}*! בחרו נושא מהתפריט או כתבו לנו כל שאלה:`,
    nodes,
  };
}

/**
 * Main Registration & Generation Function:
 * Pulls all BrandDna + pages of the tenant, generates the 4 semantic trees via KosAi,
 * registers the tenant's keyword & wa.me link under the Manager's gateway, and persists to Firestore.
 */
export async function generateAndRegisterTenantServiceTree(params: {
  db: Firestore;
  tenantId: string;
  brandDna: BrandDna;
  desiredKeyword?: string;
  extraManagerPhones?: string[];
  apiKey?: string;
}): Promise<TenantWhatsAppServiceTreeDoc> {
  const { db, tenantId, brandDna, desiredKeyword, extraManagerPhones, apiKey } = params;
  const safeTenant = tenantId || '_master';
  const companyName = brandDna.identity?.companyName || safeTenant;

  // 1. Load existing pages/links for showcase & checkout enrichment
  const pages: Array<{ title: string; slug: string; url: string }> = [];
  try {
    const docsSnap = await getDocs(
      collection(db, 'tenants', safeTenant, SYSTEM_COLLECTIONS.PAGES)
    );
    docsSnap.forEach((d) => {
      const data = d.data();
      const slug = data.slug || d.id;
      const title = data.title || slug;
      pages.push({
        title,
        slug,
        url: `https://${safeTenant === '_master' ? 'www' : safeTenant}.kosun.pro/${slug}`,
      });
    });
  } catch (e) {
    console.warn('[whatsappServiceTree] Could not load tenant pages:', e);
  }

  // 2. Resolve manager gateway phone and authorized manager phones
  const gatewayPhone = await resolveManagerGatewayPhone(db);
  const managerPhoneSet = new Set<string>();
  [
    brandDna.trust?.contactPhone,
    brandDna.trust?.whatsappSupportNumber,
    ...(extraManagerPhones || []),
  ].forEach((p) => {
    const n = normalizePhoneDigits(p);
    if (n.length >= 7) managerPhoneSet.add(n);
  });

  try {
    const tenantDoc = await getDoc(doc(db, 'tenants', safeTenant));
    if (tenantDoc.exists()) {
      const td = tenantDoc.data();
      [td?.ownerPhone, td?.whatsapp, td?.phone].forEach((p) => {
        const n = normalizePhoneDigits(p);
        if (n.length >= 7) managerPhoneSet.add(n);
      });
    }
  } catch {}

  // 3. Determine unique keyword
  const existing = await loadTenantWhatsAppServiceTree(db, safeTenant);
  const keyword =
    (desiredKeyword && desiredKeyword.trim()) ||
    existing?.keyword ||
    (safeTenant === '_master' ? 'קושאן' : safeTenant);

  // 4. Generate 4 semantic trees via KosAi (with deterministic fallback)
  let welcomeMessage = '';
  const nodesMap: Record<string, ServiceTreeNode> = {};

  try {
    const aiResult = await dispatchWhatsAppServiceTreesToKosai(
      brandDna,
      { tenantId: safeTenant, pages },
      { apiKey, tenantId: safeTenant }
    );
    if (aiResult && Array.isArray(aiResult.nodes) && aiResult.nodes.length >= 4) {
      welcomeMessage =
        aiResult.welcomeMessage ||
        `שלום וברוכים הבאים ל-*${companyName}*! בחרו נושא או שאלו כל שאלה:`;
      for (const rawNode of aiResult.nodes) {
        if (!rawNode?.id) continue;
        nodesMap[rawNode.id] = {
          id: String(rawNode.id),
          category: (rawNode.category || 'customer_service') as ServiceTreeCategory,
          parentId: rawNode.parentId || null,
          title: String(rawNode.title || rawNode.buttonText || rawNode.id),
          buttonText: String(rawNode.buttonText || rawNode.title || rawNode.id).slice(0, 24),
          replyText: String(rawNode.replyText || ''),
          links: Array.isArray(rawNode.links) ? rawNode.links : [],
          childrenIds: Array.isArray(rawNode.childrenIds) ? rawNode.childrenIds : [],
          semanticKeywords: Array.isArray(rawNode.semanticKeywords)
            ? rawNode.semanticKeywords
            : [],
          semanticIntents: Array.isArray(rawNode.semanticIntents)
            ? rawNode.semanticIntents
            : [],
          synonyms: Array.isArray(rawNode.synonyms) ? rawNode.synonyms : [],
        };
      }
    }
  } catch (aiErr) {
    console.warn('[whatsappServiceTree] KosAi generation fallback triggered:', aiErr);
  }

  if (Object.keys(nodesMap).length === 0) {
    const fallback = buildFallbackNodesFromBrand(brandDna, safeTenant);
    welcomeMessage = fallback.welcomeMessage;
    Object.assign(nodesMap, fallback.nodes);
  }

  // Ensure all 4 root branches exist
  const categories: ServiceTreeCategory[] = [
    'marketing',
    'sales',
    'tech_support',
    'customer_service',
  ];
  const branches = {} as Record<ServiceTreeCategory, ServiceTreeBranch>;
  const fallbackAll = buildFallbackNodesFromBrand(brandDna, safeTenant);

  for (const cat of categories) {
    const rootId = `${cat}_root`;
    if (!nodesMap[rootId]) {
      nodesMap[rootId] = fallbackAll.nodes[rootId];
    }
    const meta = SERVICE_TREE_CATEGORY_META[cat];
    branches[cat] = {
      category: cat,
      title: meta.label,
      buttonText: nodesMap[rootId]?.buttonText || meta.buttonText,
      description: meta.description,
      rootNodeId: rootId,
    };
  }

  const treeDoc: TenantWhatsAppServiceTreeDoc = {
    id: 'default',
    tenantId: safeTenant,
    companyName,
    isActive: true,
    keyword,
    waMeLink: buildWaMeLink(gatewayPhone, keyword),
    managerGatewayPhone: gatewayPhone,
    managerPhones: Array.from(managerPhoneSet),
    welcomeMessage,
    branches,
    nodes: nodesMap,
    createdAt: existing?.createdAt || Date.now(),
    updatedAt: Date.now(),
  };

  return saveTenantWhatsAppServiceTree(db, treeDoc, existing?.keyword);
}
