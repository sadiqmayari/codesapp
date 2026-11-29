import { apiFetch } from '@/lib/api';

/** Super-admin Sales autopilot — typed API. */
export type LeadStage =
  | 'new' | 'enriched' | 'drafted' | 'contacted' | 'replied' | 'demo'
  | 'signed_up' | 'won' | 'lost' | 'unsubscribed' | 'skipped';

export const STAGE_LABEL: Record<LeadStage, string> = {
  new: 'Found',
  enriched: 'Checked',
  drafted: 'Needs your OK',
  contacted: 'Contacted',
  replied: 'Replied',
  demo: 'Demo',
  signed_up: 'Signed up',
  won: 'Live tenant',
  lost: 'Lost',
  unsubscribed: 'Unsubscribed',
  skipped: 'Skipped',
};

export interface SalesLead {
  id: number;
  host: string;
  url: string;
  name: string | null;
  platform: string | null;
  productCount: number | null;
  emails: string[];
  whatsapp: string[];
  instagram: string | null;
  couriers: string[];
  cod: boolean;
  score: number;
  reasons: string[];
  stage: LeadStage;
  error: string | null;
  notes: string | null;
  sourceQuery: string | null;
  firstSentAt: string | null;
  lastSentAt: string | null;
  followupStep: number;
  createdAt: string;
}

export interface SalesMessage {
  id: number;
  channel: 'email' | 'whatsapp';
  step: number;
  to: string;
  subject: string | null;
  body: string;
  status: string;
  sentAt: string | null;
  error: string | null;
  waLink: string | null;
  lead: SalesLead;
}

export interface SalesConfig {
  enabled: boolean;
  queries: string[];
  queriesPerDay: number;
  ccPagesPerDay: number;
  dailyCap: number;
  minScore: number;
  followupDays: number[];
  sendHours: [number, number];
  fromName: string;
  fromEmail: string;
  signature: string;
}

export interface SalesOverview {
  stages: Record<LeadStage, number>;
  queue: number;
  waToSend: number;
  sentToday: number;
  sentWeek: number;
  config: SalesConfig;
  sender: { from: string; replyTo: string; ownMailbox: boolean };
  lastDiscoverDay: string | null;
  crawl: { page: number; pages: number | null; today: number };
  readiness: { search: boolean; brave: boolean; email: boolean; crmWorkspace: number | null; appUrl: boolean };
}

const json = (method: 'POST' | 'PATCH' | 'PUT', body?: unknown) => ({ method, body });

export const getSalesOverview = () => apiFetch<SalesOverview>('/super-admin/sales/overview');
export const getSalesQueue = () => apiFetch<SalesMessage[]>('/super-admin/sales/queue');
export const getSalesWhatsapp = () => apiFetch<SalesMessage[]>('/super-admin/sales/whatsapp');
export const approveSales = (ids: number[]) => apiFetch<{ approved: number }>('/super-admin/sales/messages/approve', json('POST', { ids }));
export const skipSales = (ids: number[]) => apiFetch<{ skipped: number }>('/super-admin/sales/messages/skip', json('POST', { ids }));
export const editSalesMessage = (id: number, body: { subject?: string; body?: string }) =>
  apiFetch<{ ok: boolean }>(`/super-admin/sales/messages/${id}`, json('PATCH', body));
export const markWhatsappSent = (id: number) => apiFetch<{ ok: boolean }>(`/super-admin/sales/messages/${id}/whatsapp-sent`, json('POST'));
export const listSalesLeads = (stage: string, q: string, page: number) =>
  apiFetch<{ items: SalesLead[]; meta: { page: number; limit: number; total: number } }>(
    `/super-admin/sales/leads?${new URLSearchParams({ ...(stage ? { stage } : {}), ...(q ? { q } : {}), page: String(page) })}`,
  );
export const addSalesLeads = (urls: string) => apiFetch<{ added: number }>('/super-admin/sales/leads', json('POST', { urls }));
export const updateSalesLead = (id: number, body: { stage?: LeadStage; notes?: string }) =>
  apiFetch<{ ok: boolean }>(`/super-admin/sales/leads/${id}`, json('PATCH', body));
export const redraftSalesLead = (id: number) => apiFetch<{ ok: boolean }>(`/super-admin/sales/leads/${id}/redraft`, json('POST'));
export const saveSalesConfig = (c: Partial<SalesConfig>) => apiFetch<SalesConfig>('/super-admin/sales/config', json('PUT', c));
export const runSalesNow = () =>
  apiFetch<{ found: number; checked: number; drafted: number; sent: number }>('/super-admin/sales/run', json('POST'));
