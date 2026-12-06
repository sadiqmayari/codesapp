import { api, apiFetch, postMultipart } from '@/lib/api';

/** Profit & loss + expenses API (`/api/pnl`, owner/admin, module `pnl`). */

export type PnlLineKey =
  | 'shipped_gross' | 'unfulfilled_gross' | 'sales_total' | 'discounts' | 'shipped_net' | 'returns' | 'net_sales' | 'cogs' | 'gross_profit'
  | 'ad_spend' | 'ad_tax' | 'delivery' | 'payment_fees' | 'contribution' | 'payroll' | 'expenses' | 'net_profit';

export interface PnlLine {
  key: PnlLineKey;
  label: string;
  amount: number;
  pct: number | null;
  kind: 'revenue' | 'deduction' | 'cost' | 'subtotal' | 'total';
  parts?: Record<string, number>;
  previous: number | null;
  change: number | null;
}

export interface PerOrderCost { categoryId: number; rates: Array<{ from: string; rate: number }> }
export interface PerOrderDetail { categoryId: number; category: string; rate: number; parcels: number; amount: number; bills: number }

export interface PnlSettings {
  adTax: { enabled: boolean; rates: Record<'meta' | 'google' | 'tiktok' | 'snap', number> };
  /** Categories counted as rate × shipped parcels in Profit (bills → Cash view only). */
  perOrderCosts: PerOrderCost[];
}

/** Rate of a per-order category for `month` (latest step with from <= month), null = counted by bills. */
export function perOrderRateFor(c: PerOrderCost | undefined | null, month: string): number | null {
  let rate: number | null = null;
  for (const r of c?.rates ?? []) if (r.from <= month) rate = r.rate;
  return rate;
}

export interface PnlReport {
  period: { label: string; from: string; to: string; month: string | null; current: boolean };
  /** 'with_unfulfilled' = projection that also counts placed-but-not-shipped orders. */
  mode?: PnlMode;
  currency: string;
  settings: PnlSettings;
  statement: {
    lines: PnlLine[];
    netSales: number;
    grossProfit: number;
    contribution: number;
    netProfit: number;
    totalCosts: number;
    margins: { gross: number | null; contribution: number | null; net: number | null };
  };
  previous: { label: string; netProfit: number; netSales: number } | null;
  perOrder?: PerOrderDetail[];
  counts: {
    shippedOrders: number;
    unfulfilledOrders?: number;
    returnsParcels: number;
    units: number;
    deliveryStatements: number;
    payfastPayouts: number;
    payrollPeople: number;
    expenses: number;
  };
  coverage: {
    unitsNoCost: number;
    payrollApproved: boolean;
    payrollMonthly: boolean;
    noExpenses: boolean;
    notShipped: { unfulfilled: { orders: number; value: number }; cancelledBeforeShipping: { orders: number; value: number } };
    costsToCheck: { high: number; missing: number };
  };
}

export interface CourierRow { courier: string; name: string; statements: number; cod: number; charges: number; paid: number }

export interface PnlCash {
  period: { label: string; from: string; to: string; month: string | null };
  currency: string;
  in: {
    courier: { cod: number; charges: number; paid: number; statements: number };
    payfast: { payouts: number; gross: number; fees: number; tax: number; received: number };
    total: number;
  };
  out: {
    adSpend: number; adSpendBy: Record<string, number>; adTax: number; payroll: number; payrollRuns: string[];
    expenses: number; expensesBy: Record<string, number>; total: number;
  };
  net: number;
  couriers: CourierRow[];
}

export interface PnlMonth {
  month: string; netSales: number; grossProfit: number; adSpend: number; adTax: number; delivery: number;
  payroll: number; expenses: number; netProfit: number; margin: number | null; current: boolean;
}

export interface CostsToCheck {
  total: number;
  high: number;
  missing: number;
  items: Array<{ variantId: number; name: string; price: number; cost: number; pct: number | null }>;
}

export type PnlMode = 'shipped' | 'with_unfulfilled';
export interface PnlQuery { month?: string; storeId?: number | null; mode?: PnlMode }

const params = (q: PnlQuery) => ({
  ...(q.month ? { month: q.month } : {}),
  ...(q.storeId ? { storeId: q.storeId } : {}),
  ...(q.mode === 'with_unfulfilled' ? { mode: q.mode } : {}),
});

export const getPnlReport = (q: PnlQuery) => apiFetch<PnlReport>('/pnl/report', { params: params(q) });
export const getPnlCash = (q: PnlQuery) => apiFetch<PnlCash>('/pnl/report', { params: { ...params(q), basis: 'cash' } });
export const getPnlMonths = (q: PnlQuery & { count?: number }) =>
  apiFetch<{ currency: string; months: PnlMonth[] }>('/pnl/report/months', { params: { count: q.count ?? 6, ...(q.storeId ? { storeId: q.storeId } : {}) } });
