'use client';

/**
 * Today for finance, HR and the content / PR people (new design only).
 * Same endpoints their own pages use (courier payments + statements,
 * attendance board + requests, content board, PR lists).
 */
import Link from 'next/link';
import { ChevronRight, Upload } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { zonedMonthString, zonedYMDString } from '@/lib/utils';
import {
  COURIER_LABELS,
  getCourierPendingPayments,
  getCourierShortfalls,
  getPrepaidPayments,
  listCourierInvoices,
  type CourierInvoice,
  type CourierType,
  type ReceivableAging,
} from '@/lib/couriers';
import { LEAVE_TYPE_LABELS, getLeaveRequests, getTodayBoard, type LeaveRequest, type TodayPerson } from '@/lib/attendance';
import { listContent, type ContentItem } from '@/lib/content';
import { listPrChats, listPrOrders, listSubmissions } from '@/lib/pr';
import { A, Card, Failed, Head, Money, Todo, clockOf, dayOf, daysSince, num, short, sym, useLive, useLoaded } from './today-parts';

const courierName = (c: string) => COURIER_LABELS[c as CourierType] ?? c;
const NONE = [] as const;

function useMods() {
  const { user } = useAuth();
  const mods = user?.company?.modules;
  return { user, has: (k: string) => (mods ? mods[k] === true : true) };
}

// ────────────────────────────────────────────────────────────── finance ──

const AGES: [keyof ReceivableAging, string][] = [
  ['d0_15', '0 to 15 days'],
  ['d16_30', '16 to 30'],
  ['d31_60', '31 to 60'],
  ['d60plus', 'Over 60'],
];
function Ages({ aging, cur }: { aging: ReceivableAging; cur: string | null }) {
  const total = AGES.reduce((a, [k]) => a + Math.max(0, aging[k]), 0);
  if (total <= 0) return null;
  return (
    <div className="nkt-split" style={{ marginTop: 12 }}>
      <div className="nkt-split-bar" role="img" aria-label="Money owed by age">
        {AGES.map(([k], i) => (aging[k] > 0 ? <i key={k} className={`a${i}`} style={{ flexGrow: aging[k] }} /> : null))}
      </div>
      <ul>
        {AGES.map(([k, label], i) =>
          aging[k] > 0 ? (
            <li key={k}>
              <i className={`a${i}`} />
              <span>{label}</span>
              <b className="nk-code">
                {sym(cur)} {short(aging[k])}
              </b>
            </li>
          ) : null,
        )}
      </ul>
    </div>
  );
}

const INVOICE_STATE: Record<CourierInvoice['status'], [string, string]> = {
  parsed: ['To check', 'wait'],
  applying: ['Being applied', 'wait'],
  failed: ['Failed', 'stop'],
  applied: ['Applied', 'go'],
};
const FINANCE_EVENTS = ['orders.changed'] as const;
const shortfallsNow = () => getCourierShortfalls();

