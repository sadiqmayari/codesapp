import { apiFetch } from '@/lib/api';

export type CampaignType = 'macro' | 'micro' | 'sale' | 'gift' | 'campaign';
export type LinkKind = 'ad_campaign' | 'content' | 'post' | 'social_post' | 'broadcast' | 'pr';
export interface PlanEvent {
  id: number; brandId: number; type: CampaignType; title: string; from: string; to: string; datesOpen: boolean; quiet: boolean;
  offer: string | null; brief: string | null; uplift: number | null; productKeys: string[];
}
export interface Occasion { key: string; title: string; type: 'islamic' | 'public' | 'sales'; from: string; to: string; moon: boolean; quiet: boolean; hidden: boolean; changed: boolean }
export interface CalendarYear {
  year: number; today: string; brands: Array<{ id: number; name: string }>; canEdit: boolean; events: PlanEvent[]; occasions: Occasion[];
  notes: Array<{ month: string; note: string | null; own: boolean }>;
}
export interface CalendarMonth {
  month: string;
  items: Array<{ kind: 'content' | 'broadcast' | 'social_post'; id: number; day: string; title: string; status: string; brandId: number | null }>;
  daysOff: Array<{ day: string; title: string }>;
}
export interface EventStep { key: 'plan' | 'brief' | 'content' | 'stock' | 'live' | 'result'; state: 'done' | 'warn' | 'todo'; text: string }
export interface EventDetail extends PlanEvent {
  canEdit: boolean;
  currency: string | null;
  products: Array<{ key: string; title: string }>;
  content: { ready: number; total: number } | null;
  stock: Array<{ title: string; ready: number; incoming: number; days: number | null; short: boolean }> | null;
  links: Array<{ id: number; kind: LinkKind; ref: string; name: string; state: string; href: string | null }>;
  result: {
    days: number; over: boolean; prev: { from: string; to: string }; orders: number; ordersWas: number; units: number; unitsWas: number; newCustomers: number; newCustomersWas: number;
    salesChange: number | null; sales: number | null; salesWas: number | null; ads: { spend: number | null; orders: number; sales: number | null } | null;
  } | null;
  steps: EventStep[];
  upliftSeen: number | null;
}
export interface Suggestion { kind: LinkKind; ref: string; name: string; why: string }
export type EventInput = Partial<Omit<PlanEvent, 'id'>>;

const B = '/marketing-plan/calendar';
export const calendarApi = {
  year: (year: number) => apiFetch<CalendarYear>(B, { params: { year } }),
  month: (month: string) => apiFetch<CalendarMonth>(`${B}/month`, { params: { month } }),
  day: (date: string) => apiFetch<{ quiet: string[]; campaigns: Array<{ id: number; title: string }> }>(`${B}/day`, { params: { date } }),
  event: (id: number) => apiFetch<EventDetail>(`${B}/events/${id}`),
  create: (body: EventInput) => apiFetch<PlanEvent>(`${B}/events`, { method: 'POST', body }),
  update: (id: number, body: EventInput) => apiFetch<PlanEvent>(`${B}/events/${id}`, { method: 'PATCH', body }),
  remove: (id: number) => apiFetch<{ ok: true }>(`${B}/events/${id}`, { method: 'DELETE' }),
  suggestions: (id: number) => apiFetch<Suggestion[]>(`${B}/events/${id}/suggestions`),
  link: (id: number, kind: LinkKind, ref: string) => apiFetch<{ ok: true }>(`${B}/events/${id}/links`, { method: 'POST', body: { kind, ref } }),
  unlink: (id: number, linkId: number) => apiFetch<{ ok: true }>(`${B}/events/${id}/links/${linkId}`, { method: 'DELETE' }),
  contentFolder: (id: number) => apiFetch<{ id: number; name: string }>(`${B}/events/${id}/content-folder`, { method: 'POST' }),
  occasion: (key: string, body: { from?: string; to?: string; quiet?: boolean; hidden?: boolean; reset?: boolean }) => apiFetch<{ ok: true }>(`${B}/occasions/${encodeURIComponent(key)}`, { method: 'PUT', body }),
  note: (month: string, note: string | null) => apiFetch<{ ok: true }>(`${B}/notes/${month}`, { method: 'PUT', body: { note } }),
};

export const TYPE_LABEL: Record<CampaignType, string> = { macro: 'Macro launch', micro: 'Micro launch', sale: 'Sale', gift: 'Gift', campaign: 'Campaign' };
/** The sheet's colours, strong enough for both themes. */
export const TYPE_DOT: Record<CampaignType, string> = { macro: 'bg-orange-400', micro: 'bg-emerald-400', sale: 'bg-blue-400', gift: 'bg-violet-400', campaign: 'bg-pink-400' };
export const LINK_LABEL: Record<LinkKind, string> = { ad_campaign: 'Ads', content: 'Content', post: 'Post', social_post: 'Scheduled post', broadcast: 'Broadcast', pr: 'PR' };

const d = (s: string) => new Date(`${s}T00:00:00Z`);
export const dayText = (s: string) => d(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export function rangeText(from: string, to: string): string {
  if (from === to) return dayText(from);
  return from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))} to ${dayText(to)}` : `${dayText(from)} to ${dayText(to)}`;
}
