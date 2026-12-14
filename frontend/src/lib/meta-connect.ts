/**
 * Connect with Facebook — CodesApp's own Meta app (Tech Provider).
 *
 * The browser runs Facebook Login with a configuration id; Facebook returns a
 * short code (5 minutes, single use) that our server swaps for a token. The
 * app secret never reaches the browser. WhatsApp uses Embedded Signup (the
 * popup also reports which account + number were picked, through a
 * `message` event from facebook.com).
 */
import { apiFetch } from './api';

export interface MetaConnectConfig {
  appId: string | null;
  sdkVersion: string;
  esVersion: string;
  whatsapp: { available: boolean; configId: string | null };
  social: { available: boolean; configId: string | null };
  connected: {
    whatsapp: {
      at: string | null;
      displayPhoneNumber: string | null;
      verifiedName: string | null;
      coexistence: boolean;
      historyProgress: number | null;
      historyDeclined: boolean;
      registerError: string | null;
    } | null;
    social: { at: string | null; account: string | null } | null;
  };
}

export interface WhatsappConnectResult {
  ok: boolean;
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  coexistence: boolean;
  registerError: string | null;
  historyRequested: boolean;
}

export function getMetaConnectConfig() {
  return apiFetch<MetaConnectConfig>('/meta-connect/config', { noOnboardingRedirect: true });
}

// ------------------------------------------------------------- Facebook SDK

interface FbAuthResponse {
  authResponse?: { code?: string } | null;
  status?: string;
}
interface FbSdk {
  init(o: { appId: string; autoLogAppEvents?: boolean; xfbml?: boolean; version: string }): void;
  login(cb: (r: FbAuthResponse) => void, o: Record<string, unknown>): void;
}
declare global {
  interface Window {
    FB?: FbSdk;
    fbAsyncInit?: () => void;
  }
}

let sdkPromise: Promise<FbSdk> | null = null;
let sdkAppId: string | null = null;

/** Load + init the Facebook JS SDK once per page. */
export function loadFacebookSdk(appId: string, version: string): Promise<FbSdk> {
  if (sdkPromise && sdkAppId === appId) return sdkPromise;
  sdkAppId = appId;
  sdkPromise = new Promise<FbSdk>((resolve, reject) => {
    const init = () => {
      if (!window.FB) return reject(new Error('Facebook did not load'));
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      resolve(window.FB);
    };
    if (window.FB) return init();
    window.fbAsyncInit = init;
    const s = document.createElement('script');
    s.src = 'https://connect.facebook.net/en_US/sdk.js';
    s.async = true;
    s.defer = true;
    s.crossOrigin = 'anonymous';
    s.onerror = () => {
      sdkPromise = null;
      reject(new Error('Could not load Facebook. Check that an ad blocker is not blocking connect.facebook.net.'));
    };
    document.body.appendChild(s);
    setTimeout(() => {
      if (!window.FB) {
        sdkPromise = null;
        reject(new Error('Facebook took too long to load — try again'));
      }
    }, 20_000);
  });
  return sdkPromise;
}

/** Run FB.login and resolve the code (null when the person closed it). */
function fbLogin(fb: FbSdk, opts: Record<string, unknown>): Promise<string | null> {
  return new Promise((resolve) => {
    fb.login((r) => resolve(r?.authResponse?.code ?? null), {
      response_type: 'code',
      override_default_response_type: true,
      ...opts,
    });
  });
}

export interface SignupSession {
  wabaId: string | null;
  phoneNumberId: string | null;
  businessId: string | null;
  coexistence: boolean;
  cancelledAt: string | null;
  error: string | null;
}

/**
 * WhatsApp Embedded Signup. Resolves with the code + what the person picked.
 * Throws with a readable message on cancel / error.
 */
