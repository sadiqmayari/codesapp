'use client';

/**
 * Today for the people who move parcels (new design only):
 * order desk · dispatch lead · packer. Same endpoints their own pages use
 * (Orders board queue + lane counts, load sheets, returns, pack station).
 */
import Link from 'next/link';
import { ChevronRight, FileText, ScanLine, Truck, Undo2 } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { can } from '@/lib/access';
import { zonedDayRange, zonedYMDString } from '@/lib/utils';
import {
  COURIER_LABELS,
  fulfillmentLaneCounts,
  getReturnsHistory,
  listFulfillmentQueue,
  listLoadsheets,
  loadsheetStaging,
  type CourierType,
  type QueueOrder,
} from '@/lib/couriers';
import { packStats } from '@/lib/commissions';
import { isTracked } from '@/lib/roles';
import { getMyToday, type MyToday } from '@/lib/attendance';
import { listTickets } from '@/lib/tickets';
import { A, BOARD, Bars, Card, Failed, Flow, Head, Money, Todo, clockOf, daysSince, num, useLive, useLoaded } from './today-parts';

const ORDER_EVENTS = ['orders.changed'] as const;
const NONE = [] as const;
const courierName = (c: string) => COURIER_LABELS[c as CourierType] ?? c;
const lanesNow = () => fulfillmentLaneCounts();
const todayRange = () => {
  const d = zonedYMDString();
  return zonedDayRange(d, d);
};

function useMods() {
  const { user } = useAuth();
  const mods = user?.company?.modules;
  // No module list on the session (old /auth/me) = allow; the server still checks.
  return { user, has: (k: string) => (mods ? mods[k] === true : true) };
}

function orderHref(o: QueueOrder): string {
  const digits = (o.orderName ?? '').replace(/[^0-9]/g, '');
  return digits ? `/orders/${digits}` : `${BOARD}?lane=unfulfilled&conf=unconfirmed`;
}
function ageText(iso: string | null): string {
  const d = daysSince(iso);
  if (d == null) return '';
  if (d >= 1) return `${d} d`;
  const h = Math.floor((Date.now() - new Date(iso!).getTime()) / 3_600_000);
  return h >= 1 ? `${h} h` : 'new';
}

// ─────────────────────────────────────────────────────────── order desk ──

const firstToConfirm = () => listFulfillmentQueue({ confirmation: 'unconfirmed', sort: 'oldest', pageSize: 4 });
const openTickets = () => listTickets({ status: 'open_any', limit: 1 });

