import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { TenantAppResolver } from './core/tenant/TenantAppResolver';
import { TenantScopeProvider } from './core/tenant';
import { HostCapabilitiesProvider } from './core/bridge/HostCapabilitiesContext';
import { SystemConnectionProvider, useSystemConnection } from './core/connection/SystemConnectionContext';
import { BrandDnaProvider } from './modules/KosBranding/context/BrandDnaContext';
import { KosaiProvider } from './modules/KosAi';
import { SmartFormProvider } from './modules/KosForms';
import { KesherPaymentsProvider } from './modules/KosPay';
import { WhatsAppProvider } from './modules/KosWhatsUp';

const MediaPickerHostBridge = lazy(() =>
  import('./modules/KosCloudStore').then((m) => ({ default: m.MediaPickerHostBridge }))
);
const KosWebAiHostBridge = lazy(() =>
  import('./modules/KosWebAi').then((m) => ({ default: m.KosWebAiHostBridge }))
);
const CrmAnalyticsHostBridge = lazy(() =>
  import('./modules/KosCrm').then((m) => ({ default: m.CrmAnalyticsHostBridge }))
);
const KosWorkersHostBridge = lazy(() =>
  import('./modules/KosWorkers').then((m) => ({ default: m.KosWorkersHostBridge }))
);
const DatabaseConnectorModal = lazy(() =>
  import('./modules/KosConnector/components/DatabaseConnectorModal').then((m) => ({ default: m.DatabaseConnectorModal }))
);
const FloatingKosaiButton = lazy(() =>
  import('./modules/KosAi').then((m) => ({ default: m.FloatingKosaiButton }))
);
const KosaiChatDrawer = lazy(() =>
  import('./modules/KosAi').then((m) => ({ default: m.KosaiChatDrawer }))
);
const KosAccessWidget = lazy(() =>
  import('./modules/KosAccess').then((m) => ({ default: m.KosAccessWidget }))
);
const FloatingConciergeWidget = lazy(() =>
  import('./modules/KosLive').then((m) => ({ default: m.FloatingConciergeWidget }))
);

const GlobalDatabaseConnectorModal: React.FC = () => {
  const { isConnectorModalOpen } = useSystemConnection();
  if (!isConnectorModalOpen) return null;
  return (
    <Suspense fallback={null}>
      <DatabaseConnectorModal />
    </Suspense>
  );
};

export const App: React.FC = () => {
  const [mountFloatingWidgets, setMountFloatingWidgets] = useState(false);

  useEffect(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(() => setMountFloatingWidgets(true), { timeout: 1000 });
      return () => win.cancelIdleCallback?.(idleId);
    }

    const timer = window.setTimeout(() => setMountFloatingWidgets(true), 200);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <TenantScopeProvider>
        <SystemConnectionProvider>
          <HostCapabilitiesProvider>
            <KesherPaymentsProvider>
              <WhatsAppProvider>
                <SmartFormProvider>
                  <BrandDnaProvider>
                    <KosaiProvider>
                      <TenantAppResolver />
                      <Suspense fallback={null}>
                        <MediaPickerHostBridge />
                        <KosWebAiHostBridge />
                        <CrmAnalyticsHostBridge />
                        <KosWorkersHostBridge />
                      </Suspense>
                      <GlobalDatabaseConnectorModal />
                      {mountFloatingWidgets && (
                        <Suspense fallback={null}>
                          <FloatingKosaiButton />
                          <KosaiChatDrawer />
                          <KosAccessWidget position="center-left" />
                          <FloatingConciergeWidget position="bottom-left" />
                        </Suspense>
                      )}
                    </KosaiProvider>
                  </BrandDnaProvider>
                </SmartFormProvider>
              </WhatsAppProvider>
            </KesherPaymentsProvider>
          </HostCapabilitiesProvider>
        </SystemConnectionProvider>
      </TenantScopeProvider>
    </BrowserRouter>
  );
};

export default App;
