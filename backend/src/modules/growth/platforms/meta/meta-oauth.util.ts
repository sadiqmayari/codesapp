/** Pure helpers for "Connect with Facebook" ad accounts (unit-tested in meta-oauth.util.spec.ts). */

export interface MetaAdAccountChoice {
  /** Numeric id, no act_ prefix. */
  id: string;
  name: string | null;
  currency: string | null;
  timezone: string | null;
  business: string | null;
  /** Meta account_status label; null = unknown. */
  status: string | null;
  /** Only ACTIVE (1) / grace (9) accounts can run ads; the rest are shown but not pre-ticked. */
  active: boolean;
}

const STATUS: Record<number, string> = {
  1: 'Active',
  2: 'Disabled',
  3: 'Unsettled',
  7: 'Pending risk review',
  8: 'Pending settlement',
  9: 'In grace period',
  100: 'Pending closure',
  101: 'Closed',
  201: 'Active',
  202: 'Closed',
};

/** What the token can do, from debug_token `scopes`. Empty list = unknown → assume read only. */
export function metaAdsScopes(scopes: string[]) {
  const s = new Set(scopes);
  const canManage = s.has('ads_management');
  const canRead = canManage || s.has('ads_read') || scopes.length === 0;
  const missing = ['ads_read', 'ads_management', 'business_management'].filter((x) => scopes.length > 0 && !s.has(x));
  return { canRead, canManage, missing };
}

/**
 * Normalise Graph ad-account rows into picker choices. When the person picked
 * specific accounts in the Facebook dialog (`granted` non-empty), only those
 * are offered — the token can't reach the others. Sorted active first, then name.
 */
export function metaAdAccountRows(raw: Array<Record<string, unknown>>, granted: Set<string>): MetaAdAccountChoice[] {
  const seen = new Map<string, MetaAdAccountChoice>();
  for (const r of raw) {
    const id = String(r.account_id ?? r.id ?? '').replace(/^act_/, '').trim();
    if (!/^\d{3,32}$/.test(id) || seen.has(id)) continue;
    if (granted.size && !granted.has(id)) continue;
    const code = typeof r.account_status === 'number' ? r.account_status : Number(r.account_status);
    const biz = r.business as { name?: string } | undefined;
    seen.set(id, {
      id,
      name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : null,
      currency: typeof r.currency === 'string' ? r.currency : null,
      timezone: typeof r.timezone_name === 'string' ? r.timezone_name : null,
      business: biz?.name ?? null,
      status: Number.isFinite(code) ? STATUS[code] ?? `Status ${code}` : null,
      active: !Number.isFinite(code) || code === 1 || code === 9 || code === 201,
    });
  }
  return [...seen.values()].sort(
    (a, b) => Number(b.active) - Number(a.active) || (a.name ?? a.id).localeCompare(b.name ?? b.id),
  );
}
