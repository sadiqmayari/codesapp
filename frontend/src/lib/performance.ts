import { apiFetch } from '@/lib/api';
import { formatMoney } from '@/lib/money';

/** Performance hub API (/api/performance). One engine behind every number. */

export type Board = 'sales' | 'ops';

export interface SalesStats {
  placed: number;
  kept: number;
  delivered: number;
  returned: number;
  carts: number;
  // Money + detail — absent when moneyHidden.
  net?: number;
  gross?: number;
  deliveredValue?: number;
  pending?: number;
  pendingValue?: number;
  returnedValue?: number;
  cancelled?: number;
  cancelledValue?: number;
  shipped?: number;
  shippedValue?: number;
  inTransit?: number;
  inTransitValue?: number;
  notShipped?: number;
  notShippedValue?: number;
  failedOut?: number;
  failedOutValue?: number;
  returnedBack?: number;
  returnedBackValue?: number;
  currency?: string | null;
}

export type FunnelStep = { n: number; value: number | null };
export interface FunnelSteps {
  created: FunnelStep;
  shipped: FunnelStep;
  delivered: FunnelStep;
  inTransit: FunnelStep;
  failedOut: FunnelStep;
  returnedBack: FunnelStep;
  cancelled: FunnelStep;
  notShipped: FunnelStep;
  net: FunnelStep;
}

export interface OpsCounts {
  packed: number;
  booked: number;
  dispatched: number;
  returnsReceived: number;
  packErrors: number;
}

export interface TeamRow {
  userId: number;
  name: string;
  role: string;
  rank: number;
  move: number | null;
  points: number;
  level: number;
  levelTitle: string;
  streak: number;
  spark: number[];
  sales: SalesStats;
  moneyHidden: boolean;
  confirmed: number;
  ops: OpsCounts;
  packAccuracy: number | null;
  chats: number;
  replies: number;
  medianRespSec: number | null;
  returnRate: number | null;
  conversionRate: number;
  commission: number | null;
  /** Month-end commission at the current pace (current month only). */
  commissionProjected?: number | null;
  badges: { id: string; label: string }[];
}

export interface TeamView {
  board: Board;
  funnel: FunnelSteps;
  range: { from: string; to: string };
  /** Tenant month (YYYY-MM) the commission figures belong to. */
  month: string;
  /** What an agent viewer is shown about colleagues (tenant setting). */
  shared: { sales: boolean; commission: boolean };
  currency: string | null;
  days: string[];
  rows: TeamRow[];
  totals: {
    placed: number;
    kept: number;
    confirmed: number;
    delivered: number;
    shipped: number;
    returned: number;
    packed: number;
    booked: number;
    returnsReceived: number;
    net: number | null;
    deliveredValue: number | null;
    commission: number | null;
    commissionProjected?: number | null;
    medianRespSec: number | null;
  };
}

export interface TrendView {
  metric: string;
  board: Board;
  days: string[];
  lines: { userId: number; name: string; values: number[]; total: number }[];
  avg: number[];
}

export interface Achievement {
  key: string;
  name: string;
  hint: string;
  unlockedAt: string | null;
}

export interface MyView {
  board: Board;
  currency: string | null;
  me: TeamRow | null;
  rankOf: number;
  gapToNext: { name: string; points: number } | null;
  level: { level: number; title: string; xp: number; levelXp: number; nextXp: number | null; progress: number };
  achievements: Achievement[];
  leaderboard: {
    userId: number; name: string; rank: number; points: number; level: number; streak: number; kept: number; packed: number; me: boolean;
    net: number | null; delivered: number; returnRate: number | null; commission: number | null; commissionProjected?: number | null;
  }[];
  /** Closest colleague ahead on net sales (only when sales are shared). */
  salesGap?: { name: string; amount: number } | null;
  /** My month-end commission at the current pace. */
  commissionProjected?: number | null;
  shared: { sales: boolean; commission: boolean };
  month: string;
  teamAvg: { kept: number; returnRate: number | null; medianRespSec: number | null };
  commission: {
    month: string;
    total?: number;
    plans: {
      planId: number;
      planName: string;
      basis: 'count' | 'value';
      earnOn: 'placed' | 'confirmed' | 'delivered' | null;
      orders: number;
      value: number;
      units: number;
      amount: number;
      detail: string;
      next: { at: number; label: string } | null;
    }[];
  } | null;
  targets: import('@/lib/contests').TargetItem[];
}

