/**
 * The ONE rule for "where does this order go".
 *
 * Shopify only collects a shipping address when at least one product is marked
 * as physical. An order of a product with "Physical product" switched off has
 * `shippingAddress: null` and the customer's address sits in the BILLING
 * address only. So: shipping address when it has a street or a city, else the
 * billing address (a name / phone present on the shipping side still wins).
 * Works on REST (`shipping_address`) and GraphQL (`shippingAddress`) shapes.
 */
interface AddressLike {
  name?: unknown;
  phone?: unknown;
  city?: unknown;
  address1?: unknown;
}

const filled = (v: unknown): boolean => v != null && String(v).trim() !== '';
const hasPlace = (a: AddressLike | null | undefined): boolean =>
  !!a && (filled(a.address1) || filled(a.city));

export function deliveryAddress<T extends object>(
  shipping: T | null | undefined,
  billing: T | null | undefined,
): T | null {
  if (hasPlace(shipping as AddressLike) || !hasPlace(billing as AddressLike)) {
    return shipping ?? null;
  }
  const kept = Object.fromEntries(
    Object.entries(shipping ?? {}).filter(([, v]) => filled(v)),
  );
  return { ...billing, ...kept } as T;
}
