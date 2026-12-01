import { apiFetch } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { fmtDuration } from '@/lib/performance';

/**
 * Contests + targets v2. Twin of backend PERF_METRICS
 * (modules/performance/performance-math.ts) — keep keys/labels/units in sync.
 */

export type MetricKey =
  | 'net'
  | 'orders'
  | 'delivered'
  | 'delivered_value'
  | 'confirmed'
  | 'carts'
  | 'return_rate'
  | 'first_reply'
  | 'chats'
  | 'points'
  | 'packed'
  | 'booked'
  | 'returns_received'
  | 'pack_accuracy'
  | 'ops_points';
export type MetricUnit = 'count' | 'money' | 'pct' | 'seconds' | 'points';
export type Audience = 'sales' | 'ops' | 'users';
export type TargetPeriod = 'daily' | 'weekly' | 'monthly';

export interface MetricMeta {
  key: MetricKey;
  label: string;
  board: 'sales' | 'ops';
  unit: MetricUnit;
  lowerIsBetter: boolean;
  hint: string;
}

export const METRICS: MetricMeta[] = [
  { key: 'orders', label: 'Orders created', board: 'sales', unit: 'count', lowerIsBetter: false, hint: 'Orders the person created (cancelled + returned removed)' },
  { key: 'confirmed', label: 'Orders confirmed', board: 'sales', unit: 'count', lowerIsBetter: false, hint: 'Orders they confirmed' },
  { key: 'delivered', label: 'Orders delivered', board: 'sales', unit: 'count', lowerIsBetter: false, hint: 'Their orders that reached the customer' },
  { key: 'net', label: 'Net sales', board: 'sales', unit: 'money', lowerIsBetter: false, hint: 'Placed − cancelled − returned' },
  { key: 'delivered_value', label: 'Delivered sales', board: 'sales', unit: 'money', lowerIsBetter: false, hint: 'Money from delivered orders only' },
  { key: 'carts', label: 'Carts recovered', board: 'sales', unit: 'count', lowerIsBetter: false, hint: 'Abandoned carts turned into orders' },
  { key: 'return_rate', label: 'Return rate', board: 'sales', unit: 'pct', lowerIsBetter: true, hint: 'Returned ÷ shipped · lower wins · needs 10 shipped' },
  { key: 'first_reply', label: 'First reply time', board: 'sales', unit: 'seconds', lowerIsBetter: true, hint: 'Typical wait before they reply · lower wins · needs 10 replies' },
  { key: 'chats', label: 'Chats handled', board: 'sales', unit: 'count', lowerIsBetter: false, hint: 'Chats they replied in' },
  { key: 'points', label: 'Points', board: 'sales', unit: 'points', lowerIsBetter: false, hint: 'Leaderboard points' },
  { key: 'packed', label: 'Parcels packed', board: 'ops', unit: 'count', lowerIsBetter: false, hint: 'Parcels packed at the pack station' },
  { key: 'booked', label: 'Parcels booked', board: 'ops', unit: 'count', lowerIsBetter: false, hint: 'Parcels booked with a courier' },
  { key: 'returns_received', label: 'Returns received', board: 'ops', unit: 'count', lowerIsBetter: false, hint: 'Returns scanned back in' },
  { key: 'pack_accuracy', label: 'Pack accuracy', board: 'ops', unit: 'pct', lowerIsBetter: false, hint: 'Packed without a “wrong item” ticket · needs 20 packed' },
  { key: 'ops_points', label: 'Ops points', board: 'ops', unit: 'points', lowerIsBetter: false, hint: 'Warehouse leaderboard points' },
];

export const metricMeta = (k: string): MetricMeta =>
  METRICS.find((m) => m.key === k) ?? METRICS.find((m) => m.key === (k === 'revenue' ? 'net' : 'orders'))!;

export const PERIOD_LABEL: Record<TargetPeriod, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' };
export const AUDIENCE_LABEL: Record<Audience, string> = { sales: 'Sales team', ops: 'Warehouse team', users: 'Picked people' };

/** Show a metric value the way people read it (full money, %, 2m 10s). */
export function fmtMetric(unit: MetricUnit, v: number | null | undefined, currency?: string | null): string {
  if (v == null) return '—';
  if (unit === 'money') return formatMoney(Math.round(v), currency ?? 'PKR');
  if (unit === 'pct') return `${(v * 100).toFixed(1)}%`;
  if (unit === 'seconds') return fmtDuration(Math.round(v));
  return Math.round(v).toLocaleString();
}

