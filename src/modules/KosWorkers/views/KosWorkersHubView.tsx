import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getFirestore } from 'firebase/firestore';
import { useSearchParams } from 'react-router-dom';
import {
  Briefcase,
  Building2,
  CheckCircle2,
  Coins,
  FileText,
  FolderUp,
  Layers,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { subscribeToAuth, AuthState, logoutUser } from '../../../services/firebaseAuth';
import { AuthModal } from '../../../components/Auth';
import { useSystemConnection } from '../../../core/connection/SystemConnectionContext';
import { KosWorkersProvider, useKosWorkersContext } from '../context/KosWorkersContext';
import { askWorkerViaServer, updateAgentOvertimeSetting } from '../api/kosWorkersApi';
import { WorkerStageCanvas } from '../components/WorkerStageCanvas';
import { WorkerActionView, WorkerViewerMode } from '../components/WorkerActionView';
import { WorkerProductSheet } from '../components/WorkerProductSheet';
import { DealCeremonyModal } from '../components/DealCeremonyModal';
import { WorkerFolderUploaderModal } from '../components/WorkerFolderUploaderModal';
import type {
  DealCeremonySelection,
  WorkerAgentKey,
  WorkerBundleDTO,
  WorkerQuickActionDTO,
} from '../types/kosWorkers.types';

export interface KosWorkersHubViewProps {
  initialOfficeScope?: 'main_office' | 'worker_office';
  initialWorkerId?: string;
  initialViewMode?: 'office_entry' | 'management';
  onSwitchToClassicView?: () => void;
}

const KosWorkersHubInner: React.FC<KosWorkersHubViewProps> = ({
  initialOfficeScope,
  initialWorkerId,
  initialViewMode,
  onSwitchToClassicView,
}) => {
  const {
    tenantId,
    setInspectedTenantId,
    availableTenants,
    workers,
    workersLoading,
    overview,
    overviewLoading,
    refreshOverview,
  } = useKosWorkersContext();

  const [searchParams, setSearchParams] = useSearchParams();
  const urlWorkerId = searchParams.get('worker');

  const [activeTab, setActiveTab] = useState<'workers' | 'bundles' | 'contracts'>('workers');
  const [viewMode, setViewMode] = useState<'office_entry' | 'management'>(() => {
    if (urlWorkerId || initialWorkerId) return 'office_entry';
    return initialViewMode || 'office_entry';
  });
  const [officeScope, setOfficeScope] = useState<'main_office' | 'worker_office'>(() => {
    if (urlWorkerId) return 'worker_office';
    return initialOfficeScope || (initialWorkerId ? 'worker_office' : 'main_office');
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(
    () => urlWorkerId || initialWorkerId || null
  );

  const updateWorkerInUrl = useCallback(
    (workerId: string | null) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (workerId) {
            next.set('worker', workerId);
          } else {
            next.delete('worker');
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  useEffect(() => {
    if (urlWorkerId) {
      setSelectedWorkerId(urlWorkerId);
      setOfficeScope('worker_office');
    }
  }, [urlWorkerId]);

  useEffect(() => {
    if (initialOfficeScope && !urlWorkerId) setOfficeScope(initialOfficeScope);
  }, [initialOfficeScope, urlWorkerId]);

  useEffect(() => {
    if (initialWorkerId && !urlWorkerId) {
      setSelectedWorkerId(initialWorkerId);
      if (!initialOfficeScope) setOfficeScope('worker_office');
    }
  }, [initialWorkerId, initialOfficeScope, urlWorkerId]);
  const [activeAction, setActiveAction] = useState<WorkerQuickActionDTO | null>(null);
  const [ceremonySelection, setCeremonySelection] = useState<DealCeremonySelection | null>(null);
  const [showFolderUploader, setShowFolderUploader] = useState(false);
  const { firebaseApp } = useSystemConnection();
  const firestoreDb = useMemo(
    () => (firebaseApp ? getFirestore(firebaseApp) : undefined),
    [firebaseApp]
  );
  const [authState, setAuthState] = useState<AuthState | null>(null);
  const [simulatedMode, setSimulatedMode] = useState<WorkerViewerMode | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const suppressed = viewMode === 'office_entry';
    (window as any).__kosun_suppress_universal_dock = suppressed;
    window.dispatchEvent(new CustomEvent('kosun_suppress_dock_state', { detail: { suppressed } }));
    return () => {
      (window as any).__kosun_suppress_universal_dock = false;
      window.dispatchEvent(new CustomEvent('kosun_suppress_dock_state', { detail: { suppressed: false } }));
    };
  }, [viewMode]);

  useEffect(() => {
    if (!firebaseApp) return;
    const unsub = subscribeToAuth(firebaseApp, (st: AuthState) => setAuthState(st));
    return () => unsub();
  }, [firebaseApp]);

  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const isSignedInRealUser = Boolean(authState?.isAuthenticated && !authState?.isAnonymous);
  const isRealMasterAdmin = Boolean(
    (isSignedInRealUser && authState?.role === 'admin' && tenantId === '_master') ||
      (isLocalHost && tenantId === '_master')
  );

  const detectedViewerMode: WorkerViewerMode = useMemo(() => {
    if (isRealMasterAdmin) return 'master_admin';
    if (isSignedInRealUser && tenantId && tenantId !== '_master') return 'tenant_owner';
    if (isSignedInRealUser) return 'warm_lead';
    return 'kosun_guest';
  }, [isRealMasterAdmin, isSignedInRealUser, tenantId]);

  const effectiveViewerMode: WorkerViewerMode =
    isRealMasterAdmin && simulatedMode ? simulatedMode : detectedViewerMode;

  const canAccessManagement =
    effectiveViewerMode === 'master_admin' || effectiveViewerMode === 'tenant_owner';

  const activeWorkerRoom = useMemo(() => {
    if (viewMode !== 'office_entry') return null;
    if (selectedWorkerId) {
      return workers.find((w) => w.workerId === selectedWorkerId) || workers[0] || null;
    }
    return (
      workers.find((w) => w.commercial?.agentId === 'office_base') ||
      workers[0] ||
      null
    );
  }, [viewMode, selectedWorkerId, workers]);

  const hiredMap = overview?.staffRoster?.hiredAgents || {};
  const activeWorkersCount = useMemo(() => {
    const hiredCount = Object.values(hiredMap).filter((a) => a?.status === 'active').length;
    return hiredCount + (overview?.staffRoster?.officeRentActive ? 1 : 0);
  }, [hiredMap, overview?.staffRoster?.officeRentActive]);

  const bundlesList = useMemo(
    () => (overview?.catalog?.bundles ? Object.values(overview.catalog.bundles) : []),
    [overview?.catalog?.bundles]
  );

  const overtimePacksList = useMemo(
    () => (overview?.catalog?.overtimePacks ? Object.values(overview.catalog.overtimePacks) : []),
    [overview?.catalog?.overtimePacks]
  );

  const handleHireWorker = (worker: WorkerBundleDTO) => {
    const isOfficeBase = worker.commercial.agentId === 'office_base';
    setCeremonySelection({
      kind: isOfficeBase ? 'office_rent' : 'agent',
      itemId: worker.commercial.agentId,
      titleHe: isOfficeBase
        ? `שכירות המשרד הדיגיטלי (${worker.identity.nameHe})`
        : `גיוס ${worker.identity.nameHe} — ${worker.identity.roleTitleHe}`,
      amountILS: worker.commercial.monthlyPriceILS,
      highlightsHe: [
        worker.commercial.includedActionsLabelHe,
        worker.uniqueMechanism,
        'ללא התחייבות מתמשכת וללא מינוס',
      ].filter(Boolean),
    });
  };

  const handleToggleOvertime = async (worker: WorkerBundleDTO, nextVal: boolean) => {
    try {
      await updateAgentOvertimeSetting({
        tenantId,
        agentId: worker.commercial.agentId,
        overtimeEnabled: nextVal,
      });
      await refreshOverview();
    } catch {}
  };

  const handleSwitchWorkerByAgentId = (agentId: WorkerAgentKey) => {
    const target = workers.find((w) => w.commercial?.agentId === agentId);
    if (!target) return;
    setActiveAction(null);
    setSelectedWorkerId(target.workerId);
    setOfficeScope('worker_office');
    setViewMode('office_entry');
    updateWorkerInUrl(target.workerId);
  };

  const handleBackToMainOffice = useCallback(() => {
    setActiveAction(null);
    setOfficeScope('main_office');
    setSelectedWorkerId(null);
    updateWorkerInUrl(null);
  }, [updateWorkerInUrl]);

  if (viewMode === 'office_entry' && workersLoading && !activeWorkerRoom) {
    return (
      <div dir="rtl" className="min-h-screen w-full bg-black text-slate-300 flex items-center justify-center text-sm">
        פותח את המשרד הדיגיטלי...
      </div>
    );
  }

  if (activeWorkerRoom) {
    const hired = hiredMap[activeWorkerRoom.commercial.agentId];
    return (
      <div dir="rtl" className="min-h-screen w-full bg-black text-slate-100">
        {activeAction ? (
          <WorkerActionView
            worker={activeWorkerRoom}
            action={activeAction}
            tenantId={tenantId}
            overview={overview}
            overviewLoading={overviewLoading}
            viewerMode={effectiveViewerMode}
            isRealMasterAdmin={isRealMasterAdmin}
            availableTenants={availableTenants}
            allWorkers={workers}
            onSelectTenant={(tid) => setInspectedTenantId(tid)}
            onSelectAction={(act) => setActiveAction(act)}
            onBackToVideo={() => setActiveAction(null)}
            onBackToMainOffice={handleBackToMainOffice}
            onOpenCeremony={(sel) => setCeremonySelection(sel)}
            onSwitchWorkerByAgentId={handleSwitchWorkerByAgentId}
            onOpenManagement={
              canAccessManagement
                ? () => {
                    setActiveAction(null);
                    setViewMode('management');
                  }
                : undefined
            }
          />
        ) : (
          <WorkerStageCanvas
            officeScope={officeScope}
            tenantId={tenantId}
            db={firestoreDb}
            overview={overview}
            profileKey={authState?.uid || 'guest_local'}
            mainOfficeEntryLoopUrl={
              tenantId === '_master' || tenantId === 'so' ? '/kosworkers/entry_loop.mp4' : undefined
            }
            mainOfficeVideoUrl={
              tenantId === '_master' || tenantId === 'so' ? '/kosworkers/welcome.mp4' : undefined
            }
            mainOfficeTitle={
              tenantId !== '_master'
                ? overview?.clientName
                  ? `${overview.clientName} — משרד ראשי`
                  : 'המשרד הדיגיטלי'
                : 'קושאן משרד ראשי'
            }
            worker={activeWorkerRoom}
            allWorkers={workers}
            isAuthenticatedUser={effectiveViewerMode !== 'kosun_guest'}
            userDisplayName={
              authState?.displayName || authState?.email || overview?.clientName || 'משתמש מחובר'
            }
            onOpenAuthModal={() => setAuthModalOpen(true)}
            onLogout={() => {
              if (firebaseApp) {
                logoutUser(firebaseApp);
              }
            }}
            onSelectOfficeWorker={(wid) => {
              setSelectedWorkerId(wid);
              setOfficeScope('worker_office');
              updateWorkerInUrl(wid);
            }}
            onBackToMainOffice={handleBackToMainOffice}
            isHired={
              hired?.status === 'active' || activeWorkerRoom.commercial.agentId === 'office_base'
            }
            onBackToRoster={canAccessManagement ? () => setViewMode('management') : undefined}
            onEnterBackoffice={
              canAccessManagement
                ? () => {
                    if (typeof window === 'undefined') return;
                    if (tenantId === '_master') {
                      window.location.href = '/?dev=true';
                    } else if (isLocalHost) {
                      window.location.href = `/?tenant=${encodeURIComponent(tenantId)}&mode=admin`;
                    } else {
                      window.location.href = '/dashboard';
                    }
                  }
                : undefined
            }
            onSwitchToClassicView={canAccessManagement ? onSwitchToClassicView : undefined}
            onExecuteQuickAction={(act) => setActiveAction(act)}
            onOpenHireCeremony={() => handleHireWorker(activeWorkerRoom)}
            onAskQuestion={(q, personalizedContext) => {
              const knowledgeContext = Object.values(activeWorkerRoom.knowledgeCollections || {})
                .flat()
                .slice(0, 6)
                .map((item) => `• ${item.titleHe}: ${item.contentHe}`)
                .join('\n')
                .slice(0, 1400);
              return askWorkerViaServer({
                tenantId,
                workerId: activeWorkerRoom.workerId,
                systemPrompt: [
                  activeWorkerRoom.systemPrompts.corePersonaPrompt,
                  activeWorkerRoom.systemPrompts.userQaPrompt,
                  activeWorkerRoom.systemPrompts.handoffPrompt,
                  personalizedContext || '',
                ]
                  .filter(Boolean)
                  .join('\n'),
                userMessage: q,
                knowledgeContext: knowledgeContext || undefined,
              });
            }}
          />
        )}

        {/* Admin-Only Mode Simulator Pill (Hidden for non-admins) */}
        {isRealMasterAdmin && (
          <div className="hidden md:flex fixed bottom-4 right-4 z-50 items-center gap-1 rounded-full bg-slate-950/85 border border-white/15 backdrop-blur-md p-1 text-[11px]">
            {(
              [
                ['master_admin', 'אדמין'],
                ['tenant_owner', 'בעל טננט'],
                ['warm_lead', 'ליד מחומם'],
                ['kosun_guest', 'אורח'],
              ] as Array<[WorkerViewerMode, string]>
            ).map(([modeKey, label]) => (
              <button
                key={modeKey}
                type="button"
                onClick={() => setSimulatedMode(modeKey)}
                className={`px-2.5 py-1 rounded-full font-bold transition ${
                  effectiveViewerMode === modeKey
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <DealCeremonyModal
          isOpen={Boolean(ceremonySelection)}
          tenantId={tenantId}
          clientName={overview?.clientName || tenantId}
          ownerPhone={overview?.ownerPhone || ''}
          fullDomain={overview?.fullDomain || `${tenantId}.kosun.pro`}
          currentBalanceILS={Number(overview?.wallet?.balanceCoins || 0)}
          selection={ceremonySelection}
          onClose={() => setCeremonySelection(null)}
          onSuccess={() => {
            refreshOverview();
          }}
        />

        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          firebaseApp={firebaseApp}
          tenantId={tenantId}
          onSuccess={() => setAuthModalOpen(false)}
        />
      </div>
    );
  }

  return (
    <div dir="rtl" className="min-h-screen bg-[#070b14] text-slate-100 p-4 md:p-8 pb-28">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Asset Vault Pulse Bar (Headerless Cashwan Strip — Zero Token Jargon) */}
        <section className="rounded-3xl border border-slate-800 bg-slate-900/85 p-5 md:p-6 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-300">
                <Building2 className="w-4 h-4" />
                <span>כל אינטרקציה היא נכס · משרד דיגיטלי חי</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-black text-white">
                {overview?.clientName || 'מרכז העובדים והנכסים'}
              </h1>
              <p className="text-xs text-slate-400 font-mono" dir="ltr">
                https://{overview?.fullDomain || `${tenantId}.kosun.pro`}
              </p>
              {isRealMasterAdmin && (
                <div className="pt-2 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-amber-300">צפייה בטננט (מנג׳ר):</span>
                  <select
                    value={tenantId}
                    onChange={(e) => setInspectedTenantId(e.target.value || null)}
                    className="rounded-xl bg-slate-950 border border-amber-400/40 focus:border-amber-400 focus:outline-none px-3 py-1.5 text-xs text-white font-semibold"
                  >
                    <option value="_master">_master (ראשי)</option>
                    {availableTenants.map((t) => (
                      <option key={t.subdomain} value={t.subdomain}>
                        {t.clientName || t.subdomain} ({t.subdomain}.kosun.pro)
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Balance Metric */}
              <div className="rounded-2xl bg-slate-950/90 border border-amber-400/30 px-4 py-2.5 flex items-center gap-3">
                <Coins className="w-5 h-5 text-amber-400" />
                <div>
                  <div className="text-[11px] text-slate-400">יתרת השבחה במשרד</div>
                  <div className="text-lg font-black text-amber-300">
                    ₪{Number(overview?.wallet?.balanceCoins || 0)}
                  </div>
                </div>
              </div>

              {/* Active Team Metric */}
              <div className="rounded-2xl bg-slate-950/90 border border-emerald-500/30 px-4 py-2.5 flex items-center gap-3">
                <Users className="w-5 h-5 text-emerald-400" />
                <div>
                  <div className="text-[11px] text-slate-400">צוות פעיל</div>
                  <div className="text-lg font-black text-white">{activeWorkersCount} עובדים</div>
                </div>
              </div>

              {/* Signed Contracts Asset Metric */}
              <div className="rounded-2xl bg-slate-950/90 border border-cyan-500/30 px-4 py-2.5 flex items-center gap-3">
                <FileText className="w-5 h-5 text-cyan-400" />
                <div>
                  <div className="text-[11px] text-slate-400">חוזים ונכסים חתומים</div>
                  <div className="text-lg font-black text-white">{overview?.contracts?.length || 0}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Action Strip */}
          <div className="mt-5 pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('workers')}
                className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                  activeTab === 'workers'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-600'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>העובדים הדיגיטליים ({workers.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('bundles')}
                className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                  activeTab === 'bundles'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-600'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>חבילות משרד ושעות נוספות</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('contracts')}
                className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                  activeTab === 'contracts'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-600'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>קלסר חוזים ותנועות</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setCeremonySelection({
                    kind: 'wallet_topup',
                    itemId: 'wallet_topup',
                    titleHe: 'טעינת יתרת השבחה למשרד (קשר)',
                    amountILS: 249,
                    highlightsHe: [
                      'ללא התחייבות מתמשכת וללא מינוס',
                      'זכות החזר כספי על יתרה שלא נוצלה תוך 14 יום',
                      'הפקת הסכם/קבלה חתומה ב-PDF ישירות לוואטסאפ',
                    ],
                  })
                }
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>טעינת יתרה (קשר)</span>
              </button>

              {effectiveViewerMode === 'master_admin' && (
                <button
                  type="button"
                  onClick={() => setShowFolderUploader(true)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold border border-slate-700 inline-flex items-center gap-1.5 transition"
                >
                  <FolderUp className="w-3.5 h-3.5 text-emerald-400" />
                  <span>השמת עובד מתיקייה</span>
                </button>
              )}

              <button
                type="button"
                onClick={refreshOverview}
                disabled={overviewLoading}
                className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 hover:text-white transition"
                title="רענן נתונים"
              >
                <RefreshCw className={`w-4 h-4 ${overviewLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </section>

        {/* Tab 1: Living Digital Employees (100% Data-Driven from Firestore) */}
        {activeTab === 'workers' && (
          <section className="space-y-4">
            {workersLoading ? (
              <div className="py-16 text-center text-sm text-slate-400">
                טוען את מצבת העובדים הדיגיטליים...
              </div>
            ) : workers.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-700 bg-slate-900/50 p-12 text-center space-y-3">
                <Briefcase className="w-10 h-10 text-slate-500 mx-auto" />
                <h2 className="text-lg font-bold text-white">עדיין לא הושמו עובדים במאגר הענן</h2>
                <p className="text-xs text-slate-400">
                  העלה תיקיית עובד (קבצי JSON ונכסי מדיה) בלחיצה אחת על "השמת עובד מתיקייה".
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {workers.map((worker) => (
                  <WorkerProductSheet
                    key={worker.workerId}
                    worker={worker}
                    hiredState={hiredMap[worker.commercial.agentId]}
                    onEnterRoom={(w) => {
                      setSelectedWorkerId(w.workerId);
                      setViewMode('office_entry');
                    }}
                    onHireClick={handleHireWorker}
                    onToggleOvertime={handleToggleOvertime}
                    onSwitchWorkerByAgentId={handleSwitchWorkerByAgentId}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* Tab 2: Office Bundles & Overtime Packs */}
        {activeTab === 'bundles' && (
          <section className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {bundlesList.map((b) => (
                <div
                  key={b.id}
                  className="rounded-3xl border border-slate-800 bg-slate-900/85 p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-400">חבילת משרד</span>
                      <span className="text-xs line-through text-slate-500">₪{b.standaloneValueILS}</span>
                    </div>
                    <h3 className="text-lg font-black text-white">{b.titleHe}</h3>
                    <p className="text-xs text-slate-400">{b.subtitleHe}</p>
                    <div className="text-3xl font-black text-amber-300 pt-1">
                      ₪{b.monthlyPriceILS}
                      <span className="text-xs font-semibold text-slate-400"> / חודש</span>
                    </div>
                    <ul className="space-y-1.5 pt-2 text-xs text-slate-300">
                      {b.highlightsHe.map((h, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCeremonySelection({
                        kind: 'bundle',
                        itemId: b.id,
                        titleHe: b.titleHe,
                        amountILS: b.monthlyPriceILS,
                        highlightsHe: b.highlightsHe,
                      })
                    }
                    className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs transition"
                  >
                    הפעל חבילה וחתום על הסכם
                  </button>
                </div>
              ))}
            </div>

            {overtimePacksList.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {overtimePacksList.map((pack) => (
                  <div
                    key={pack.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 flex items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <h4 className="text-sm font-extrabold text-white">{pack.titleHe}</h4>
                      <p className="text-xs text-slate-400">{pack.descriptionHe}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCeremonySelection({
                          kind: 'overtime_pack',
                          itemId: pack.id,
                          titleHe: pack.titleHe,
                          amountILS: pack.priceILS,
                          highlightsHe: [pack.descriptionHe, `+${pack.extraStorageGB}GB שטח אחסון`],
                        })
                      }
                      className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs shrink-0 transition"
                    >
                      הוסף (₪{pack.priceILS})
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Tab 3: Signed Contracts Archive & Ledger */}
        {activeTab === 'contracts' && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-black text-white">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                <span>קלסר ההסכמים החתומים (PDF)</span>
              </div>
              {!overview?.contracts?.length ? (
                <p className="text-xs text-slate-400 py-6 text-center">עדיין לא נחתמו הסכמים במשרד זה.</p>
              ) : (
                <div className="space-y-2.5">
                  {overview.contracts.map((c) => (
                    <div
                      key={c.contractId}
                      className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{c.purchaseTitleHe}</div>
                        <div className="text-[11px] text-slate-400">
                          {c.contractId} · ₪{c.amountILS} · {c.paymentMethodHe}
                        </div>
                      </div>
                      <a
                        href={c.pdfUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-bold hover:bg-amber-400/25 shrink-0"
                      >
                        הורד PDF
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-black text-white">
                <Coins className="w-4 h-4 text-emerald-400" />
                <span>ספר תנועות המשרד</span>
              </div>
              {!overview?.ledger?.length ? (
                <p className="text-xs text-slate-400 py-6 text-center">אין תנועות רשומות עדיין.</p>
              ) : (
                <div className="space-y-2">
                  {overview.ledger.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="text-slate-200 truncate">{item.descriptionHe}</span>
                      <span
                        className={`font-mono font-bold shrink-0 ${
                          item.amountILS >= 0 ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {item.amountILS >= 0 ? `+₪${item.amountILS}` : `-₪${Math.abs(item.amountILS)}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      <DealCeremonyModal
        isOpen={Boolean(ceremonySelection)}
        tenantId={tenantId}
        clientName={overview?.clientName || tenantId}
        ownerPhone={overview?.ownerPhone || ''}
        fullDomain={overview?.fullDomain || `${tenantId}.kosun.pro`}
        currentBalanceILS={Number(overview?.wallet?.balanceCoins || 0)}
        selection={ceremonySelection}
        onClose={() => setCeremonySelection(null)}
        onSuccess={() => {
          refreshOverview();
        }}
      />

      <WorkerFolderUploaderModal
        isOpen={showFolderUploader}
        onClose={() => setShowFolderUploader(false)}
        onImported={() => {
          setShowFolderUploader(false);
        }}
      />
    </div>
  );
};

export const KosWorkersHubView: React.FC<KosWorkersHubViewProps> = (props) => (
  <KosWorkersProvider>
    <KosWorkersHubInner {...props} />
  </KosWorkersProvider>
);
