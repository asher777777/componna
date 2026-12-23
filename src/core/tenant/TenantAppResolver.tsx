import React, { Suspense, lazy, useState, useEffect, useCallback } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { TenantRecord } from '../contracts';
import { TenantCoreService } from './tenantService';
import { PageBuilderConfig } from '../../modules/KosWebAi/types/pageBuilder.types';
import { pageBuilderFirestore } from '../../modules/KosWebAi/services/pageBuilderFirestore';
import { useSystemConnection } from '../connection/SystemConnectionContext';
import { ROOT_TENANT_ID, RESERVED_TENANT_SUBDOMAINS, extractSubdomainFromHost, isRootPlatformHost, isSoOnboardingHost, DEFAULT_SUBDOMAIN_MODULES } from './tenantResolver';
import { TenantScopeProvider, useTenantScope } from './TenantScopeContext';
import { useLocation } from 'react-router-dom';

const WorkbenchApp = lazy(() =>
  import('../../workbench/WorkbenchApp').then((m) => ({ default: m.WorkbenchApp }))
);
const TenantSubdomainView = lazy(() =>
  import('./TenantSubdomainView').then((m) => ({ default: m.TenantSubdomainView }))
);
const RootPublicHomePageView = lazy(() =>
  import('../../pages/RootPublicHomePageView').then((m) => ({ default: m.RootPublicHomePageView }))
);
const WhatsAppOnboardingPage = lazy(() =>
  import('../../pages/WhatsAppOnboardingPage').then((m) => ({ default: m.WhatsAppOnboardingPage }))
);
const SoYonyOnboardingView = lazy(() =>
  import('../../pages/SoYonyOnboardingView').then((m) => ({ default: m.SoYonyOnboardingView }))
);
const KosWorkersHubView = lazy(() =>
  import('../../modules/KosWorkers/views/KosWorkersHubView').then((m) => ({ default: m.KosWorkersHubView }))
);
const SmartFormRunner = lazy(() =>
  import('../../modules/KosForms/components/runner/SmartFormRunner').then((m) => ({ default: m.SmartFormRunner }))
);
const SaritPaymentLinkView = lazy(() =>
  import('../../modules/KosWorkers/components/SaritPaymentLinkView').then((m) => ({ default: m.SaritPaymentLinkView }))
);

function resolveSoWorkerIdFromPath(pathname: string): string | null {
  const clean = pathname.toLowerCase().replace(/^\/+|\/+$/g, '');
  if (!clean) return null;
  const part = clean.startsWith('workers/') ? clean.slice('workers/'.length) : clean;
  if (part === 'yony' || part === 'yony_branding') return 'yony_branding';
  if (part === 'sarit' || part === 'sarit_accounting') return 'sarit_accounting';
  if (part === 'koby' || part === 'koby_crm') return 'koby_crm';
  if (part === 'itay' || part === 'itay_reception') return 'itay_reception';
  return null;
}

