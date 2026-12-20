/**
 * WhatsApp free entry point (Click-to-WhatsApp chat) + per-message pricing —
 * display helpers. Backend twin: backend/src/common/utils/free-entry.ts.
 */

/** Milliseconds left in the free window, or 0 when closed / unknown. */
export function freeEntryLeft(until: string | null | undefined, now: number): number {
  if (!until) return 0;
  const ms = new Date(until).getTime() - now;
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

/** "5d 3h" · "7h 12m" · "14m". */
export function freeLeftLabel(ms: number): string {
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

/** Free / charged for a stored Meta pricing type. null = Meta hasn't said. */
export function pricingLabel(
  type: string | null | undefined,
): { free: boolean; text: string; detail: string } | null {
  switch (type) {
    case 'free_entry_point':
      return { free: true, text: 'Free', detail: 'Free — sent in the free window of a chat that came from an ad' };
    case 'free_customer_service':
    case 'free_group_customer_service':
      return { free: true, text: 'Free', detail: 'Free — reply inside the 24-hour window (within the free monthly allowance)' };
    case 'regular':
      return { free: false, text: 'Paid', detail: 'Charged by Meta' };
    default:
      return type && type.startsWith('free_')
        ? { free: true, text: 'Free', detail: 'Free' }
        : null;
  }
}
