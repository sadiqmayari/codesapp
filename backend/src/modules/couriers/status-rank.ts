import type { ShipmentStatus } from '@prisma/client';

/**
 * Forward-only courier status rule — the ONE decision for "may a courier
 * status (webhook, pull sync or Shopify echo) move this parcel from A to B?".
 *
 * Couriers resend and correct statuses, so not every backwards move is wrong
 * (a re-attempt legitimately goes attempted → out_for_delivery). What must
 * never happen:
 *  - anything after we physically received the parcel back (received_at),
 *  - a returned / cancelled parcel moving again,
 *  - a delivered parcel moving anywhere except a completed return, and not
 *    even that once the courier has paid its COD (that's a conflict a person
 *    must look at — it shows on Orders → Needs review),
 *  - an in-flight parcel dropping back to booked / ready_for_pickup.
 */
const PRE_PICKUP: ShipmentStatus[] = ['booked', 'ready_for_pickup'];
const IN_FLIGHT: ShipmentStatus[] = [
  'picked_up',
  'in_transit',
  'out_for_delivery',
  'attempted',
  'failed',
];

export interface MoveContext {
  receivedAt?: Date | string | null;
  /** courier_settled_at — the courier already paid this parcel's COD. */
  settledAt?: Date | string | null;
}

export function canMoveStatus(
  from: ShipmentStatus,
  to: ShipmentStatus,
  ctx: MoveContext = {},
): boolean {
  if (from === to) return true;
  if (ctx.receivedAt) return false;
  if (from === 'returned') return false;
  if (from === 'cancelled') return to === 'returned';
  if (from === 'delivered') return to === 'returned' && !ctx.settledAt;
  if (PRE_PICKUP.includes(to) && IN_FLIGHT.includes(from)) {
    return false;
  }
  return true;
}