export async function runWhatsappSignup(
  cfg: MetaConnectConfig,
  opts: { appNumber?: boolean } = {},
): Promise<{ code: string; session: SignupSession }> {
  if (!cfg.appId || !cfg.whatsapp.configId) throw new Error('Connect with Facebook is not switched on yet');
  const fb = await loadFacebookSdk(cfg.appId, cfg.sdkVersion);
  const session: SignupSession = {
    wabaId: null,
    phoneNumberId: null,
    businessId: null,
    coexistence: !!opts.appNumber,
    cancelledAt: null,
    error: null,
  };
  const onMessage = (event: MessageEvent) => {
    let host = '';
    try {
      host = new URL(event.origin).hostname;
    } catch {
      return;
    }
    if (host !== 'facebook.com' && !host.endsWith('.facebook.com')) return;
    let data: {
      type?: string;
      event?: string;
      data?: Record<string, unknown>;
    };
    try {
      data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
    } catch {
      return;
    }
    if (data?.type !== 'WA_EMBEDDED_SIGNUP') return;
    const d = data.data ?? {};
    const first = (v: unknown) => (Array.isArray(v) ? (v[0] as string | undefined) ?? null : null);
    if (data.event === 'CANCEL') {
      session.cancelledAt = (d.current_step as string) ?? 'unknown';
      return;
    }
    if (data.event === 'ERROR') {
      session.error = (d.error_message as string) ?? 'Facebook reported an error';
      return;
    }
    // FINISH / FINISH_ONLY_WABA / FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING
    session.phoneNumberId = (d.phone_number_id as string) ?? session.phoneNumberId;
    session.wabaId =
      (d.waba_id as string) ?? first(d.messaging_account_ids) ?? first(d.waba_ids) ?? session.wabaId;
    session.businessId = (d.business_id as string) ?? session.businessId;
    if (data.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' || d.is_on_biz_app === true) {
      session.coexistence = true;
    }
  };
  window.addEventListener('message', onMessage);
  try {
    const code = await fbLogin(fb, {
      config_id: cfg.whatsapp.configId,
      // featureType switches Embedded Signup to the "WhatsApp Business app number"
      // (coexistence) flow — the standard flow never offers an existing app number.
      extras: opts.appNumber
        ? { version: cfg.esVersion, setup: {}, featureType: 'whatsapp_business_app_onboarding' }
        : { version: cfg.esVersion, setup: {} },
    });
    // The session message can land a moment after the login callback.
    await new Promise((r) => setTimeout(r, 600));
    if (!code) {
      if (session.error) throw new Error(session.error);
      throw new Error(
        session.cancelledAt ? 'Setup was closed before it finished — nothing was changed' : 'Facebook login was cancelled',
      );
    }
    return { code, session };
  } finally {
    window.removeEventListener('message', onMessage);
  }
}

export async function connectWhatsapp(
  cfg: MetaConnectConfig,
  opts: { appNumber?: boolean } = {},
): Promise<WhatsappConnectResult> {
  const { code, session } = await runWhatsappSignup(cfg, opts);
  return apiFetch<WhatsappConnectResult>('/meta-connect/whatsapp', {
    method: 'POST',
    noOnboardingRedirect: true,
    body: {
      code,
      wabaId: session.wabaId ?? undefined,
      phoneNumberId: session.phoneNumberId ?? undefined,
      businessId: session.businessId ?? undefined,
      coexistence: session.coexistence,
    },
  });
}

/** Facebook Pages + Instagram (Messenger, IG DMs, comments, posts). */
export async function connectSocial(cfg: MetaConnectConfig) {
  if (!cfg.appId || !cfg.social.configId) throw new Error('Connect with Facebook is not switched on yet');
  const fb = await loadFacebookSdk(cfg.appId, cfg.sdkVersion);
  const code = await fbLogin(fb, { config_id: cfg.social.configId });
  if (!code) throw new Error('Facebook login was cancelled');
  return apiFetch<{ account: string | null; missingScopes: string[]; available: unknown[] }>(
    '/meta-connect/social',
    { method: 'POST', noOnboardingRedirect: true, body: { code } },
  );
}

/** Facebook Login for Business with the ADS configuration → the login code (Growth → Connections). */
export async function facebookAdsLogin(cfg: { appId: string | null; configId: string | null; sdkVersion: string }): Promise<string> {
  if (!cfg.appId || !cfg.configId) throw new Error('Connect with Facebook is not switched on yet');
  const fb = await loadFacebookSdk(cfg.appId, cfg.sdkVersion);
  const code = await fbLogin(fb, { config_id: cfg.configId });
  if (!code) throw new Error('Facebook login was cancelled');
  return code;
}
