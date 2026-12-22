'use client';

/**
 * Settings home (new design): the current state of each section in one line,
 * so most questions need no tap. Every line comes from an endpoint the section
 * itself already uses; each call is best-effort (a failure or a missing right
 * just leaves the line empty). Only flags and counts are read, never secrets.
 */
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import type { AuthUser } from '@/context/auth-context';
import { canAccess, canManageSettings, findSection } from '@/components/settings/nav';

export type StateTone = 'ok' | 'wait' | 'stop' | 'off';

export interface SectionState {
  /** Short current value shown on the row. */
  text: string;
  tone?: StateTone;
  /** Set when this section needs the person: shown in "Needs you". */
  fix?: { title: string; sub: string; cta: string };
}

export type SettingsStates = Record<string, SectionState>;

const quiet = { noOnboardingRedirect: true } as const;
const get = <T,>(url: string): Promise<T | null> => apiFetch<T>(url, quiet).catch(() => null);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

interface NumberLite { status?: string }
interface StoreLite { status?: string; tokenInvalid?: boolean }
interface CourierLite { configured?: boolean; bookingEnabled?: boolean; needsReconnect?: boolean }
interface MetaLite { tokenSet?: boolean; pages?: unknown[] }
interface AiLite { aiEnabled?: boolean; autoReplyEnabled?: boolean; planAiEnabled?: boolean; adminDisabled?: boolean }
interface OrderCfgLite {
  proactivePlan?: boolean;
  proactiveEnabled?: boolean;
  deliveryEvents?: { key: string }[];
  config?: {
    enabled?: boolean;
    templateId?: number | null;
    deliveryNotifications?: Record<string, { enabled?: boolean; templateId?: number | null }>;
    abandonedCartSteps?: unknown[];
  };
}
interface OnboardingLite { completed?: boolean; currentStep?: number }

