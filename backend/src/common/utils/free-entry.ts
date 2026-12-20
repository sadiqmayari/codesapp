/**
 * WhatsApp free entry point (FEP) + per-message pricing — pure rules.
 *
 * Meta: a customer who messages from a Click-to-WhatsApp ad (Android/iOS app)
 * opens the 24 h customer service window; if the business replies inside it,
 * that reply is free and opens a FREE ENTRY POINT window (up to 7 days, from the
 * reply) in which marketing / utility / authentication / service messages are
 * not charged. Free-form text still needs the 24 h window.
 *
 * Where Meta tells us (status webhooks, v24.0+):
 *  - `pricing {type, category, billable, pricing_model}` on the sent OR the
 *    delivered/read status (only one of them). `type`:
 *    regular | free_customer_service | free_entry_point |
 *    free_group_customer_service. `category` = referral_conversion for FEP.
 *  - `conversation {id, expiration_timestamp, origin.type}` only on a `sent`
 *    status of a message inside an open FEP window (origin.type
 *    referral_conversion). expiration_timestamp = when that window ends.
 */

export interface MetaPricing {
  billable?: boolean;
  pricing_model?: string;
  type?: string;
  category?: string;
  subtype?: string;
}

export interface MetaStatusConversation {
  id?: string;
  expiration_timestamp?: string | number;
  origin?: { type?: string };
}

/** What we store per message. null = Meta sent no pricing on this status. */
export function pricingOf(
  pricing: MetaPricing | null | undefined,
): { type: string; category: string | null } | null {
  if (!pricing || typeof pricing !== 'object') return null;
  const type = clean(pricing.type);
  const category = clean(pricing.category);
  if (type) return { type, category };
  // Very old webhooks (conversation-based pricing) had no `type`: fall back to
  // billable so the message still gets a free/paid answer.
  if (typeof pricing.billable === 'boolean') {
    if (category === 'referral_conversion') return { type: 'free_entry_point', category };
    return { type: pricing.billable ? 'regular' : 'free_customer_service', category };
  }
  return null;
}

/** End of the free entry point window carried by this status, if any. */
export function freeEntryUntilOf(
  conversation: MetaStatusConversation | null | undefined,
): Date | null {
  if (!conversation || conversation.origin?.type !== 'referral_conversion') return null;
  const raw = conversation.expiration_timestamp;
  const secs = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(secs) || secs <= 0) return null;
  const d = new Date(secs * 1000);
  // Sanity: Meta's window is at most ~7 days; anything absurd is ignored.
  const now = Date.now();
  if (d.getTime() < now - 30 * 86_400_000 || d.getTime() > now + 30 * 86_400_000) return null;
  return d;
}

/** The window only ever moves later (statuses arrive out of order). */
export function laterOf(current: Date | null | undefined, incoming: Date | null): Date | null {
  if (!incoming) return null;
  if (current && current.getTime() >= incoming.getTime()) return null;
  return incoming;
}

/** Free / charged label for a stored pricing type. */
export function isFreeType(type: string | null | undefined): boolean | null {
  if (!type) return null;
  if (type === 'regular') return false;
  return type.startsWith('free_');
}

function clean(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  return s && s.length <= 32 ? s : null;
}