export function DeskToday() {
  const { user, has } = useMods();
  const ticketsOn = has('tickets') && can(user, 'tickets.work', 'chats.all');
  const canBook = has('couriers') && can(user, 'orders.book');
  const lanes = useLoaded(lanesNow);
  const first = useLoaded(firstToConfirm);
  const tickets = useLoaded(openTickets, ticketsOn);
  const reloadAll = () => {
    lanes.reload();
    first.reload();
    tickets.reload();
  };
  useLive(reloadAll, ORDER_EVENTS);

  const l = lanes.data;
  const rows = first.data?.rows ?? [];
  const tc = tickets.data?.counts;

  return (
    <div className="nk-page">
      <Head name={user?.name} />
      <div className="nk-grid">
        <div className="nk-stack">
          <section className="nk-card enter">
            <div className="nk-card-h">
              <h2>Orders to confirm</h2>
              <A href={`${BOARD}?lane=unfulfilled&conf=unconfirmed`}>All</A>
            </div>
            {!lanes.done ? (
              <div className="nk-skel" style={{ height: 120 }} />
            ) : (
              <>
                <div className="nk-hero nkt-hero">{num(l?.toBook.awaiting)}</div>
                <p className="nkt-lead">
                  {l ? (l.toBook.awaiting > 0 ? 'wait for a call or a message before they can ship.' : 'All orders are confirmed.') : 'Could not load the count.'}
                </p>
                {canBook && l && l.toBook.confirmed > 0 && (
                  <Link href={`${BOARD}?lane=unfulfilled&conf=confirmed`} className="nk-btn" style={{ marginTop: 14 }}>
                    <Truck size={21} /> Book {num(l.toBook.confirmed)} confirmed {l.toBook.confirmed === 1 ? 'order' : 'orders'}
                  </Link>
                )}
              </>
            )}
          </section>

          <Card title="Call these first" link={<span className="nk-muted nk-sm">Oldest on top</span>} flush>
            {!first.done ? (
              <div className="nk-empty">
                <div className="nk-skel" style={{ height: 120 }} />
              </div>
            ) : first.failed && rows.length === 0 ? (
              <Failed what="the orders" />
            ) : rows.length === 0 ? (
              <p className="nk-empty">No order waits for a call.</p>
            ) : (
              rows.map((o) => (
                <Link key={o.orderGid} href={orderHref(o)} className="nk-li">
                  <span className="grow">
                    <b className="nk-cut">
                      <span className="nk-code nkt-ord">{o.orderName ?? 'Order'}</span> {o.customerName ?? 'No name'}
                    </b>
                    <small className="nk-cut">
                      {[o.city, o.itemsSummary].filter(Boolean).join(' · ') || 'Open the order'}
                    </small>
                  </span>
                  <span className="nkt-trail">
                    <Money v={o.totalOutstanding ?? o.totalPrice} cur={o.currency} size={21} />
                    {ageText(o.createdAt) && <small className={daysSince(o.createdAt)! >= 1 ? 'nkt-old' : ''}>{ageText(o.createdAt)}</small>}
                  </span>
                  <ChevronRight size={20} />
                </Link>
              ))
            )}
          </Card>
        </div>

        <div className="nk-stack">
          <Flow lanes={l} />
          <Todo
            title="Then"
            loading={!lanes.done}
            items={[
              has('couriers') && {
                n: l?.needsAttention.shipperAdvice,
                tone: 'stop',
                t: 'Answer the couriers',
                s: 'Re-attempt or return: they wait for your word',
                href: `${BOARD}?lane=shipper_advice`,
              },
              { n: l?.needsAttention.addressIssue, tone: 'wait', t: 'Fix an address', s: 'The courier cannot take these yet', href: `${BOARD}?lane=address_issue` },
              ticketsOn && {
                n: tc?.open_any,
                t: 'Open tickets',
                s: tc ? `${num(tc.mine)} are yours, ${num(tc.unassigned)} have no owner` : undefined,
                href: '/tickets',
              },
            ]}
          />
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────── dispatch ──

const sheetsToday = () => listLoadsheets(todayRange());
const returnsToday = () => getReturnsHistory(todayRange());
const SHEET_STATE: Record<string, [string, string]> = {
  ready: ['Ready', 'go'],
  generating: ['Being made', 'wait'],
  processing: ['Being made', 'wait'],
  pending: ['Being made', 'wait'],
  awaiting_pdf: ['Waits for the PDF', 'wait'],
  failed: ['Failed', 'stop'],
};

export function DispatchToday() {
  const { user, has } = useMods();
  const couriers = has('couriers');
  const packOn = has('pack') && can(user, 'orders.pack', 'orders.book');
  const canReturns = can(user, 'orders.returns');
  const lanes = useLoaded(lanesNow);
  const staging = useLoaded(loadsheetStaging, couriers);
  const sheets = useLoaded(sheetsToday, couriers);
  const back = useLoaded(returnsToday);
  const pack = useLoaded(packStats, packOn);
  const reloadAll = () => {
    lanes.reload();
    staging.reload();
    sheets.reload();
    back.reload();
    pack.reload();
  };
  useLive(reloadAll, ORDER_EVENTS);

  const l = lanes.data;
  const st = staging.data;
  const total = st?.totals.total ?? 0;
  const noCn = st ? st.totals.total - st.totals.withTracking : 0;
  const list = (sheets.data ?? []).slice(0, 5);
  const comingBack = l ? l.needsAttention.returned + l.needsAttention.failed : undefined;

  return (
    <div className="nk-page">
      <Head name={user?.name} />
      <div className="nk-grid">
        <div className="nk-stack">
          {couriers && (
            <section className="nk-card enter">
              <div className="nk-card-h">
                <h2>Wait for a load sheet</h2>
                <A href={`${BOARD}?view=dispatch`}>Dispatch</A>
              </div>
              {!staging.done ? (
                <div className="nk-skel" style={{ height: 190 }} />
              ) : !st ? (
                <p className="nk-muted">Could not load the booked parcels. It will try again by itself.</p>
              ) : (
                <>
                  <div className="nk-hero nkt-hero">{num(total)}</div>
                  <p className="nkt-lead">
                    {total > 0 ? 'parcels are booked and wait for a load sheet.' : 'Every booked parcel is on a load sheet.'}
                    {noCn > 0 && <span className="nk-muted"> {num(noCn)} have no tracking number yet.</span>}
                  </p>
                  {st.couriers.length > 0 && (
                    <Bars
                      rows={st.couriers
                        .filter((c) => c.total > 0)
                        .map((c) => ({
                          key: c.courier,
                          label: courierName(c.courier),
                          n: c.total,
                          note: c.oldestDays != null && c.oldestDays >= 1 ? `oldest ${c.oldestDays} d` : null,
                        }))}
                    />
                  )}
                  {total > 0 && can(user, 'orders.dispatch') && (
                    <Link href={`${BOARD}?view=dispatch`} className="nk-btn" style={{ marginTop: 14 }}>
                      <FileText size={21} /> Make load sheets for {num(total)}
                    </Link>
                  )}
                </>
              )}
            </section>
          )}

          {couriers && (
            <Card title="Sheets today" link={<A href={`${BOARD}?view=dispatch`}>All</A>} flush>
              {!sheets.done ? (
                <div className="nk-empty">
                  <div className="nk-skel" style={{ height: 64 }} />
                </div>
              ) : sheets.failed && list.length === 0 ? (
                <Failed what="today's sheets" />
              ) : list.length === 0 ? (
                <p className="nk-empty">No load sheet made today.</p>
              ) : (
                list.map((b) => {
                  const [label, tone] = SHEET_STATE[b.status] ?? [b.status, ''];
                  return (
                    <Link key={b.id} href={`${BOARD}?view=dispatch`} className="nk-li">
                      <span className="nk-count">{b.shipment_count > 999 ? '999+' : b.shipment_count}</span>
                      <span className="grow">
                        <b className="nk-cut">{courierName(b.courier_type)}</b>
                        <small>
                          {clockOf(b.created_at)}
                          {b.courier_loadsheet_id ? ` · ${b.courier_loadsheet_id.split(',')[0]}` : ''}
                        </small>
                      </span>
                      <span className={`nkt-tag ${tone}`}>{label}</span>
                    </Link>
                  );
                })
              )}
            </Card>
          )}

          <Flow lanes={l} />
        </div>

        <div className="nk-stack">
          <Todo
            title="Coming back"
            loading={!lanes.done}
            empty="No parcel is on its way back."
            items={[
              {
                n: comingBack,
                tone: 'wait',
                t: 'Returns to receive',
                s: 'Scan each parcel when it is back in your hands',
                href: canReturns ? `${BOARD}/receive` : `${BOARD}?lane=needs_attention`,
              },
              couriers && {
                n: l?.needsAttention.shipperAdvice,
                tone: 'stop',
                t: 'Couriers want an answer',
                s: 'Re-attempt or return',
                href: `${BOARD}?lane=shipper_advice`,
              },
              { n: l?.needsAttention.addressIssue, tone: 'wait', t: 'Address problems', s: 'Not sent to a courier yet', href: `${BOARD}?lane=address_issue` },
            ]}
          />

          <Card title="Returns received today" link={<A href="/orders/returns">History</A>}>
            {!back.done ? (
              <div className="nk-skel" style={{ height: 44 }} />
            ) : (
              <>
                <div className="nkt-line">
                  <span className="nk-big">{back.data ? num(back.data.totalParcels) : '—'}</span>
                  <span className="nk-muted nk-sm">
                    {back.data
                      ? back.data.days[0]?.couriers.map((c) => `${courierName(c.courier)} ${c.count}`).join(', ') || 'none scanned yet'
                      : 'could not load'}
                  </span>
                </div>
                {canReturns && (
                  <Link href={`${BOARD}/receive`} className="nkt-btn2" style={{ marginTop: 12 }}>
                    <Undo2 size={19} /> Scan a return
                  </Link>
                )}
              </>
            )}
          </Card>

          {packOn && (
            <Card title="Your packing" link={<A href="/orders/pack">Pack</A>}>
              {!pack.done ? (
                <div className="nk-skel" style={{ height: 44 }} />
              ) : (
                <div className="nk-pair">
                  <span>
                    <small>Today</small>
                    <span className="nk-big">{num(pack.data?.packedToday)}</span>
                  </span>
                  <span>
                    <small>This month</small>
                    <span className="nk-big">{num(pack.data?.packedThisMonth)}</span>
                  </span>
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────── packer ──

function dayText(t: MyToday): { head: string; sub: string } {
  if (t.excluded) return { head: 'You are not on the clock', sub: 'Attendance is not kept for you.' };
  const r = t.record;
  if (r?.checkInAt && r.checkOutAt) return { head: `Checked out at ${clockOf(r.checkOutAt)}`, sub: `In at ${clockOf(r.checkInAt)}` };
  if (r?.checkInAt) return { head: `In since ${clockOf(r.checkInAt)}`, sub: r.isLate ? 'Marked late today' : t.flexible ? 'Flexible hours' : `Shift ends ${t.effectiveEnd}` };
  if (r?.status === 'leave') return { head: 'On leave today', sub: 'Enjoy your day.' };
  if (t.dayKind !== 'work') return { head: t.dayKind === 'holiday' ? t.holidayName || 'Holiday' : 'Day off', sub: 'No check-in needed today.' };
  return { head: 'Not checked in yet', sub: t.flexible ? 'Check in when you start.' : `Shift starts ${t.workStart}` };
}

export function PackerToday() {
  const { user, has } = useMods();
  const packOn = has('pack');
  const attOn = isTracked(user);
  const pack = useLoaded(packStats, packOn);
  const mine = useLoaded(getMyToday, attOn);
  const reloadAll = () => {
    pack.reload();
    mine.reload();
  };
  useLive(reloadAll, NONE, 60_000);
  const day = mine.data ? dayText(mine.data) : null;

  return (
    <div className="nk-page">
      <Head name={user?.name} />
      <div className="nk-grid">
        <div className="nk-stack">
          {packOn ? (
            <section className="nk-card enter">
              <div className="nk-card-h">
                <h2>Packed today</h2>
                <A href="/orders/pack">Pack station</A>
              </div>
              {!pack.done ? (
                <div className="nk-skel" style={{ height: 96 }} />
              ) : (
                <>
                  <div className="nk-hero nkt-hero">{num(pack.data?.packedToday)}</div>
                  <p className="nkt-lead">
                    {pack.data ? (
                      <>
                        parcels by you. <span className="nk-muted">{num(pack.data.packedThisMonth)} this month.</span>
                      </>
                    ) : (
                      'Could not load your count.'
                    )}
                  </p>
                </>
              )}
              <Link href="/orders/pack" className="nk-btn" style={{ marginTop: 14 }}>
                <ScanLine size={22} /> Scan a parcel to pack
              </Link>
            </section>
          ) : (
            <Card title="Today">
              <p className="nkt-lead" style={{ marginTop: 0 }}>
                {attOn ? 'Your team chat and your attendance are one tap away.' : 'Your team chat is one tap away.'}
              </p>
            </Card>
          )}

          <Card title="Your work" flush>
            {has('inventory') && (
              <Link href="/inventory/counts" className="nk-li">
                <span className="grow">
                  <b>Stock counts</b>
                  <small>Count a shelf or finish an open count</small>
                </span>
                <ChevronRight size={20} />
              </Link>
            )}
            {has('leaderboard') && (
              <Link href="/performance" className="nk-li">
                <span className="grow">
                  <b>Your results</b>
                  <small>Your place, streak and commission</small>
                </span>
                <ChevronRight size={20} />
              </Link>
            )}
            <Link href="/team-chat" className="nk-li">
              <span className="grow">
                <b>Team chat</b>
                <small>Messages from your team</small>
              </span>
              <ChevronRight size={20} />
            </Link>
          </Card>
        </div>

        <div className="nk-stack">
          {attOn && (
            <Card title="My day" link={<A href="/team-chat?view=attendance">Attendance</A>}>
              {!mine.done ? (
                <div className="nk-skel" style={{ height: 52 }} />
              ) : day ? (
                <>
                  <b className="nkt-strong">{day.head}</b>
                  <p className="nk-muted nk-sm">{day.sub}</p>
                </>
              ) : (
                <p className="nk-muted">Could not load your day.</p>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
