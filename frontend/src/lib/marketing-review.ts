import { apiFetch } from '@/lib/api';

export type GapPart = 'orders' | 'aov' | 'discounts' | 'cancelled' | 'returned';
export interface PlanGap {
  /** 0 = all brands together. Without money rights the amounts are shares of what was due. */
  brandId: number; name: string; basis: 'gross' | 'net'; expected: number; actual: number; gap: number; parts: Array<{ key: GapPart; value: number }>;
}
export interface Reason { key: string; tone: 'bad' | 'warn' | 'info'; text: string; amount: number | null; links: Array<{ label: string; href: string }> }
export interface Review {
  at: string; today: string; month: string; running: boolean; currency: string | null; seesMoney: boolean;
  week: { from: string; to: string }; summary: string; score: number | null; gaps: PlanGap[];
  numbers: { sales: number; salesWas: number; orders: number; ordersWas: number; newCustomers: number; newCustomersWas: number; ads: number; adsWas: number };
  reasons: Reason[]; next: Array<{ id: number; title: string; from: string; to: string; inDays: number }>; rivals: Array<{ name: string; title: string }>;
  past: string[]; stored: string | null;
}
export interface PlanAction { id: number; text: string; reason: string | null; sourceKey: string | null; userId: number | null; by: string | null; dueOn: string | null; doneAt: string | null; mayTick: boolean }
export interface PlanActions { today: string; canEdit: boolean; people: Array<{ id: number; name: string }>; rows: PlanAction[] }

const B = '/marketing-plan';
export const reviewApi = {
  get: (week?: string) => apiFetch<Review>(`${B}/review`, { params: week ? { week } : {} }),
  actions: () => apiFetch<PlanActions>(`${B}/actions`),
  add: (body: { text: string; userId: number | null; dueOn: string | null; reason?: string; sourceKey?: string }) => apiFetch<{ id: number }>(`${B}/actions`, { method: 'POST', body }),
  edit: (id: number, body: { text?: string; userId?: number | null; dueOn?: string | null; done?: boolean }) => apiFetch<{ ok: true }>(`${B}/actions/${id}`, { method: 'PATCH', body }),
  remove: (id: number) => apiFetch<{ ok: true }>(`${B}/actions/${id}`, { method: 'DELETE' }),
};

export const PART_LABEL: Record<GapPart, string> = { orders: 'Number of orders', aov: 'Order size', discounts: 'Discounts', cancelled: 'Cancelled', returned: 'Returned' };