/** Entry for a goal input: % metrics are typed as 15 (= 15%), seconds as minutes. */
export function toInput(unit: MetricUnit, v: number | null | undefined): string {
  if (v == null) return '';
  if (unit === 'pct') return String(Math.round(v * 1000) / 10);
  if (unit === 'seconds') return String(Math.round((v / 60) * 10) / 10);
  return String(v);
}
export function fromInput(unit: MetricUnit, s: string): number | null {
  const n = Number(s);
  if (!s.trim() || !Number.isFinite(n) || n < 0) return null;
  if (unit === 'pct') return n / 100;
  if (unit === 'seconds') return Math.round(n * 60);
  return n;
}
export const inputSuffix = (unit: MetricUnit) => (unit === 'pct' ? '%' : unit === 'seconds' ? 'min' : unit === 'money' ? 'Rs' : '');

// ── Contests ───────────────────────────────────────────────────────────────

export interface Standing {
  userId: number;
  name: string;
  value: number | null;
  place: number | null;
}

export interface Contest {
  id: number;
  name: string;
  description: string | null;
  metric: MetricKey;
  metricLabel: string;
  unit: MetricUnit;
  lowerIsBetter: boolean;
  mode: 'ranked' | 'team_goal';
  audience: Audience;
  userIds: number[];
  targetValue: number | null;
  minValue: number | null;
  prizes: { place: number; text: string }[];
  startsAt: string;
  endsAt: string;
  status: 'scheduled' | 'active' | 'ended';
  participants: number;
  leader: Standing | null;
  standings: Standing[];
  myValue: number | null;
  myRank: number | null;
  myProjected: number | null;
  team: { value: number | null; goalMet: boolean; projected: number | null; top: { userId: number; name: string; value: number | null }[] } | null;
}

export interface ContestBody {
  name: string;
  description?: string;
  metric: MetricKey;
  audience: Audience;
  userIds?: number[];
  mode: 'ranked' | 'team_goal';
  targetValue?: number | null;
  minValue?: number | null;
  prizes?: { place: number; text: string }[];
  startsAt: string;
  endsAt: string;
}

export const getContests = () => apiFetch<Contest[]>('/gamification/contests');
export const createContest = (body: ContestBody) => apiFetch<{ ok: boolean }>('/gamification/contests', { method: 'POST', body });
export const updateContest = (id: number, body: Partial<ContestBody>) =>
  apiFetch<{ ok: boolean }>(`/gamification/contests/${id}`, { method: 'PATCH', body });
export const deleteContest = (id: number) => apiFetch<{ ok: boolean }>(`/gamification/contests/${id}`, { method: 'DELETE' });
export const previewContest = (body: { metric: MetricKey; audience: Audience; userIds?: number[]; mode: string; from?: string; to?: string; targetValue?: number | null }) =>
  apiFetch<{ standings: Standing[]; team: Contest['team']; participants: number }>('/gamification/contests/preview', { method: 'POST', body });

// ── Targets ────────────────────────────────────────────────────────────────

export type PaceStatus = 'done' | 'ahead' | 'on_track' | 'behind' | 'no_data';

export interface TargetItem {
  id: number;
  userId: number;
  userName: string;
  role: string | null;
  fromRole: boolean;
  metric: MetricKey;
  metricLabel: string;
  unit: MetricUnit;
  lowerIsBetter: boolean;
  periodType: TargetPeriod;
  periodKey: string;
  targetValue: number;
  current: number | null;
  pct: number;
  status: PaceStatus;
  expected: number | null;
  needPerDay: number | null;
  elapsed: number;
  history: { key: string; hit: boolean | null }[];
  hitStreak: number;
}

export interface RoleTarget {
  id: number;
  role: string;
  metric: MetricKey;
  metricLabel: string;
  unit: MetricUnit;
  lowerIsBetter: boolean;
  periodType: TargetPeriod;
  targetValue: number;
  covers: number;
}

export const getTargets = () => apiFetch<{ items: TargetItem[]; roleTargets: RoleTarget[] }>('/gamification/targets');
export const setTarget = (body: { userId?: number; role?: string; metric: MetricKey; targetValue: number; periodType: TargetPeriod }) =>
  apiFetch<{ ok: boolean }>('/gamification/targets', { method: 'POST', body });
export const deleteTarget = (id: number) => apiFetch<{ ok: boolean }>(`/gamification/targets/${id}`, { method: 'DELETE' });

export const PACE: Record<PaceStatus, { label: string; tone: 'good' | 'bad' | 'warn' | 'flat' | 'violet' }> = {
  done: { label: 'Done', tone: 'good' },
  ahead: { label: 'Ahead', tone: 'good' },
  on_track: { label: 'On track', tone: 'violet' },
  behind: { label: 'Behind', tone: 'bad' },
  no_data: { label: 'Not enough data', tone: 'flat' },
};
