import { Firestore, collection, getDocs } from 'firebase/firestore';
import { SYSTEM_COLLECTIONS } from '../../../core/contracts';
import { fetchLiveCrmAnalytics } from '../../KosCrm/services/crmAnalyticsService';
import type { Contact } from '../../KosCrm/types';
import { receiptGlossaryService } from '../../KosPay/services/receiptGlossaryService';

export interface SaritContactOption {
  id: string;
  name: string;
  phone: string;
  email: string;
  tz: string;
  city: string;
  bankName: string;
  bankBranch: string;
  bankAccount: string;
  totalSpent: number;
}

export interface SaritFacetOption {
  name: string;
  count: number;
}

export interface SaritGlossaryOption {
  id: string;
  name: string;
  defaultPrice: number;
  category?: string;
}

export interface SaritCampaignOption {
  id: string;
  title: string;
}

export interface SaritPackageOption {
  id: string;
  name: string;
  price: number;
}

export interface SaritDocumentOption {
  id: string;
  title: string;
  subtitle: string;
  shareText: string;
  url?: string;
}

export interface SaritTenantAssets {
  contacts: SaritContactOption[];
  cities: SaritFacetOption[];
  tags: SaritFacetOption[];
  communities: SaritFacetOption[];
  glossaryItems: SaritGlossaryOption[];
  campaigns: SaritCampaignOption[];
  packages: SaritPackageOption[];
  documents?: SaritDocumentOption[];
}

function getLocalGlossaryOptions(): SaritGlossaryOption[] {
  try {
    return receiptGlossaryService
      .getItems()
      .filter((item) => Boolean(item?.name?.trim()))
      .map((item) => ({
        id: String(item.id),
        name: item.name.trim(),
        defaultPrice: Number(item.defaultPrice || 0) || 0,
        ...(item.category ? { category: String(item.category) } : {}),
      }));
  } catch {
    return [];
  }
}

function mapContactToOption(contact: Contact): SaritContactOption {
  const name = String(
    contact.kosun_crm_name ||
      contact.conta_name ||
      contact.fullName ||
      contact.name ||
      ''
  ).trim();
  const phone = String(
    contact.kosun_crm_phone ||
      contact.conta_phone ||
      contact.phone ||
      contact.mobile ||
      ''
  ).trim();
  const email = String(contact.kosun_crm_email || contact.email || '').trim();
  const tz = String(
    contact.kosun_crm_gov_id || contact.tz || contact.tg1 || contact.govId || ''
  ).trim();
  const city = String(
    contact.kosun_crm_city || contact.mh_crm_city || contact.city || ''
  ).trim();
  const bankName = String(
    contact.bankName || contact.bank_name || contact.kosun_crm_bank_name || ''
  ).trim();
  const bankBranch = String(
    contact.bankBranch || contact.bank_branch || contact.kosun_crm_bank_branch || ''
  ).trim();
  const bankAccount = String(
    contact.bankAccount || contact.bank_account || contact.kosun_crm_bank_account || ''
  ).trim();
  const totalSpent = Number(contact.total_spent || 0) || 0;

  return {
    id: String(contact.id || ''),
    name,
    phone,
    email,
    tz,
    city,
    bankName,
    bankBranch,
    bankAccount,
    totalSpent,
  };
}

function toSortedFacets(counts: Record<string, number> | Map<string, number>): SaritFacetOption[] {
  const entries = counts instanceof Map ? Array.from(counts.entries()) : Object.entries(counts);
  return entries
    .map(([name, count]) => ({ name: name.trim(), count: Number(count) || 0 }))
    .filter((entry) => entry.name.length > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'he'));
}

async function safeGetDocs(
  db: Firestore,
  tenantId: string,
  collectionName: string
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  try {
    const snap = await getDocs(collection(db, 'tenants', tenantId, collectionName));
    return snap.docs.map((d) => ({
      id: d.id,
      data: (d.data() || {}) as Record<string, unknown>,
    }));
  } catch {
    return [];
  }
}

