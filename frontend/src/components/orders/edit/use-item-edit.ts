'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';
import { getAvailability } from '@/lib/inventory';
import { editOrderItems, getBundleParts, getOrderEditable, previewOrderEdit, type EditableOrder } from '@/lib/couriers';
import { platformOf } from '@/lib/platform';
import {
  buildChanges,
  bundleFromLines,
  cardProblem,
  describeChanges,
  isDirty,
  totals,
  type Card,
  type Disc,
  type EditLine,
  type ItemChanges,
} from '@/lib/order-edit';

export interface ProductHit {
  variantId: string;
  productTitle: string;
  variantTitle: string;
  price: string;
  image: string | null;
  available: boolean;
  isBundle?: boolean;
  /** Units in our stock (null = not tracked). */
  stock?: number | null;
}
export interface ShippingRate {
  handle: string;
  title: string;
  amount: string;
}
type Preview = { total: number | null; collect: number | null; byCard: Record<string, string>; general: string[] };

const NO_DISC: Disc = { value: '', type: 'percentage' };

function cardsOf(o: EditableOrder): Card[] {
  const blank = { less: {}, keep: 'bundle' as const, disc: null, stock: null, backorder: false, isNew: false };
  const items = new Map(o.items.map((i) => [i.lineItemId, i]));
  const lineOf = (id: string, unitPrice?: number): EditLine | null => {
    const i = items.get(id);
    return i
      ? { lineItemId: id, quantity: i.quantity, unitPrice: unitPrice ?? (Number(i.price) || 0), discount: i.discountAmount, locked: i.lockedDiscount ?? 0 }
      : null;
  };
  const bundleAt = new Map<string, NonNullable<EditableOrder['bundles']>[number]>();
  for (const b of o.bundles ?? []) for (const p of b.parts) for (const l of p.lines) bundleAt.set(l.lineItemId, b);
  const done = new Set<string>();
  const out: Card[] = [];
  for (const i of o.items) {
    const b = bundleAt.get(i.lineItemId);
    if (!b) {
      out.push({
        ...blank,
        id: i.lineItemId,
        variantId: i.variantId,
        title: i.title,
        variantTitle: i.variantTitle && i.variantTitle !== 'Default Title' ? i.variantTitle : null,
        image: i.image,
        unit: Number(i.price) || 0,
        quantity: i.quantity,
        parts: null,
        line: lineOf(i.lineItemId),
      });
      continue;
    }
    if (done.has(b.key)) continue;
    done.add(b.key);
    const parts = b.parts.map((p) => ({ ...p, lines: p.lines.map((l) => lineOf(l.lineItemId, l.unitPrice)).filter((l): l is EditLine => !!l) }));
    out.push({
      ...blank,
      ...bundleFromLines(parts),
      id: b.key,
      variantId: b.variantId,
      title: b.title,
      variantTitle: null,
      image: i.image,
      unit: b.price,
      parts,
      line: null,
    });
  }
  return out;
}

