/**
 * Agency partners — typed API for the partner portal (/partner), the
 * super-admin Agencies pages and the client's "Managed by" setting.
 */
import { api, apiFetch, getAccessToken, setAccessToken } from './api';

export interface CurrencyTotals {
  earned: number;
  paid: number;
  total: number;
}

export interface PartnerMe {
  user: { id: number; name: string; email: string; role: 'agency_owner' | 'agency_member' };
  agency: { id: number; name: string; slug: string; refCode: string; commissionPct: number };
}

export interface PartnerClientRow {
  id: number;
  name: string;
  status: 'pending' | 'active' | 'suspended';
  activatedAt: string | null;
  createdAt: string;
  owner: { name: string; email: string } | null;
  plan: { name: string; price: number; currency: string } | null;
  contacts: number;
  contactLimit: number;
  messagesThisMonth: number;
  unpaid: { count: number; amount: number };
  canOpen: boolean;
  accessEnabled: boolean;
}

export interface PartnerClients {
  rows: PartnerClientRow[];
  total: number;
  page: number;
  limit: number;
  statusCounts: Record<string, number>;
}

export interface UsageBar {
  used: number;
  limit: number;
}

export interface PartnerClientDetail {
  id: number;
  name: string;
  status: string;
  activatedAt: string | null;
  createdAt: string;
  linkedAt: string | null;
  accessEnabled: boolean;
  canOpen: boolean;
  owner: { name: string; email: string } | null;
  plan: { name: string; price: number; currency: string; period: string } | null;
  usage: { contacts: UsageBar; templates: UsageBar; users: UsageBar; messagesThisMonth: number; aiRequestsThisMonth: number };
  activity: { messages30d: number; lastSeenAt: string | null };
  invoices: {
    id: number;
    number: string | null;
    amount: number;
    currency: string;
    status: string;
    dueDate: string;
    paidAt: string | null;
    createdAt: string;
    commission: { amount: number; status: string } | null;
  }[];
}

export interface CommissionRow {
  id: number;
  clientId: number;
  clientName: string;
  invoiceNumber: string | null;
  invoiceAmount: number;
  currency: string;
  pct: number;
  amount: number;
  status: 'earned' | 'paid' | 'void';
  paidAt: string | null;
  payoutRef: string | null;
  createdAt: string;
}

export interface CommissionList {
  rows: CommissionRow[];
  total: number;
  page: number;
  limit: number;
  totals: Record<string, CurrencyTotals>;
}

export interface AgencyLogin {
  id: number;
  name: string;
  email: string;
  role: 'agency_owner' | 'agency_member';
  status: string;
  last_login_at: string | null;
  created_at: string;
}

// ── Public: become a partner ──
export interface PartnerApplicationInput {
  agencyName: string;
  name: string;
  email: string;
  phone: string;
  password: string;
  website?: string;
  city?: string;
  expectedClients?: string;
  message?: string;
}
export const partnerApply = (body: PartnerApplicationInput) =>
  apiFetch<{ message: string }>('/partner/apply', { method: 'POST', body, noOnboardingRedirect: true });

// ── Partner portal session ──

export async function partnerLogin(email: string, password: string): Promise<void> {
  const res = await api.post<{ data: { accessToken: string } }>('/partner/auth/login', { email, password });
  setAccessToken(res.data.data.accessToken);
}

/** Restore the portal session from the httpOnly cookie. true = signed in. */
export async function partnerRestore(): Promise<boolean> {
  if (getAccessToken()) return true;
  try {
    const res = await api.post<{ data: { accessToken: string } }>('/partner/auth/refresh');
    setAccessToken(res.data.data.accessToken);
    return true;
  } catch {
    return false;
  }
}

export async function partnerLogout(): Promise<void> {
  try {
    await api.post('/partner/auth/logout');
  } finally {
    setAccessToken(null);
  }
}

export const partnerMe = () => apiFetch<PartnerMe>('/partner/me', { noOnboardingRedirect: true });
export const partnerClients = (params: { search?: string; status?: string; page?: number }) =>
  apiFetch<PartnerClients>('/partner/clients', { params, noOnboardingRedirect: true });
export const partnerClient = (id: number) => apiFetch<PartnerClientDetail>(`/partner/clients/${id}`, { noOnboardingRedirect: true });
export const partnerCommissions = (params: { status?: string; page?: number }) =>
  apiFetch<CommissionList>('/partner/commissions', { params, noOnboardingRedirect: true });
export const partnerTeam = () => apiFetch<AgencyLogin[]>('/partner/team', { noOnboardingRedirect: true });
export const partnerAddMember = (body: { name: string; email: string }) =>
  apiFetch<AgencyLogin & { tempPassword: string }>('/partner/team', { method: 'POST', body, noOnboardingRedirect: true });
export const partnerRemoveMember = (id: number) =>
  apiFetch<{ ok: true }>(`/partner/team/${id}`, { method: 'DELETE', noOnboardingRedirect: true });
export const partnerChangePassword = (current: string, next: string) =>
  apiFetch<{ ok: true }>('/partner/auth/change-password', { method: 'POST', body: { current, next }, noOnboardingRedirect: true });

/**
 * "Open workspace": hand the one-hour token to a new tab through the same
 * localStorage handoff the super-admin impersonation uses (AuthProvider
 * consumes it on /dashboard).
 */
