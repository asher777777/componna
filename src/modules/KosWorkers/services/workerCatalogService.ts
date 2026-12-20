import {
  Firestore,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import type { WorkerBundleDTO } from '../types/kosWorkers.types';

const PUBLIC_WORKERS_PATH = 'tenants/_public/workers';

export function resolveWorkersCollectionPath(tenantId?: string | null): string {
  const clean = (tenantId || '').trim();
  if (!clean || clean === '_master' || clean === '_public' || clean === 'default' || clean === 'master') {
    return PUBLIC_WORKERS_PATH;
  }
  return `tenants/${clean}/workers`;
}

export async function listPublishedWorkers(
  db: Firestore,
  tenantId?: string | null
): Promise<WorkerBundleDTO[]> {
  const colPath = resolveWorkersCollectionPath(tenantId);
  const colRef = collection(db, colPath);
  const targetQuery =
    colPath === PUBLIC_WORKERS_PATH ? colRef : query(colRef, where('status', '==', 'active'));
  const snap = await getDocs(targetQuery);
  const list: WorkerBundleDTO[] = [];
  snap.forEach((d) => {
    const data = d.data() as WorkerBundleDTO;
    if (data && data.workerId) {
      list.push(data);
    }
  });
  return list.sort((a, b) => (a.commercial?.monthlyPriceILS || 0) - (b.commercial?.monthlyPriceILS || 0));
}

export function subscribePublishedWorkers(
  db: Firestore,
  onUpdate: (workers: WorkerBundleDTO[]) => void,
  onError?: (err: Error) => void,
  tenantId?: string | null
): () => void {
  const colPath = resolveWorkersCollectionPath(tenantId);
  const colRef = collection(db, colPath);
  const targetQuery =
    colPath === PUBLIC_WORKERS_PATH ? colRef : query(colRef, where('status', '==', 'active'));
  return onSnapshot(
    targetQuery,
    (snap) => {
      const list: WorkerBundleDTO[] = [];
      snap.forEach((d) => {
        const data = d.data() as WorkerBundleDTO;
        if (data && data.workerId) list.push(data);
      });
      list.sort((a, b) => (a.commercial?.monthlyPriceILS || 0) - (b.commercial?.monthlyPriceILS || 0));
      onUpdate(list);
    },
    (err) => onError?.(err)
  );
}

export async function getPublishedWorker(
  db: Firestore,
  workerId: string,
  tenantId?: string | null
): Promise<WorkerBundleDTO | null> {
  const colPath = resolveWorkersCollectionPath(tenantId);
  const snap = await getDoc(doc(db, colPath, workerId));
  return snap.exists() ? (snap.data() as WorkerBundleDTO) : null;
}

export async function savePublishedWorker(
  db: Firestore,
  bundle: WorkerBundleDTO,
  tenantId?: string | null
): Promise<void> {
  const colPath = resolveWorkersCollectionPath(tenantId ?? bundle.ownerTenantId);
  await setDoc(
    doc(db, colPath, bundle.workerId),
    {
      ...bundle,
      updatedAtIso: new Date().toISOString(),
    },
    { merge: true }
  );
}