export function FinanceToday() {
  const { user, has } = useMods();
  const on = has('couriers');
  const owed = useLoaded(getCourierPendingPayments, on);
  const shorts = useLoaded(shortfallsNow, on);
  const invoices = useLoaded(listCourierInvoices, on);
  const prepaid = useLoaded(getPrepaidPayments, on);
  const reloadAll = () => {
    owed.reload();
    shorts.reload();
    invoices.reload();
    prepaid.reload();
  };
  useLive(reloadAll, FINANCE_EVENTS, 120_000);

  const all = (invoices.data ?? []).filter((i) => !i.isRollup);
  const open = all.filter((i) => i.status !== 'applied');
  const month = zonedMonthString();
  const applied = all.filter((i) => i.status === 'applied' && i.appliedAt && zonedMonthString(new Date(i.appliedAt)) === month);
  const got = applied.reduce((a, i) => a + (i.netPayable ?? 0), 0);
  const notPosted = all.filter((i) => i.status === 'applied' && !i.erpPostedAt).length;
  const o = owed.data;
  const cur = o?.currency ?? shorts.data?.currency ?? null;
  const oldest = o ? [...o.couriers].filter((c) => c.oldestDays != null && c.receivable > 0).sort((a, b) => (b.oldestDays ?? 0) - (a.oldestDays ?? 0))[0] : undefined;
  const sf = shorts.data;
  const worst = sf ? [...sf.couriers].sort((a, b) => b.total - a.total)[0] : undefined;
  const pp = prepaid.data;

  if (!on) {
    return (
      <div className="nk-page">
        <Head name={user?.name} />
        <Card title="Payouts">
          <p className="nkt-lead" style={{ marginTop: 0 }}>
            Couriers are not switched on for this workspace, so there is no courier money to check yet.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="nk-page">
      <Head name={user?.name} />
      <div className="nk-grid">
        <div className="nk-stack">
          <Card title="Check these" link={<A href="/finance">Payouts</A>} flush>
            {!invoices.done ? (
              <div className="nk-empty">
                <div className="nk-skel" style={{ height: 120 }} />
              </div>
            ) : invoices.failed && all.length === 0 ? (
              <Failed what="the statements" />
            ) : open.length === 0 ? (
              <p className="nk-empty">No statement waits to be checked.</p>
            ) : (
              open.slice(0, 5).map((i) => {
                const [label, tone] = INVOICE_STATE[i.status];
                return (
                  <Link key={i.id} href="/finance" className="nk-li">
                    <span className="grow">
                      <b className="nk-cut">
                        {courierName(i.courierType)} {i.invoiceNumber ? <span className="nk-code nkt-ord">{i.invoiceNumber}</span> : null}
                      </b>
                      <small className="nk-cut">
                        {num(i.totalRows)} parcels · uploaded {dayOf(i.createdAt)}
                      </small>
                    </span>
                    <span className="nkt-trail">
                      <Money v={i.netPayable} cur={i.currency} size={21} />
                      <small className={`nkt-tag ${tone}`}>{label}</small>
                    </span>
                    <ChevronRight size={20} />
                  </Link>
                );
              })
            )}
            <div className="nkt-pad">
              <Link href="/finance" className="nk-btn">
                <Upload size={21} /> Upload a statement
              </Link>
            </div>
          </Card>

          <Card title="Paid short" link={<A href="/finance">{sf && sf.totals.count > 0 ? `All ${num(sf.totals.count)}` : 'Open'}</A>}>
            {!shorts.done ? (
              <div className="nk-skel" style={{ height: 70 }} />
            ) : !sf ? (
              <p className="nk-muted">Could not load. It will try again by itself.</p>
            ) : sf.totals.count === 0 ? (
              <p>
                <b>Nothing is paid short.</b> <span className="nk-muted">Every statement line matched.</span>
              </p>
            ) : (
              <>
                <div className="nkt-line">
                  <span style={{ color: 'var(--nk-stop-text)' }}>
                    <Money v={sf.totals.total} cur={sf.currency} size={42} />
                  </span>
                  <span className="nk-muted nk-sm">{num(sf.totals.count)} parcels</span>
                </div>
                {worst && (
                  <p style={{ marginTop: 8, fontSize: 15 }}>
                    {courierName(worst.courier)} paid {sym(sf.currency)} {num(worst.total)} too little on <b>{num(worst.count)} parcels</b>.
                  </p>
                )}
              </>
            )}
          </Card>
        </div>

        <div className="nk-stack">
          <Card title="Cash with couriers" link={<A href="/finance">See all</A>}>
            {!owed.done ? (
              <div className="nk-skel" style={{ height: 110 }} />
            ) : !o ? (
              <p className="nk-muted">Could not load. It will try again by itself.</p>
            ) : (
              <>
                <div className="nkt-line">
                  <Money v={o.totals.receivable} cur={cur} size={42} />
                  <span className="nk-muted nk-sm">{num(o.totals.receivableCount)} parcels</span>
                </div>
                <Ages aging={o.totals.aging} cur={cur} />
                {oldest && (oldest.oldestDays ?? 0) > 0 && (
                  <p style={{ marginTop: 12, fontSize: 15 }}>
                    {courierName(oldest.courier)} owes the oldest: {sym(cur)} {num(oldest.receivable)}, waiting <b>{oldest.oldestDays} days</b>.
                  </p>
                )}
                {o.totals.inTransitCount > 0 && (
                  <p className="nk-muted nk-sm" style={{ marginTop: 6 }}>
                    {num(o.totals.inTransitCount)} more parcels are still on the way ({sym(cur)} {short(o.totals.inTransitExpected)}).
                  </p>
                )}
              </>
            )}
          </Card>

          <Card title="Paid before delivery" link={<A href="/finance">Open</A>}>
            {!prepaid.done ? (
              <div className="nk-skel" style={{ height: 56 }} />
            ) : !pp ? (
              <p className="nk-muted">Could not load. It will try again by itself.</p>
            ) : (
              <div className="nk-pair">
                <span>
                  <small>Cards, delivered</small>
                  <Money v={pp.cardPayments.deliveredValue} cur={pp.cardPayments.currency ?? cur} size={28} />
                  <small>{num(pp.cardPayments.deliveredCount)} parcels to match</small>
                </span>
                <span>
                  <small>Bank transfer, delivered</small>
                  <Money v={pp.bankDeposit.deliveredValue} cur={pp.bankDeposit.currency ?? cur} size={28} />
                  <small>{num(pp.bankDeposit.deliveredCount)} parcels to match</small>
                </span>
              </div>
            )}
          </Card>

          <Card title="This month">
            {!invoices.done ? (
              <div className="nk-skel" style={{ height: 56 }} />
            ) : (
              <>
                <div className="nkt-line">
                  <Money v={got} cur={cur} size={34} />
                  <span className="nk-muted nk-sm">
                    from {num(applied.length)} applied {applied.length === 1 ? 'statement' : 'statements'}
                  </span>
                </div>
                {notPosted > 0 && (
                  <p style={{ marginTop: 8, fontSize: 15 }}>
                    <b>{num(notPosted)}</b> applied {notPosted === 1 ? 'statement is' : 'statements are'} not marked as posted yet.
                  </p>
                )}
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────── HR ──

const HR_EVENTS = ['attendance.changed', 'attendance.late', 'attendance.auto_checkout'] as const;
const pendingRequests = () => getLeaveRequests('pending');
const ATT = '/team-chat?view=attendance';

function requestLine(r: LeaveRequest): string {
  if (r.kind === 'correction') return `Fix a day · ${dayOf(r.fromDate)}`;
  const type = r.leaveType ? LEAVE_TYPE_LABELS[r.leaveType] : 'Leave';
  return `${type} leave · ${r.fromDate === r.toDate ? dayOf(r.fromDate) : `${dayOf(r.fromDate)} to ${dayOf(r.toDate)}`}`;
}
function PersonRows({ people, line }: { people: TodayPerson[]; line: (p: TodayPerson) => string }) {
  return (
    <>
      {people.map((p) => (
        <Link key={p.userId} href={`${ATT}&tab=today`} className="nk-li">
          <span className="nk-av" style={{ width: 40, height: 40, fontSize: 16 }}>
            {p.name?.[0]?.toUpperCase() ?? '?'}
          </span>
          <span className="grow">
            <b className="nk-cut">{p.name}</b>
            <small className="nk-cut">{line(p)}</small>
          </span>
          <ChevronRight size={20} />
        </Link>
      ))}
    </>
  );
}

export function HrToday() {
  const { user, has } = useMods();
  const on = has('attendance');
  const board = useLoaded(getTodayBoard, on);
  const reqs = useLoaded(pendingRequests, on);
  const reloadAll = () => {
    board.reload();
    reqs.reload();
  };
  useLive(reloadAll, HR_EVENTS);

  const people = board.data?.people ?? [];
  const lane = (k: TodayPerson['lane']) => people.filter((p) => p.lane === k);
  const late = lane('late');
  const notIn = lane('not_in');
  const working = lane('in').length + late.length;
  const tracked = people.filter((p) => p.lane !== 'off').length;
  const refused = people.filter((p) => p.refused).length;
  const list = reqs.data ?? [];

  if (!on) {
    return (
      <div className="nk-page">
        <Head name={user?.name} />
        <Card title="Team">
          <p className="nkt-lead" style={{ marginTop: 0 }}>
            Attendance is not switched on for this workspace.
          </p>
          <Link href="/settings/team" className="nkt-btn2" style={{ marginTop: 12 }}>
            Open the people list
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="nk-page">
      <Head name={user?.name} />
      <div className="nk-grid">
        <div className="nk-stack">
          <section className="nk-card enter">
            <div className="nk-card-h">
              <h2>{board.data?.holidayName ? `Holiday: ${board.data.holidayName}` : 'Working now'}</h2>
              <A href={`${ATT}&tab=today`}>Team today</A>
            </div>
            {!board.done ? (
              <div className="nk-skel" style={{ height: 150 }} />
            ) : !board.data ? (
              <p className="nk-muted">Could not load the team. It will try again by itself.</p>
            ) : (
              <>
                <div className="nk-hero nkt-hero">
                  {num(working)}
                  <small>of {num(tracked)}</small>
                </div>
                <div className="nk-pair" style={{ marginTop: 14 }}>
                  <span>
                    <small>Came late</small>
                    <span className="nk-big" style={late.length ? { color: 'var(--nk-wait-text)' } : undefined}>
                      {num(late.length)}
                    </span>
                  </span>
                  <span>
                    <small>Not in yet</small>
                    <span className="nk-big">{num(notIn.length)}</span>
                  </span>
                  <span>
                    <small>Absent</small>
                    <span className="nk-big" style={lane('absent').length ? { color: 'var(--nk-stop-text)' } : undefined}>
                      {num(lane('absent').length)}
                    </span>
                  </span>
                  <span>
                    <small>On leave</small>
                    <span className="nk-big">{num(lane('leave').length)}</span>
                  </span>
                </div>
              </>
            )}
          </section>

          {late.length > 0 && (
            <Card title="Came late" flush>
              <PersonRows
                people={late.slice(0, 6)}
                line={(p) => `In at ${clockOf(p.checkInAt)}${p.lateByMin > 0 ? ` · ${p.lateByMin} min late` : ''} · shift ${p.start}`}
              />
            </Card>
          )}
          {notIn.length > 0 && (
            <Card title="Not in yet" link={notIn.length > 6 ? <A href={`${ATT}&tab=today`}>All {notIn.length}</A> : undefined} flush>
              <PersonRows people={notIn.slice(0, 6)} line={(p) => (p.flexible ? 'Flexible hours' : `Shift starts ${p.start}`)} />
            </Card>
          )}
        </div>

        <div className="nk-stack">
          <Card title="Requests" link={<A href={`${ATT}&tab=requests`}>{list.length > 0 ? `All ${list.length}` : 'Open'}</A>} flush>
            {!reqs.done ? (
              <div className="nk-empty">
                <div className="nk-skel" style={{ height: 64 }} />
              </div>
            ) : reqs.failed && list.length === 0 ? (
              <Failed what="the requests" />
            ) : list.length === 0 ? (
              <p className="nk-empty">No request waits for an answer.</p>
            ) : (
              list.slice(0, 5).map((r) => {
                const age = daysSince(r.createdAt);
                return (
                  <Link key={r.id} href={`${ATT}&tab=requests`} className="nk-li">
                    <span className="grow">
                      <b className="nk-cut">{r.userName ?? 'Team member'}</b>
                      <small className="nk-cut">{requestLine(r)}</small>
                    </span>
                    {age != null && age >= 1 && <span className={`nk-wt ${age >= 3 ? 'stop' : ''}`}>{age} d</span>}
                    <ChevronRight size={20} />
                  </Link>
                );
              })
            )}
          </Card>

          <Todo
            title="Worth a look"
            loading={!board.done}
            empty="Nothing unusual today."
            items={[
              { n: refused, tone: 'stop', t: 'Check-ins were refused', s: 'Outside the office or no location', href: `${ATT}&tab=today` },
              {
                n: people.filter((p) => p.autoClosedYesterday).length,
                tone: 'wait',
                t: 'Forgot to check out yesterday',
                s: 'The day was closed for them',
                href: `${ATT}&tab=grid`,
              },
            ]}
          />

          <Card title="Go to" flush>
            <Link href="/settings/team" className="nk-li">
              <span className="grow">
                <b>People</b>
                <small>Add a person, change hours or rights</small>
              </span>
              <ChevronRight size={20} />
            </Link>
            {has('payroll') && (
              <Link href={`${ATT}&tab=payroll`} className="nk-li">
                <span className="grow">
                  <b>Payroll</b>
                  <small>This month&apos;s payslips</small>
                </span>
                <ChevronRight size={20} />
              </Link>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────── content and PR ──

const MANAGE = ['creative_executive', 'social_media_executive', 'content_manager'];
const PR_ROLES = ['creative_executive', 'social_media_executive', 'pr_manager'];
const allContent = () => listContent();
const newApplications = () => listSubmissions({ status: 'new', limit: 1 });
const approvedApplications = () => listSubmissions({ status: 'approved', limit: 1 });
const isToday = (iso: string | null) => !!iso && zonedYMDString(new Date(iso)) === zonedYMDString();
const isPast = (iso: string | null) => !!iso && new Date(iso).getTime() < Date.now();
const kindOf = (c: ContentItem) => {
  const t = c.media_type ?? c.planned_media_type;
  return [t === 'video' ? 'Video' : t === 'image' ? 'Photo' : null, c.platform].filter(Boolean).join(' · ');
};

function ContentRows({ items, line }: { items: ContentItem[]; line: (c: ContentItem) => string }) {
  return (
    <>
      {items.map((c) => (
        <Link key={c.id} href={`/content/${c.id}`} className="nk-li">
          <span className="grow">
            <b className="nk-cut">{c.title}</b>
            <small className="nk-cut">{line(c)}</small>
          </span>
          {c.deadline && isPast(c.deadline) && c.status !== 'published' && c.status !== 'approved' && <span className="nk-wt stop">late</span>}
          <ChevronRight size={20} />
        </Link>
      ))}
    </>
  );
}

export function ContentToday() {
  const { user, has } = useMods();
  const role = user?.role ?? '';
  const contentOn = has('content') && role !== 'pr_manager';
  const prOn = has('pr') && PR_ROLES.includes(role);
  const manages = MANAGE.includes(role);
  const content = useLoaded(allContent, contentOn);
  const fresh = useLoaded(newApplications, prOn);
  const approved = useLoaded(approvedApplications, prOn);
  const prOrders = useLoaded(listPrOrders, prOn);
  const chats = useLoaded(listPrChats, prOn);
  const reloadAll = () => {
    content.reload();
    fresh.reload();
    approved.reload();
    prOrders.reload();
    chats.reload();
  };
  useLive(reloadAll, NONE, 120_000);

  const items = content.data ?? [];
  const by = (...s: ContentItem['status'][]) => items.filter((c) => s.includes(c.status));
  const mine = items.filter((c) => c.assignee_user_id === user?.id);
  const review = by('in_review', 'uploaded').sort((a, b) => a.updated_at.localeCompare(b.updated_at));
  const todo = (manages ? items : mine)
    .filter((c) => c.status === 'needs_changes' || c.status === 'planned')
    .sort((a, b) => (a.status === b.status ? (a.deadline ?? '9').localeCompare(b.deadline ?? '9') : a.status === 'needs_changes' ? -1 : 1));
  const overdue = todo.filter((c) => isPast(c.deadline)).length;
  const goOut = items.filter((c) => c.status !== 'published' && isToday(c.scheduled_publish_at)).length;
  const myWaiting = mine.filter((c) => c.status === 'in_review' || c.status === 'uploaded').length;

  const orders = (prOrders.data ?? []).filter((o) => !o.cancelled);
  const noVideo = orders.filter((o) => o.shipmentStatus === 'delivered' && o.videosDelivered < (o.videosPromised ?? 1)).length;
  const onWay = orders.filter((o) => o.shipmentStatus && !['delivered', 'returned', 'cancelled', 'failed'].includes(o.shipmentStatus)).length;
  const unread = (chats.data ?? []).reduce((a, c) => a + (c.unread > 0 ? 1 : 0), 0);
  const todoLine = (c: ContentItem) =>
    c.status === 'needs_changes'
      ? `Change asked${c.review_feedback ? `: ${c.review_feedback}` : ''}`
      : [kindOf(c), c.deadline ? `due ${dayOf(c.deadline)}` : 'no date'].filter(Boolean).join(' · ');

  if (!contentOn && !prOn) {
    return (
      <div className="nk-page">
        <Head name={user?.name} />
        <Card title="Your board">
          <p className="nkt-lead" style={{ marginTop: 0 }}>
            Content and PR are not switched on for this workspace yet.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="nk-page">
      <Head name={user?.name} />
      <div className="nk-grid">
        <div className="nk-stack">
          {contentOn && manages && (
            <Card title="Waits for your yes" link={<A href="/content">Board</A>} flush>
              {!content.done ? (
                <div className="nk-empty">
                  <div className="nk-skel" style={{ height: 120 }} />
                </div>
              ) : content.failed && items.length === 0 ? (
                <Failed what="the board" />
              ) : review.length === 0 ? (
                <p className="nk-empty">Nothing waits for a review.</p>
              ) : (
                <ContentRows
                  items={review.slice(0, 5)}
                  line={(c) => [kindOf(c), `sent ${dayOf(c.updated_at)}`].filter(Boolean).join(' · ')}
                />
              )}
            </Card>
          )}

          {contentOn && (
            <Card
              title={manages ? 'Still to make' : 'Waits on you'}
              link={todo.length > 5 ? <A href="/content">All {todo.length}</A> : <A href="/content">Board</A>}
              flush
            >
              {!content.done ? (
                <div className="nk-empty">
                  <div className="nk-skel" style={{ height: 120 }} />
                </div>
              ) : content.failed && items.length === 0 ? (
                <Failed what="the board" />
              ) : todo.length === 0 ? (
                <p className="nk-empty">{manages ? 'Nothing is planned or sent back.' : 'Nothing waits on you right now.'}</p>
              ) : (
                <ContentRows items={todo.slice(0, 5)} line={todoLine} />
              )}
              {!manages && (
                <div className="nkt-pad">
                  <Link href="/content" className="nk-btn">
                    <Upload size={21} /> Upload a photo or video
                  </Link>
                </div>
              )}
            </Card>
          )}

          {!contentOn && prOn && (
            <Todo
              title="Waiting for you"
              loading={!fresh.done && !chats.done}
              items={[
                { n: unread, tone: 'wait', t: 'Creators wrote to you', s: 'Open their chats', href: '/pr' },
                { n: fresh.data?.total, t: 'Applications to review', s: 'Say yes or no', href: '/pr' },
                { n: approved.data?.total, t: 'Parcels to send', s: 'Approved, nothing sent yet', href: '/pr' },
                { n: noVideo, tone: 'wait', t: 'Got the parcel, no video yet', s: 'Ask them for it', href: '/pr' },
              ]}
            />
          )}
        </div>

        <div className="nk-stack">
          {contentOn && (
            <Todo
              title="Today"
              loading={!content.done}
              empty="Nothing is due today."
              items={[
                { n: overdue, tone: 'stop', t: 'Past their date', s: 'Planned or sent back, not delivered', href: '/content' },
                { n: goOut, t: 'Go out today', s: 'On the calendar for today', href: '/content/calendar' },
                manages && { n: by('approved').length, t: 'Approved, not published', s: 'Ready to post', href: has('social_publish') ? '/content/posts' : '/content' },
                !manages && { n: myWaiting, t: 'Sent, waiting for a yes', href: '/content' },
              ]}
            />
          )}

          {contentOn && prOn && (
            <Todo
              title="PR"
              loading={!fresh.done && !chats.done}
              empty="Nothing waits in PR."
              items={[
                { n: unread, tone: 'wait', t: 'Creators wrote to you', s: 'Open their chats', href: '/pr' },
                { n: fresh.data?.total, t: 'Applications to review', s: 'Say yes or no', href: '/pr' },
                { n: approved.data?.total, t: 'Parcels to send', s: 'Approved, nothing sent yet', href: '/pr' },
                { n: noVideo, tone: 'wait', t: 'Got the parcel, no video yet', s: 'Ask them for it', href: '/pr' },
              ]}
            />
          )}

          {prOn && (
            <Card title="PR parcels" link={<A href="/pr">PR</A>}>
              {!prOrders.done ? (
                <div className="nk-skel" style={{ height: 56 }} />
              ) : !prOrders.data ? (
                <p className="nk-muted">Could not load. It will try again by itself.</p>
              ) : (
                <div className="nk-pair">
                  <span>
                    <small>On the way</small>
                    <span className="nk-big">{num(onWay)}</span>
                  </span>
                  <span>
                    <small>Sent in all</small>
                    <span className="nk-big">{num(orders.length)}</span>
                  </span>
                  <span>
                    <small>Videos in</small>
                    <span className="nk-big">{num(orders.reduce((a, o) => a + o.videosDelivered, 0))}</span>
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