export const getPnlLine = <T = unknown>(key: string, q: PnlQuery) => apiFetch<T>(`/pnl/report/line/${key}`, { params: params(q) });
export const getCostsToCheck = () => apiFetch<CostsToCheck>('/pnl/costs-to-check');
export const getPnlSettings = () => apiFetch<PnlSettings>('/pnl/settings');
export const savePnlSettings = (body: { adTax?: { enabled?: boolean; rates?: Partial<PnlSettings['adTax']['rates']> }; perOrderCosts?: PerOrderCost[] }) =>
  apiFetch<PnlSettings>('/pnl/settings', { method: 'PATCH', body });

// ── expenses ───────────────────────────────────────────────────────────────
export interface ExpenseCategory { id: number; name: string; group: string; is_system: boolean; archived_at: string | null }
export interface Expense {
  id: number; categoryId: number; category: string; storeId: number | null; amount: number; currency: string | null;
  incurredOn: string; paidOn: string | null; vendor: string | null; note: string | null; receiptUrl: string | null;
  recurringId: number | null; createdAt: string;
}
export interface RecurringExpense {
  id: number; categoryId: number; category: string; amount: number; dayOfMonth: number; startsOn: string; endsOn: string | null;
  vendor: string | null; note: string | null; storeId: number | null; autoPaid: boolean; active: boolean; lastGeneratedMonth: string | null;
}
export interface ExpenseInput {
  categoryId: number; amount: number; incurredOn: string; paidOn?: string | null; vendor?: string | null;
  note?: string | null; storeId?: number | null; receiptUrl?: string | null;
}

export const getCategories = (all = false) => apiFetch<ExpenseCategory[]>('/pnl/categories', { params: all ? { all: 1 } : {} });
export const createCategory = (name: string, group?: string) => apiFetch<ExpenseCategory>('/pnl/categories', { method: 'POST', body: { name, group } });
export const updateCategory = (id: number, body: { name?: string; group?: string; archived?: boolean }) =>
  apiFetch<ExpenseCategory>(`/pnl/categories/${id}`, { method: 'PATCH', body });

export const listExpenses = (q: { from?: string; to?: string; categoryId?: number; search?: string; page?: number; limit?: number }) =>
  apiFetch<{ rows: Expense[]; total: number; page: number; limit: number; sum: number }>('/pnl/expenses', {
    params: Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== '')) as Record<string, string | number>,
  });
export const createExpense = (body: ExpenseInput) => apiFetch<Expense>('/pnl/expenses', { method: 'POST', body });
export const updateExpense = (id: number, body: Partial<ExpenseInput>) => apiFetch<Expense>(`/pnl/expenses/${id}`, { method: 'PATCH', body });
export const deleteExpenses = (ids: number[]) => apiFetch<{ deleted: number }>('/pnl/expenses/delete', { method: 'POST', body: { ids } });
export function uploadReceipt(file: File) {
  const fd = new FormData();
  fd.append('file', file);
  return postMultipart<{ url: string }>('/pnl/expenses/receipt', fd);
}
export function importExpenses(file: File) {
  const fd = new FormData();
  fd.append('file', file);
  return postMultipart<{ imported: number; errors: Array<{ row: number; reason: string }> }>('/pnl/expenses/import', fd);
}

export const listRecurring = () => apiFetch<RecurringExpense[]>('/pnl/recurring');
export const createRecurring = (body: {
  categoryId: number; amount: number; startsOn: string; dayOfMonth?: number; endsOn?: string | null;
  vendor?: string | null; note?: string | null; autoPaid?: boolean;
}) => apiFetch<RecurringExpense>('/pnl/recurring', { method: 'POST', body });
export const updateRecurring = (id: number, body: Partial<{ amount: number; dayOfMonth: number; startsOn: string; endsOn: string | null; vendor: string | null; note: string | null; autoPaid: boolean; active: boolean; categoryId: number }>) =>
  apiFetch<RecurringExpense>(`/pnl/recurring/${id}`, { method: 'PATCH', body });

export const PLATFORM_LABEL: Record<string, string> = { meta: 'Meta', google: 'Google', tiktok: 'TikTok', snap: 'Snapchat' };

/** "2026-11" on the tenant clock (browser fallback). */
export function monthLabel(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 15)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function shiftMonth(m: string, delta: number): string {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** Download the statement as CSV. */
export async function downloadPnlCsv(q: PnlQuery) {
  const res = await api.get('/pnl/report/export', { params: params(q), responseType: 'blob' });
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `profit-and-loss-${q.month ?? 'period'}${q.mode === 'with_unfulfilled' ? '-with-unfulfilled' : ''}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
