import React from 'react';
import { registerCapabilityUI } from '../../core/bridge/CapabilitySlot';
import {
  KOSWORKERS_CONTRACT_CAPABILITY,
  KOSWORKERS_HUB_CAPABILITY,
  KOSWORKERS_STAGE_CAPABILITY,
} from '../../core/contracts';
import { WorkerStageCanvas } from './components/WorkerStageCanvas';
import { DealCeremonyModal } from './components/DealCeremonyModal';
import { KosWorkersHubView } from './views/KosWorkersHubView';

// Register KosWorkers UI capabilities for Zero Cross-Import composition
registerCapabilityUI(KOSWORKERS_STAGE_CAPABILITY, WorkerStageCanvas);
registerCapabilityUI(KOSWORKERS_HUB_CAPABILITY, KosWorkersHubView);
registerCapabilityUI(KOSWORKERS_CONTRACT_CAPABILITY, DealCeremonyModal);

export const KosWorkersHostBridge: React.FC = () => null;

export { KosWorkersHubView } from './views/KosWorkersHubView';
export { KosWorkersStandaloneView } from './routes/KosWorkersRoutes';
