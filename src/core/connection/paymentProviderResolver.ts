import { SystemApiKeysConfig } from './tenantApiKeys';

export type ActivePaymentProvider = 'kesher' | 'nedarim';

/**
 * Strictly resolves the active payment clearing provider for the current tenant.
 * Uses public `purchasedModules` (tenants/{tenantId}.activeModules) so anonymous
 * visitors on public pages route to Nedarim without needing private api_keys read access.
 */
export function resolveActivePaymentProvider(
  apiKeys?: SystemApiKeysConfig | null,
  purchasedModules: string[] = []
): ActivePaymentProvider {
  const normalizedModules = purchasedModules.map((m) => String(m || '').trim().toLowerCase());
  const hasNedarimModule = normalizedModules.includes('kosnedarim');
  const hasKesherModule =
    normalizedModules.includes('kospay') || normalizedModules.includes('kesher-payments-hub');

  if (hasNedarimModule && !hasKesherModule) return 'nedarim';
  if (hasKesherModule && !hasNedarimModule) return 'kesher';

  const hasExplicitKeys = Boolean(
    apiKeys?.nedarimMosadId || apiKeys?.kesherUserName || apiKeys?.kesherApiKey
  );

  if (apiKeys?.paymentProvider === 'nedarim') return 'nedarim';
  if (hasExplicitKeys && apiKeys?.paymentProvider === 'kesher') return 'kesher';

  if (Boolean(apiKeys?.nedarimMosadId) && !apiKeys?.kesherUserName) return 'nedarim';

  return 'kesher';
}
