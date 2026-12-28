'use client';

/**
 * New-design ("parcel slip") view of the public per-order tracking page.
 * It only DRAWS: the page (app/track/[slug]/[orderId]/page.tsx) loads the data,
 * builds the links and the totals and hands them in. Shown only when the
 * store's workspace is on the new design (`design: 'new'` in the response).
 * Styles: app/design-new-tracking.css (nkr- classes, all under .nkr-root —
 * this public page has no <html data-design>).
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, ExternalLink, MapPin, Package, Phone, User } from 'lucide-react';
import { fmtDateTime } from '@/lib/utils';
import { AdSenseScript, AdSenseUnit } from '@/components/ads/adsense-unit';

interface Item {
  title: string;
  variant: string | null;
  qty: number;
  price: string | null;
  image: string | null;
}
interface Checkpoint {
  status: string;
  detail?: string;
  at?: string;
}
interface Delivery {
  courier_name: string;
  status: string;
  tracking_number: string | null;
  courier_url: string | null;
  checkpoints: Checkpoint[];
}
interface Order {
  order_name: string;
  created_at: string;
  currency: string | null;
  items: Item[];
  total_price: number | null;
  total_outstanding: number | null;
  financial_status: string | null;
  fulfillment_status: string | null;
  customer_name: string | null;
  phone: string | null;
  city: string | null;
  address: string | null;
}

export interface TrackOrderNewProps {
  brand: { name: string; logo_url: string | null; whatsapp: string | null };
  order: Order;
  delivery: Delivery | null;
  ads: { client: string; slots: { top: string | null; bottom: string | null } } | null;
  /** Everything below is worked out by the page (one logic for both designs). */
  logo: string | null;
  cod: number | null;
  subtotal: number;
  discount: number;
  extra: number;
  waHref: string | null;
  telHref: string | null;
  money: (v: number | null | undefined, currency: string | null) => string;
  statusLabel: Record<string, string>;
  waIcon: ReactNode;
}

type Tone = 'go' | 'move' | 'wait' | 'bad';
type StopState = 'done' | 'now' | 'todo' | 'bad';
interface Stop {
  label: string;
  state: StopState;
  date: string;
}
interface Route {
  stops: Stop[];
  tone: Tone;
  title: string;
  sub: string | null;
}

const STOPS = ['Placed', 'Confirmed', 'Booked', 'On the way', 'Delivered'];
const DAY = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

function day(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : DAY.format(d);
}

/** Stops + the one current state, from the same fields the old page shows. */
function routeOf(order: Order, delivery: Delivery | null, statusLabel: Record<string, string>): Route {
  const cps = delivery?.checkpoints ?? [];
  const firstAt = day(cps.find((c) => day(c.at))?.at);
  const lastAt = day([...cps].reverse().find((c) => day(c.at))?.at);
  const city = order.city?.trim() || null;
  const s = delivery?.status ?? null;

  let reached = 0; // index in STOPS of the stop the parcel is at
  let tone: Tone = 'wait';
  let title = 'We have your order';
  let sub: string | null = 'It will be packed and handed to the courier soon.';
  let branch: string | null = null; // red stop that replaces the rest of the line

  if (!delivery) {
    if (order.fulfillment_status === 'fulfilled') {
      reached = 3;
      tone = 'move';
      title = 'Your order has been sent';
      sub = 'Tracking updates are not available for this order yet.';
    }
  } else if (s === 'pending' || s === 'address_issue') {
    reached = 1;
    title = 'Your order is being prepared';
    sub = 'It will be handed to the courier soon.';
  } else if (s === 'booked' || s === 'ready_for_pickup') {
    reached = 2;
    tone = 'move';
    title = 'Packed and booked';
    sub = `Waiting for ${delivery.courier_name} to collect the parcel.`;
  } else if (s === 'picked_up' || s === 'in_transit') {
    reached = 3;
    tone = 'move';
    title = city ? `On the way to ${city}` : 'On the way to you';
    sub = `${delivery.courier_name} has your parcel.`;
  } else if (s === 'out_for_delivery') {
    reached = 3;
    tone = 'move';
    title = 'Out for delivery';
    sub = 'The rider is bringing your parcel. Keep your phone near you.';
  } else if (s === 'delivered') {
    reached = 4;
    tone = 'go';
    title = lastAt ? `Delivered on ${lastAt}` : 'Delivered';
    sub = null;
  } else if (s === 'attempted') {
    reached = 3;
    tone = 'wait';
    title = 'The courier tried to deliver but could not';
    sub = 'They will try again. Keep your phone near you.';
  } else if (s === 'failed') {
    reached = 3;
    tone = 'bad';
    branch = 'Not delivered';
    title = 'The delivery did not go through';
    sub = 'The parcel is going back to the store.';
  } else if (s === 'returned') {
    reached = 3;
    tone = 'bad';
    branch = 'Returned';
    title = 'This parcel went back to the store';
    sub = null;
  } else if (s === 'cancelled') {
    reached = 2;
    tone = 'bad';
    branch = 'Cancelled';
    title = 'This shipment was cancelled';
    sub = null;
  } else {
    // A status this page has no words for: show it as the old page does.
    reached = 2;
    tone = 'move';
    title = (s && statusLabel[s]) || s || 'In progress';
    sub = null;
  }

  const dateOf = (i: number): string => {
    if (i === 0) return day(order.created_at);
    if (i === 2 && reached >= 2) return firstAt;
    if (i === reached && i >= 3 && !branch) return lastAt;
    return '';
  };

  const stops: Stop[] = [];
  const last = branch ? reached : STOPS.length - 1;
  for (let i = 0; i <= last; i++) {
    const state: StopState = i < reached || (i === reached && (branch || reached === 4)) ? 'done' : i === reached ? 'now' : 'todo';
    stops.push({ label: STOPS[i], state, date: dateOf(i) });
  }
  if (branch) stops.push({ label: branch, state: 'bad', date: lastAt });
  return { stops, tone, title, sub };
}

