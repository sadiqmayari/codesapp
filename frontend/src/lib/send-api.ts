import { apiFetch } from '@/lib/api';

export interface ApiKeyRow {
  id: number;
  name: string;
  whatsappNumberId: number | null;
  templateIds: number[];
  countries: string[];
  enabled: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface SendApiTemplate {
  id: number;
  name: string;
  language: string;
  isCode: boolean;
  variables: number;
}

export interface SendApiOverview {
  country: string;
  connected: boolean;
  keys: ApiKeyRow[];
  numbers: { id: number; label: string | null; phone: string | null; primary: boolean }[];
  templates: SendApiTemplate[];
  sends: {
    id: number;
    keyId: number;
    phone: string;
    template: string;
    test: boolean;
    status: string;
    error: string | null;
    at: string;
  }[];
}

export interface ApiKeyInput {
  name?: string;
  secret?: string;
  whatsappNumberId?: number | null;
  templateIds?: number[];
  countries?: string[];
  enabled?: boolean;
}

const BASE = '/settings/api-keys';

export const getSendApi = () => apiFetch<SendApiOverview>(BASE);
export const createApiKey = (input: ApiKeyInput) => apiFetch<ApiKeyRow>(BASE, { method: 'POST', body: input });
export const updateApiKey = (id: number, input: ApiKeyInput) => apiFetch<ApiKeyRow>(`${BASE}/${id}`, { method: 'PATCH', body: input });
export const deleteApiKey = (id: number) => apiFetch(`${BASE}/${id}`, { method: 'DELETE' });
export const testApiKey = (id: number, input: { to: string; templateId: number; variables?: string[] }) =>
  apiFetch(`${BASE}/${id}/test`, { method: 'POST', body: input });

/** 48 random characters, made in this browser. */
export function newSecret(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
}
