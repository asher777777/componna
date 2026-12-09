import { useCallback, useEffect, useState } from 'react';
import { useSystemConnection } from '../../../core/connection/SystemConnectionContext';
import { useTenantScope } from '../../../core/tenant';
import { TenantCoreService } from '../../../core/tenant/tenantService';
import type { TenantRecord } from '../../../core/contracts';
import { fetchTenantOfficeOverview } from '../api/kosWorkersApi';
import { subscribePublishedWorkers } from '../services/workerCatalogService';
import type { OfficeBillingOverview, WorkerBundleDTO } from '../types/kosWorkers.types';

export function useKosWorkers() {
  const { db } = useSystemConnection();
  const { tenantId: scopeTenantId } = useTenantScope();

  const [inspectedTenantId, setInspectedTenantId] = useState<string | null>(null);
  const [availableTenants, setAvailableTenants] = useState<TenantRecord[]>([]);
  const [workers, setWorkers] = useState<WorkerBundleDTO[]>([]);
  const [workersLoading, setWorkersLoading] = useState(true);
  const [overview, setOverview] = useState<OfficeBillingOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const effectiveTenantId = inspectedTenantId || scopeTenantId || '_master';

  useEffect(() => {
    if (!db) {
      setWorkersLoading(false);
      return;
    }
    setWorkersLoading(true);
    const unsub = subscribePublishedWorkers(
      db,
      (list) => {
        setWorkers(list);
        setWorkersLoading(false);
      },
      (err) => {
        setError(err.message);
        setWorkersLoading(false);
      },
      effectiveTenantId
    );
    return () => unsub();
  }, [db, effectiveTenantId]);

  useEffect(() => {
    if (!db) return;
    TenantCoreService.getAllTenants(db)
      .then((list) => {
        setAvailableTenants(list);
      })
      .catch(() => {});
  }, [db]);

  const refreshOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const data = await fetchTenantOfficeOverview(effectiveTenantId);
      setOverview(data);
    } catch (err: any) {
      setError(err?.message || 'שגיאה בטעינת נתוני המשרד');
    } finally {
      setOverviewLoading(false);
    }
  }, [effectiveTenantId]);

  useEffect(() => {
    refreshOverview();
  }, [refreshOverview]);

  return {
    scopeTenantId: scopeTenantId || '_master',
    tenantId: effectiveTenantId,
    inspectedTenantId,
    setInspectedTenantId,
    availableTenants,
    workers,
    workersLoading,
    overview,
    overviewLoading,
    error,
    refreshOverview,
  };
}