export async function loadSaritTenantAssets(
  db: Firestore | null | undefined,
  tenantId: string
): Promise<SaritTenantAssets> {
  const localGlossary = getLocalGlossaryOptions();

  if (!db) {
    return {
      contacts: [],
      cities: [],
      tags: [],
      communities: [],
      glossaryItems: localGlossary,
      campaigns: [],
      packages: [],
    };
  }

  const effTenant = (tenantId || '').trim() || '_master';
  const crmCollections = {
    contacts: `tenants/${effTenant}/${SYSTEM_COLLECTIONS.CONTACTS}`,
    leads: `tenants/${effTenant}/mod_crm_leads`,
    groups: `tenants/${effTenant}/${SYSTEM_COLLECTIONS.GROUPS}`,
    customFields: `tenants/${effTenant}/crm_custom_fields`,
    savedViews: `tenants/${effTenant}/crm_analytics_saved_views`,
    forms: `tenants/${effTenant}/${SYSTEM_COLLECTIONS.SMART_FORMS}`,
    formSubmissionsSubcollection: 'submissions',
  };

  const [analyticsData, groupDocs, campaignDocs, packageDocs, glossaryDocs, receiptGlossaryDocs, accountingDocs, kesherTxDocs, paymentRequestDocs, mediaDocs] = await Promise.all([
    fetchLiveCrmAnalytics(db.app, effTenant, undefined, crmCollections).catch(() => null),
    safeGetDocs(db, effTenant, SYSTEM_COLLECTIONS.GROUPS),
    safeGetDocs(db, effTenant, SYSTEM_COLLECTIONS.CAMPAIGNS),
    safeGetDocs(db, effTenant, SYSTEM_COLLECTIONS.CRM_SUBSCRIPTION_PACKAGES),
    safeGetDocs(db, effTenant, SYSTEM_COLLECTIONS.KESHER_GLOSSARY),
    safeGetDocs(db, effTenant, 'kesher_receipt_glossary'),
    safeGetDocs(db, effTenant, 'accounting_documents'),
    safeGetDocs(db, effTenant, 'kesher_transactions'),
    safeGetDocs(db, effTenant, 'payment_requests'),
    safeGetDocs(db, effTenant, 'media_items'),
  ]);

  const rawContacts = analyticsData?.contacts ?? [];
  const contacts = rawContacts
    .map(mapContactToOption)
    .filter((c) => c.id.length > 0 || c.name.length > 0)
    .sort((a, b) => b.totalSpent - a.totalSpent)
    .slice(0, 25);

  const cityCounts = new Map<string, number>();
  for (const contact of rawContacts) {
    const city = String(
      contact.kosun_crm_city || contact.mh_crm_city || contact.city || ''
    ).trim();
    if (city) {
      cityCounts.set(city, (cityCounts.get(city) || 0) + 1);
    }
  }
  const cities = toSortedFacets(cityCounts);

  const tags = toSortedFacets(analyticsData?.tagsCount ?? {});

  const communityCounts = new Map<string, number>();
  for (const [name, count] of Object.entries(analyticsData?.communitiesCount ?? {})) {
    const trimmed = name.trim();
    if (trimmed) {
      communityCounts.set(trimmed, Number(count) || 0);
    }
  }
  for (const docItem of groupDocs) {
    const rawName = docItem.data.name ?? docItem.data.title;
    if (typeof rawName === 'string' && rawName.trim()) {
      const trimmed = rawName.trim();
      if (!communityCounts.has(trimmed)) {
        communityCounts.set(trimmed, 0);
      }
    }
  }
  const communities = toSortedFacets(communityCounts);

  const glossaryByName = new Map<string, SaritGlossaryOption>();
  for (const docItem of [...glossaryDocs, ...receiptGlossaryDocs]) {
    const name = String(docItem.data.name ?? '').trim();
    if (!name) continue;
    const category =
      typeof docItem.data.category === 'string' && docItem.data.category.trim()
        ? docItem.data.category.trim()
        : undefined;
    glossaryByName.set(name.toLowerCase(), {
      id: docItem.id,
      name,
      defaultPrice: Number(docItem.data.defaultPrice ?? 0) || 0,
      ...(category ? { category } : {}),
    });
  }
  for (const item of localGlossary) {
    const key = item.name.toLowerCase();
    if (!glossaryByName.has(key)) {
      glossaryByName.set(key, item);
    }
  }
  const glossaryItems = Array.from(glossaryByName.values());

  const campaigns: SaritCampaignOption[] = campaignDocs
    .map((docItem) => ({
      id: docItem.id,
      title: String(docItem.data.title ?? docItem.data.name ?? '').trim(),
    }))
    .filter((c) => c.title.length > 0);

  const packages: SaritPackageOption[] = packageDocs
    .map((docItem) => ({
      id: docItem.id,
      name: String(docItem.data.name ?? docItem.data.title ?? '').trim(),
      price: Number(docItem.data.price ?? docItem.data.amount ?? 0) || 0,
    }))
    .filter((p) => p.name.length > 0);

  const documents: SaritDocumentOption[] = [
    ...accountingDocs.slice(0, 12).map((d) => {
      const x = d.data;
      const title = `${String(x.docTypeHe || 'קבלה')} #${String(x.docNumber || d.id)} — ${String(x.clientNameHe || 'לקוח')}`;
      const amt = Number(x.amountILS || 0);
      const subtitle = `₪${amt.toLocaleString('he-IL')} · ${String(x.paymentMethodHe || '')}`.trim();
      const shareText = `${title}\nסכום: ₪${amt.toLocaleString('he-IL')}${x.descriptionHe ? `\nפירוט: ${String(x.descriptionHe)}` : ''}`;
      return { id: `acct_${d.id}`, title, subtitle, shareText };
    }),
    ...kesherTxDocs.slice(0, 12).map((d) => {
      const x = d.data;
      const title = `קבלה / עסקה #${String(x.transactionId || d.id)} — ${String(x.clientName || 'לקוח')}`;
      const amt = Number(x.amount || 0);
      const url = typeof x.receiptUrl === 'string' && x.receiptUrl ? x.receiptUrl : undefined;
      const subtitle = `₪${amt.toLocaleString('he-IL')} · ${String(x.paymentMethod || '')}`.trim();
      const shareText = `${title}\nסכום: ₪${amt.toLocaleString('he-IL')}${url ? `\nקישור למסמך: ${url}` : ''}`;
      return { id: `kesher_${d.id}`, title, subtitle, shareText, ...(url ? { url } : {}) };
    }),
    ...paymentRequestDocs.slice(0, 8).map((d) => {
      const x = d.data;
      const title = `דרישת תשלום: ${String(x.serviceTitleHe || d.id)}`;
      const amt = Number(x.amountILS || 0);
      const url = typeof x.paymentUrl === 'string' ? x.paymentUrl : undefined;
      const subtitle = `₪${amt.toLocaleString('he-IL')}${x.clientNameHe ? ` · ${String(x.clientNameHe)}` : ''}`;
      const shareText = `${title}\nסכום: ₪${amt.toLocaleString('he-IL')}${url ? `\nקישור לתשלום: ${url}` : ''}`;
      return { id: `pr_${d.id}`, title, subtitle, shareText, ...(url ? { url } : {}) };
    }),
    ...mediaDocs
      .filter((d) => String(d.data.url || '').toLowerCase().includes('.pdf') || String(d.data.mimeType || '').includes('pdf'))
      .slice(0, 8)
      .map((d) => {
        const title = String(d.data.name || d.data.title || d.id);
        const url = String(d.data.url || '');
        return {
          id: `media_${d.id}`,
          title,
          subtitle: 'מסמך PDF מ-KosCloud',
          shareText: `${title}\nלצפייה במסמך: ${url}`,
          url,
        };
      }),
  ];

  return {
    contacts,
    cities,
    tags,
    communities,
    glossaryItems,
    campaigns,
    packages,
    documents,
  };
}
