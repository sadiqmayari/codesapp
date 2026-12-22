'use client';

/**
 * Presentational parts of Chats in the NEW design ("parcel slip").
 * They hold no chat state: the inbox keeps ONE logic for both designs and
 * passes in what to show and what to do. Styles: app/design-new-chats.css
 * (`nkc-` classes, all scoped under <html data-design="new">).
 */
import { ChevronRight, FileText, MessageCircle } from 'lucide-react';
import {
  isOrderTrackable,
  orderDisplayStatus,
  orderIsDelivered,
  orderIsReturn,
  type ContactOrder,
  type ContactOrders,
} from '@/lib/contact-orders';

export const ROUTE_STOPS = ['Placed', 'Confirmed', 'Booked', 'On the way', 'Delivered'] as const;
export type RouteTone = 'move' | 'wait' | 'stop' | 'go';

export interface Standing {
  at: number;
  tone: RouteTone;
  back: boolean;
}

/** Where an order stands on the five-stop route line. */
export function orderStanding(o: ContactOrder): Standing {
  const ship = (o.shipmentStatus || '').toLowerCase();
  const ful = (o.fulfillmentStatus || '').toLowerCase();
  if (orderIsReturn(o)) return { at: 3, tone: 'stop', back: true };
  if (o.cancelled) return { at: 0, tone: 'stop', back: false };
  if (orderIsDelivered(o)) return { at: 4, tone: 'go', back: false };
  if (/fail|attempt|issue/.test(ship)) return { at: 3, tone: 'stop', back: false };
  if (/transit|out for|dispatch|arriv/.test(ship)) return { at: 3, tone: 'move', back: false };
  if (ship || (ful && ful !== 'unfulfilled')) return { at: 2, tone: 'move', back: false };
  if (o.manualConfirmedAt || (o.financialStatus || '').toLowerCase() === 'paid') {
    return { at: 1, tone: 'move', back: false };
  }
  return { at: 0, tone: 'wait', back: false };
}

/** The route line: five stops, the same everywhere a parcel shows up. */
export function RouteLine({ at, tone, back, className }: Standing & { className?: string }) {
  const cells: React.ReactNode[] = [];
  for (let i = 0; i < 5; i++) {
    if (i) cells.push(<span key={`s${i}`} data-d={i <= at ? '' : undefined} data-b={back && i > at ? '' : undefined} />);
    cells.push(<i key={i} data-d={i < at ? '' : undefined} data-now={i === at ? '' : undefined} />);
  }
  return (
    <span
      className={`nkc-route${className ? ` ${className}` : ''}`}
      data-tone={at === 4 && !back ? 'go' : tone}
      role="img"
      aria-label={`${ROUTE_STOPS[at]}${back ? ', coming back' : ''}`}
    >
      {cells}
    </span>
  );
}

function moneyOf(amount: number | null, currency: string | null): string | null {
  if (amount == null) return null;
  return `${currency && currency !== 'PKR' ? `${currency} ` : 'Rs '}${Math.round(amount).toLocaleString('en-US')}`;
}

/**
 * The order this chat is about, always in sight under the name.
 * Shows the newest order; the whole strip opens it (same action as the old
 * header chip), "Track" opens the courier timeline when there is one.
 */
export function OrderStrip({
  orders,
  onOpen,
  onTrack,
}: {
  orders: ContactOrders | null;
  onOpen: () => void;
  onTrack: (o: ContactOrder) => void;
}) {
  const o = orders?.orders?.[0];
  if (!orders || !o) return null;
  const st = orderStanding(o);
  const more = (orders.lifetime?.count ?? orders.count) - 1;
  const trackable = isOrderTrackable(o);
  const pay = o.outstanding && o.outstanding > 0 ? moneyOf(o.outstanding, o.currency) : moneyOf(o.total, o.currency);
  return (
    <div className="nkc-ostrip">
      <button type="button" className="nkc-ostrip-b" onClick={onOpen} aria-label={`Open orders, newest ${o.orderName ?? ''}`}>
        <span className="nkc-ostrip-t">
          <span className="nkc-code">{o.orderName ?? 'Order'}</span>
          <span className={`nkc-cut${st.tone === 'stop' ? ' nkc-stop' : ''}`}>{orderDisplayStatus(o)}</span>
          {pay && <span className="nkc-code nkc-ostrip-m">{pay}</span>}
        </span>
        <span className="nkc-ostrip-r">
          <RouteLine {...st} />
          {more > 0 && <small>+{more} more</small>}
        </span>
      </button>
      {trackable ? (
        <button type="button" className="nkc-btn-line" onClick={() => onTrack(o)}>
          Track
        </button>
      ) : (
        <ChevronRight size={20} aria-hidden className="nkc-faint" />
      )}
    </div>
  );
}

/**
 * The composer when you cannot write: a slip that says why in one line and
 * holds the one next step under the tear line.
 */
export function ClosedSlip({
  reason,
  channelName,
  customerFirstName,
  keptText,
  onSendTemplate,
  onCreateOrder,
  onUnblock,
}: {
  reason: 'window' | 'social' | 'blocked';
  channelName: string;
  customerFirstName: string | null;
  keptText?: string;
  /** WhatsApp, window closed: the one next step. */
  onSendTemplate?: () => void;
  onCreateOrder?: () => void;
  onUnblock?: () => void;
}) {
  const who = customerFirstName || 'the customer';
  return (
    <div className="nkc-closed" role="status">
      <div className="nkc-closed-b">
        <span className="nkc-shut" aria-hidden>
          {reason === 'blocked' ? 'Blocked' : 'Closed'}
        </span>
        {reason === 'blocked' ? (
          <p>
            <b>This contact is blocked.</b> Their messages are saved. Unblock to reply.
          </p>
        ) : reason === 'social' ? (
          <p>
            <b>{channelName} lets you answer for 24 hours.</b> You can write here again when {who} writes.
          </p>
        ) : (
          <p>
            <b>The free 24 hours are over.</b> A template opens the chat again. WhatsApp charges for it.
          </p>
        )}
        {keptText && reason !== 'blocked' && (
          <p className="nkc-kept">
            <b>Your text is kept:</b> <span dir="auto">{keptText}</span>
          </p>
        )}
      </div>
      <div className="nkc-closed-s">
        {reason === 'blocked' ? (
          <button type="button" className="nkc-btn-ink" onClick={onUnblock}>
            Unblock
          </button>
        ) : (
          <>
            {onCreateOrder && (
              <button type="button" className="nkc-btn-line" onClick={onCreateOrder}>
                Create order
              </button>
            )}
            {reason === 'window' && onSendTemplate ? (
              <button type="button" className="nkc-btn-go" onClick={onSendTemplate}>
                <FileText size={19} aria-hidden /> Send a template
              </button>
            ) : (
              <span className="nkc-wait-note">
                <MessageCircle size={17} aria-hidden /> Waiting for {who} to write
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
