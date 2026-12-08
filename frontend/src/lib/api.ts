import axios, { AxiosError, InternalAxiosRequestConfig, isCancel } from 'axios';

// Single origin: the backend is mounted under /api on the SAME host that
// serves this frontend. Resolve at runtime from window.location so the
// committed build is host-agnostic (NEXT_PUBLIC_* is inlined at build time
// and the build is produced off-host — never hardcode localhost into it).
const API_BASE =
  typeof window !== 'undefined'
    ? `${window.location.origin}/api`
    : (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001').replace(
        /\/+$/,
        '',
      ) + '/api';

// Access token stored in memory only — NOT localStorage (XSS-safe)
let _accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  _accessToken = token;
}

export function getAccessToken(): string | null {
  return _accessToken;
}

export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true, // send httpOnly refresh token cookie
});

// Attach access token to every request
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (_accessToken) {
    config.headers.Authorization = `Bearer ${_accessToken}`;
  }
  return config;
});

let isRefreshing = false;
let failQueue: Array<{
  resolve: (value: string) => void;
  reject: (err: unknown) => void;
}> = [];

function processQueue(error: unknown, token: string | null) {
  failQueue.forEach((p) => {
    if (error) p.reject(error);
    else p.resolve(token!);
  });
  failQueue = [];
}

// "Lock app after shift end" (attendance): the server answers 403 with
// code WORK_HOURS_LOCKED. Remember why (the login page shows it) and tell the
// AuthProvider to end the session.
export const WORK_HOURS_LOCKED = 'WORK_HOURS_LOCKED';
export const SESSION_ENDED_EVENT = 'ca:session-ended';
const LOCK_NOTE_KEY = 'ca_work_lock_note';

function noteWorkLock(err: unknown): boolean {
  const data = (err as AxiosError<{ code?: string; message?: string; details?: { opensAtLabel?: string } }>)?.response?.data;
  if (data?.code !== WORK_HOURS_LOCKED) return false;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem(LOCK_NOTE_KEY, data.message || 'Outside your working hours.');
    } catch {
      /* private mode */
    }
    window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: { reason: 'work_hours', message: data.message } }));
  }
  return true;
}

/** Store a work-hours message for the login page (e.g. a member who logs out
 *  themselves from the lock countdown). */
export function setWorkLockNote(message: string): void {
  try {
    sessionStorage.setItem(LOCK_NOTE_KEY, message);
  } catch {
    /* private mode */
  }
}

/** The last work-hours lock message (login page), cleared once read. */
export function takeWorkLockNote(): string | null {
  try {
    const v = sessionStorage.getItem(LOCK_NOTE_KEY);
    if (v) sessionStorage.removeItem(LOCK_NOTE_KEY);
    return v;
  } catch {
    return null;
  }
}

// 401 → refresh → retry
api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    if (error.response?.status === 403 && noteWorkLock(error)) {
      setAccessToken(null);
      return Promise.reject(error);
    }
    const original = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    // Never run refresh/redirect for the auth endpoints themselves —
    // otherwise the AuthProvider bootstrap refresh (which 401s for an
    // unauthenticated visitor) recurses and hard-redirects, creating an
    // infinite reload loop on /login and /super-admin/login.
    const reqUrl = (original?.url ?? '').toString();
    const isAuthEndpoint =
      reqUrl.includes('/auth/refresh') ||
      reqUrl.includes('/auth/login');

    if (
      error.response?.status === 401 &&
      !original._retry &&
      !isAuthEndpoint
    ) {
      // No token in memory → layout-level rehydration (super-admin layout or
      // AuthProvider) handles recovery. Attempting refresh here would race
      // with that flow and could clear a token the layout just set.
      const currentToken = getAccessToken();
      if (!currentToken) {
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failQueue.push({ resolve, reject });
        })
          .then((token) => {
            original.headers.Authorization = `Bearer ${token}`;
            return api(original);
          })
          .catch(Promise.reject.bind(Promise));
      }

      original._retry = true;
      isRefreshing = true;

      // Decode the current token's role to pick the correct refresh endpoint.
      // Super-admins use sa_refresh_token cookie + /super-admin/auth/refresh.
      // Calling the tenant /auth/refresh for a super-admin always 401s.
      let isSuperAdmin = false;
      let isAgencyPortal = false;
      let isAgencySession = false;
      try {
        const payload = JSON.parse(atob(currentToken.split('.')[1]));
        isSuperAdmin = payload?.role === 'super_admin';
        // Agency partners: the portal has its own refresh cookie; an agency
        // "Open workspace" token (agencyId) can't be refreshed — it must never
        // fall through to a tenant refresh cookie that may sit in this browser.
        isAgencyPortal = payload?.kind === 'agency';
        isAgencySession = !!payload?.agencyId && !isAgencyPortal;
      } catch { /* treat as tenant on decode error */ }

      if (isAgencySession) {
        isRefreshing = false;
        processQueue(error, null);
        setAccessToken(null);
        return Promise.reject(error);
      }

      const refreshUrl = isSuperAdmin
        ? `${API_BASE}/super-admin/auth/refresh`
        : isAgencyPortal
          ? `${API_BASE}/partner/auth/refresh`
          : `${API_BASE}/auth/refresh`;

      try {
        const res = await axios.post<{ data: { accessToken: string } }>(
          refreshUrl,
          {},
          { withCredentials: true },
        );
        const newToken = res.data.data.accessToken;
        setAccessToken(newToken);
        processQueue(null, newToken);
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      } catch (refreshError) {
        // Clear the token and let the app's React-level gates handle
        // navigation. The (app) layout already does a client-side
        // router.replace('/login') when there is no user; a hard
        // window.location redirect here caused reload loops on public
        // pages (which also mount AuthProvider).
        noteWorkLock(refreshError);
        processQueue(refreshError, null);
        setAccessToken(null);
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  },
);

