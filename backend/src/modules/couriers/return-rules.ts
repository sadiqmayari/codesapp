import type { ShipmentStatus } from '@prisma/client';

/**
 * Statuses a physically returned parcel can be received from. The courier
 * status often lags the parcel arriving back, so any in-flight state counts.
 * A DELIVERED parcel is not a return (the courier delivered it and usually paid
 * its COD) and a booking cancelled before pickup never left — both are refused
 * unless an owner/admin explicitly confirms (`force`). The ONE list for the
 * per-row button, bulk receive and the barcode scanner.
 */
export const RECEIVABLE_STATUSES: ShipmentStatus[] = [
  'booked',
  'ready_for_pickup',
  'picked_up',
  'in_transit',
  'out_for_delivery',
  'attempted',
  'failed',
  'address_issue',
  'returned',
];

/** Why a parcel can't be received as a return, or null when it can. */
export function notReturnReason(s: {
  status: ShipmentStatus;
  received_at?: Date | null;
  delivered_at?: Date | null;
  courier_settled_at?: Date | null;
}): string | null {
  if (s.received_at) return null; // already received: a re-scan is a no-op
  if (RECEIVABLE_STATUSES.includes(s.status)) return null;
  if (s.status === 'delivered') {
    const day = s.delivered_at ? s.delivered_at.toISOString().slice(0, 10) : null;
    return `Delivered${day ? ` on ${day}` : ''}${
      s.courier_settled_at ? ' and its COD was paid by the courier' : ''
    }. A delivered parcel is not a return.`;
  }
  if (s.status === 'cancelled') return 'This booking was cancelled before pickup, so there is nothing to receive back.';
  return `Parcel is ${s.status}, not a return.`;
}
