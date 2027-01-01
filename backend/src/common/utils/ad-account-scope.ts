/**
 * Which ad accounts count for a store filter. ONE rule for Growth and the dashboard:
 * the store's own accounts plus accounts not linked to any store; when nothing is
 * linked at all, every account counts for every store.
 */
export interface AdAccountScope {
  /** null = no filter (every account counts). An empty list = no account counts. */
  ids: number[] | null;
  /** The figure includes accounts that are not linked to a store, so it is not this store's alone. */
  shared: boolean;
}

export function adAccountScope(
  accounts: Array<{ id: number | bigint; store_id: number | null }>,
  storeId: number | null | undefined,
): AdAccountScope {
  if (!storeId) return { ids: null, shared: false };
  const unlinked = accounts.some((a) => a.store_id == null);
  if (!accounts.some((a) => a.store_id != null)) return { ids: null, shared: unlinked };
  return {
    ids: accounts
      .filter((a) => a.store_id === storeId || a.store_id == null)
      .map((a) => Number(a.id))
      .filter(Number.isInteger),
    shared: unlinked,
  };
}

/** The same rule as a SQL tail. Ids are integers, so they are safe to put in the text. */
export function adAccountScopeSql(scope: AdAccountScope, column = 'account_id'): string {
  if (!scope.ids) return '';
  return scope.ids.length ? ` AND ${column} IN (${scope.ids.join(',')})` : ' AND 1 = 0';
}
