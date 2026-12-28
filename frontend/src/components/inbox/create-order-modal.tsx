'use client';

import { addToWaitlist, getAvailability } from '@/lib/inventory';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  Loader2,
  Minus,
  Percent,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { aiDraftOrder } from '@/lib/ai';
import { useToast } from '@/components/toast';
import { cn } from '@/lib/utils';
import { COUNTRIES } from '@/lib/countries';
import type { AbandonedCartItem } from '@/lib/orders';
import { normalizePhone } from '@/lib/phone';
import { CityAutocomplete } from '@/components/ui/city-autocomplete';
import { DraggableShell } from './draggable-shell';

interface ProductVariant {
  variantId: string;
  productTitle: string;
  variantTitle: string;
  price: string;
  sku: string | null;
  image: string | null;
  available: boolean;
  /** Inventory v2: units available in the shared pool (null = not tracked here). */
  stock?: number | null;
}

type DiscountType = 'percentage' | 'fixed';

interface LineItem {
  variantId: string;
  label: string;
  price: string; // unit price, store currency, as returned by Shopify
  quantity: number;
  discType: DiscountType;
  discValue: string; // empty / 0 = no discount
  // The unit price the shopper was quoted (abandoned-cart recovery only). A
  // draft order re-prices the variant at its live price, losing any bundle /
  // automatic cart discount — the backend uses this to add a per-line discount
  // so the recovery order matches the abandoned cart. Undefined for normal adds.
  lockUnitPrice?: string;
}

interface ShippingRate {
  handle: string;
  title: string;
  amount: string;
  currencyCode: string;
}

// Authoritative totals from Shopify's draftOrderCalculate.
interface OrderCalc {
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  total: number;
  currency: string | null;
}

// A store discount normalized by the backend for the picker.
interface StoreDiscount {
  id: string;
  title: string;
  code: string | null;
  valueType: 'percentage' | 'fixed' | null;
  value: number | null;
  appliesSimple: boolean;
  summary: string;
}

const sameRate = (a: ShippingRate | null, b: ShippingRate) =>
  !!a && a.handle === b.handle && a.title === b.title && a.amount === b.amount;

// Serialize a line item for the shipping / calculate / create API calls — shared
// so all three send identical pricing inputs, including the abandoned-cart price
// lock. `lockUnitPrice` carries the shopper's quoted unit price; the backend
// turns the gap vs the variant's live price into a per-line discount so a
// recovered bundle cart totals what the shopper actually saw.
function toLinePayload(it: LineItem) {
  const dv = parseFloat(it.discValue);
  const lock = parseFloat(it.lockUnitPrice ?? '');
  return {
    variantId: it.variantId,
    quantity: it.quantity,
    lockUnitPrice: Number.isFinite(lock) && lock >= 0 ? lock : undefined,
    discount:
      Number.isFinite(dv) && dv > 0 ? { type: it.discType, value: dv } : undefined,
  };
}

interface CreatedOrder {
  orderId: string;
  orderName: string;
  adminUrl: string;
  /** Advance orders: the advance CodesApp saved, whether Shopify recorded it
   *  too (Shopify Plus only), and what the courier will collect. */
  advance?: number;
  advanceInShopify?: boolean;
  codToCollect?: number;
}

/**
 * Agent-driven "Create Shopify order" popup, opened from a chat. Floats over
 * the inbox in a DRAGGABLE, backdrop-less window so the agent can still select
 * and copy text (address, etc.) from the chat behind it. It only closes via
 * its own close/cancel button (no close-on-outside-click).
 *
 * Customer lookup is temporarily deferred (the search API is being reworked);
 * the order still auto-creates/links a Shopify customer server-side from the
 * name/phone/email/address entered here.
 */