export function TrackOrderNew(p: TrackOrderNewProps) {
  const { brand, order, delivery, ads, logo, cod, subtotal, discount, extra, waHref, telHref, money, statusLabel, waIcon } = p;
  const route = routeOf(order, delivery, statusLabel);
  const s = delivery?.status ?? null;
  const closed = s === 'failed' || s === 'returned' || s === 'cancelled';

  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* nothing more to try */ }
      ta.remove();
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  // What the customer pays, from the same two numbers the old page shows.
  const pay: { label: string; value: string; stamp?: boolean } =
    cod != null
      ? { label: closed || s === 'delivered' ? 'Cash on delivery' : 'Collect', value: money(cod, order.currency) }
      : order.total_outstanding != null && !closed
        ? { label: money(order.total_price, order.currency), value: 'Paid', stamp: true }
        : { label: 'Order total', value: money(order.total_price, order.currency) };

  const cps = delivery ? [...delivery.checkpoints].reverse() : [];

  return (
    <div className="nkr-root">
      <header className="nkr-top">
        <div className="nkr-top-in">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={brand.name} className="nkr-logo" />
          ) : (
            <div className="nkr-logo nkr-logo-none">{brand.name.charAt(0).toUpperCase()}</div>
          )}
          <div className="nkr-brand">{brand.name}</div>
          {(waHref || telHref) && (
            <div className="nkr-top-acts">
              {waHref && (
                <a href={waHref} target="_blank" rel="noopener noreferrer" className="nkr-btn nkr-btn-go" aria-label="Chat on WhatsApp">
                  {waIcon}
                  <span className="nkr-btn-t">Chat</span>
                </a>
              )}
              {telHref && (
                <a href={telHref} className="nkr-btn" aria-label="Call the store">
                  <Phone size={18} />
                  <span className="nkr-btn-t">Call</span>
                </a>
              )}
            </div>
          )}
        </div>
      </header>

      {ads && <AdSenseScript client={ads.client} />}

      <main className="nkr-main">
        <div className="nkr-col">
          {/* The slip: who, what, where, the route, and under the tear the one state. */}
          <div className="nkr-slip-wrap">
            <section className="nkr-slip" aria-label="Order summary">
              <div className="nkr-slip-head">
                <div className="nkr-min">
                  <div className="nkr-cap">Order</div>
                  <h1 className="nkr-code nkr-no">{order.order_name}</h1>
                </div>
                <div className={pay.stamp ? 'nkr-pay nkr-pay-paid' : 'nkr-pay'}>
                  {pay.stamp ? (
                    <>
                      <div className="nkr-code nkr-stamp">{pay.value}</div>
                      <div className="nkr-cap">{pay.label}</div>
                    </>
                  ) : (
                    <>
                      <div className="nkr-cap">{pay.label}</div>
                      <div className="nkr-code nkr-amt">{pay.value}</div>
                    </>
                  )}
                </div>
              </div>

              <div className="nkr-meta">
                {order.city && (
                  <div className="nkr-min">
                    <div className="nkr-cap">To</div>
                    <div className="nkr-code nkr-city">{order.city}</div>
                  </div>
                )}
                <div className="nkr-min nkr-meta-r">
                  <div className="nkr-cap">Placed</div>
                  <div className="nkr-meta-v">{fmtDateTime(order.created_at)}</div>
                </div>
              </div>

              <ol className="nkr-route" style={{ gridTemplateColumns: `repeat(${route.stops.length}, minmax(0, 1fr))` }}>
                {route.stops.map((st, i) => (
                  <li key={i} className="nkr-stop" data-state={st.state} data-tone={st.state === 'now' ? route.tone : undefined}>
                    <b>{st.label}</b>
                    {st.date && <span>{st.date}</span>}
                  </li>
                ))}
              </ol>

              <div className="nkr-stub" data-tone={route.tone}>
                <div className="nkr-cap">Right now</div>
                <p className="nkr-state">{route.title}</p>
                {route.sub && <p className="nkr-state-sub">{route.sub}</p>}
              </div>
            </section>
          </div>

          {ads?.slots.top && <AdSenseUnit client={ads.client} slot={ads.slots.top} />}

          {/* Courier, tracking number, and what the courier has said so far. */}
          <section className="nkr-card">
            <h2 className="nkr-h">Tracking</h2>
            {delivery?.tracking_number && (
              <div className="nkr-cn">
                <div className="nkr-min">
                  <div className="nkr-cap">{delivery.courier_name}</div>
                  <div className="nkr-code nkr-cn-no">{delivery.tracking_number}</div>
                </div>
                <button type="button" className="nkr-btn" onClick={() => copy(delivery.tracking_number as string)}>
                  {copied ? <Check size={18} /> : <Copy size={18} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}

            {cps.length > 0 ? (
              <ol className="nkr-log">
                {cps.map((c, i) => (
                  <li key={i} className={i === 0 ? 'nkr-log-i nkr-log-now' : 'nkr-log-i'}>
                    <p className="nkr-log-s">{c.status}</p>
                    {c.detail && <p className="nkr-log-d">{c.detail}</p>}
                    {c.at && <p className="nkr-log-t">{fmtDateTime(c.at)}</p>}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="nkr-none">No tracking updates yet.</p>
            )}

            {delivery?.courier_url && (
              <a href={delivery.courier_url} target="_blank" rel="noopener noreferrer" className="nkr-btn nkr-btn-wide">
                <span>{cps.length > 0 ? 'Open on courier portal' : 'Track on courier portal'}</span>
                <ExternalLink size={16} />
              </a>
            )}
          </section>

          {ads?.slots.bottom && <AdSenseUnit client={ads.client} slot={ads.slots.bottom} />}
        </div>

        <div className="nkr-col">
          <section className="nkr-card">
            <h2 className="nkr-h">Items</h2>
            <ul className="nkr-items">
              {order.items.map((it, i) => (
                <li key={i} className="nkr-item">
                  {it.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.image} alt="" className="nkr-thumb" />
                  ) : (
                    <div className="nkr-thumb nkr-thumb-none"><Package size={18} /></div>
                  )}
                  <div className="nkr-item-m">
                    <div className="nkr-item-t">{it.title}</div>
                    {it.variant && <div className="nkr-item-v">{it.variant}</div>}
                    <div className="nkr-item-v">Qty {it.qty}</div>
                  </div>
                  {it.price != null && (
                    <div className="nkr-item-p">
                      <div className="nkr-code nkr-item-a">{money(Number(it.price) * (Number(it.qty) || 1), order.currency)}</div>
                      {(Number(it.qty) || 1) > 1 && (
                        <div className="nkr-item-v">{money(Number(it.price), order.currency)} × {it.qty}</div>
                      )}
                    </div>
                  )}
                </li>
              ))}
              {order.items.length === 0 && <li className="nkr-none">No items listed.</li>}
            </ul>

            <dl className="nkr-sum">
              {(discount > 0 || extra > 0) && (
                <div><dt>Subtotal</dt><dd>{money(subtotal, order.currency)}</dd></div>
              )}
              {discount > 0 && (
                <div><dt>Discount</dt><dd>−{money(discount, order.currency)}</dd></div>
              )}
              {extra > 0 && (
                <div><dt>Shipping &amp; charges</dt><dd>{money(extra, order.currency)}</dd></div>
              )}
              <div className="nkr-sum-total"><dt>Order total</dt><dd className="nkr-code">{money(order.total_price, order.currency)}</dd></div>
              {cod != null && (
                <div className="nkr-sum-cod"><dt>Cash to pay on delivery</dt><dd className="nkr-code">{money(cod, order.currency)}</dd></div>
              )}
            </dl>
          </section>

          {(order.customer_name || order.phone || order.address || order.city) && (
            <section className="nkr-card">
              <h2 className="nkr-h">Contact details</h2>
              <dl className="nkr-who">
                {order.customer_name && (
                  <div>
                    <User size={18} aria-hidden="true" />
                    <div className="nkr-min"><dt>Name</dt><dd>{order.customer_name}</dd></div>
                  </div>
                )}
                {order.phone && (
                  <div>
                    <Phone size={18} aria-hidden="true" />
                    <div className="nkr-min">
                      <dt>Number</dt>
                      <dd><a href={`tel:${order.phone.replace(/[^\d+]/g, '')}`}>{order.phone}</a></dd>
                    </div>
                  </div>
                )}
                {(order.address || order.city) && (
                  <div>
                    <MapPin size={18} aria-hidden="true" />
                    <div className="nkr-min"><dt>Address</dt><dd>{order.address || order.city}</dd></div>
                  </div>
                )}
              </dl>
            </section>
          )}
        </div>

        <p className="nkr-foot">Powered by CodesApp</p>
      </main>
    </div>
  );
}
