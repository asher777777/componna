import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { collection, getDocs, addDoc, query, orderBy, limit } from 'firebase/firestore';
import { useSystemConnection } from '../../../core/connection/SystemConnectionContext';
import { resolveCurrentTenantId, ROOT_TENANT_ID } from '../../../core/tenant/tenantResolver';

export interface NedarimLogTransaction {
  id: string;
  clientName: string;
  phone?: string;
  mail?: string;
  amount: number;
  paymentType: string;
  receiptType?: string;
  status: 'approved' | 'failed' | 'pending';
  source: 'terminal' | 'manual_receipt';
  achnasotId?: string;
  details?: string;
  createdAt: string;
}

export interface NedarimMetrics {
  totalRevenueToday: number;
  approvedCount: number;
  averageTransaction: number;
  failedCount: number;
}

interface NedarimContextValue {
  isDark: boolean;
  toggleTheme: () => void;
  transactions: NedarimLogTransaction[];
  isLoadingTransactions: boolean;
  metrics: NedarimMetrics;
  refreshTransactions: () => Promise<void>;
  recordTransaction: (tx: Omit<NedarimLogTransaction, 'id' | 'createdAt'>) => Promise<void>;
}

const NedarimContext = createContext<NedarimContextValue | null>(null);

export const NedarimProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { db } = useSystemConnection();
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('kosnedarim_theme');
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  const [transactions, setTransactions] = useState<NedarimLogTransaction[]>([]);
  const [isLoadingTransactions, setIsLoadingTransactions] = useState<boolean>(false);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('kosnedarim_theme', next ? 'dark' : 'light');
      } catch {}
      return next;
    });
  }, []);

  const getCollectionPath = useCallback(() => {
    const tenantId = (typeof window !== 'undefined' ? resolveCurrentTenantId() : ROOT_TENANT_ID) || '_master';
    return tenantId === ROOT_TENANT_ID || tenantId === '_master'
      ? 'nedarim_transactions'
      : `tenants/${tenantId}/nedarim_transactions`;
  }, []);

  const refreshTransactions = useCallback(async () => {
    if (!db) return;
    setIsLoadingTransactions(true);
    try {
      const colRef = collection(db, getCollectionPath());
      const q = query(colRef, orderBy('createdAt', 'desc'), limit(100));
      const snap = await getDocs(q);
      const list: NedarimLogTransaction[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          clientName: data.clientName || 'לקוח',
          phone: data.phone || '',
          mail: data.mail || '',
          amount: Number(data.amount) || 0,
          paymentType: data.paymentType || 'credit',
          receiptType: data.receiptType || '405',
          status: data.status || 'approved',
          source: data.source || 'terminal',
          achnasotId: data.achnasotId || '',
          details: data.details || '',
          createdAt: data.createdAt || new Date().toISOString(),
        };
      });
      setTransactions(list);
    } catch (err) {
      console.warn('[KosNedarim] Failed to load transactions:', err);
    } finally {
      setIsLoadingTransactions(false);
    }
  }, [db, getCollectionPath]);

  useEffect(() => {
    refreshTransactions();
  }, [refreshTransactions]);

  const recordTransaction = useCallback(
    async (tx: Omit<NedarimLogTransaction, 'id' | 'createdAt'>) => {
      const createdAt = new Date().toISOString();
      const optimistic: NedarimLogTransaction = {
        ...tx,
        id: `local_${Date.now()}`,
        createdAt,
      };
      setTransactions((prev) => [optimistic, ...prev]);

      if (!db) return;
      try {
        const colRef = collection(db, getCollectionPath());
        const docRef = await addDoc(colRef, { ...tx, createdAt });
        setTransactions((prev) =>
          prev.map((item) => (item.id === optimistic.id ? { ...item, id: docRef.id } : item))
        );
      } catch (err) {
        console.warn('[KosNedarim] Failed to persist transaction:', err);
      }
    },
    [db, getCollectionPath]
  );

  const metrics = useMemo<NedarimMetrics>(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todayTx = transactions.filter((t) => (t.createdAt || '').startsWith(todayPrefix));
    const approvedToday = todayTx.filter((t) => t.status === 'approved');
    const failedToday = todayTx.filter((t) => t.status === 'failed');
    const totalRevenueToday = approvedToday.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const allApproved = transactions.filter((t) => t.status === 'approved');
    const averageTransaction =
      allApproved.length > 0
        ? Math.round(allApproved.reduce((s, t) => s + (Number(t.amount) || 0), 0) / allApproved.length)
        : 0;

    return {
      totalRevenueToday,
      approvedCount: approvedToday.length,
      averageTransaction,
      failedCount: failedToday.length,
    };
  }, [transactions]);

  return (
    <NedarimContext.Provider
      value={{
        isDark,
        toggleTheme,
        transactions,
        isLoadingTransactions,
        metrics,
        refreshTransactions,
        recordTransaction,
      }}
    >
      {children}
    </NedarimContext.Provider>
  );
};

export const useNedarimContext = (): NedarimContextValue => {
  const ctx = useContext(NedarimContext);
  if (!ctx) {
    throw new Error('useNedarimContext must be used within NedarimProvider');
  }
  return ctx;
};
