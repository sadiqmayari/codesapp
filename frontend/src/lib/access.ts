/**
 * Roles & access v2 — frontend twin of backend/src/common/auth/access.ts.
 * The server resolves each person's effective access and sends it on
 * /auth/me (`user.access`); the UI only reads it. The catalogue + templates
 * for the Roles editor come from GET /team/access/catalog (not duplicated).
 */
import { apiFetch } from './api';

export type Perm = string;

export interface AccessSettings {
  board: 'sales' | 'ops' | 'none';
  ranked: boolean;
  viewOnly: boolean;
  home: string;
  discountMax: number | null;
  require2fa: boolean;
  tracked: boolean;
  lockAfterShift: boolean;
}

export interface Access {
  templateKey: string;
  templateName: string;
  baseRole: string;
  permissions: Perm[];
  settings: AccessSettings;
  added: Perm[];
  removed: Perm[];
}

/** No access on the session (old /auth/me) = allow; the server still enforces. */
export function can(user: { access?: Access | null } | null | undefined, ...perms: Perm[]): boolean {
  const a = user?.access;
  if (!a) return true;
  return perms.some((p) => a.permissions.includes(p));
}

export function isViewOnly(user: { access?: Access | null } | null | undefined): boolean {
  return !!user?.access?.settings.viewOnly;
}

export interface PermDef { key: Perm; group: string; label: string; hint: string }
export interface RoleTemplate {
  key: string;
  name: string;
  description: string;
  baseRole: string;
  permissions: Perm[];
  settings: AccessSettings;
  custom: boolean;
  people: number;
  id?: number;
  baseTemplate?: string;
}
export interface AccessCatalog { permissions: PermDef[]; templates: RoleTemplate[]; customRoles: RoleTemplate[] }

export interface AccessMember {
  id: number;
  name: string;
  email: string;
  role: string;
  status: string;
  last_seen_at: string | null;
  role_template: string | null;
  custom_role_id: number | null;
  attendance_tracked: boolean | null;
  twoFactor: boolean;
  created_at: string;
  access: Access;
  overrides: { add?: Perm[]; remove?: Perm[]; settings?: Partial<AccessSettings> };
}

export interface AccessSuggestion {
  userId: number;
  name: string;
  from: string;
  to: string;
  template: string | null;
  add: Perm[];
  why: string;
  effect: string;
  risk: 'high' | 'fit' | 'add' | 'workflow';
  stats: { v: string; l: string }[];
}

export interface AccessHistoryRow { id: number; at: string; by: string | null; from?: string; to?: string; added?: Perm[]; removed?: Perm[]; roleChanged?: boolean }

export const getAccessCatalog = () => apiFetch<AccessCatalog>('/team/access/catalog');
export const getAccessMembers = () => apiFetch<AccessMember[]>('/team/access/members');
export const getAccessSuggestions = () => apiFetch<{ days: number; items: AccessSuggestion[] }>('/team/access/suggestions');
export const getAccessHistory = (id: number) => apiFetch<AccessHistoryRow[]>(`/team/${id}/access/history`);
export const setMemberAccess = (
  id: number,
  body: { template?: string; add?: Perm[]; remove?: Perm[]; settings?: Partial<Pick<AccessSettings, 'board' | 'discountMax' | 'tracked' | 'lockAfterShift'>> },
) => apiFetch<{ ok: boolean; access: Access; roleChanged: boolean }>(`/team/${id}/access`, { method: 'PATCH', body });
export const createCustomRole = (body: { name: string; baseTemplate: string; permissions?: Perm[]; settings?: Partial<AccessSettings> }) =>
  apiFetch<{ id: number }>('/team/roles', { method: 'POST', body });
export const updateCustomRole = (id: number, body: { name?: string; permissions?: Perm[]; settings?: Partial<AccessSettings> }) =>
  apiFetch(`/team/roles/${id}`, { method: 'PATCH', body });
export const deleteCustomRole = (id: number) => apiFetch(`/team/roles/${id}`, { method: 'DELETE' });