export interface CoachTip {
  tag: 'returns' | 'speed' | 'win' | 'target' | 'confirm' | 'streak' | 'quality';
  title: string;
  body: string;
  href: string | null;
  action: string | null;
}
export interface CoachView {
  week: string;
  tips: CoachTip[];
  source: 'ai' | 'rules';
  generatedAt: string;
}

export interface FeedItem {
  kind: 'created' | 'confirmed' | 'packed' | 'cart' | 'achievement';
  userId: number;
  name?: string;
  orderName: string | null;
  achievement: string | null;
  at: string;
}

export interface AgentProfile {
  user: { id: number; name: string; role: string; status: string; joinedAt: string };
  board: Board;
  currency: string | null;
  moneyHidden: boolean;
  row: TeamRow | null;
  month?: string;
  rankOf: number;
  teamTotals: TeamView['totals'];
  days: string[];
  daily: { day: string; net: number | null; kept: number; shipped: number; returned: number; packed: number }[];
  cities: { city: string; orders: number; shipped: number; returned: number; delivered: number; rate: number | null }[];
  reasons: { label: string; n: number }[];
  orders: { orderName: string | null; customer: string | null; city: string | null; net: number | null; status: string; placedAt: string }[];
  activity: { kind: string; orderName: string | null; at: string }[];
  notes: { id: number; body: string; authorId: number; at: string }[];
  achievements: Achievement[];
}

type Range = { from: string; to: string };

export const getTeam = (r: Range, board: Board, signal?: AbortSignal) =>
  apiFetch<TeamView>('/performance/team', { params: { ...r, board }, signal });
export const getMe = (r: Range) => apiFetch<MyView>('/performance/me', { params: r });
export const getTrend = (r: Range, metric: string, board: Board) =>
  apiFetch<TrendView>('/performance/trend', { params: { ...r, metric, board } });
export const getHeatmap = (r: Range) =>
  apiFetch<{ cells: { dow: number; hour: number; medianSec: number | null; n: number }[] }>('/performance/heatmap', { params: r });
export const getFeed = () => apiFetch<FeedItem[]>('/performance/feed');

/** Yesterday's stars (posted by the worker each morning; shown for 2 days). */
export interface Shoutout {
  day: string;
  currency: string | null;
  sales: { userId: number; name: string; orders: number; net: number | null } | null;
  ops: { userId: number; name: string; packed: number } | null;
}
export const getShoutout = () => apiFetch<Shoutout | null>('/performance/shoutout');
export const getCoach = (userId?: number) =>
  apiFetch<CoachView>('/performance/coach', { params: userId ? { userId } : {} });
export const refreshCoach = (userId?: number) =>
  apiFetch<CoachView>('/performance/coach/refresh', { method: 'POST', body: { userId: userId ?? 0 } });
export const getAgentProfile = (id: number, r: Range) =>
  apiFetch<AgentProfile>(`/performance/agent/${id}`, { params: r });
export const addNote = (id: number, body: string) =>
  apiFetch<AgentProfile['notes'][number]>(`/performance/agent/${id}/notes`, { method: 'POST', body: { body } });
export const deleteNote = (noteId: number) =>
  apiFetch<{ ok: true }>(`/performance/notes/${noteId}`, { method: 'DELETE' });

/** "2m 10s" style duration. */
export function fmtDuration(sec: number | null | undefined): string {
  if (sec == null) return '—';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m ${String(sec % 60).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** Full money, the way people read it: "Rs 865,240" (never 865K). */
export function fmtMoney(v: number | null | undefined, currency?: string | null): string {
  if (v == null) return '—';
  return formatMoney(Math.round(v), currency ?? 'PKR');
}

/** Compact money for CHART AXES ONLY: Rs 412K / Rs 1.84M. */
export function fmtMoneyShort(v: number | null | undefined, currency?: string | null): string {
  if (v == null) return '—';
  const sym = currency === 'PKR' || !currency ? 'Rs ' : `${currency} `;
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${sym}${(v / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  if (a >= 10_000) return `${sym}${Math.round(v / 1000)}K`;
  return `${sym}${Math.round(v).toLocaleString()}`;
}

export const pct = (v: number | null | undefined, digits = 0) =>
  v == null ? '—' : `${(v * 100).toFixed(digits)}%`;

export const ROLE_BOARD = (role?: string | null): Board =>
  role === 'fulfillment' || role === 'member' ? 'ops' : 'sales';

/** "2026-11" → "November 2026". */
export function monthLabel(m: string | null | undefined): string {
  if (!m || !/^\d{4}-\d{2}$/.test(m)) return '';
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 15)).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
