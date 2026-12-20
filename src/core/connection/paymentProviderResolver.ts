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

  // Explicit provider setting takes precedence when supported by keys or module entitlement
  if (apiKeys?.paymentProvider === 'kesher') return 'kesher';
  if (apiKeys?.paymentProvider === 'nedarim' && (Boolean(apiKeys?.nedarimMosadId) || hasNedarimModule)) {
    return 'nedarim';
  }

  if (hasNedarimModule && !hasKesherModule) return 'nedarim';
  if (hasKesherModule && !hasNedarimModule) return 'kesher';

  if (Boolean(apiKeys?.nedarimMosadId) && !apiKeys?.kesherUserName) return 'nedarim';

  return 'kesher';
}