async function load(user: AuthUser): Promise<SettingsStates> {
  const out: SettingsStates = {};
  const may = (id: string) => {
    const item = findSection(id);
    return !!item && canAccess(item, user);
  };
  const manage = canManageSettings(user.role);
  const mods = user.company?.modules ?? {};
  const jobs: Promise<void>[] = [];

  out.profile = { text: user.name };
  if (manage && user.company?.name) out.general = { text: user.company.name };
  if (typeof window !== 'undefined' && 'Notification' in window) {
    const p = window.Notification.permission;
    out.notifications = { text: p === 'granted' ? 'Alerts allowed' : p === 'denied' ? 'Alerts blocked' : 'Alerts not allowed yet', tone: p === 'granted' ? 'ok' : 'off' };
  }

  if (manage) {
    jobs.push(
      (async () => {
        const [nums, ob] = await Promise.all([
          get<NumberLite[]>('/settings/whatsapp/numbers'),
          get<OnboardingLite>('/onboarding/status'),
        ]);
        const count = Array.isArray(nums) ? nums.length : 0;
        const bad = Array.isArray(nums) ? nums.filter((n) => n.status && n.status !== 'active').length : 0;
        if (ob && !ob.completed && count === 0) {
          out.whatsapp = {
            text: 'Not set up',
            tone: 'stop',
            fix: { title: 'WhatsApp is not connected', sub: 'No message comes in or goes out until it is.', cta: 'Connect WhatsApp' },
          };
        } else if (bad > 0) {
          out.whatsapp = {
            text: plural(bad, 'number needs you', 'numbers need you'),
            tone: 'stop',
            fix: { title: plural(bad, 'WhatsApp number needs a look', 'WhatsApp numbers need a look'), sub: 'Messages on it may not arrive.', cta: 'Open WhatsApp' },
          };
        } else if (count > 0) out.whatsapp = { text: plural(count, 'number', 'numbers'), tone: 'ok' };
        else if (ob?.completed) out.whatsapp = { text: 'Connected', tone: 'ok' };
      })(),
      (async () => {
        const rows = await get<StoreLite[]>('/settings/shopify/stores');
        if (!Array.isArray(rows)) return;
        const bad = rows.filter((s) => s.tokenInvalid).length;
        if (bad > 0) {
          out.stores = {
            text: plural(bad, 'shop needs you', 'shops need you'),
            tone: 'stop',
            fix: { title: plural(bad, 'shop does not let us in', 'shops do not let us in'), sub: 'New orders from it do not arrive until the key is renewed.', cta: 'Fix the shop' },
          };
        } else out.stores = rows.length ? { text: plural(rows.length, 'shop', 'shops'), tone: 'ok' } : { text: 'Not set up', tone: 'off' };
      })(),
      (async () => {
        const cfg = await get<OrderCfgLite>('/settings/shopify/order-config');
        if (!cfg?.config) return;
        const c = cfg.config;
        out.confirmation = c.enabled && c.templateId ? { text: 'On', tone: 'ok' } : c.enabled ? { text: 'Pick a message', tone: 'wait' } : { text: 'Off', tone: 'off' };
        if (cfg.proactivePlan === false) {
          out.delivery = { text: 'Not in your plan', tone: 'off' };
          out.abandoned = { text: 'Not in your plan', tone: 'off' };
          return;
        }
        if (!cfg.proactiveEnabled) {
          out.delivery = { text: 'Off', tone: 'off' };
          out.abandoned = { text: 'Off', tone: 'off' };
          return;
        }
        const map = c.deliveryNotifications ?? {};
        const keys = (cfg.deliveryEvents ?? []).map((e) => e.key).filter((k) => k !== 'abandoned_cart');
        const on = keys.filter((k) => map[k]?.enabled && map[k]?.templateId).length;
        if (keys.length) out.delivery = { text: `${on} of ${keys.length} on`, tone: on ? 'ok' : 'off' };
        const cart = map.abandoned_cart;
        const steps = Array.isArray(c.abandonedCartSteps) ? c.abandonedCartSteps.length : 0;
        out.abandoned = cart?.enabled ? { text: steps > 1 ? `${steps} messages` : 'On', tone: 'ok' } : { text: 'Off', tone: 'off' };
      })(),
      (async () => {
        const r = await get<{ public_slug: string | null }>('/settings/company/public-slug');
        if (r) out.tracking = r.public_slug ? { text: 'Live', tone: 'ok' } : { text: 'Not set', tone: 'off' };
      })(),
      (async () => {
        const s = await get<AiLite>('/ai/settings');
        if (!s) return;
        if (s.planAiEnabled === false) out.ai = { text: 'Not in your plan', tone: 'off' };
        else if (s.adminDisabled) out.ai = { text: 'Turned off by CodesApp', tone: 'off' };
        else if (!s.aiEnabled) out.ai = { text: 'Off', tone: 'off' };
        else out.ai = { text: s.autoReplyEnabled ? 'Answers alone' : 'Helps the team', tone: 'ok' };
      })(),
    );
    if (mods.meta_inbox === true) {
      jobs.push(
        (async () => {
          const s = await get<MetaLite>('/settings/meta-social/status');
          if (!s) return;
          const pages = Array.isArray(s.pages) ? s.pages.length : 0;
          out['facebook-instagram'] = pages ? { text: plural(pages, 'page', 'pages'), tone: 'ok' } : { text: s.tokenSet ? 'No page turned on' : 'Not set up', tone: 'off' };
        })(),
      );
    }
  }

  if (manage && mods.couriers === true) {
    jobs.push(
      (async () => {
        const rows = await get<CourierLite[]>('/settings/couriers');
        if (!Array.isArray(rows)) return;
        const set = rows.filter((r) => r.configured);
        const bad = set.filter((r) => r.needsReconnect).length;
        const on = set.filter((r) => r.bookingEnabled).length;
        if (bad > 0) {
          out.couriers = {
            text: plural(bad, 'courier needs you', 'couriers need you'),
            tone: 'stop',
            fix: { title: plural(bad, 'courier has to be connected again', 'couriers have to be connected again'), sub: 'Its parcels get no news until then.', cta: 'Connect again' },
          };
        } else out.couriers = set.length ? { text: `${on} of ${set.length} on`, tone: 'ok' } : { text: 'Not set up', tone: 'off' };
      })(),
    );
  } else if (may('couriers')) {
    jobs.push(
      (async () => {
        const rows = await get<{ bookingEnabled?: boolean }[]>('/settings/couriers/routing');
        if (Array.isArray(rows)) out.couriers = { text: `${rows.filter((r) => r.bookingEnabled).length} to book with`, tone: 'ok' };
      })(),
    );
  }

  await Promise.all(jobs);
  return out;
}

let memo: { key: string; at: number; data: SettingsStates } | null = null;
const TTL = 60_000;

/** States for the signed-in person. Cached for a minute so Back from a section is instant. */
export function useSettingsStates(user: AuthUser | null | undefined): { states: SettingsStates; loading: boolean } {
  const key = user ? `${user.id}:${user.role}:${user.company?.id ?? 0}` : '';
  const fresh = !!memo && memo.key === key && Date.now() - memo.at < TTL;
  const [states, setStates] = useState<SettingsStates>(memo && memo.key === key ? memo.data : {});
  const [loading, setLoading] = useState(!!user && !fresh);

  useEffect(() => {
    if (!user) return;
    if (memo && memo.key === key && Date.now() - memo.at < TTL) {
      setStates(memo.data);
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    load(user)
      .then((data) => {
        memo = { key, at: Date.now(), data };
        if (live) setStates(data);
      })
      .catch(() => undefined)
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on who is looking, not on the user object identity
  }, [key]);

  return { states, loading };
}
