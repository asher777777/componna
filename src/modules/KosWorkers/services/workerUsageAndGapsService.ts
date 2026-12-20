import {
  Firestore,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
} from 'firebase/firestore';
import type { OfficeBillingOverview, WorkerBundleDTO } from '../types/kosWorkers.types';

export interface WorkerActionUsageRecord {
  actionId: string;
  usageCount: number;
  lastUsedAtIso: string;
}

export interface TenantDataGapItem {
  gapId: string;
  titleHe: string;
  descriptionHe: string;
  targetToolType?: string;
  priority: number;
}

const USAGE_STORAGE_PREFIX = 'kosworkers_usage_';

function normalizeTenantId(tenantId: string): string {
  return String(tenantId || '_master').trim().toLowerCase() || '_master';
}

function getUsageStorageKey(tenantId: string, workerId: string): string {
  return `${USAGE_STORAGE_PREFIX}${normalizeTenantId(tenantId)}_${String(workerId || '').trim()}`;
}

function isValidUsageRecord(value: unknown): value is WorkerActionUsageRecord {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<WorkerActionUsageRecord>;
  return (
    typeof candidate.actionId === 'string' &&
    candidate.actionId.length > 0 &&
    typeof candidate.usageCount === 'number' &&
    Number.isFinite(candidate.usageCount) &&
    candidate.usageCount >= 0 &&
    typeof candidate.lastUsedAtIso === 'string'
  );
}

