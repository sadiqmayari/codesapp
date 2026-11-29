/**
 * ONE money formatter for plan prices + invoices. Twin of
 * backend/src/common/utils/money.ts — keep PLAN_CURRENCIES + symbols in sync.
 * Every plan has its own currency; never hardcode `$`/USD.
 */
export const PLAN_CURRENCIES = ['PKR', 'USD', 'AED', 'SAR', 'GBP', 'EUR', 'INR', 'BDT'] as const;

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

export function currencySymbol(currency?: string | null): string {
  const c = (currency || 'PKR').toUpperCase();
  return SYMBOL[c] ?? c;
}

/** "Rs 14,999" · "$12.50" — whole numbers drop the decimals. */
export function formatMoney(amount: number | string | null | undefined, currency?: string | null): string {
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

/** "month" → "/ month", "year" → "/ year". */
export function perPeriod(period?: string | null): string {
  return (period || 'month').toLowerCase().startsWith('y') ? '/ year' : '/ month';
}