export async function openClientWorkspace(id: number): Promise<void> {
  const tab = window.open('about:blank', '_blank');
  try {
    const res = await apiFetch<{ impersonationToken: string }>(`/partner/clients/${id}/open`, { method: 'POST', noOnboardingRedirect: true });
    window.localStorage.setItem('ca_impersonation_token', res.impersonationToken);
    document.cookie = 'ca_impersonation_handoff=1; path=/; max-age=30; samesite=lax';
    if (tab) tab.location.href = '/dashboard';
    else window.open('/dashboard', '_blank');
  } catch (e) {
    tab?.close();
    throw e;
  }
}

export async function downloadCommissionsCsv(): Promise<void> {
  const res = await api.get('/partner/commissions/export', { responseType: 'blob' });
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'commissions.csv';
  a.click();
  URL.revokeObjectURL(url);
}

/** Referral signup link for an agency code. */
export function referralLink(refCode: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/register?agency=${encodeURIComponent(refCode)}`;
}

// ── Super-admin ──

export interface AdminAgencyRow {
  id: number;
  name: string;
  slug: string;
  refCode: string;
  commissionPct: number;
  status: 'pending' | 'active' | 'suspended' | 'rejected';
  contactEmail: string | null;
  contactPhone: string | null;
  notes: string | null;
  createdAt: string;
  logins: number;
  clients: { total: number; active: number; pending: number; suspended: number };
  mrrByCurrency: Record<string, number>;
  commission: Record<string, CurrencyTotals>;
}

export interface AdminAgencyDetail {
  id: number;
  name: string;
  slug: string;
  ref_code: string;
  commission_pct: number;
  status: 'pending' | 'active' | 'suspended' | 'rejected';
  contact_email: string | null;
  contact_phone: string | null;
  notes: string | null;
  users: AgencyLogin[];
  clients: { id: number; name: string; status: string; linkedAt: string | null; plan: string | null }[];
}

const sa = { noOnboardingRedirect: true } as const;
export const adminAgencies = () => apiFetch<AdminAgencyRow[]>('/super-admin/agencies', sa);
export const adminAgencyOptions = () => apiFetch<{ id: number; name: string; status: string }[]>('/super-admin/agencies/options', sa);
export const adminAgency = (id: number) => apiFetch<AdminAgencyDetail>(`/super-admin/agencies/${id}`, sa);
export const adminCreateAgency = (body: {
  name: string; commissionPct: number; ownerName: string; ownerEmail: string; contactPhone?: string; refCode?: string; notes?: string;
}) => apiFetch<{ id: number; refCode: string; owner: { email: string; tempPassword: string } }>('/super-admin/agencies', { method: 'POST', body, ...sa });
export const adminUpdateAgency = (id: number, body: Partial<{
  name: string; commissionPct: number; status: 'active' | 'suspended'; contactEmail: string | null; contactPhone: string | null; notes: string | null; refCode: string;
}>) => apiFetch<AdminAgencyDetail>(`/super-admin/agencies/${id}`, { method: 'PATCH', body, ...sa });
export const adminApproveAgency = (id: number, commissionPct: number) =>
  apiFetch<AdminAgencyDetail>(`/super-admin/agencies/${id}/approve`, { method: 'POST', body: { commissionPct }, ...sa });
export const adminRejectAgency = (id: number, reason: string) =>
  apiFetch<AdminAgencyDetail>(`/super-admin/agencies/${id}/reject`, { method: 'POST', body: { reason }, ...sa });
export const adminAddAgencyUser = (id: number, body: { name: string; email: string; role: 'agency_owner' | 'agency_member' }) =>
  apiFetch<AgencyLogin & { tempPassword: string }>(`/super-admin/agencies/${id}/users`, { method: 'POST', body, ...sa });
export const adminAgencyUserAction = (id: number, userId: number, action: 'reset_password' | 'suspend' | 'activate' | 'delete') =>
  apiFetch<{ ok: true; tempPassword?: string }>(`/super-admin/agencies/${id}/users/${userId}/${action}`, { method: 'POST', ...sa });
export const adminAgencyCommissions = (id: number, params: { status?: string; page?: number }) =>
  apiFetch<CommissionList>(`/super-admin/agencies/${id}/commissions`, { params, ...sa });
export const adminAgencyPayout = (id: number, commissionIds: number[], ref: string) =>
  apiFetch<{ paid: number }>(`/super-admin/agencies/${id}/payouts`, { method: 'POST', body: { commissionIds, ref }, ...sa });
export const adminLinkClientAgency = (companyId: number, agencyId: number | null) =>
  apiFetch<{ ok: true; agencyId: number | null }>(`/super-admin/clients/${companyId}/agency`, { method: 'PATCH', body: { agencyId }, ...sa });

// ── Client side ──
export interface TenantAgencyInfo {
  agency: { name: string; email: string | null; phone: string | null } | null;
  accessEnabled: boolean;
}
export const getTenantAgency = () => apiFetch<TenantAgencyInfo>('/settings/agency');
export const setTenantAgencyAccess = (accessEnabled: boolean) =>
  apiFetch<TenantAgencyInfo>('/settings/agency', { method: 'PATCH', body: { accessEnabled } });

/** Money per currency → "Rs 1,500 · $20". */
export function moneyList(byCur: Record<string, number>, fmt: (n: number, c: string) => string): string {
  const parts = Object.entries(byCur).filter(([, v]) => v > 0).map(([c, v]) => fmt(v, c));
  return parts.length ? parts.join(' · ') : '—';
}
