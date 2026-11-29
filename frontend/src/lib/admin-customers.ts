import { apiFetch, api } from '@/lib/api';

/** A row from the CodesApp-owned customer registry (super-admin only). */
export interface AdminCustomer {
  id: number;
  phone: string;
  name: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  tags: unknown;
  origin_company_id: number;
  origin_company_name: string;
  origin_company_deleted_at: string | null;
  /** Kept orders (not cancelled, not returned). */
  orders_count: number;
  /** Net LTV (after discounts, minus cancelled/returned). */
  total_order_value: number;
  avg_order_value: number;
  gross_value: number;
  returned_count: number;
  cancelled_count: number;
  first_order_at: string | null;
  last_order_at: string | null;
  last_order_name: string | null;
  currency: string | null;
  contact_status: string | null;
  opted_out_at: string | null;
  first_seen_at: string;
  last_seen_at: string | null;
  /** How many tenants know this phone (list rows only). */
  tenants_count?: number;
}

export interface AdminCustomersPage {
  items: AdminCustomer[];
  meta: { page: number; limit: number; total: number };
}

export type CustomerSort = 'ltv' | 'orders' | 'recent' | 'name' | 'returns' | 'seen' | 'first';

export interface CustomerFilters {
  q?: string;
  companyId?: string;
  deleted?: string; // only | exclude
  hasOrders?: string; // yes | no | repeat
  returns?: string; // yes
  city?: string;
  lastOrderFrom?: string;
  lastOrderTo?: string;
  sort?: string;
  dir?: string;
}

export interface CustomerStats {
  rows: number;
  people: number;
  withOrders: number;
  repeat: number;
  deletedTenantRows: number;
  keptOrders: number;
  returnedOrders: number;
  cancelledOrders: number;
  returnRate: number | null;
  byCurrency: Array<{ currency: string | null; net: number; gross: number; people: number }>;
}

export interface CustomerPerson {
  phone: string;
  name: string | null;
  email: string | null;
  city: string | null;
  tenants: Array<AdminCustomer & { tenant_live: boolean }>;
  totals: {
    tenants: number;
    keptOrders: number;
    returnedOrders: number;
    cancelledOrders: number;
    returnRate: number | null;
    byCurrency: Array<{ currency: string | null; net: number; gross: number }>;
  };
}

export interface RebuildState {
  status: 'queued' | 'running' | 'done' | 'failed';
  dryRun: boolean;
  companyId: number | null;
  companiesTotal: number;
  companiesDone: number;
  people: number;
  withOrders: number;
  merged: number;
  pruned: number;
  rekeyed: number;
  startedAt: string;
  finishedAt?: string;
  error?: string;
}

export interface CustomerTenant {
  id: number;
  name: string;
  deleted: boolean;
  count: number;
}

function qs(f: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '' && v !== null) sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : '';
}

const opts = (signal?: AbortSignal) => ({ noOnboardingRedirect: true, signal });

export function listAdminCustomers(f: CustomerFilters & { page?: number; limit?: number }, signal?: AbortSignal) {
  return apiFetch<AdminCustomersPage>(`/super-admin/customers${qs({ ...f })}`, opts(signal));
}

export function getCustomerStats(f: CustomerFilters, signal?: AbortSignal) {
  const { sort: _s, dir: _d, ...rest } = f;
  void _s;
  void _d;
  return apiFetch<CustomerStats>(`/super-admin/customers/stats${qs({ ...rest })}`, opts(signal));
}

export function listCustomerTenants() {
  return apiFetch<CustomerTenant[]>('/super-admin/customers/tenants', opts());
}

export function getCustomerPerson(phone: string) {
  return apiFetch<CustomerPerson>(`/super-admin/customers/person/${encodeURIComponent(phone)}`, opts());
}

export function eraseCustomer(phone: string) {
  return apiFetch<{ erased: number }>('/super-admin/customers/erase', {
    method: 'POST',
    body: { phone },
    noOnboardingRedirect: true,
  });
}

export function getRebuildStatus() {
  return apiFetch<RebuildState | null>('/super-admin/customers/rebuild', opts());
}

export function startRebuild(dryRun: boolean) {
  return apiFetch<RebuildState>('/super-admin/customers/rebuild', {
    method: 'POST',
    body: { dryRun },
    noOnboardingRedirect: true,
  });
}

/** Fetch the CSV (auth header attached by the axios instance) and save it. */
export async function downloadAdminCustomersCsv(f: CustomerFilters): Promise<{ rows: number; truncated: boolean }> {
  const res = await api.get('/super-admin/customers/export', { params: f, responseType: 'blob' });
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'codesapp-customers.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return {
    rows: Number(res.headers?.['x-row-count'] ?? 0),
    truncated: res.headers?.['x-truncated'] === '1',
  };
}
