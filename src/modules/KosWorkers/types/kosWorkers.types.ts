import type {
  WorkerAgentKey,
  WorkerBundleDTO,
  WorkerExpression,
  WorkerJourneyStepDTO,
  WorkerQuickActionDTO,
  WorkerSegmentDTO,
  WorkerThemeDTO,
} from '../../../core/contracts';

export type {
  WorkerAgentKey,
  WorkerBundleDTO,
  WorkerExpression,
  WorkerJourneyStepDTO,
  WorkerQuickActionDTO,
  WorkerSegmentDTO,
  WorkerThemeDTO,
};

export interface HiredAgentSummary {
  agentId: WorkerAgentKey;
  titleHe: string;
  status: 'active' | 'paused';
  monthlyPriceILS: number;
  includedCostBudgetILS: number;
  usedCostILS: number;
  workUsedPct: number;
  overtimeEnabled: boolean;
  overtimeSpentILS: number;
  hiredAtIso: string;
}

export interface OfficeWalletSummary {
  balanceCoins: number;
  officeStatus: 'active' | 'grace_warning' | 'suspended';
  allowNegative: boolean;
  nextBillingAtIso: string | null;
}

export interface OfficeLedgerEntry {
  id: string;
  type: string;
  itemId?: string;
  agentId?: string;
  amountILS: number;
  balanceAfterILS: number;
  descriptionHe: string;
  createdAtIso: string;
  createdAtMs: number;
}

export interface OfficeSignedContract {
  id: string;
  contractId: string;
  purchaseTitleHe: string;
  amountILS: number;
  paymentMethodHe: string;
  pdfUrl: string;
  signedAtIso: string;
  hasClientSignature: boolean;
}

export interface OfficeBundleCatalogDTO {
  id: 'starter' | 'growth' | 'pro' | 'all_in';
  titleHe: string;
  subtitleHe: string;
  monthlyPriceILS: number;
  standaloneValueILS: number;
  includedAgentIds: WorkerAgentKey[];
  highlightsHe: string[];
}

export interface OfficeOvertimePackDTO {
  id: 'overtime_basic' | 'overtime_growth';
  titleHe: string;
  priceILS: number;
  extraOvertimeBudgetILS: number;
  extraStorageGB: number;
  descriptionHe: string;
}

export interface OfficeBillingOverview {
  tenantId: string;
  fullDomain: string;
  clientName: string;
  ownerPhone: string;
  wallet: OfficeWalletSummary;
  staffRoster: {
    activeBundleId?: string;
    officeRentActive: boolean;
    storageQuotaGB: number;
    storageUsedMB: number;
    hiredAgents: Partial<Record<WorkerAgentKey, HiredAgentSummary>>;
  };
  ledger: OfficeLedgerEntry[];
  contracts: OfficeSignedContract[];
  catalog: {
    officeBaseRent: {
      id: string;
      titleHe: string;
      monthlyPriceILS: number;
      includedStorageGB: number;
      highlightsHe: string[];
    };
    agents: Record<string, any>;
    bundles: Record<string, OfficeBundleCatalogDTO>;
    overtimePacks: Record<string, OfficeOvertimePackDTO>;
  };
}

export interface DealCeremonySelection {
  kind: 'bundle' | 'agent' | 'office_rent' | 'overtime_pack' | 'wallet_topup';
  itemId: string;
  titleHe: string;
  amountILS: number;
  highlightsHe: string[];
}