export default function CreateOrderModal({
  contactName,
  contactPhone,
  contactEmail,
  contactAddress1,
  contactCity,
  contactCountry,
  assignedAgentName,
  conversationId,
  aiEnabled,
  extraTags,
  orderSource,
  prefillItems,
  initialStoreId,
  onCreated,
  onClose,
}: {
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  /** Prefill the shipping address (abandoned-cart recovery, when Shopify sent it). */
  contactAddress1?: string | null;
  contactCity?: string | null;
  contactCountry?: string | null;
  assignedAgentName?: string | null;
  /** Enables the "Draft from chat" AI button (reads this conversation). */
  conversationId?: number;
  aiEnabled?: boolean;
  /** Extra tags seeded onto the order (e.g. ['Abandoned Checkout']). */
  extraTags?: string[];
  /** Where the order originated, for separated analytics. */
  orderSource?: 'abandoned_cart' | 'inbox';
  /** Cart lines to open the order with (abandoned-cart recovery). */
  prefillItems?: AbandonedCartItem[];
  /** The store the cart came from (its products only exist there). */
  initialStoreId?: number | null;
  /** Called after the order is created (before the user closes the modal). */
  onCreated?: (order: CreatedOrder) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [drafting, setDrafting] = useState(false);

  // Multi-Store: which connected store this order lands in. Null → the backend
  // uses the company's primary store (single-store tenants never see a picker).
  const [stores, setStores] = useState<
    {
      id: number;
      label: string;
      shopDomain: string;
      isPrimary: boolean;
      provider?: 'shopify' | 'woocommerce';
    }[]
  >([]);
  const [storeId, setStoreId] = useState<number | null>(initialStoreId ?? null);
  // When the tenant has locked a fixed order store, the picker is read-only and
  // every order goes to it (server enforces this regardless).
  const [fixedStoreId, setFixedStoreId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiFetch<
        {
          id: number;
          label: string;
          shopDomain: string;
          isPrimary: boolean;
          provider?: 'shopify' | 'woocommerce';
        }[]
      >('/shopify/stores').catch(() => [] as never[]),
      apiFetch<{ fixedStoreId: number | null }>('/shopify/order-store').catch(
        () => ({ fixedStoreId: null }),
      ),
    ]).then(([rows, fixed]) => {
      if (cancelled) return;
      const list = Array.isArray(rows) ? rows : [];
      setStores(list);
      setFixedStoreId(fixed?.fixedStoreId ?? null);
      // A fixed store wins; otherwise default to the primary (first in the list).
      const preferred =
        (fixed?.fixedStoreId != null &&
          list.some((s) => s.id === fixed.fixedStoreId) &&
          fixed.fixedStoreId) ||
        (list.length > 0 ? list[0].id : null);
      if (preferred != null) setStoreId((cur) => (fixed?.fixedStoreId != null ? preferred : cur ?? preferred));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const isWoo = stores.find((s) => s.id === storeId)?.provider === 'woocommerce';
  const platform = isWoo ? 'WooCommerce' : 'Shopify';

  // Product search
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ProductVariant[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warnOverRef = useRef(true);

  // Order. Seeded from `prefillItems` (abandoned-cart recovery opens with the
  // shopper's exact cart already in the order). Only lines Shopify gave us a
  // variant for are pre-fillable; custom/deleted products are skipped.
  const [items, setItems] = useState<LineItem[]>(() =>
    (prefillItems ?? [])
      .filter((it) => !!it.variantId)
      .map((it) => ({
        variantId: it.variantId as string,
        label: it.variantTitle ? `${it.title} — ${it.variantTitle}` : it.title,
        price: it.price ?? '0',
        quantity: it.quantity || 1,
        discType: 'percentage' as DiscountType,
        discValue: '',
        // Lock the line to the price the shopper actually saw in their cart.
        // The variant's live price may be higher (e.g. a bundle component's
        // standalone price); the backend applies the difference as a per-line
        // discount so the recovery order total matches the abandoned cart.
        lockUnitPrice: it.price ?? undefined,
      })),
  );
  // Which line items have their discount editor expanded (collapsed by default).
  const [openDisc, setOpenDisc] = useState<Record<string, boolean>>({});
  const [customerName, setCustomerName] = useState(contactName ?? '');
  const [phone, setPhone] = useState(contactPhone ?? '');
  const [email, setEmail] = useState(contactEmail ?? '');
  const [address1, setAddress1] = useState(contactAddress1 ?? '');
  const [city, setCity] = useState(contactCity ?? '');
  // ISO-2 country code; the checkout's country prefills it, else default PK.
  const [countryCode, setCountryCode] = useState(
    (contactCountry ?? '').trim().toUpperCase().slice(0, 2) || 'PK',
  );
  const [note, setNote] = useState('');
  // Payment mode: COD (courier collects full total), Partial (fixed Rs advance
  // paid now → courier collects the balance), or Prepaid (whole order paid now).
  const [payMode, setPayMode] = useState<'cod' | 'partial' | 'prepaid'>('cod');
  // The fixed Rs advance already received (partial mode only).
  const [depositStr, setDepositStr] = useState('');
  const prepaid = payMode === 'prepaid';
  const [tags, setTags] = useState<string[]>(() => {
    const base = assignedAgentName
      ? [assignedAgentName, 'CodesApp']
      : ['CodesApp'];
    // Prepend any caller-supplied tags (e.g. 'Abandoned Checkout'), de-duped.
    const seed = [...(extraTags ?? []), ...base];
    return Array.from(new Set(seed.map((t) => t.trim()).filter(Boolean)));
  });
  const [tagInput, setTagInput] = useState('');
  // Order-level manual discount.
  const [orderDiscType, setOrderDiscType] = useState<DiscountType>('percentage');
  const [orderDiscValue, setOrderDiscValue] = useState('');
  // Label for the order-level discount — set to the code/title when a STORE
  // discount is applied (so the Shopify order shows the code name).
  const [orderDiscTitle, setOrderDiscTitle] = useState<string | undefined>();

  // Store discounts (from the tenant's Shopify) + the applied one.
  const [storeDiscounts, setStoreDiscounts] = useState<StoreDiscount[]>([]);
  const [discountCode, setDiscountCode] = useState('');
  const [codeChecking, setCodeChecking] = useState(false);
  const [codeMsg, setCodeMsg] = useState<string | null>(null);

  // Authoritative Shopify totals (draftOrderCalculate) — the source of truth for
  // the summary so the shown total always equals the created order.
  const [calc, setCalc] = useState<OrderCalc | null>(null);
  const [calcLoading, setCalcLoading] = useState(false);
  const calcTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<CreatedOrder | null>(null);

  // Shipping — rates calculated live from the store's shipping zones.
  const [shippingRates, setShippingRates] = useState<ShippingRate[]>([]);
  const [loadingRates, setLoadingRates] = useState(false);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [selectedRate, setSelectedRate] = useState<ShippingRate | null>(null);
  const ratesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stale-response guard: a slower earlier query must not overwrite newer results.
  const productSearchSeq = useRef(0);
  const runSearch = useCallback(
    async (q: string) => {
      const my = ++productSearchSeq.current;
      setSearching(true);
      setSearchError(null);
      try {
        // Shopify catalogue search + the CodesApp inventory lookup (by item
        // code / alias / sku) run in parallel. Inventory matches are merged in
        // FIRST so an agent can add a product by its own item code. The lookup
        // is best-effort: 403 (inventory off) / any error just yields none.
        const [res, invHits] = await Promise.all([
          apiFetch<ProductVariant[]>('/shopify/products', {
            params: {
              query: q,
              // A human agent may add a draft/unlisted product (the backend
              // documents this modal as an all=1 caller; the AI-draft path
              // below stays strict listed-only).
              all: '1',
              ...(storeId ? { storeId: String(storeId) } : {}),
            },
          }),
          q.trim()
            ? apiFetch<
                {
                  variantId: string;
                  productTitle: string;
                  variantTitle: string | null;
                  price: string | null;
                  sku: string | null;
                  itemCode: string | null;
                  alias: string | null;
                  image: string | null;
                  available: number;
                  sellable: boolean;
                  tracked: boolean;
                }[]
              >('/inventory/lookup', {
                params: { q, ...(storeId ? { storeId: String(storeId) } : {}) },
              }).catch(() => [])
            : Promise.resolve([]),
        ]);
        if (my !== productSearchSeq.current) return;
        const shopify = Array.isArray(res) ? res : [];
        const seen = new Set(shopify.map((v) => v.variantId));
        const invMapped: ProductVariant[] = (Array.isArray(invHits) ? invHits : [])
          .filter((h) => h.variantId && !seen.has(h.variantId))
          .map((h) => ({
            variantId: h.variantId,
            productTitle: h.productTitle,
            variantTitle: [h.variantTitle, h.itemCode ? `#${h.itemCode}` : null]
              .filter(Boolean)
              .join(' · '),
            price: h.price ?? '0',
            sku: h.sku,
            image: h.image,
            available: h.sellable,
            stock: h.tracked ? h.available : null,
          }));
        // Stock for the Shopify hits too (one call; best-effort).
        const stockBy = new Map<string, { available: number; sellable: boolean; tracked: boolean }>();
        if (shopify.length) {
          try {
            const av = await getAvailability({ variantGids: shopify.map((v) => v.variantId), storeId: storeId ?? undefined });
            av.items.forEach((x) => stockBy.set(x.variantId, x));
            // tenant setting: warn when the cart asks for more than is ready to sell
            warnOverRef.current = (av as { warnOverAvailable?: boolean }).warnOverAvailable !== false;
          } catch {
            /* inventory off or unavailable — Shopify's own flag stays */
          }
        }
        if (my !== productSearchSeq.current) return;
        const withStock = shopify.map((v) => {
          const st = stockBy.get(v.variantId);
          return st ? { ...v, available: st.sellable, stock: st.tracked ? st.available : null } : v;
        });
        setResults([...invMapped, ...withStock]);
      } catch (e) {
        if (my !== productSearchSeq.current) return;
        setResults([]);
        setSearchError(
          e instanceof ApiError ? e.userMessage : 'Product search failed',
        );
      } finally {
        if (my === productSearchSeq.current) setSearching(false);
      }
    },
    [storeId],
  );

  // Debounced search (also loads the first products on open with empty query).
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => runSearch(query.trim()), 350);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [query, runSearch]);

  // Recalculate Shopify shipping rates whenever the cart or destination
  // changes (debounced). Auto-selects the first rate so an order always has a
  // shipping line when the store offers one.
  useEffect(() => {
    if (ratesTimer.current) clearTimeout(ratesTimer.current);
    if (items.length === 0 || !countryCode) {
      setShippingRates([]);
      setSelectedRate(null);
      setRatesError(null);
      setLoadingRates(false);
      return;
    }
    setLoadingRates(true);
    setRatesError(null);
    const snapshot = items.map(toLinePayload);
    ratesTimer.current = setTimeout(async () => {
      try {
        const rates = await apiFetch<ShippingRate[]>('/shopify/shipping-rates', {
          method: 'POST',
          body: {
            lineItems: snapshot,
            address1: address1.trim() || undefined,
            city: city.trim() || undefined,
            countryCode: countryCode || undefined,
            ...(storeId ? { storeId } : {}),
          },
        });
        const list = Array.isArray(rates) ? rates : [];
        setShippingRates(list);
        setSelectedRate((cur) =>
          cur && list.some((r) => sameRate(cur, r)) ? cur : list[0] ?? null,
        );
      } catch (e) {
        setShippingRates([]);
        setSelectedRate(null);
        setRatesError(
          e instanceof ApiError ? e.userMessage : 'Could not load shipping rates',
        );
      } finally {
        setLoadingRates(false);
      }
    }, 600);
    return () => {
      if (ratesTimer.current) clearTimeout(ratesTimer.current);
    };
  }, [items, address1, city, countryCode, storeId]);

  const addVariant = (v: ProductVariant) => {
    // Inventory: never add an out-of-stock item (unless the shop allows backorders —
    // then `available` stays true from the server).
    if (v.stock != null && !v.available) {
      if (conversationId) {
        addToWaitlist({ variantGid: v.variantId, conversationId })
          .then(() => toast.info(`${v.productTitle} is out of stock — the customer is on its back-in-stock list`))
          .catch(() => toast.error(`${v.productTitle} is out of stock`));
      } else {
        toast.error(`${v.productTitle} is out of stock`);
      }
      return;
    }
    const already = items.find((it) => it.variantId === v.variantId)?.quantity ?? 0;
    if (v.stock != null && already + 1 > v.stock && warnOverRef.current) {
      toast.info(`Only ${v.stock} of ${v.productTitle} ready to sell`);
    }
    setItems((cur) => {
      const i = cur.findIndex((it) => it.variantId === v.variantId);
      if (i !== -1) {
        return cur.map((it, idx) =>
          idx === i ? { ...it, quantity: it.quantity + 1 } : it,
        );
      }
      const label = [v.productTitle, v.variantTitle].filter(Boolean).join(' · ');
      return [
        ...cur,
        {
          variantId: v.variantId,
          label,
          price: v.price,
          quantity: 1,
          discType: 'percentage' as DiscountType,
          discValue: '',
        },
      ];
    });
  };

  const setItemDisc = (variantId: string, patch: Partial<LineItem>) =>
    setItems((cur) =>
      cur.map((it) => (it.variantId === variantId ? { ...it, ...patch } : it)),
    );

  const setQty = (variantId: string, delta: number) =>
    setItems((cur) =>
      cur
        .map((it) =>
          it.variantId === variantId
            ? { ...it, quantity: it.quantity + delta }
            : it,
        )
        .filter((it) => it.quantity > 0),
    );

  const removeItem = (variantId: string) =>
    setItems((cur) => cur.filter((it) => it.variantId !== variantId));

  // AI: read the conversation and pre-fill this form. The AI never creates the
  // order — it only fills the fields; the agent reviews and clicks Create.
  // Product names come back as free-text queries which we resolve to real
  // variants through the existing product search.
  const draftFromChat = async () => {
    if (drafting || !conversationId) return;
    setDrafting(true);
    try {
      const draft = await aiDraftOrder(conversationId);

      // Resolve each product query to its top variant (live price from store).
      const resolved: LineItem[] = [];
      const unmatched: string[] = [];
      for (const want of draft.items) {
        try {
          const hits = await apiFetch<ProductVariant[]>('/shopify/products', {
            params: {
              query: want.productQuery,
              ...(storeId ? { storeId: String(storeId) } : {}),
            },
          });
          const v = Array.isArray(hits) ? hits[0] : undefined;
          if (!v) {
            unmatched.push(want.productQuery);
            continue;
          }
          const label = [v.productTitle, v.variantTitle]
            .filter(Boolean)
            .join(' · ');
          const existing = resolved.find((r) => r.variantId === v.variantId);
          if (existing) existing.quantity += want.quantity;
          else
            resolved.push({
              variantId: v.variantId,
              label,
              price: v.price,
              quantity: want.quantity,
              discType: 'percentage',
              discValue: '',
            });
        } catch {
          unmatched.push(want.productQuery);
        }
      }
      if (resolved.length) setItems(resolved);

      // Resolve the destination country first (drives phone normalization).
      const draftCountry =
        draft.customer.countryCode &&
        COUNTRIES.some((c) => c.code === draft.customer.countryCode)
          ? draft.customer.countryCode
          : countryCode;
      if (draftCountry !== countryCode) setCountryCode(draftCountry);

      // Name + phone come from what the customer states in THIS chat for the
      // order — that's the real recipient, which is usually more accurate than
      // the auto-filled WhatsApp profile name/number — so they take precedence.
      // The phone is normalized to +E.164 (local "0317…" → "+92317…").
      if (draft.customer.name) setCustomerName(draft.customer.name);
      if (draft.customer.phone)
        setPhone(normalizePhone(draft.customer.phone, draftCountry));

      // Email stated in the chat takes precedence over a blank field (but don't
      // clobber an email already prefilled from the contact / typed by the agent).
      if (draft.customer.email && !email.trim()) setEmail(draft.customer.email);

      // Address fields start empty — fill when the draft has them.
      if (draft.customer.address1 && !address1.trim())
        setAddress1(draft.customer.address1);
      if (draft.customer.city && !city.trim()) setCity(draft.customer.city);
      if (draft.paymentMethod)
        setPayMode(draft.paymentMethod === 'prepaid' ? 'prepaid' : 'cod');
      if (draft.note && !note.trim()) setNote(draft.note);

      // Tell the agent what to double-check.
      const bits: string[] = [];
      bits.push(
        resolved.length
          ? `${resolved.length} product${resolved.length > 1 ? 's' : ''} added`
          : 'no products matched',
      );
      if (unmatched.length)
        bits.push(`couldn't match: ${unmatched.join(', ')}`);
      if (draft.confidence === 'low' || draft.missing.length)
        bits.push('please review before creating');
      if (resolved.length) toast.success(`Draft ready — ${bits.join(' · ')}`);
      else toast.info(`Draft from chat — ${bits.join(' · ')}`);
    } catch (e) {
      toast.error(
        e instanceof ApiError ? e.userMessage : 'Could not draft from chat',
      );
    } finally {
      setDrafting(false);
    }
  };

  const addTag = (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    setTags((cur) => (cur.includes(t) ? cur : [...cur, t]));
    setTagInput('');
  };
  const removeTag = (t: string) => setTags((cur) => cur.filter((x) => x !== t));

  // Per-line + order-level discount maths (mirrors what Shopify applies, so the
  // totals the agent sees match the created order).
  const lineAmounts = (it: LineItem) => {
    const gross = (parseFloat(it.price) || 0) * it.quantity;
    const v = parseFloat(it.discValue) || 0;
    const disc =
      v > 0
        ? it.discType === 'percentage'
          ? (gross * Math.min(v, 100)) / 100
          : Math.min(v, gross)
        : 0;
    return { gross, disc, net: gross - disc };
  };

  const subtotal = items.reduce((s, it) => s + lineAmounts(it).gross, 0);
  const itemDiscTotal = items.reduce((s, it) => s + lineAmounts(it).disc, 0);
  const afterItemDisc = subtotal - itemDiscTotal;
  const orderDiscNum = parseFloat(orderDiscValue) || 0;
  const orderDiscAmt =
    orderDiscNum > 0
      ? orderDiscType === 'percentage'
        ? (afterItemDisc * Math.min(orderDiscNum, 100)) / 100
        : Math.min(orderDiscNum, afterItemDisc)
      : 0;
  const shippingAmt = selectedRate ? parseFloat(selectedRate.amount) || 0 : 0;
  const localTotal = Math.max(0, afterItemDisc - orderDiscAmt + shippingAmt);
  const currency = calc?.currency ?? selectedRate?.currencyCode ?? '';
  const money = (n: number) =>
    `${n.toFixed(2)}${currency ? ` ${currency}` : ''}`;

  // Prefer Shopify's authoritative numbers; fall back to local math while the
  // calc is loading / unavailable so the summary is never blank.
  const disp = calc ?? {
    subtotal,
    discount: itemDiscTotal + orderDiscAmt,
    shipping: shippingAmt,
    total: localTotal,
  };

  // Partial payment: the advance entered and the balance the courier collects.
  const depositNum = Number(depositStr) || 0;
  const balance = Math.max(0, disp.total - depositNum);
  // In partial mode the advance must be > 0 and strictly below the order total
  // (a full/over payment should use Prepaid instead).
  const partialValid =
    payMode !== 'partial' || (depositNum > 0 && depositNum < disp.total);

  // The order-level discount body, shared by the live calc and the create call.
  const orderDiscountBody = () => {
    const v = parseFloat(orderDiscValue);
    return Number.isFinite(v) && v > 0
      ? {
          type: orderDiscType,
          value: v,
          ...(orderDiscTitle ? { title: orderDiscTitle } : {}),
        }
      : undefined;
  };

  // Fetch the store's discounts (for the picker) — re-fetch when the store changes.
  useEffect(() => {
    apiFetch<StoreDiscount[]>('/shopify/discounts', {
      params: storeId ? { storeId: String(storeId) } : undefined,
    })
      .then((d) => setStoreDiscounts(Array.isArray(d) ? d : []))
      .catch(() => setStoreDiscounts([]));
  }, [storeId]);

  // Live authoritative totals — debounced; recomputes on any pricing input.
  useEffect(() => {
    if (calcTimer.current) clearTimeout(calcTimer.current);
    if (!items.length) {
      setCalc(null);
      return;
    }
    calcTimer.current = setTimeout(async () => {
      setCalcLoading(true);
      try {
        const res = await apiFetch<OrderCalc>('/shopify/order-calculate', {
          method: 'POST',
          body: {
            lineItems: items.map(toLinePayload),
            address1: address1.trim() || undefined,
            city: city.trim() || undefined,
            countryCode: countryCode || undefined,
            orderDiscount: orderDiscountBody(),
            shippingLine: selectedRate
              ? { title: selectedRate.title, price: parseFloat(selectedRate.amount) || 0 }
              : undefined,
            ...(storeId ? { storeId } : {}),
          },
        });
        setCalc(res);
      } catch {
        setCalc(null); // fall back to local math on any calc error
      } finally {
        setCalcLoading(false);
      }
    }, 500);
    return () => {
      if (calcTimer.current) clearTimeout(calcTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    items,
    orderDiscValue,
    orderDiscType,
    orderDiscTitle,
    selectedRate,
    address1,
    city,
    countryCode,
    storeId,
  ]);

  const applyStoreDiscount = (d: StoreDiscount) => {
    if (!d.appliesSimple || !d.valueType || d.value == null) {
      setCodeMsg(`"${d.title}" can't be auto-applied (complex discount).`);
      return;
    }
    setOrderDiscType(d.valueType);
    setOrderDiscValue(String(d.value));
    setOrderDiscTitle(d.code || d.title);
    setCodeMsg(`Applied ${d.code || d.title} — ${d.summary}`);
  };

  const applyCode = async () => {
    const code = discountCode.trim();
    if (!code) return;
    setCodeChecking(true);
    setCodeMsg(null);
    try {
      const d = await apiFetch<StoreDiscount>('/shopify/discounts/lookup', {
        params: { code },
      });
      applyStoreDiscount(d);
    } catch (e) {
      setCodeMsg(e instanceof ApiError ? e.userMessage : 'Code not found.');
    } finally {
      setCodeChecking(false);
    }
  };

  const clearDiscount = () => {
    setOrderDiscValue('');
    setOrderDiscTitle(undefined);
    setDiscountCode('');
    setCodeMsg(null);
  };

  const addressOk = address1.trim().length > 0 && city.trim().length > 0;
  const canSubmit = items.length > 0 && addressOk && partialValid && !busy;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    try {
      const res = await apiFetch<CreatedOrder>('/shopify/orders', {
        method: 'POST',
        body: {
          lineItems: items.map(toLinePayload),
          customerName: customerName.trim() || undefined,
          // Normalize to +E.164 (handles locally-typed numbers like "0317…").
          phone: phone.trim()
            ? normalizePhone(phone, countryCode)
            : undefined,
          email: email.trim() || undefined,
          address1: address1.trim() || undefined,
          city: city.trim() || undefined,
          countryCode: countryCode || undefined,
          note: note.trim() || undefined,
          tags: tags.length ? tags : undefined,
          prepaid,
          depositAmount: payMode === 'partial' ? depositNum : undefined,
          shippingLine: selectedRate
            ? { title: selectedRate.title, price: shippingAmt }
            : undefined,
          orderDiscount: orderDiscountBody(),
          source: orderSource,
          conversationId,
          ...(storeId ? { storeId } : {}),
        },
      });
      setCreated(res);
      onCreated?.(res);
      toast.success(
        res.advance
          ? `Order ${res.orderName} created · advance ${money(res.advance)} saved · courier collects ${money(res.codToCollect ?? balance)}`
          : `Order ${res.orderName} created in ${platform}`,
      );
    } catch (e) {
      toast.error(
        e instanceof ApiError ? e.userMessage : 'Failed to create order',
      );
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <DraggableShell title="Order created" onClose={onClose}>
        <div className="space-y-3 text-sm">
          <p className="text-gray-700">
            {platform} order{' '}
            <span className="font-semibold">{created.orderName}</span> was
            created (
            {prepaid
              ? 'prepaid — marked paid'
              : payMode === 'partial'
                ? `advance ${money(created.advance ?? depositNum)} paid · ${money(created.codToCollect ?? balance)} COD on delivery`
                : 'payment pending'}
            ).
          </p>
          {payMode === 'partial' && created.advance != null && !created.advanceInShopify && (
            <p className="rounded-lg border border-violet-200 bg-violet-50 p-2 text-violet-800">
              Advance saved in CodesApp.{' '}
              {isWoo ? (
                <>WooCommerce can&apos;t record part-payments, so it still shows {money(disp.total)} due, with the advance in the order notes.</>
              ) : (
                <>
                  Your Shopify plan can&apos;t record part-payments, so Shopify still shows {money(disp.total)} due and
                  has a <span className="font-medium">💰 Advance</span> tag.
                </>
              )}{' '}
              The courier
              will be booked for {money(created.codToCollect ?? balance)}.
            </p>
          )}
          <a
            href={created.adminUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-green-700 underline"
          >
            Open in {platform} admin
          </a>
          <div className="pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm rounded-lg bg-green-600 text-white font-medium hover:bg-green-700"
            >
              Done
            </button>
          </div>
        </div>
      </DraggableShell>
    );
  }

  return (
    <DraggableShell
      title={`Create ${platform} order`}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!canSubmit}
            className="px-4 py-2 text-sm rounded-lg bg-green-600 text-white font-medium hover:bg-green-700 disabled:opacity-50"
          >
            {busy ? 'Creating…' : 'Create order'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Multi-Store: which store this order lands in. Hidden for single-store
            tenants (the backend then uses the primary store). When the tenant
            has locked a fixed order store, show it read-only. */}
        {fixedStoreId != null && stores.length > 0 ? (
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Store
            </label>
            <div className="w-full py-2 px-3 text-sm border border-gray-200 rounded-lg bg-gray-50 text-gray-700 flex items-center justify-between">
              <span>
                {stores.find((s) => s.id === fixedStoreId)?.label ??
                  'Fixed store'}
              </span>
              <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">
                🔒 Fixed
              </span>
            </div>
            <p className="mt-1 text-xs text-gray-400">
              Your workspace is set to create all chat orders in this store.
            </p>
          </div>
        ) : (
          stores.length > 1 && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                Store
              </label>
              <select
                value={storeId ?? ''}
                onChange={(e) => setStoreId(Number(e.target.value) || null)}
                className="w-full py-2 px-3 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-green-500"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                    {s.provider === 'woocommerce' ? ' · WooCommerce' : ''}
                    {s.isPrimary ? ' (default)' : ''}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-gray-400">
                Products, shipping and the order are scoped to this store.
              </p>
            </div>
          )
        )}

        {/* AI: draft the whole order from the conversation */}
        {aiEnabled && conversationId != null && (
          <button
            type="button"
            onClick={draftFromChat}
            disabled={drafting || busy}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-50"
          >
            {drafting ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Sparkles size={16} />
            )}
            {drafting ? 'Reading the chat…' : 'Draft order from chat'}
          </button>
        )}

        {/* Product search */}
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">
            Add products from your store
          </label>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-2.5 text-gray-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products…"
              type="search"
              name="shopify-product-search"
              autoComplete="off"
              className="w-full pl-9 pr-9 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500"
            />
            {searching && (
              <Loader2
                size={16}
                className="absolute right-3 top-2.5 text-gray-400 animate-spin"
              />
            )}
          </div>

          {searchError ? (
            <p className="mt-1 text-xs text-red-500">{searchError}</p>
          ) : (
            <div className="mt-1 border border-gray-200 rounded-lg max-h-44 overflow-y-auto divide-y divide-gray-100">
              {results.length === 0 && !searching ? (
                <p className="px-3 py-3 text-xs text-gray-400">
                  No products found.
                </p>
              ) : (
                results.map((v) => (
                  <button
                    key={v.variantId}
                    type="button"
                    onClick={() => addVariant(v)}
                    className="w-full text-left px-3 py-2 hover:bg-gray-50 flex items-center gap-3"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {v.image ? (
                      <img
                        src={v.image}
                        alt=""
                        className="w-9 h-9 rounded object-cover bg-gray-50 border border-gray-200 shrink-0"
                      />
                    ) : (
                      <span className="w-9 h-9 rounded bg-gray-100 shrink-0" />
                    )}
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm text-gray-900 truncate">
                        {[v.productTitle, v.variantTitle]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {v.sku && (
                        <span className="block text-xs text-gray-400 truncate">
                          SKU {v.sku}
                        </span>
                      )}
                    </span>
                    {v.stock != null && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                          !v.available ? 'bg-red-50 text-red-700' : v.stock <= 5 ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {!v.available ? 'Out' : v.stock <= 0 ? 'Backorder' : v.stock <= 5 ? `Only ${v.stock} left` : `${v.stock} available`}
                      </span>
                    )}
                    <span className="text-sm text-gray-700 shrink-0">
                      {v.price}
                    </span>
                    <Plus size={16} className="text-green-600 shrink-0" />
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Selected line items */}
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">
            Order items
          </label>
          {items.length === 0 ? (
            <p className="text-xs text-gray-400 border border-dashed border-gray-200 rounded-lg px-3 py-3">
              No items yet — search above and tap a product to add it.
            </p>
          ) : (
            <div className="space-y-2">
              {items.map((it) => (
                <div
                  key={it.variantId}
                  className="border border-gray-200 rounded-lg px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm text-gray-900 truncate">
                        {it.label}
                      </span>
                      <span className="block text-xs text-gray-400">
                        {it.price} each
                      </span>
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setQty(it.variantId, -1)}
                        className="w-7 h-7 rounded border border-gray-300 flex items-center justify-center text-gray-600 hover:bg-gray-50"
                        aria-label="Decrease quantity"
                      >
                        <Minus size={14} />
                      </button>
                      <span className="w-8 text-center text-sm font-medium">
                        {it.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQty(it.variantId, 1)}
                        className="w-7 h-7 rounded border border-gray-300 flex items-center justify-center text-gray-600 hover:bg-gray-50"
                        aria-label="Increase quantity"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenDisc((o) => ({
                          ...o,
                          [it.variantId]: !o[it.variantId],
                        }))
                      }
                      title="Add discount"
                      aria-label="Add discount"
                      className={cn(
                        'p-1.5 shrink-0 rounded hover:bg-gray-50',
                        parseFloat(it.discValue) > 0
                          ? 'text-green-600'
                          : 'text-gray-400 hover:text-gray-600',
                      )}
                    >
                      <Percent size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(it.variantId)}
                      className="p-1.5 text-gray-400 hover:text-red-600 shrink-0"
                      aria-label="Remove item"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  {/* Per-line discount — only when toggled open via the % icon */}
                  {openDisc[it.variantId] && (
                    <div className="mt-2 pt-2 border-t border-gray-100 flex items-center justify-between gap-2">
                      <span className="text-xs text-gray-500 shrink-0">
                        Discount
                      </span>
                      <DiscountInput
                        value={it.discValue}
                        onValue={(v) =>
                          setItemDisc(it.variantId, { discValue: v })
                        }
                        type={it.discType}
                        onType={(t) => setItemDisc(it.variantId, { discType: t })}
                      />
                    </div>
                  )}
                  {(() => {
                    const a = lineAmounts(it);
                    return a.disc > 0 ? (
                      <div className="mt-1 text-right text-xs">
                        <span className="text-gray-400 line-through mr-1.5">
                          {money(a.gross)}
                        </span>
                        <span className="text-green-700 font-medium">
                          {money(a.net)}
                        </span>
                      </div>
                    ) : null;
                  })()}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Shipping */}
        <div>
          <label className="text-xs font-medium text-gray-600 mb-1.5 flex items-center gap-1.5">
            <Truck size={14} className="text-gray-400" />
            Shipping
            {loadingRates && (
              <Loader2 size={13} className="animate-spin text-gray-400" />
            )}
          </label>
          {items.length === 0 ? (
            <p className="text-xs text-gray-400 border border-dashed border-gray-200 rounded-lg px-3 py-2.5">
              Add items to see shipping rates.
            </p>
          ) : ratesError ? (
            <p className="text-xs text-red-500">{ratesError}</p>
          ) : shippingRates.length === 0 && !loadingRates ? (
            <p className="text-xs text-gray-400 border border-dashed border-gray-200 rounded-lg px-3 py-2.5">
              No shipping rates for this destination — the order will have no
              shipping line.
            </p>
          ) : (
            <div className="space-y-1.5">
              {shippingRates.map((r) => {
                const active = sameRate(selectedRate, r);
                return (
                  <button
                    key={`${r.handle}-${r.title}-${r.amount}`}
                    type="button"
                    onClick={() => setSelectedRate(r)}
                    className={cn(
                      'w-full flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors text-left',
                      active
                        ? 'border-green-500 bg-green-50 ring-1 ring-green-500'
                        : 'border-gray-200 hover:bg-gray-50',
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={cn(
                          'w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center',
                          active ? 'border-green-600' : 'border-gray-300',
                        )}
                      >
                        {active && (
                          <span className="w-2 h-2 rounded-full bg-green-600" />
                        )}
                      </span>
                      <span className="text-gray-800 truncate">{r.title}</span>
                    </span>
                    <span className="font-medium text-gray-800 shrink-0">
                      {r.amount} {r.currencyCode}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Order summary — Shopify's authoritative numbers (draftOrderCalculate),
            falling back to local math while the calc loads. */}
        {items.length > 0 && (
          <div className="rounded-xl bg-gray-50 border border-gray-200 px-3 py-3 space-y-2">
            {/* Store discount: pick from the store's discounts OR type a code. */}
            <div className="space-y-1.5 pb-1">
              <div className="flex items-center gap-2">
                <input
                  value={discountCode}
                  onChange={(e) => setDiscountCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      applyCode();
                    }
                  }}
                  placeholder="Discount code"
                  className="flex-1 min-w-0 rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={applyCode}
                  disabled={codeChecking || !discountCode.trim()}
                  className="shrink-0 rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  {codeChecking ? '…' : 'Apply'}
                </button>
              </div>
              {storeDiscounts.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    const d = storeDiscounts.find((x) => x.id === e.target.value);
                    if (d) applyStoreDiscount(d);
                  }}
                  className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm text-gray-600"
                >
                  <option value="">Store discounts…</option>
                  {storeDiscounts.map((d) => (
                    <option key={d.id} value={d.id} disabled={!d.appliesSimple}>
                      {(d.code || d.title) + ' — ' + d.summary}
                      {d.appliesSimple ? '' : ' (complex)'}
                    </option>
                  ))}
                </select>
              )}
              {codeMsg && <p className="text-xs text-gray-500">{codeMsg}</p>}
            </div>

            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-500">Subtotal</span>
              <span className="font-medium text-gray-800">
                {money(disp.subtotal)}
              </span>
            </div>
            {disp.discount > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-500">Discount</span>
                <span className="font-medium text-green-700">
                  −{money(disp.discount)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-gray-500 shrink-0">
                Order discount
              </span>
              <div className="flex items-center gap-1.5">
                <DiscountInput
                  value={orderDiscValue}
                  onValue={(v) => {
                    setOrderDiscValue(v);
                    setOrderDiscTitle(undefined); // manual edit unlinks the code
                  }}
                  type={orderDiscType}
                  onType={setOrderDiscType}
                />
                {(orderDiscValue || orderDiscTitle) && (
                  <button
                    type="button"
                    onClick={clearDiscount}
                    className="text-xs text-gray-400 hover:text-red-600"
                  >
                    clear
                  </button>
                )}
              </div>
            </div>
            {selectedRate && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-500">Shipping</span>
                <span className="font-medium text-gray-800">
                  {money(disp.shipping)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between pt-2 mt-1 border-t border-gray-200">
              <span className="text-base font-semibold text-gray-900 flex items-center gap-1.5">
                Total
                {calcLoading && (
                  <Loader2 size={13} className="animate-spin text-gray-400" />
                )}
              </span>
              <span className="text-base font-semibold text-gray-900">
                {money(disp.total)}
              </span>
            </div>
            {!calc && !calcLoading && (
              <p className="text-xs text-gray-400">
                Estimated — {platform} will confirm the final total.
              </p>
            )}
          </div>
        )}

        {/* Payment type */}
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">
            Payment
          </label>
          <div className="inline-flex rounded-lg border border-gray-300 overflow-hidden text-sm">
            <button
              type="button"
              onClick={() => setPayMode('cod')}
              className={cn(
                'px-4 py-1.5',
                payMode === 'cod'
                  ? 'bg-green-600 text-white'
                  : 'bg-white text-gray-600 hover:bg-gray-50',
              )}
            >
              COD
            </button>
            <button
              type="button"
              onClick={() => setPayMode('partial')}
              className={cn(
                'px-4 py-1.5 border-l border-gray-300',
                payMode === 'partial'
                  ? 'bg-green-600 text-white'
                  : 'bg-white text-gray-600 hover:bg-gray-50',
              )}
            >
              Partial (advance)
            </button>
            <button
              type="button"
              onClick={() => setPayMode('prepaid')}
              className={cn(
                'px-4 py-1.5 border-l border-gray-300',
                payMode === 'prepaid'
                  ? 'bg-green-600 text-white'
                  : 'bg-white text-gray-600 hover:bg-gray-50',
              )}
            >
              Prepaid (mark paid)
            </button>
          </div>

          {/* Partial payment: advance received + the balance the courier collects. */}
          {payMode === 'partial' && (
            <div className="mt-2 space-y-1.5">
              <label className="block text-xs font-medium text-gray-600">
                Advance received ({currency || 'Rs'})
              </label>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                value={depositStr}
                onChange={(e) => setDepositStr(e.target.value)}
                placeholder="e.g. 500"
                className="w-40 border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
              />
              {depositNum > 0 && partialValid ? (
                <p className="text-xs text-gray-500">
                  Advance paid now:{' '}
                  <span className="font-medium text-gray-700">
                    {money(depositNum)}
                  </span>{' '}
                  · Courier collects (COD):{' '}
                  <span className="font-semibold text-gray-800">
                    {money(balance)}
                  </span>
                </p>
              ) : (
                <p className="text-xs text-red-500">
                  Enter an advance greater than 0 and less than the total (
                  {money(disp.total)}). For a full payment use Prepaid.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Customer details (used to auto-create the Shopify customer) */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field
              label="Customer name"
              value={customerName}
              onChange={setCustomerName}
              autoComplete="name"
            />
            <Field
              label="Phone"
              value={phone}
              onChange={setPhone}
              type="tel"
              autoComplete="tel"
            />
          </div>
          <Field
            label="Email"
            value={email}
            onChange={setEmail}
            type="email"
            autoComplete="email"
          />
          <Field
            label="Address"
            value={address1}
            onChange={setAddress1}
            required
            autoComplete="address-line1"
            inputClassName="text-base"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                City<span className="text-red-500"> *</span>
              </label>
              <CityAutocomplete
                value={city}
                onChange={setCity}
                invalid={city.trim().length === 0}
                inputClassName="text-base"
                autoComplete="address-level2"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">
                Country
              </label>
              <select
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-500"
              >
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Customer lookup deferred — small notice */}
          <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2">
            <Clock size={15} className="text-amber-500 mt-0.5 shrink-0" />
            <p className="text-xs text-amber-700 leading-relaxed">
              <span className="font-medium">Customer lookup is under development.</span>{' '}
              For now the order automatically creates (or reuses) a {platform}
              customer from the details above.
            </p>
          </div>
        </div>

        {/* Tags */}
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">
            Tags
          </label>
          <div className="flex flex-wrap gap-1.5 mb-1.5">
            {tags.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 bg-gray-100 text-gray-700 text-xs rounded-full px-2 py-0.5"
              >
                {t}
                <button
                  type="button"
                  onClick={() => removeTag(t)}
                  className="text-gray-400 hover:text-red-500"
                  aria-label={`Remove tag ${t}`}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
          <input
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault();
                addTag(tagInput);
              }
            }}
            onBlur={() => addTag(tagInput)}
            placeholder="Add a tag and press Enter"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
          />
        </div>

        {/* Note */}
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">
            Note (optional)
          </label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="Internal note on the order"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-green-500"
          />
        </div>
        {items.length > 0 && !addressOk && (
          <p className="text-xs text-red-500">
            Address and City are required to create the order.
          </p>
        )}
        <p className="text-xs text-gray-400">
          Creates a{' '}
          {prepaid
            ? 'prepaid (marked paid)'
            : payMode === 'partial'
              ? 'partially-paid (advance + COD balance)'
              : 'payment-pending (COD)'}{' '}
          order in your connected {platform} store.
        </p>
      </div>
    </DraggableShell>
  );
}

/** A discount value input paired with a %/flat segmented toggle. */
function DiscountInput({
  value,
  onValue,
  type,
  onType,
}: {
  value: string;
  onValue: (v: string) => void;
  type: DiscountType;
  onType: (t: DiscountType) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <input
        value={value}
        onChange={(e) => onValue(e.target.value.replace(/[^0-9.]/g, ''))}
        inputMode="decimal"
        placeholder="0"
        className="w-20 border border-gray-300 rounded-lg px-2 py-1.5 text-sm text-right focus:outline-none focus:ring-2 focus:ring-green-500"
      />
      <div className="inline-flex rounded-lg bg-gray-100 p-0.5 text-xs font-medium">
        <button
          type="button"
          onClick={() => onType('percentage')}
          className={cn(
            'px-2.5 py-1 rounded-md transition-colors',
            type === 'percentage'
              ? 'bg-white text-green-700 shadow-sm'
              : 'text-gray-500 hover:text-gray-700',
          )}
          aria-pressed={type === 'percentage'}
        >
          %
        </button>
        <button
          type="button"
          onClick={() => onType('fixed')}
          className={cn(
            'px-2.5 py-1 rounded-md transition-colors',
            type === 'fixed'
              ? 'bg-white text-green-700 shadow-sm'
              : 'text-gray-500 hover:text-gray-700',
          )}
          aria-pressed={type === 'fixed'}
        >
          flat
        </button>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
  required = false,
  autoComplete,
  inputClassName,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  autoComplete?: string;
  inputClassName?: string;
}) {
  const empty = required && value.trim().length === 0;
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        className={cn(
          'w-full border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-green-500',
          empty ? 'border-red-300' : 'border-gray-300',
          inputClassName ?? 'text-sm',
        )}
      />
    </div>
  );
}
