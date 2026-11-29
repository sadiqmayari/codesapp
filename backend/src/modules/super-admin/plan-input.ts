import { PLAN_CURRENCIES } from '../../common/utils/money';
import { planModuleKeys } from '../../common/features/resolve-modules';

/**
 * The ONE validator for super-admin plan create/update (Plans audit, Nov-2026).
 * Pure + unit-tested (plan-dto.spec.ts). Returns the Prisma data to write, or
 * a list of human-readable problems. The controller body is `any`, so this is
 * the mass-assignment boundary: unknown keys are ignored.
 *
 * Limits: 0 means unlimited (same rule as effective-limits.ts / PlanGuard).
 */
const MAX_LIMIT = 10_000_000;
const MAX_PRICE = 100_000_000;

export type PlanInputResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; errors: string[] };

export function normalizePlanInput(
  input: Record<string, unknown> | null | undefined,
  partial: boolean,
): PlanInputResult {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  const errors: string[] = [];
  const has = (k: string) => src[k] !== undefined;

  const text = (k: string, label: string, max: number, required: boolean) => {
    if (!has(k)) {
      if (required) errors.push(`${label} is required`);
      return;
    }
    const v = src[k];
    if (v === null) {
      if (required) errors.push(`${label} is required`);
      else data[k] = null;
      return;
    }
    const s = String(v).trim();
    if (required && !s) return void errors.push(`${label} is required`);
    if (s.length > max) return void errors.push(`${label} must be at most ${max} characters`);
    data[k] = s || null;
  };

  const int = (k: string, label: string, min: number, max: number) => {
    if (!has(k)) return;
    const n = Number(src[k]);
    if (src[k] === null || src[k] === '' || !Number.isFinite(n) || !Number.isInteger(n)) {
      return void errors.push(`${label} must be a whole number`);
    }
    if (n < min || n > max) return void errors.push(`${label} must be between ${min} and ${max}`);
    data[k] = n;
  };

  const money = (k: string, label: string) => {
    if (!has(k)) return;
    const n = Number(src[k]);
    if (src[k] === null || src[k] === '' || !Number.isFinite(n)) {
      return void errors.push(`${label} must be a number`);
    }
    if (n < 0) return void errors.push(`${label} can't be below 0`);
    if (n > MAX_PRICE) return void errors.push(`${label} is too large`);
    data[k] = Math.round(n * 100) / 100;
  };

  const bool = (k: string) => {
    if (has(k)) data[k] = src[k] === true || src[k] === 'true' || src[k] === 1;
  };

  text('plan_name', 'Plan name', 60, !partial || has('plan_name'));
  int('contact_limit', 'Contact limit', 0, MAX_LIMIT);
  int('template_limit', 'Template limit', 0, MAX_LIMIT);
  int('user_limit', 'User limit', 0, MAX_LIMIT);
  int('shopify_store_limit', 'Store limit', 0, 1000);
  int('whatsapp_number_limit', 'WhatsApp number limit', 0, 1000);
  int('display_order', 'Display order', -1000, 1000);
  money('monthly_price', 'Monthly price');
  money('setup_fee', 'Setup fee');
  money('extra_store_price', 'Extra store price');
  money('extra_number_price', 'Extra number price');
  bool('webhook_enabled');
  bool('ai_enabled');
  bool('proactive_notifications');
  bool('broadcasts_enabled');
  bool('is_public');
  bool('is_highlighted');
  text('tagline', 'Tagline', 160, false);
  text('cta_label', 'Button label', 40, false);

  if (!partial) {
    for (const k of ['contact_limit', 'template_limit', 'user_limit']) {
      if (!has(k)) errors.push(`${k.replace('_', ' ')} is required`);
    }
    if (!has('monthly_price')) data.monthly_price = 0;
    if (!has('setup_fee')) data.setup_fee = 0;
  }

  if (has('currency')) {
    const c = String(src.currency ?? '').trim().toUpperCase();
    if (!(PLAN_CURRENCIES as readonly string[]).includes(c)) {
      errors.push(`Currency must be one of ${PLAN_CURRENCIES.join(', ')}`);
    } else data.currency = c;
  }
  if (has('billing_period')) {
    const p = String(src.billing_period ?? '').trim().toLowerCase();
    if (p !== 'month' && p !== 'year') errors.push('Billing period must be month or year');
    else data.billing_period = p;
  }
  if (has('features')) {
    if (!Array.isArray(src.features)) errors.push('Features must be a list');
    else {
      const list = (src.features as unknown[])
        .filter((f): f is string => typeof f === 'string')
        .map((f) => f.trim())
        .filter((f) => f.length > 0);
      if (list.length > 20) errors.push('At most 20 feature lines');
      else if (list.some((f) => f.length > 120)) errors.push('Each feature line must be at most 120 characters');
      else data.features = list;
    }
  }
  if (has('modules')) {
    if (src.modules !== null && !Array.isArray(src.modules)) errors.push('Modules must be a list');
    else data.modules = planModuleKeys(src.modules);
  }

  return errors.length ? { ok: false, errors } : { ok: true, data };
}
