import * as crypto from 'crypto';

/**
 * Shopify signs a webhook with ONE secret, which depends on who created the
 * subscription: the shop's admin-notifications secret, or the app's API secret
 * key (subscriptions CodesApp creates via the Admin API — inventory, products).
 * A store can receive both kinds on the same URL, so every known secret is
 * tried. Returns the index of the secret that matched, or -1.
 */
export function matchShopifyHmac(rawBody: Buffer, hmacHeader: string | null | undefined, secrets: Array<string | null | undefined>): number {
  const got = Buffer.from(hmacHeader || '', 'utf8');
  if (!got.length) return -1;
  for (let i = 0; i < secrets.length; i++) {
    const s = secrets[i];
    if (!s) continue;
    const want = Buffer.from(crypto.createHmac('sha256', s).update(rawBody).digest('base64'), 'utf8');
    if (want.length === got.length && crypto.timingSafeEqual(want, got)) return i;
  }
  return -1;
}