// ---------------------------------------------------------------------------
// apiFetch — the single typed helper. Unwraps the { success, data, message }
// envelope, throws ApiError on success === false / HTTP error, and maps
// status codes to UX behaviour (412 → onboarding redirect).
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  status: number;
  userMessage: string;
  /** True when the request was cancelled via `signal` (not a real failure). */
  aborted = false;
  constructor(status: number, message: string, userMessage: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.userMessage = userMessage;
  }
}

interface Envelope<T> {
  success: boolean;
  data: T;
  message: string;
  meta?: Record<string, unknown>;
}

export interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT';
  body?: unknown;
  params?: Record<string, string | number | undefined>;
  /** Suppress the automatic 412 → /onboarding redirect (used by the wizard itself). */
  noOnboardingRedirect?: boolean;
  /**
   * Per-request timeout (ms). Default = no timeout. Set on read-only dashboard
   * fetches so a slow/hung backend query surfaces as an error+retry instead of
   * an infinite spinner. Do NOT set on uploads/imports (they can run long).
   */
  timeout?: number;
  /**
   * Abort a superseded request (search-as-you-type, fast tab switches). An
   * aborted call rejects with an ApiError whose `aborted` is true; callers
   * should ignore it (see `isAbortError`). Used by `useListQuery`.
   */
  signal?: AbortSignal;
}

/** Returns the full envelope so callers can read `meta` (pagination). */
export async function apiFetchEnvelope<T>(
  url: string,
  opts: ApiFetchOptions = {},
): Promise<Envelope<T>> {
  try {
    const res = await api.request<Envelope<T>>({
      url,
      method: opts.method ?? 'GET',
      data: opts.body,
      params: opts.params,
      timeout: opts.timeout,
      signal: opts.signal,
    });
    const env = res.data;
    if (env && typeof env === 'object' && 'success' in env && !env.success) {
      throw new ApiError(200, env.message || 'Request failed', env.message || 'Request failed');
    }
    return env;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (isCancel(err)) {
      const e = new ApiError(0, 'aborted', '');
      e.aborted = true;
      throw e;
    }
    const ax = err as { response?: { status?: number; data?: { message?: string } } };
    const status = ax.response?.status ?? 0;
    const backendMsg = ax.response?.data?.message ?? 'Request failed';

    if (status === 412 && !opts.noOnboardingRedirect && typeof window !== 'undefined') {
      if (window.location.pathname !== '/onboarding') {
        window.location.assign('/onboarding');
      }
    }

    let userMessage: string;
    if (status === 403) userMessage = backendMsg;
    else if (status === 412) userMessage = 'Finish WhatsApp onboarding first.';
    else if (status >= 500) userMessage = 'Something went wrong. Please try again.';
    else userMessage = backendMsg;

    if (status >= 500) {
      // eslint-disable-next-line no-console
      console.error('[apiFetch] server error', status, backendMsg, url);
    }
    throw new ApiError(status, backendMsg, userMessage);
  }
}

export async function apiFetch<T>(
  url: string,
  opts: ApiFetchOptions = {},
): Promise<T> {
  const env = await apiFetchEnvelope<T>(url, opts);
  return env.data;
}

/**
 * Multipart POST (file uploads). Do NOT set Content-Type — the browser sets
 * the multipart boundary. Reuses the in-memory Bearer token, the envelope
 * unwrap, and ApiError mapping (same as apiFetch).
 */
export async function postMultipart<T>(
  url: string,
  formData: FormData,
  opts?: { onProgress?: (pct: number) => void },
): Promise<T> {
  try {
    const res = await api.request<Envelope<T>>({
      url,
      method: 'POST',
      data: formData,
      onUploadProgress: opts?.onProgress
        ? (e) => {
            if (e.total) opts.onProgress!(Math.min(100, Math.round((e.loaded / e.total) * 100)));
          }
        : undefined,
    });
    const env = res.data;
    if (env && typeof env === 'object' && 'success' in env && !env.success) {
      throw new ApiError(
        200,
        env.message || 'Request failed',
        env.message || 'Request failed',
      );
    }
    return env.data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const ax = err as {
      response?: { status?: number; data?: { message?: string } };
    };
    const status = ax.response?.status ?? 0;
    const backendMsg = ax.response?.data?.message ?? 'Upload failed';

    if (status === 412 && typeof window !== 'undefined') {
      if (window.location.pathname !== '/onboarding') {
        window.location.assign('/onboarding');
      }
    }

    let userMessage: string;
    if (status === 403) userMessage = backendMsg;
    else if (status === 412) userMessage = 'Finish WhatsApp onboarding first.';
    else if (status >= 500) userMessage = 'Something went wrong. Please try again.';
    else userMessage = backendMsg;

    if (status >= 500) {
      // eslint-disable-next-line no-console
      console.error('[postMultipart] server error', status, backendMsg, url);
    }
    throw new ApiError(status, backendMsg, userMessage);
  }
}

/** True for a request cancelled via `ApiFetchOptions.signal` — never toast it. */
export function isAbortError(e: unknown): boolean {
  return e instanceof ApiError && e.aborted;
}
