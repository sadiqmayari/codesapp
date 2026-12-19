'use client';

import type { Access } from '@/lib/access';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { SESSION_ENDED_EVENT, api, apiFetch, setAccessToken } from '@/lib/api';
import { setActiveTimeZone } from '@/lib/utils';
import { setWorkspaceMotion } from '@/lib/motion';
import { setWorkspaceDesign } from '@/lib/design';

/** Marketing pages where an anonymous visitor shouldn't trigger /auth/refresh. */
const PUBLIC_MARKETING_PATHS = new Set(['/', '/privacy', '/terms', '/data-deletion']);
const SESSION_HINT_KEY = 'ca_has_session';
function hasSessionHint(): boolean {
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return true; // storage blocked → behave as before (try the refresh)
  }
}
function setSessionHint(on: boolean) {
  try {
    if (on) window.localStorage.setItem(SESSION_HINT_KEY, '1');
    else window.localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    /* ignore */
  }
}

interface Company {
  id: number;
  name: string;
  logo_url: string | null;
  activation_status?: string;
  timezone?: string | null;
  /** Motion system: workspace default for animations (null = full). */
  motion_default?: 'full' | 'reduced' | 'off' | null;
  /** App design the super-admin assigned to this workspace (lib/design.ts). */
  design?: 'legacy' | 'new';
  /** Invoice-import feature gate (super-admin controlled). */
  invoiceImportEnabled?: boolean;
  invoiceImportConfigured?: boolean;
  /** Content / PR / Inventory module gates (effective: plan ∧ tenant ∧ override). */
  contentEnabled?: boolean;
  prEnabled?: boolean;
  inventoryEnabled?: boolean;
  /** Every super-admin module grant (growth, attendance, payroll, pack, …). */
  modules?: Record<string, boolean> | null;
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: string;
  company?: Company | null;
  /** Roles & access v2 — effective permissions from /auth/me (lib/access.ts). */
  access?: Access | null;
  /** Agency partners: set when an agency opened this workspace from its portal. */
  agencySession?: { agencyId: number; agencyUserId: number | null; agencyName: string | null } | null;
}

type User = AuthUser;

interface AuthState {
  user: User | null;
  loading: boolean;
}

interface AuthContextValue extends AuthState {
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Patch the in-memory company.logo_url after a branding change (no reload). */
  setCompanyLogo: (logoUrl: string | null) => void;
  /** Patch the in-memory company.timezone + the global date formatter (no reload). */
  setCompanyTimezone: (tz: string | null) => void;
  /** Re-fetch /auth/me company (module grants changed by the super-admin). */
  refreshCompany: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// /auth/me carries the company identity (name + logo_url); the
// login/refresh responses only carry the bare user. Fetch it once after a
// token is set and merge so the navbar/branding have company context.
// Last /auth/me access (read by the callers below right after fetchMe()).
let lastAccess: Access | null = null;
async function fetchMe(): Promise<User['company'] | undefined> {
  try {
    const me = await apiFetch<{ company?: User['company']; access?: Access | null }>('/auth/me');
    lastAccess = me.access ?? null;
    // Drive the global date/time formatter from the company's timezone so
    // every `fmtDate`/`fmtDateTime` call renders in the TENANT'S clock.
    // null/undefined → viewer's browser tz (Intl default).
    setActiveTimeZone(me.company?.timezone ?? null);
    setWorkspaceMotion(me.company?.motion_default ?? null);
    setWorkspaceDesign(me.company?.design ?? null);
    return me.company ?? null;
  } catch {
    return undefined; // older session / transient — leave company unset
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, loading: true });

