/** Public tracking page addresses (pure, unit-tested in tracking-link.spec.ts). */

/** Order gid -> the order part of the link: `6123…` (Shopify), `4-61` (Woo store 4, order 61). */
export function trackingRef(orderGid: string | null | undefined): string | null {
  const woo = /^woo:\/\/(\d+)\/(\d+)$/.exec(orderGid ?? '');
  if (woo) return `${woo[1]}-${woo[2]}`;
  return /^gid:\/\/shopify\/Order\/(\d+)$/.exec(orderGid ?? '')?.[1] ?? null;
}

/** The reverse of `trackingRef`; null for anything else. */
export function gidOfTrackingRef(ref: string | null | undefined): string | null {
  const r = (ref ?? '').trim();
  const woo = /^(\d{1,10})-(\d{1,20})$/.exec(r);
  if (woo) return `woo://${woo[1]}/${woo[2]}`;
  return /^\d{1,20}$/.test(r) ? `gid://shopify/Order/${r}` : null;
}

/** "Bin Ali Perfume" -> "bin-ali-perfume"; a name with no latin letters -> "shop". */
export function slugFromName(name: string): string {
  const s = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return s.length >= 2 ? s : 'shop';
}
