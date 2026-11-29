/**
 * ONE money formatter for plan prices + invoices (Plans audit, Nov-2026).
 * Every plan carries its own ISO-4217 `currency`; nothing may hardcode `$`/USD
 * again (AI usage is converted INTO the plan currency at invoice time).
 * Frontend twin: frontend/src/lib/money.ts — keep the symbols in sync.
 */
export const PLAN_CURRENCIES = ['PKR', 'USD', 'AED', 'SAR', 'GBP', 'EUR', 'INR', 'BDT'] as const;
export type PlanCurrency = (typeof PLAN_CURRENCIES)[number];

const SYMBOL: Record<string, string> = {
  PKR: 'Rs',
  USD: '$',
  AED: 'AED',
  SAR: 'SAR',
  GBP: '£',
  EUR: '€',
  INR: '₹',
  BDT: 'Tk',
};

export function currencySymbol(currency: string | null | undefined): string {
  const c = (currency || 'PKR').toUpperCase();
  return SYMBOL[c] ?? c;
}

/** "Rs 14,999" · "$12.50" — whole numbers drop the decimals. */
export function formatMoney(amount: number | string | null | undefined, currency: string | null | undefined): string {
  const n = Number(amount ?? 0);
  const v = Number.isFinite(n) ? n : 0;
  const whole = Math.abs(v - Math.round(v)) < 0.005;
  const body = v.toLocaleString('en-US', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
  const sym = currencySymbol(currency);
  return sym.length === 1 ? `${sym}${body}` : `${sym} ${body}`;
}