  // Try to restore session on mount via silent refresh
  useEffect(() => {
    // The super-admin control plane (/super-admin/*) runs its OWN session
    // (sa_refresh_token cookie + the super-admin layout's rehydration gate) and
    // shares the in-memory access token with this provider. If we also fire the
    // TENANT /auth/refresh here, the two race over the single _accessToken
    // (last write wins): a stray tenant refresh_token cookie clobbers the
    // super-admin token (→ super-admin requests 401/403 → bounced to
    // /super-admin/login = "logged out"), and even without one the racing
    // writes + bounce produce the infinite loader. So skip the tenant bootstrap
    // entirely on super-admin routes and let that area manage itself.
    // (Impersonation opens a TENANT route — /dashboard — so it still runs the
    // block below; it is unaffected.)
    if (
      typeof window !== 'undefined' &&
      (window.location.pathname.startsWith('/super-admin') ||
        // Agency partner portal runs its own session (ag_refresh_token).
        window.location.pathname === '/partner' ||
        window.location.pathname.startsWith('/partner/'))
    ) {
      setState({ user: null, loading: false });
      return;
    }

    // Super-admin impersonation: a one-shot token handed off via
    // localStorage (set by /super-admin/clients, opened in a new tab).
    // Consume it BEFORE the normal refresh — a super-admin has no tenant
    // refresh_token cookie, so /auth/refresh would 401 and bounce to
    // /login. Key absent → this block is skipped and the flow below is
    // byte-identical to before (live tenant unaffected).
    if (typeof window !== 'undefined') {
      const imp = window.localStorage.getItem('ca_impersonation_token');
      if (imp) {
        window.localStorage.removeItem('ca_impersonation_token');
        // Clear the middleware marker cookie now that we've consumed the
        // token (it auto-expires in 30s as a fallback). Leaving it set would
        // let a later unauthenticated /dashboard load slip past middleware
        // until expiry (the React gate still catches it, but be tidy).
        document.cookie =
          'ca_impersonation_handoff=; path=/; max-age=0; samesite=lax';
        setAccessToken(imp);
        apiFetch<{
          id: number;
          name: string;
          email: string;
          role: string;
          company?: User['company'];
          access?: Access | null;
          agencySession?: AuthUser['agencySession'];
        }>('/auth/me')
          .then((me) => {
            setState({
              user: {
                id: me.id,
                name: me.name,
                email: me.email,
                role: me.role,
                company: me.company ?? null,
                access: me.access ?? null,
                agencySession: me.agencySession ?? null,
              },
              loading: false,
            });
          })
          .catch(() => {
            setAccessToken(null);
            setState({ user: null, loading: false });
          });
        return;
      }
    }

    // Public marketing pages: a first-time visitor has no session, so don't
    // fire a /auth/refresh that can only 401. The (non-secret) hint is set on
    // every successful sign-in / refresh and cleared on sign-out.
    if (PUBLIC_MARKETING_PATHS.has(window.location.pathname) && !hasSessionHint()) {
      setState({ user: null, loading: false });
      return;
    }

    api
      .post<{ data: { accessToken: string; user: User } }>('/auth/refresh')
      .then(async (res) => {
        setAccessToken(res.data.data.accessToken);
        setSessionHint(true);
        const user = res.data.data.user ?? null;
        const company = user ? await fetchMe() : undefined;
        setState({
          user: user ? { ...user, company: company ?? null, access: lastAccess } : null,
          loading: false,
        });
      })
      .catch(() => {
        setSessionHint(false);
        setState({ user: null, loading: false });
      });
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<{ data: { accessToken: string; user: User } }>(
      '/auth/login',
      { email, password },
    );
    setAccessToken(res.data.data.accessToken);
    setSessionHint(true);
    const company = await fetchMe();
    setState({
      user: { ...res.data.data.user, company: company ?? null, access: lastAccess },
      loading: false,
    });
  }, []);

  const setCompanyLogo = useCallback((logoUrl: string | null) => {
    setState((s) =>
      s.user && s.user.company
        ? {
            ...s,
            user: {
              ...s.user,
              company: { ...s.user.company, logo_url: logoUrl },
            },
          }
        : s,
    );
  }, []);

  const setCompanyTimezone = useCallback((tz: string | null) => {
    // Drive the global date/time formatter immediately so every timestamp in
    // the app re-renders in the new tenant clock without a reload.
    setActiveTimeZone(tz);
    setState((s) =>
      s.user && s.user.company
        ? {
            ...s,
            user: {
              ...s.user,
              company: { ...s.user.company, timezone: tz },
            },
          }
        : s,
    );
  }, []);

  const refreshCompany = useCallback(async () => {
    const company = await fetchMe();
    if (company === undefined) return;
    setState((s) => (s.user ? { ...s, user: { ...s.user, company, access: lastAccess ?? s.user.access } } : s));
  }, []);

  // The server ended this session (e.g. "lock app after shift end"): drop the
  // user so the (app) layout sends them to /login, where the reason is shown.
  useEffect(() => {
    const onEnded = () => {
      setAccessToken(null);
      setState((st) => (st.user ? { user: null, loading: false } : st));
    };
    window.addEventListener(SESSION_ENDED_EVENT, onEnded);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, onEnded);
  }, []);

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    setSessionHint(false);
    // Reset global formatter back to the viewer's browser timezone so the
    // login screen doesn't stay stuck on the previous tenant's clock.
    setActiveTimeZone(null);
    setWorkspaceMotion(null);
    setWorkspaceDesign(null);
    setAccessToken(null);
    setState({ user: null, loading: false });
  }, []);

  return (
    <AuthContext.Provider
      value={{ ...state, login, logout, setCompanyLogo, setCompanyTimezone, refreshCompany }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