function readUsageMapFromLocalStorage(
  tenantId: string,
  workerId: string
): Record<string, WorkerActionUsageRecord> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(getUsageStorageKey(tenantId, workerId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};

    const result: Record<string, WorkerActionUsageRecord> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (isValidUsageRecord(val)) {
        result[key] = val;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeUsageMapToLocalStorage(
  tenantId: string,
  workerId: string,
  usageMap: Record<string, WorkerActionUsageRecord>
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(getUsageStorageKey(tenantId, workerId), JSON.stringify(usageMap));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function mergeUsageMaps(
  base: Record<string, WorkerActionUsageRecord>,
  incoming: Record<string, WorkerActionUsageRecord>
): Record<string, WorkerActionUsageRecord> {
  const merged: Record<string, WorkerActionUsageRecord> = { ...base };
  for (const [actionId, rec] of Object.entries(incoming)) {
    const existing = merged[actionId];
    if (!existing) {
      merged[actionId] = rec;
      continue;
    }
    if (rec.usageCount > existing.usageCount) {
      merged[actionId] = rec;
    } else if (rec.usageCount === existing.usageCount && rec.lastUsedAtIso > existing.lastUsedAtIso) {
      merged[actionId] = rec;
    }
  }
  return merged;
}

function extractFirestoreUsageMap(data: Record<string, unknown> | undefined): Record<string, WorkerActionUsageRecord> {
  if (!data) return {};
  const source =
    data.actions && typeof data.actions === 'object'
      ? (data.actions as Record<string, unknown>)
      : data;

  const result: Record<string, WorkerActionUsageRecord> = {};
  for (const [key, val] of Object.entries(source)) {
    if (isValidUsageRecord(val)) {
      result[key] = val;
    }
  }
  return result;
}

export async function loadWorkerActionUsageMap(params: {
  db?: Firestore;
  tenantId: string;
  workerId: string;
}): Promise<Record<string, WorkerActionUsageRecord>> {
  const { db, tenantId, workerId } = params;
  const cleanTenant = normalizeTenantId(tenantId);
  const cleanWorker = String(workerId || '').trim();
  if (!cleanWorker) return {};

  const localMap = readUsageMapFromLocalStorage(cleanTenant, cleanWorker);
  if (!db) return localMap;

  try {
    const usageRef = doc(db, 'tenants', cleanTenant, 'worker_usage', cleanWorker);
    const snap = await getDoc(usageRef);
    if (!snap.exists()) {
      return localMap;
    }
    const remoteMap = extractFirestoreUsageMap(snap.data() as Record<string, unknown>);
    const merged = mergeUsageMaps(localMap, remoteMap);
    writeUsageMapToLocalStorage(cleanTenant, cleanWorker, merged);
    return merged;
  } catch (err) {
    console.warn('[workerUsageAndGapsService] Failed to load Firestore usage map:', err);
    return localMap;
  }
}

export async function recordWorkerActionUsage(params: {
  db?: Firestore;
  tenantId: string;
  workerId: string;
  actionId: string;
}): Promise<Record<string, WorkerActionUsageRecord>> {
  const { db, tenantId, workerId, actionId } = params;
  const cleanTenant = normalizeTenantId(tenantId);
  const cleanWorker = String(workerId || '').trim();
  const cleanAction = String(actionId || '').trim();
  if (!cleanWorker || !cleanAction) {
    return readUsageMapFromLocalStorage(cleanTenant, cleanWorker);
  }

  const currentMap = await loadWorkerActionUsageMap({
    db,
    tenantId: cleanTenant,
    workerId: cleanWorker,
  });

  const nowIso = new Date().toISOString();
  const previous = currentMap[cleanAction];
  const updatedRecord: WorkerActionUsageRecord = {
    actionId: cleanAction,
    usageCount: (previous?.usageCount ?? 0) + 1,
    lastUsedAtIso: nowIso,
  };

  const nextMap: Record<string, WorkerActionUsageRecord> = {
    ...currentMap,
    [cleanAction]: updatedRecord,
  };

  writeUsageMapToLocalStorage(cleanTenant, cleanWorker, nextMap);

  if (!db) return nextMap;

  try {
    const usageRef = doc(db, 'tenants', cleanTenant, 'worker_usage', cleanWorker);
    await setDoc(
      usageRef,
      {
        tenantId: cleanTenant,
        workerId: cleanWorker,
        actions: {
          [cleanAction]: updatedRecord,
        },
        updatedAtIso: nowIso,
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('[workerUsageAndGapsService] Failed to persist usage to Firestore:', err);
  }

  return nextMap;
}

function isDefaultOrMissingDomain(fullDomain: string | undefined): boolean {
  const normalized = String(fullDomain || '').trim().toLowerCase();
  if (!normalized) return true;
  return (
    normalized === '_master' ||
    normalized === 'localhost' ||
    normalized.startsWith('localhost:') ||
    normalized === 'default' ||
    normalized === 'demo.comona.app'
  );
}

export async function inspectTenantWorkerGaps(params: {
  db?: Firestore;
  tenantId: string;
  overview?: OfficeBillingOverview | null;
  worker: WorkerBundleDTO;
}): Promise<TenantDataGapItem[]> {
  const { db, tenantId, overview, worker } = params;
  const cleanTenant = normalizeTenantId(tenantId);
  const gaps: TenantDataGapItem[] = [];

  const toolTypes = new Set(
    (worker.quickServerActions || []).map((action) => String(action.toolType || '').trim())
  );

  // 1. Business profile completeness
  const missingClientName = !overview?.clientName || overview.clientName.trim().length === 0;
  const missingOwnerPhone = !overview?.ownerPhone || overview.ownerPhone.trim().length === 0;
  if (missingClientName || missingOwnerPhone) {
    gaps.push({
      gapId: 'missing_business_profile',
      titleHe: 'השלמת פרטי העסק והבעלים',
      descriptionHe:
        'חסרים שם העסק או מספר הטלפון של הבעלים לצורך הפעלה מלאה של התהליכים.',
      priority: 100,
    });
  }

  // 2. Payment / receipt / expenses readiness -> check contacts in Firestore
  const hasFinanceTools =
    toolTypes.has('payment_request') ||
    toolTypes.has('receipt_issue') ||
    toolTypes.has('expenses_tracker');

  if (hasFinanceTools && db) {
    try {
      const contactsSnap = await getDocs(
        query(collection(db, 'tenants', cleanTenant, 'contacts'), limit(1))
      );
      if (contactsSnap.empty) {
        const targetToolType = toolTypes.has('crm_pipeline')
          ? 'crm_pipeline'
          : toolTypes.has('payment_request')
            ? 'payment_request'
            : 'receipt_issue';

        gaps.push({
          gapId: 'missing_first_contact_for_billing',
          titleHe: 'הוסף לקוח ראשון לסליקה וגבייה',
          descriptionHe:
            'עדיין לא נמצאו לקוחות באנשי הקשר של המשרד — הוספת לקוח תאפשר הפקת דרישות תשלום וקבלות.',
          targetToolType,
          priority: 90,
        });
      }
    } catch (err) {
      console.warn('[workerUsageAndGapsService] Contacts gap inspection failed:', err);
    }
  }

  // 3. Brand & landing page domain readiness
  const hasBrandOrLandingTools =
    toolTypes.has('visual_upgrade') || toolTypes.has('landing_page');

  if (hasBrandOrLandingTools && isDefaultOrMissingDomain(overview?.fullDomain)) {
    const targetToolType = toolTypes.has('landing_page') ? 'landing_page' : 'visual_upgrade';
    gaps.push({
      gapId: 'missing_brand_domain_and_landing',
      titleHe: 'חיבור פרטי מותג ודף נחיתה',
      descriptionHe:
        'טרם חובר דומיין מותאם אישית לעסק — הגדרת פרטי מותג ודף נחיתה תאפשר פרסום מיידי.',
      targetToolType,
      priority: 80,
    });
  }

  return gaps.sort((a, b) => b.priority - a.priority);
}