export const TenantAppResolver: React.FC = () => {
  const location = useLocation();
  const { db } = useSystemConnection();
  const { setTenantId } = useTenantScope();

  // Determine hostname and local environment synchronously
  const currentHostname = typeof window !== 'undefined' ? window.location.hostname.toLowerCase().trim() : '';
  const isLocalEnv = currentHostname === 'localhost' || currentHostname === '127.0.0.1' || currentHostname.endsWith('.local');

  // Synchronous initial subdomain detection
  const [tenantSubdomain, setTenantSubdomain] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    if (isLocalEnv) {
      const p = new URLSearchParams(window.location.search);
      const q = p.get('tenant');
      if (q && !RESERVED_TENANT_SUBDOMAINS.includes(q.trim().toLowerCase())) {
        return q.trim().toLowerCase();
      }
    }
    return extractSubdomainFromHost(currentHostname);
  });

  const [tenantRecord, setTenantRecord] = useState<TenantRecord | null>(() => {
    if (!tenantSubdomain) return null;
    const localTenants = TenantCoreService.getLocalTenants();
    const cached = localTenants.find((t) => t.subdomain.toLowerCase() === tenantSubdomain.toLowerCase());
    if (cached) return cached;

    // Check if brand DNA identity has a stored company name
    let brandName = '';
    try {
      const storedBrand = localStorage.getItem(`kosun_${tenantSubdomain}_brand_dna_settings`);
      if (storedBrand) {
        brandName = JSON.parse(storedBrand)?.identity?.companyName || '';
      }
    } catch {}

    const resolvedName = brandName || (tenantSubdomain === 'mlea' ? 'בית מדרש לאה' : `עסק ${tenantSubdomain}`);

    return {
      subdomain: tenantSubdomain,
      fullDomain: `${tenantSubdomain}.kosun.pro`,
      clientName: resolvedName,
      ownerEmail: `${tenantSubdomain}@kosun.pro`,
      ownerPhone: '050-1234567',
      activeModules: DEFAULT_SUBDOMAIN_MODULES,
      collectionPrefix: `tenant_${tenantSubdomain}_mod_`,
      billingPlan: 'annual',
      monthlyTotal: 129,
      paymentTransactionId: 'TXN-INIT-001',
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  });

  const [isTenantRecordLoading, setIsTenantRecordLoading] = useState<boolean>(() => Boolean(tenantSubdomain));

  const [rootHomePage, setRootHomePage] = useState<PageBuilderConfig | null>(() => {
    return pageBuilderFirestore.getHomePageSync(ROOT_TENANT_ID);
  });

  const [isDevWorkbench, setIsDevWorkbench] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('dev') === 'true' || params.get('mode') === 'dev' || params.get('workbench') === 'true') {
      return true;
    }
    if (params.get('public') === 'true' || params.get('mode') === 'public') {
      return false;
    }
    const pathname = window.location.pathname;
    const isPublicPage =
      pathname === '/p' ||
      pathname === '/p/' ||
      pathname.startsWith('/p/') ||
      pathname.startsWith('/lp/') ||
      pathname === '/posts' ||
      pathname.startsWith('/posts/') ||
      pathname === '/page' ||
      pathname.startsWith('/page/') ||
      pathname.startsWith('/preview/') ||
      pathname.startsWith('/tube/') ||
      pathname.startsWith('/to/') ||
      pathname === '/kosvidio' ||
      pathname.startsWith('/kosvidio/') ||
      pathname === '/kosass' ||
      pathname.startsWith('/kosass/') ||
      pathname.startsWith('/kosass-') ||
      pathname === '/kosinfo' ||
      pathname.startsWith('/kosinfo/') ||
      pathname.startsWith('/kosinfo-') ||
      pathname === '/kosevent' ||
      pathname.startsWith('/kosevent/') ||
      pathname.startsWith('/kosevent-') ||
      pathname === '/koscheckout' ||
      pathname.startsWith('/koscheckout/') ||
      pathname.startsWith('/koscheckout-') ||
      pathname === '/koscommunity' ||
      pathname.startsWith('/koscommunity/') ||
      pathname.startsWith('/koscommunity-') ||
      pathname === '/kosfunrise' ||
      pathname.startsWith('/kosfunrise/') ||
      pathname.startsWith('/kosfunrise-') ||
      pathname === '/koscourse' ||
      pathname.startsWith('/koscourse/') ||
      pathname.startsWith('/koscourse-');
    if (isPublicPage) {
      return true;
    }
    if (pathname !== '/' && pathname !== '') {
      return true;
    }
    if (pathname === '/' || pathname === '') {
      try {
        sessionStorage.removeItem('kosun_is_dev_workbench');
      } catch {}
      return false;
    }
    return sessionStorage.getItem('kosun_is_dev_workbench') === 'true';
  });

  // Strict Domain Isolation: In production, any ?tenant= query on the root platform host MUST redirect to the subdomain
  // Strict Domain Isolation: In production, any ?tenant= query on the root platform host MUST redirect to the subdomain
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const hostname = window.location.hostname.toLowerCase().trim();
      const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.local');
      const p = new URLSearchParams(window.location.search);
      const tenantParam = p.get('tenant');

      if (!isLocal && tenantParam && isRootPlatformHost(hostname)) {
        const cleanParam = tenantParam.trim().toLowerCase();
        if (!RESERVED_TENANT_SUBDOMAINS.includes(cleanParam) && cleanParam !== ROOT_TENANT_ID) {
          p.delete('tenant');
          p.delete('mode');
          const remainingQuery = p.toString() ? `?${p.toString()}` : '';
          const targetUrl = `https://${cleanParam}.kosun.pro${window.location.pathname}${remainingQuery}${window.location.hash}`;
          window.location.replace(targetUrl);
          return;
        }
      }

      // On subdomain in production or local session: hostname or session already defines tenant! Clean up ?tenant= and ?mode= noise
      const isSubdomainHost = Boolean(extractSubdomainFromHost(hostname));
      const hasLocalSessionTenant = isLocal && Boolean(sessionStorage.getItem('kosun_active_tenant_id') && sessionStorage.getItem('kosun_active_tenant_id') !== ROOT_TENANT_ID);
      if (isSubdomainHost || hasLocalSessionTenant) {
        if (p.has('tenant') || p.has('mode') || p.has('admin')) {
          p.delete('tenant');
          p.delete('mode');
          p.delete('admin');
          const remainingQuery = p.toString() ? `?${p.toString()}` : '';
          const cleanUrl = `${window.location.pathname}${remainingQuery}${window.location.hash}`;
          window.history.replaceState(null, '', cleanUrl);
        }
      }
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    sessionStorage.setItem('kosun_is_dev_workbench', String(isDevWorkbench));
  }, [isDevWorkbench]);

  useEffect(() => {
    const cleanPath = location.pathname;
    if (cleanPath !== '/' && cleanPath !== '') {
      setIsDevWorkbench(true);
    }
  }, [location.pathname]);

  // Load designated homepage for main domain root
  const loadRootHomePage = useCallback(async () => {
    try {
      const page = await pageBuilderFirestore.getHomePage(db, ROOT_TENANT_ID);
      setRootHomePage(page);
    } catch (err) {
      console.warn('[TenantAppResolver] Error fetching root homepage:', err);
      setRootHomePage(null);
    }
  }, [db]);

  useEffect(() => {
    loadRootHomePage();

    const handleHomeChange = (e: any) => {
      const changed = e?.detail?.tenantId;
      if (!changed || changed === ROOT_TENANT_ID) {
        loadRootHomePage();
      }
    };

    window.addEventListener('kosun_homepage_changed', handleHomeChange);
    return () => {
      window.removeEventListener('kosun_homepage_changed', handleHomeChange);
    };
  }, [loadRootHomePage]);

  // One-time cleanup for legacy leftover caches of the old storefront
  useEffect(() => {
    try {
      const pathname = window.location.pathname;
      if (pathname === '/' || pathname === '') {
        sessionStorage.removeItem('kosun_is_dev_workbench');
      }
      localStorage.removeItem('kosun_saas_storefront_as_home');
      localStorage.removeItem('kosun_store_default_home');
    } catch {}
  }, []);

  // Sync tenant record from Firestore when in subdomain mode
  useEffect(() => {
    const hostname = window.location.hostname.toLowerCase().trim();
    const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.local');
    const params = new URLSearchParams(window.location.search);
    const tenantParam = params.get('tenant');

    let sub: string | null = null;
    if (isLocal && tenantParam !== null) {
      const cleanParam = tenantParam.trim().toLowerCase();
      if (!RESERVED_TENANT_SUBDOMAINS.includes(cleanParam) && cleanParam !== ROOT_TENANT_ID && cleanParam !== '') {
        sub = cleanParam;
        try {
          sessionStorage.setItem('kosun_active_tenant_id', cleanParam);
          localStorage.setItem('kosun_active_tenant_id', cleanParam);
        } catch {}
      } else {
        sub = null;
        try {
          sessionStorage.removeItem('kosun_active_tenant_id');
          localStorage.removeItem('kosun_active_tenant_id');
        } catch {}
      }
    } else if (isLocal) {
      const stored = sessionStorage.getItem('kosun_active_tenant_id') || localStorage.getItem('kosun_active_tenant_id');
      if (stored && stored !== ROOT_TENANT_ID && !RESERVED_TENANT_SUBDOMAINS.includes(stored)) {
        sub = stored;
      } else {
        sub = null;
      }
    } else {
      try {
        sessionStorage.removeItem('kosun_active_tenant_id');
        localStorage.removeItem('kosun_active_tenant_id');
      } catch {}
      sub = extractSubdomainFromHost(hostname);
    }

    if (sub) {
      let cancelled = false;
      setTenantSubdomain(sub);
      setTenantId(sub);
      setIsTenantRecordLoading(Boolean(db));

      if (db) {
        getDoc(doc(db, 'tenants', sub))
          .then((snap) => {
            if (cancelled) return;
            if (snap.exists()) {
              const d = snap.data();
              setTenantRecord((prev) => ({
                subdomain: sub,
                fullDomain: d.fullDomain || prev?.fullDomain || `${sub}.kosun.pro`,
                clientName: d.clientName || prev?.clientName || `עסק ${sub}`,
                ownerEmail: d.ownerEmail || d.adminUsername || prev?.ownerEmail || `${sub}@kosun.pro`,
                ownerPhone: d.ownerPhone || prev?.ownerPhone || '050-0000000',
                activeModules: Array.isArray(d.activeModules) && d.activeModules.length > 0 ? d.activeModules : (prev?.activeModules || DEFAULT_SUBDOMAIN_MODULES),
                collectionPrefix: d.collectionPrefix || prev?.collectionPrefix || `tenant_${sub}_mod_`,
                billingPlan: d.billingPlan || prev?.billingPlan || 'monthly',
                monthlyTotal: d.monthlyTotal ?? prev?.monthlyTotal ?? 0,
                paymentTransactionId: d.paymentTransactionId || prev?.paymentTransactionId || '',
                status: d.status || prev?.status || 'active',
                createdAt: d.createdAt || prev?.createdAt || new Date().toISOString(),
                updatedAt: d.updatedAt || prev?.updatedAt || new Date().toISOString(),
                adminUsername: d.adminUsername ?? prev?.adminUsername,
                adminPassword: d.adminPassword ?? prev?.adminPassword,
                notes: d.notes ?? prev?.notes,
                parentTenantId: d.parentTenantId || prev?.parentTenantId,
                canProvisionSubTenants: Boolean(d.canProvisionSubTenants),
                grantableModules: Array.isArray(d.grantableModules) ? d.grantableModules : prev?.grantableModules,
                maxSubTenants: typeof d.maxSubTenants === 'number' ? d.maxSubTenants : prev?.maxSubTenants,
                useMasterKesherBilling: Boolean(d.useMasterKesherBilling),
                nickname: d.nickname ?? prev?.nickname,
                companyName: d.companyName ?? prev?.companyName,
                gender: d.gender ?? prev?.gender,
                onboardingMode: d.onboardingMode ?? prev?.onboardingMode,
                freeGrantMonthlyILS: typeof d.freeGrantMonthlyILS === 'number' ? d.freeGrantMonthlyILS : prev?.freeGrantMonthlyILS,
              }));
            }
            setIsTenantRecordLoading(false);
          })
          .catch(() => {
            if (!cancelled) setIsTenantRecordLoading(false);
          });
      }

      TenantCoreService.getAllTenants(db)
        .then((all) => {
          if (cancelled) return;
          const found = all.find((t) => t.subdomain.toLowerCase() === sub?.toLowerCase());
          if (found) {
            setTenantRecord(found);
          }
          setIsTenantRecordLoading(false);
        })
        .catch(() => {
          if (!cancelled) setIsTenantRecordLoading(false);
        });

      return () => {
        cancelled = true;
      };
    } else {
      setTenantSubdomain(null);
      setTenantRecord(null);
      setTenantId(ROOT_TENANT_ID);
      setIsTenantRecordLoading(false);
    }
  }, [db, setTenantId]);

  // -2. Direct Public SmartForm Route (?formId=...) on any domain (admin.kosun.pro, tenant.kosun.pro, localhost)
  const queryFormId = new URLSearchParams(location.search).get('formId')?.trim();
  if (queryFormId) {
    const isSaritPayForm = queryFormId.startsWith('sarit_pay_');
    return (
      <TenantScopeProvider initialTenantId={tenantSubdomain || ROOT_TENANT_ID}>
        {isSaritPayForm ? (
          <Suspense
            fallback={
              <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-300 text-sm">
                טוען קישור תשלום...
              </div>
            }
          >
            <SaritPaymentLinkView formId={queryFormId} />
          </Suspense>
        ) : (
          <div
            dir="rtl"
            className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-white flex flex-col items-center justify-center p-4 sm:p-8"
          >
            <div className="w-full max-w-2xl">
              <Suspense
                fallback={
                  <div className="min-h-[320px] flex items-center justify-center text-slate-300 text-sm">
                    טוען טופס...
                  </div>
                }
              >
                <SmartFormRunner formId={queryFormId} />
              </Suspense>
            </div>
          </div>
        )}
      </TenantScopeProvider>
    );
  }

  // -1. Dedicated Sales & Workers Listing Host (so.kosun.pro or ?so=1 on localhost)
  const isSoOnboarding =
    isSoOnboardingHost(currentHostname) ||
    (isLocalEnv && new URLSearchParams(location.search).get('so') === '1');
  if (isSoOnboarding) {
    const queryWorker = new URLSearchParams(location.search).get('worker');
    const pathWorker = resolveSoWorkerIdFromPath(location.pathname);
    const targetWorkerId = pathWorker || queryWorker;

    if (targetWorkerId === 'yony_branding') {
      return (
        <Suspense fallback={null}>
          <SoYonyOnboardingView />
        </Suspense>
      );
    }

    if (targetWorkerId) {
      return (
        <Suspense fallback={null}>
          <KosWorkersHubView
            initialOfficeScope="worker_office"
            initialWorkerId={targetWorkerId}
          />
        </Suspense>
      );
    }

    return (
      <Suspense fallback={null}>
        <KosWorkersHubView initialOfficeScope="main_office" />
      </Suspense>
    );
  }

  // 0. WhatsApp Interactive Onboarding (/onboarding?token=...)
  if (location.pathname === '/onboarding' || location.pathname === '/onboarding/') {
    return (
      <Suspense fallback={null}>
        <WhatsAppOnboardingPage />
      </Suspense>
    );
  }

  // 1. Subdomain View (Public Landing Page by default + Owner Admin Control Panel)
  // Subdomains NEVER enter WorkbenchApp!
  if (tenantSubdomain) {
    let brandName = '';
    try {
      const storedBrand = localStorage.getItem(`kosun_${tenantSubdomain}_brand_dna_settings`);
      if (storedBrand) {
        brandName = JSON.parse(storedBrand)?.identity?.companyName || '';
      }
    } catch {}

    const defaultName = brandName || (tenantSubdomain === 'mlea' ? 'בית מדרש לאה' : `עסק ${tenantSubdomain}`);

    const effectiveRecord: TenantRecord = tenantRecord || {
      subdomain: tenantSubdomain,
      fullDomain: `${tenantSubdomain}.kosun.pro`,
      clientName: defaultName,
      ownerEmail: `${tenantSubdomain}@kosun.pro`,
      ownerPhone: '050-1234567',
      activeModules: DEFAULT_SUBDOMAIN_MODULES,
      collectionPrefix: `tenant_${tenantSubdomain}_mod_`,
      billingPlan: 'annual',
      monthlyTotal: 129,
      paymentTransactionId: 'TXN-INIT-001',
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    return (
      <TenantScopeProvider initialTenantId={tenantSubdomain}>
        <Suspense fallback={null}>
          <TenantSubdomainView tenantRecord={effectiveRecord} isTenantRecordLoading={isTenantRecordLoading} />
        </Suspense>
      </TenantScopeProvider>
    );
  }

  // 2. Developer / Master Workbench Mode (Backoffice on Root Domain - Protected by Master Guard)
  if (isDevWorkbench) {
    return (
      <Suspense fallback={null}>
        <WorkbenchApp />
      </Suspense>
    );
  }

  // 4. Root Domain Homepage View (/):
  // ALWAYS render the designated PageBuilder homepage on root domain!
  // Uses synchronous cached homepage immediately or built-in default root template.
  // NEVER falls back to PublicStorefrontApp on root!
  const effectiveHomePage =
    rootHomePage ||
    pageBuilderFirestore.getHomePageSync(ROOT_TENANT_ID) ||
    pageBuilderFirestore.createDefaultRootHomePage();

  return (
    <Suspense fallback={null}>
      <RootPublicHomePageView
        pageConfig={effectiveHomePage}
        onEnterDevWorkbench={() => setIsDevWorkbench(true)}
      />
    </Suspense>
  );
};
