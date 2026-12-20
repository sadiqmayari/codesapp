/**
 * WhatsApp per-message cost — pure rules.
 *
 * Meta charges per DELIVERED message (since July 2025), by category. The status
 * webhook says whether a message is charged (`pricing.type`, stored as
 * messages.pricing_type) and its category (messages.pricing_category) but NOT
 * the price — so the price comes from a rate card: platform setting
 * `meta_message_rates_usd` (JSON, super-admin), defaulting to Pakistan's rates
 * effective 1 Oct 2026. Meta's own invoice is the final word.
 */
import { isFreeType } from './free-entry';

export const RATE_KEYS = ['marketing', 'utility', 'authentication', 'service'] as const;
export type RateKey = (typeof RATE_KEYS)[number];
export type MessageRates = Record<RateKey, number>;

export const MESSAGE_RATES_SETTING = 'meta_message_rates_usd';

/** Pakistan rate card from 1 Oct 2026 (USD per delivered message). */
export const DEFAULT_MESSAGE_RATES_USD: MessageRates = {
  marketing: 0.0473,
  utility: 0.015,
  authentication: 0.015,
  service: 0.015,
};

/**
 * Pricing is captured from the 2026-12-20 deploy on (migration
 * 20270102000000_free_entry_point). Messages sent before have none.
 */
export const PRICING_TRACKED_SINCE = '2026-12-20T10:22:00.000Z';

/** The ONE reader of the rates setting: bad / missing values → defaults. */
export function resolveRates(raw: string | null | undefined): MessageRates {
  const out: MessageRates = { ...DEFAULT_MESSAGE_RATES_USD };
  if (!raw) return out;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!parsed || typeof parsed !== 'object') return out;
  for (const k of RATE_KEYS) {
    const v = Number((parsed as Record<string, unknown>)[k]);
    if (Number.isFinite(v) && v >= 0 && v <= 1) out[k] = v;
  }
  return out;
}

/** Validate a super-admin edit (partial allowed). Throws a plain message. */
export function normalizeRatesInput(input: unknown, current: MessageRates): MessageRates {
  if (!input || typeof input !== 'object') throw new Error('Rates must be an object');
  const next = { ...current };
  for (const k of RATE_KEYS) {
    const raw = (input as Record<string, unknown>)[k];
    if (raw === undefined || raw === null || raw === '') continue;
    const v = Number(raw);
    if (!Number.isFinite(v) || v < 0 || v > 1) throw new Error(`${k} rate must be between 0 and 1 USD`);
    next[k] = Math.round(v * 1_000_000) / 1_000_000;
  }
  return next;
}

/** Meta category → rate-card row. referral_conversion is always free → null. */
export function rateKeyOf(category: string | null | undefined): RateKey | null {
  const c = (category ?? '').toLowerCase().replace(/^group_/, '');
  if (c.startsWith('marketing')) return 'marketing';
  if (c.startsWith('authentication')) return 'authentication';
  if (c === 'utility') return 'utility';
  if (c === 'service') return 'service';
  return null;
}

export interface PricedRow {
  type: string | null;
  category: string | null;
  n: number;
}

export interface CategoryCost {
  category: RateKey | 'other';
  charged: number;
  free: number;
  rate: number;
  costUsd: number;
}

export interface MessageCostSummary {
  charged: number;
  free: number;
  /** free because inside Meta's monthly free service allowance */
  freeAllowance: number;
  /** free because inside the free window of a chat that came from an ad */
  freeAdWindow: number;
  costUsd: number;
  byCategory: CategoryCost[];
}

export function summarizeCost(rows: PricedRow[], rates: MessageRates): MessageCostSummary {
  const cats = new Map<CategoryCost['category'], CategoryCost>();
  const sum: MessageCostSummary = {
    charged: 0,
    free: 0,
    freeAllowance: 0,
    freeAdWindow: 0,
    costUsd: 0,
    byCategory: [],
  };
  for (const r of rows) {
    const n = Math.max(0, Math.floor(Number(r.n) || 0));
    if (!n) continue;
    const free = isFreeType(r.type);
    if (free === null) continue;
    const key = rateKeyOf(r.category) ?? 'other';
    const rate = key === 'other' ? 0 : rates[key];
    const c = cats.get(key) ?? { category: key, charged: 0, free: 0, rate, costUsd: 0 };
    if (free) {
      c.free += n;
      sum.free += n;
      if (r.type === 'free_entry_point') sum.freeAdWindow += n;
      else sum.freeAllowance += n;
    } else {
      c.charged += n;
      c.costUsd += n * rate;
      sum.charged += n;
      sum.costUsd += n * rate;
    }
    cats.set(key, c);
  }
  const order: CategoryCost['category'][] = ['marketing', 'utility', 'service', 'authentication', 'other'];
  sum.byCategory = order
    .map((k) => cats.get(k))
    .filter((c): c is CategoryCost => !!c)
    .map((c) => ({ ...c, costUsd: round4(c.costUsd) }));
  sum.costUsd = round4(sum.costUsd);
  return sum;
}

function round4(v: number): number {
  return Math.round(v * 10_000) / 10_000;
}
