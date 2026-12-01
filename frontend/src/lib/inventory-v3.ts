import { apiFetch } from './api';

/** Inventory v3 — FIFO batches, holds, alerts, reorder planner (owner/admin). */

export interface Batch {
  id: number;
  locationId: number;
  source: string;
  sourceId: number | null;
  receivedAt: string;
  unitCost: number;
  qtyIn: number;
  qtyLeft: number;
  expiryOn: string | null;
  lotCode: string | null;
}

export interface ItemBatches {
  countedAt: string | null;
  held: number;
  batches: Batch[];
  costHistory: Array<{ oldCost: number | null; newCost: number | null; source: string; ref: string | null; effectiveAt: string; createdAt: string }>;
}

export interface StockAlert {
  id: number;
  itemId: number;
  kind: 'low' | 'out' | 'oversold' | 'expiring' | string;
  state: 'open' | 'snoozed' | 'done';
  detail: {
    title?: string;
    sku?: string | null;
    readyToSell?: number;
    daysCover?: number | null;
    stockoutOn?: string | null;
    suggested?: number;
    supplier?: string | null;
    oversold?: number;
    qty?: number;
    value?: number;
    expiryOn?: string;
  } | null;
  firstAt: string;
  lastFiredAt: string;
  snoozeUntil: string | null;
  resolvedAt: string | null;
}

export interface PlanRow {
  itemId: number;
  title: string;
  sku: string | null;
  image: string | null;
  counted: boolean;
  supplierId: number | null;
  supplier: string | null;
  available: number;
  held: number;
  readyToSell: number;
  incoming: number;
  soldPerDay: number;
  leadTimeDays: number;
  daysCover: number | null;
  stockoutOn: string | null;
  safety: number;
  suggested: number;
  low: boolean;
  out: boolean;
  why: string;
  unitCost: number | null;
  moq: number | null;
  packSize: number | null;
}

export interface StockSummary {
  counted: number;
  notCounted: number;
  oversold: number;
  out: number;
  low: number;
  expiring: number;
  latePOs: number;
  staleHolds: number;
  runOutBeforeDelivery: Array<{ itemId: number; title: string; stockoutOn: string | null; soldPerDay: number; leadTimeDays: number }>;
}

export interface ItemSupplierTerm {
  supplierId: number;
  supplier: string;
  price: number | null;
  moq: number | null;
  packSize: number | null;
  leadDays: number | null;
  isDefault: boolean;
}

export const getItemBatches = (itemId: number) => apiFetch<ItemBatches>(`/inventory/items/${itemId}/batches`);
export const recostPreview = (itemId: number, from: string) =>
  apiFetch<{ from: string; parcels: number; units: number; fromBatches: number }>(`/inventory/items/${itemId}/recost-preview`, { params: { from } });
export const getItemSuppliers = (itemId: number) => apiFetch<ItemSupplierTerm[]>(`/inventory/items/${itemId}/suppliers`);
export const saveItemSupplier = (
  itemId: number,
  body: { supplierId: number; price?: number | null; moq?: number | null; packSize?: number | null; leadDays?: number | null; isDefault?: boolean; remove?: boolean },
) => apiFetch<ItemSupplierTerm[]>(`/inventory/items/${itemId}/suppliers`, { method: 'PUT', body });
export const bulkSetSupplier = (itemIds: number[], supplierId: number) =>
  apiFetch<{ updated: number }>('/inventory/v3/bulk-supplier', { method: 'POST', body: { itemIds, supplierId } });

export const getStockSummary = () => apiFetch<StockSummary>('/inventory/v3/summary');
export const getStockAlerts = (state: 'open' | 'snoozed' | 'done' | 'all' = 'open') =>
  apiFetch<{ counts: Record<string, number>; rows: StockAlert[] }>('/inventory/v3/alerts', { params: { state } });
export const setStockAlert = (id: number, action: 'snooze' | 'done' | 'open', days?: number) =>
  apiFetch<{ ok: boolean }>(`/inventory/v3/alerts/${id}`, { method: 'POST', body: { action, days } });

export const getReorderPlan = (q: { supplierId?: number; locationId?: number } = {}) =>
  apiFetch<{ settings: { safetyDays: number; serviceLevel: number; targetCoverDays: number; reorderBudget: number; autoDraftPOs: boolean }; rows: PlanRow[] }>(
    '/inventory/v3/reorder',
    { params: q },
  );
export const draftPoFromPlan = (body: { supplierId: number; locationId?: number; lines: Array<{ itemId: number; qty: number }> }) =>
  apiFetch<{ id: number; number: string }>('/inventory/v3/reorder/draft', { method: 'POST', body });

export const getNoStock = () =>
  apiFetch<Array<{ shipmentId: number; orderName: string | null; itemId: number | null; title: string | null; qty: number; short: number; cost: number; shippedAt: string }>>(
    '/inventory/v3/no-stock',
  );
export const getStaleHolds = (days = 7) =>
  apiFetch<Array<{ orderGid: string; orderName: string | null; since: string; units: number; items: number }>>('/inventory/v3/holds/stale', { params: { days } });
export const getOpeningProgress = () => apiFetch<{ counted: number; notCounted: number }>('/inventory/v3/opening');
export const getValuation = (at?: string) =>
  apiFetch<{ at: string | null; value: number; units: number; aging?: { d0_30: number; d31_90: number; d90p: number } }>('/inventory/v3/valuation', {
    params: at ? { at } : {},
  });

export const ALERT_META: Record<string, { label: string; tone: 'danger' | 'warn' | 'neutral' }> = {
  oversold: { label: 'Oversold', tone: 'danger' },
  out: { label: 'Out', tone: 'danger' },
  low: { label: 'Running low', tone: 'warn' },
  expiring: { label: 'Expiring', tone: 'neutral' },
};

export const BATCH_SOURCE_LABEL: Record<string, string> = {
  count: 'Opening / count',
  po: 'Purchase order',
  import: 'CSV import',
  adjust: 'Adjustment',
  transfer: 'Transfer',
  return: 'Returned parcel',
  opening: 'Opening stock',
};