/** State + requests of the item editor (one copy for the order page and the board). */
export function useItemEdit(orderGid: string, enabled: boolean) {
  const platform = platformOf(orderGid);
  const [loading, setLoading] = useState(enabled);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [order, setOrder] = useState<(EditableOrder & { storeId?: number | null }) | null>(null);
  const [base, setBase] = useState<Card[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [orderDisc, setOrderDisc] = useState<Disc>(NO_DISC);
  const [shipping, setShipping] = useState<{ title: string; amount: number } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [checking, setChecking] = useState(false);
  const [offline, setOffline] = useState(false);
  const seq = useRef(0);
  const newId = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await getOrderEditable(orderGid);
      const list = cardsOf(res);
      setOrder(res);
      setBase(list);
      setCards(list);
      setOrderDisc(NO_DISC);
      setShipping(null);
      setPreview(null);
      const ids = list.map((c) => c.variantId).filter((v): v is string => !!v);
      if (ids.length) {
        getAvailability({ variantGids: ids, storeId: res.storeId ?? undefined })
          .then((av) => {
            const by = new Map(av.items.map((x) => [x.variantId, x]));
            const put = (c: Card): Card => {
              const st = c.variantId ? by.get(c.variantId) : undefined;
              return st?.tracked ? { ...c, stock: Math.max(0, st.available), backorder: st.sellable && st.available <= 0 } : c;
            };
            setBase((p) => p.map(put));
            setCards((p) => p.map(put));
          })
          .catch(() => undefined);
      }
    } catch (e) {
      setLoadError(e instanceof ApiError ? e.userMessage : `Could not load the order from ${platform}.`);
    } finally {
      setLoading(false);
    }
  }, [orderGid, platform]);
  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  const state = useMemo(() => ({ cards, orderDisc, shipping }), [cards, orderDisc, shipping]);
  const { changes, cardOf } = useMemo(() => buildChanges(state), [state]);
  const dirty = isDirty(changes);
  const key = useMemo(() => JSON.stringify(changes), [changes]);
  const cardOfRef = useRef(cardOf);
  cardOfRef.current = cardOf;
  const canEdit = !!order?.editable;

  // Ask the store what the order would become (nothing is saved).
  useEffect(() => {
    const my = ++seq.current;
    setPreview(null);
    setOffline(false);
    if (!dirty || !canEdit) {
      setChecking(false);
      return;
    }
    setChecking(true);
    const t = setTimeout(async () => {
      const where = cardOfRef.current;
      try {
        const r = await previewOrderEdit(orderGid, JSON.parse(key) as ItemChanges);
        if (my !== seq.current) return;
        const byCard: Record<string, string> = {};
        const general: string[] = [];
        for (const x of r.issues ?? r.warnings.map((message) => ({ ref: null, message }))) {
          const id = x.ref ? where[x.ref] : undefined;
          if (id) byCard[id] ??= x.message;
          else general.push(x.message);
        }
        setPreview({ total: r.total, collect: r.collect ?? r.outstanding, byCard, general });
      } catch {
        if (my === seq.current) setOffline(true);
      } finally {
        if (my === seq.current) setChecking(false);
      }
    }, 450);
    return () => clearTimeout(t);
  }, [key, dirty, canEdit, orderGid]);

  const patch = useCallback((id: string, fn: (c: Card) => Card) => setCards((p) => p.map((c) => (c.id === id ? fn(c) : c))), []);

  const setQuantity = useCallback(
    (id: string, quantity: number) =>
      patch(id, (c) => {
        const q = Math.max(0, Math.min(999, Math.floor(quantity) || 0));
        const less: Record<string, number> = {};
        for (const p of c.parts ?? []) {
          const n = Math.min(c.less[p.variantId] ?? 0, p.qty * q);
          if (n > 0) less[p.variantId] = n;
        }
        return { ...c, quantity: q, less };
      }),
    [patch],
  );
  /** Take one unit of a bundle part out (+1) or put it back (-1). */
  const takeOut = useCallback(
    (id: string, variantId: string, by: 1 | -1) =>
      patch(id, (c) => {
        const less = { ...c.less, [variantId]: Math.max(0, (c.less[variantId] ?? 0) + by) };
        if (!less[variantId]) delete less[variantId];
        // Everything taken out = the bundle is removed.
        if (c.parts!.every((p) => (less[p.variantId] ?? 0) >= p.qty * c.quantity)) return { ...c, quantity: 0, less: {} };
        return { ...c, less };
      }),
    [patch],
  );
  const restore = useCallback(
    (id: string) => {
      const b = base.find((x) => x.id === id);
      setCards((p) => (b ? p.map((c) => (c.id === id ? b : c)) : p.filter((c) => c.id !== id)));
    },
    [base],
  );
  /** Remove: an order line stays as "Removed"; a new product just goes. */
  const remove = useCallback(
    (id: string) => setCards((p) => p.flatMap((c) => (c.id !== id ? [c] : c.isNew ? [] : [{ ...c, quantity: 0, less: {} }]))),
    [],
  );
  const putBack = useCallback((c: Card, at: number) => setCards((p) => [...p.slice(0, at), c, ...p.slice(at)]), []);

  const add = useCallback(
    async (v: ProductHit) => {
      const same = cards.find((c) => c.variantId === v.variantId && !Object.keys(c.less).length && (!v.isBundle || !!c.parts || c.isNew));
      if (same) {
        setQuantity(same.id, same.quantity + 1);
        return same.id;
      }
      const id = `new-${++newId.current}`;
      const parts = v.isBundle ? (await getBundleParts([v.variantId], order?.storeId).catch(() => null))?.[v.variantId] : undefined;
      const card: Card = {
        id,
        isNew: true,
        variantId: v.variantId,
        title: v.productTitle,
        variantTitle: v.variantTitle && v.variantTitle !== 'Default Title' ? v.variantTitle : null,
        image: v.image,
        unit: parts?.price ?? (Number(v.price) || 0),
        quantity: 1,
        parts: parts ? parts.parts.map((p) => ({ ...p, lines: [] })) : null,
        line: null,
        less: {},
        keep: 'bundle',
        disc: null,
        stock: v.stock ?? null,
        backorder: v.available && v.stock != null && v.stock <= 0,
      };
      setCards((p) => [card, ...p]);
      return id;
    },
    [cards, order?.storeId, setQuantity],
  );

  const search = useCallback(
    async (q: string): Promise<ProductHit[]> => {
      const list = await apiFetch<ProductHit[]>('/shopify/products', {
        params: { query: q, all: '1', ...(order?.storeId ? { storeId: String(order.storeId) } : {}) },
      });
      if (!Array.isArray(list) || !list.length) return [];
      try {
        const av = await getAvailability({ variantGids: list.map((v) => v.variantId), storeId: order?.storeId ?? undefined });
        const by = new Map(av.items.map((x) => [x.variantId, x]));
        return list.map((v) => {
          const st = by.get(v.variantId);
          return st ? { ...v, available: st.sellable, stock: st.tracked ? Math.max(0, st.available) : null } : v;
        });
      } catch {
        return list;
      }
    },
    [order?.storeId],
  );

  const rates = useCallback(async (): Promise<ShippingRate[]> => {
    const a = order?.shippingAddress;
    const r = await apiFetch<ShippingRate[]>('/shopify/shipping-rates', {
      method: 'POST',
      body: {
        lineItems: cards.filter((c) => c.quantity > 0 && c.variantId).map((c) => ({ variantId: c.variantId, quantity: c.quantity })),
        address1: a?.address1 || undefined,
        city: a?.city || undefined,
        countryCode: a?.countryCode || undefined,
        ...(order?.storeId ? { storeId: order.storeId } : {}),
      },
    });
    return Array.isArray(r) ? r : [];
  }, [cards, order]);

  // Money: the store's own answer when it has come, else our estimate.
  const baseTotals = useMemo(() => totals({ cards: base, orderDisc: NO_DISC, shipping: null }), [base]);
  const delta = totals(state).afterDiscount - baseTotals.afterDiscount + (shipping?.amount ?? 0);
  const totalNow = order?.currentTotal ?? baseTotals.afterDiscount + (order?.shipping?.amount ?? 0);
  const collectNow = order?.currentCollect ?? null;
  const money = {
    totalNow,
    total: preview?.total ?? totalNow + (dirty ? delta : 0),
    collectNow,
    collect: preview?.collect ?? (collectNow == null ? null : Math.max(0, collectNow + (dirty ? delta : 0))),
  };

  const problems = useMemo(() => {
    const out: Record<string, { text: string; fix?: { quantity?: number; clearDiscount?: true } }> = {};
    for (const c of cards) {
      const local = cardProblem(c, base);
      if (local) out[c.id] = local;
      else if (preview?.byCard[c.id]) out[c.id] = { text: preview.byCard[c.id] };
    }
    return out;
  }, [cards, base, preview]);

  const empty = cards.length > 0 && cards.every((c) => c.quantity === 0);
  const save = useCallback(() => editOrderItems(orderGid, JSON.parse(key) as ItemChanges), [orderGid, key]);

  return {
    platform,
    loading,
    loadError,
    load,
    order,
    canEdit,
    base,
    cards,
    orderDisc,
    setOrderDisc,
    shipping,
    setShipping,
    dirty,
    checking,
    offline,
    general: preview?.general ?? [],
    problems,
    empty,
    money,
    orderDiscount: totals(state).orderDiscount,
    describe: (fmt: (n: number) => string) => describeChanges(base, state, fmt),
    setQuantity,
    takeOut,
    setKeep: (id: string, keep: Card['keep']) => patch(id, (c) => ({ ...c, keep })),
    setDisc: (id: string, disc: Disc | null) => patch(id, (c) => ({ ...c, disc })),
    restore,
    remove,
    putBack,
    add,
    search,
    rates,
    save,
  };
}
export type ItemEdit = ReturnType<typeof useItemEdit>;
