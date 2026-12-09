import React, { createContext, useContext } from 'react';
import { useKosWorkers } from '../hooks/useKosWorkers';

type KosWorkersContextValue = ReturnType<typeof useKosWorkers>;

const KosWorkersContext = createContext<KosWorkersContextValue | null>(null);

export const KosWorkersProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const value = useKosWorkers();
  return <KosWorkersContext.Provider value={value}>{children}</KosWorkersContext.Provider>;
};

export function useKosWorkersContext(): KosWorkersContextValue {
  const ctx = useContext(KosWorkersContext);
  if (!ctx) {
    throw new Error('useKosWorkersContext must be used inside KosWorkersProvider');
  }
  return ctx;
}
