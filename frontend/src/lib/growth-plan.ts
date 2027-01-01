import { apiFetch } from '@/lib/api';

/** Growth → Targets: sales targets per brand, unit targets and ad budgets per product. */
export type Basis = 'gross' | 'net';

export interface PlanBrand { id: number; name: string; kind: 'store' | 'products' | 'rest'; storeId: number }
export interface PlanStore { id: number; name: string }

export interface PlanTarget {
  brandId: number;
  month: string;
  basis: Basis;
  amount: number | null;
  keepRate: number | null;
  adRatio: number | null;
  reach: number | null;
  content: number | null;
  net: number | null;
  gross: number | null;
}

export interface PlanYear {
  year: number;
  today: string;
  currency: string | null;
  brands: PlanBrand[];
  stores: PlanStore[];
  keepRates: Record<string, number | null>;
  targets: PlanTarget[];
  totals: Array<{ month: string; net: number; fromPlan: boolean }>;
}

export interface PlanHistory { year: number; rows: Array<{ brandId: number; month: string; gross: number; net: number }> }

export interface PlanProduct {
  key: string;
  title: string;
  brandId: number;
  units: number;
  avgPrice: number;
  salesTarget: number;
  adBudget: number | null;
  sold: number;
  soldToYesterday: number;
  spend: number;
  stock: number | null;
  sizes: Array<{ label: string; units: number | null; sold: number }>;
  units90: number;
}

export interface PlanMonth {
  month: string;
  state: 'running' | 'done' | 'ahead';
  currency: string | null;
  basis: Basis;
  brandId: number | null;
  complete: boolean;
  target: number | null;
  targetGross: number | null;
  soFar: number;
  shareDone: number;
  expectedByNow: number | null;
  upToYesterday: number;
  pacing: { needPerDay: number; recentPerDay: number; daysLeft: number; chance: number; gap: number; status: 'on_track' | 'at_risk' | 'off_track' } | null;
  projected: { p10: number; p50: number; p90: number } | null;
  days: Array<{ date: string; share: number; value: number | null }>;
  needs: {
    orders: number | null;
    perOrder: number | null;
    daysInMonth: number;
    adBudget: number | null;
    reach: number | null;
    content: number | null;
    lastMonth: { month: string; gross: number; net: number } | null;
    lastYear: { month: string; gross: number; net: number } | null;
    best: { month: string; gross: number } | null;
  };
  products: PlanProduct[];
  others: { sales: number | null; salesOver: number; adBudget: number | null; adBudgetOver: number; spend: number };
  addable: Array<{ key: string; title: string; units90: number; gross90: number }>;
  ads: { total: number; unlinked: number; all: number };
}

export interface PlanBrandSetup {
  brands: PlanBrand[];
  stores: PlanStore[];
  products: Array<{ key: string; title: string; storeIds: number[]; sold90: number; brandId: number | null }>;
}

export interface PlanChange {
  id: number;
  kind: 'brand' | 'product';
  label: string;
  month: string;
  by: string | null;
  at: string;
  old: Record<string, unknown> | null;
  new: Record<string, unknown> | null;
  undone: boolean;
}

export interface PlanAdLinks {
  total: number;
  known: number;
  currency: string | null;
  ads: Array<{
    adId: string; name: string; campaign: string | null; campaignId: string; platform: string; thumb: string | null; url: string | null; spend: number;
    hint: { orders: number; productKey: string | null; title: string | null; brandId: number | null; share: number | null } | null;
  }>;
  links: Array<{ id: number; level: string; name: string | null; title: string | null; brandId: number | null }>;
}

export interface TargetEdit {
  brandId: number;
  month: string;
  basis?: Basis;
  amount?: number | null;
  keepRate?: number | null;
  adRatio?: number | null;
  reach?: number | null;
  content?: number | null;
}

export const planApi = {
  year: (year: number) => apiFetch<PlanYear>('/growth/plan', { params: { year } }),
  history: (year: number) => apiFetch<PlanHistory>('/growth/plan/history', { params: { year } }),
  month: (month: string, brandId?: number | null) => apiFetch<PlanMonth>('/growth/plan/month', { params: { month, ...(brandId ? { brandId } : {}) } }),
  brands: () => apiFetch<PlanBrandSetup>('/growth/plan/brands'),
  saveBrands: (brands: Array<{ id?: number; name: string; kind: PlanBrand['kind']; storeId?: number; productKeys?: string[] }>) =>
    apiFetch<PlanBrandSetup>('/growth/plan/brands', { method: 'PUT', body: { brands } }),
  saveTargets: (items: TargetEdit[], replaceTotals = false) => apiFetch<{ ok: true }>('/growth/plan/targets', { method: 'PUT', body: { items, replaceTotals } }),
  saveProducts: (month: string, items: Array<{ key: string; units: number | null; adBudget?: number | null; sizes?: Array<{ label: string; units: number }> | null }>) =>
    apiFetch<{ ok: true }>('/growth/plan/products', { method: 'PUT', body: { month, items } }),
  changes: () => apiFetch<PlanChange[]>('/growth/plan/changes'),
  undo: (id: number, replaceTotals = false) => apiFetch<{ ok: true }>(`/growth/plan/changes/${id}/undo`, { method: 'POST', body: { replaceTotals } }),
  adLinks: () => apiFetch<PlanAdLinks>('/growth/plan/ad-links'),
  linkAd: (body: { level: 'ad' | 'campaign'; externalId: string; productKey?: string; brandId?: number }) =>
    apiFetch<{ ok: true }>('/growth/plan/ad-links', { method: 'POST', body }),
  unlinkAd: (id: number) => apiFetch<{ ok: true }>(`/growth/plan/ad-links/${id}`, { method: 'DELETE' }),
};

/** "40.5m", "40,500,000" or "850k" → a number. Empty = null, nonsense = undefined. */
export function readNumber(text: string): number | null | undefined {
  const t = text.replace(/[,\s]/g, '').toLowerCase();
  if (!t) return null;
  const m = /^(\d+(?:\.\d+)?)(k|m)?$/.exec(t);
  if (!m) return undefined;
  return Number(m[1]) * (m[2] === 'm' ? 1e6 : m[2] === 'k' ? 1e3 : 1);
}

export const monthLabel = (m: string, long = false) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: long ? 'long' : 'short', ...(long ? { year: 'numeric' } : {}), timeZone: 'UTC' });

export const BASIS_LABEL: Record<Basis, string> = { gross: 'Gross', net: 'Net' };
