import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const admin = require('../functions/node_modules/firebase-admin/lib/index.js');

const TARGET_PROJECT_ID = 'glowmanage';
const TENANT_ID = 'so';
const FULL_DOMAIN = 'so.kosun.pro';

const ACTIVE_MODULES = [
  'KosWorkers',
  'KosWebAi',
  'KosAi',
  'KosWhatsUp',
  'KosCrm',
  'KosTogether',
  'KosPay',
];

const app = admin.initializeApp(
  {
    credential: admin.credential.applicationDefault(),
    projectId: TARGET_PROJECT_ID,
  },
  'provision-so-tenant'
);

const db = app.firestore();

async function run() {
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();

  const tenantRecord = {
    id: TENANT_ID,
    subdomain: TENANT_ID,
    fullDomain: FULL_DOMAIN,
    clientName: 'קושאן — משרד העובדים הדיגיטלי',
    ownerEmail: 'so@kosun.pro',
    ownerPhone: '052-6968008',
    activeModules: ACTIVE_MODULES,
    collectionPrefix: `tenant_${TENANT_ID}_mod_`,
    billingPlan: 'annual',
    monthlyTotal: 0,
    paymentTransactionId: 'INTERNAL-KOSUN-SO',
    status: 'active',
    adminUsername: 'so@kosun.pro',
    adminPassword: 'Ks@2026!',
    notes: 'טננט המשרדים הדיגיטליים והעובדים של קושאן',
    canProvisionSubTenants: false,
    useMasterKesherBilling: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  console.log('[1/6] Writing tenants/so...');
  await db.collection('tenants').doc(TENANT_ID).set(tenantRecord, { merge: true });

  console.log('[2/6] Writing settings (auth_credentials, api_keys, kos_branding_dna)...');
  await db
    .collection('tenants')
    .doc(TENANT_ID)
    .collection('settings')
    .doc('auth_credentials')
    .set(
      {
        subdomain: TENANT_ID,
        username: tenantRecord.adminUsername,
        plainPassword: tenantRecord.adminPassword,
        updatedAt: nowIso,
      },
      { merge: true }
    );

  await db
    .collection('tenants')
    .doc(TENANT_ID)
    .collection('settings')
    .doc('api_keys')
    .set(
      {
        geminiModel: 'gemini-3.8-flash',
        createdAt: nowMs,
        updatedAt: nowMs,
      },
      { merge: true }
    );

  await db
    .collection('tenants')
    .doc(TENANT_ID)
    .collection('settings')
    .doc('kos_branding_dna')
    .set(
      {
        tenantId: TENANT_ID,
        identity: {
          companyName: 'קושאן — משרד העובדים הדיגיטלי',
          tagline: 'המשרדים הדיגיטליים והעובדים החכמים של קושאן',
          industry: 'משרדים דיגיטליים ואוטומציה עסקית',
          phone: '052-6968008',
          email: 'so@kosun.pro',
          website: `https://${FULL_DOMAIN}`,
        },
        visuals: {
          primaryColor: '#4f46e5',
          secondaryColor: '#0f172a',
          accentColor: '#10b981',
        },
        updatedAt: nowIso,
      },
      { merge: true }
    );

  console.log('[3/6] Syncing CRM admin contact to tenants/so and tenants/_master...');
  const contactPayload = {
    id: `tenant_admin_${TENANT_ID}`,
    status: 'active',
    contact_type: 'contact',
    isUser: true,
    isSubdomainAdmin: true,
    subdomain: TENANT_ID,
    fullDomain: FULL_DOMAIN,
    adminUsername: tenantRecord.adminUsername,
    adminPassword: tenantRecord.adminPassword,
    activeModules: ACTIVE_MODULES,
    tenantStatus: 'active',
    billingPlan: 'annual',
    monthlyTotal: 0,
    subdomainNotes: tenantRecord.notes,
    company_name: tenantRecord.clientName,
    job_title: 'מנהל המשרד הדיגיטלי (טננט)',
    conta_name: tenantRecord.clientName,
    kosun_crm_name: tenantRecord.clientName,
    email: tenantRecord.ownerEmail,
    kosun_crm_email: tenantRecord.ownerEmail,
    conta_phone: tenantRecord.ownerPhone,
    kosun_crm_phone: tenantRecord.ownerPhone,
    lead_source: 'סאב-דומיין KOSUN26',
    tags: ['סאב דומיין', 'משתמש מערכת', 'טננט', TENANT_ID, 'KosWorkers'],
    canProvisionSubTenants: false,
    useMasterKesherBilling: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await db
    .collection('tenants')
    .doc(TENANT_ID)
    .collection('contacts')
    .doc(`tenant_admin_${TENANT_ID}`)
    .set(contactPayload, { merge: true });

  await db
    .collection('tenants')
    .doc('_master')
    .collection('contacts')
    .doc(`tenant_admin_${TENANT_ID}`)
    .set(contactPayload, { merge: true });

  console.log('[4/6] Copying public KosWorkers catalog into tenants/so/workers...');
  const pubWorkersSnap = await db.collection('tenants').doc('_public').collection('workers').get();
  const copiedWorkers = [];
  for (const wDoc of pubWorkersSnap.docs) {
    const wData = wDoc.data();
    await db
      .collection('tenants')
      .doc(TENANT_ID)
      .collection('workers')
      .doc(wDoc.id)
      .set(
        {
          ...wData,
          ownerTenantId: TENANT_ID,
          status: 'active',
          updatedAtIso: nowIso,
        },
        { merge: true }
      );
    copiedWorkers.push(wDoc.id);
  }
  console.log('Copied workers:', copiedWorkers);

  console.log('[5/6] Initializing staff_roster and wallet for tenants/so...');
  await db
    .collection('tenants')
    .doc(TENANT_ID)
    .collection('settings')
    .doc('staff_roster')
    .set(
      {
        activeBundleId: 'full_office',
        officeRentActive: true,
        storageQuotaGB: 50,
        storageUsedMB: 0,
        hiredAgents: {
          office_base: { status: 'active', hiredAtIso: nowIso, overtimeEnabled: true },
          crm_agent: { status: 'active', hiredAtIso: nowIso, overtimeEnabled: true },
          accounting_agent: { status: 'active', hiredAtIso: nowIso, overtimeEnabled: true },
          branding_agent: { status: 'active', hiredAtIso: nowIso, overtimeEnabled: true },
        },
        updatedAtIso: nowIso,
      },
      { merge: true }
    );

  await db
    .collection('tenants')
    .doc(TENANT_ID)
    .collection('settings')
    .doc('wallet')
    .set(
      {
        balance: 10000,
        coins: 10000,
        officeStatus: 'active',
        updatedAtIso: nowIso,
      },
      { merge: true }
    );

  console.log('[6/6] Setting homepage to KosWorkers Main Office (officeBroadcast)...');
  const homePageId = `home_${TENANT_ID}`;
  const homePageConfig = {
    pageId: homePageId,
    slug: 'home',
    pageTitle: 'קושאן — משרד העובדים הדיגיטלי',
    isHomePage: true,
    status: 'published',
    tenantId: TENANT_ID,
    sectionOrder: ['header-1'],
    sections: {
      'header-1': {
        id: 'header-1',
        type: 'header',
        visible: true,
        anchorId: 'header',
        layout: 'capsule-floating',
        sticky: true,
        useBrandLogo: true,
        showLogoText: true,
        logoText: 'קושאן — המשרד הדיגיטלי',
        menuMode: 'dynamic-tenant',
        showLoginButton: true,
        showCtaButton: false,
      },
    },
    globalSettings: {
      companyName: 'קושאן — משרד העובדים הדיגיטלי',
      contactPhone: '052-6968008',
      contactWhatsApp: '0526968008',
      themeMode: 'dark',
      primaryColor: '#4f46e5',
      officeBroadcast: {
        enabled: true,
        officeScope: 'main_office',
      },
    },
    seoSettings: {
      title: 'קושאן — משרד העובדים הדיגיטלי | so.kosun.pro',
      description: 'המשרד הראשי והעובדים הדיגיטליים של קושאן',
    },
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await db
    .collection('tenants')
    .doc(TENANT_ID)
    .collection('kos_web_ai_documents')
    .doc(homePageId)
    .set(homePageConfig, { merge: true });

  console.log('SUCCESS: so.kosun.pro provisioned and configured as Kosun Main Office!');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Provisioning failed:', err);
    process.exit(1);
  });
