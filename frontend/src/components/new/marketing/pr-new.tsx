'use client';

// Creators (PR), new design: each ask as a card with its proof and the one
// next step, parcels as slips, campaigns as cards. The page
// (app/(app)/pr/page.tsx) keeps the data, the dialogs and every request;
// these components only draw.

import type { ReactNode } from 'react';
import { Check, Loader2, MessageCircle, RefreshCw, Search, ShieldAlert, ShieldCheck, Clock } from 'lucide-react';
import { fmtDate, fmtDateTime } from '@/lib/utils';
import { PR_FLAG_META, type PrCampaign, type PrChat, type PrInfluencer, type PrOrderRow, type PrSubmission } from '@/lib/pr';
import {
  orderDisplayStatus,
  orderIsActive,
  orderIsDelivered,
  orderIsFailed,
  type ContactOrder,
} from '@/lib/contact-orders';
import { initials, socialHandle, socialUrl } from '@/lib/pr-format';
import { Skel, num } from './parts';

export type PrTabKey = 'submissions' | 'chats' | 'orders' | 'campaigns' | 'influencers';

const TABS: Array<{ key: PrTabKey; label: string }> = [
  { key: 'submissions', label: 'Asks' },
  { key: 'chats', label: 'Chats' },
  { key: 'orders', label: 'Parcels' },
  { key: 'campaigns', label: 'Campaigns' },
  { key: 'influencers', label: 'Creators' },
];

export function PrFrameNew({
  tab,
  onTab,
  children,
}: {
  tab: PrTabKey;
  onTab: (t: PrTabKey) => void;
  children: ReactNode;
}) {
  return (
    <div className="nk-page nkg-page">
      <div className="nk-head">
        <div>
          <h1>Creators</h1>
          <p>People who ask for a parcel and post about it.</p>
        </div>
      </div>
      <div className="nkg-side">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={tab === t.key}
            className="nkg-chip"
            onClick={() => onTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ asks

const STATUS_CHIPS: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'new', label: 'New' },
  { key: 'approved', label: 'Approved' },
  { key: 'sent', label: 'Parcel sent' },
  { key: 'declined', label: 'Said no' },
  { key: 'unverified', label: 'Waiting for WhatsApp' },
];

export function AsksControlsNew({
  status,
  onStatus,
  query,
  onQuery,
  campaignOptions,
  campaignId,
  onCampaign,
  flag,
  onFlag,
  flagOptions,
  total,
  loading,
  onAdd,
}: {
  status: string;
  onStatus: (s: string) => void;
  query: string;
  onQuery: (q: string) => void;
  campaignOptions: [number, string][];
  campaignId: string;
  onCampaign: (id: string) => void;
  flag: string;
  onFlag: (f: string) => void;
  flagOptions: { value: string; label: string }[];
  total: number;
  loading: boolean;
  onAdd: () => void;
}) {
  return (
    <>
      <label className="nkg-row" style={{ position: 'relative' }}>
        <Search size={18} style={{ position: 'absolute', left: 12, color: 'var(--nf-muted)' }} />
        <input
          className="nkg-inp"
          style={{ paddingLeft: 38 }}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Find by name, phone, handle or order"
          aria-label="Find an ask"
        />
      </label>
      <div className="nkg-side">
        {STATUS_CHIPS.map((f) => (
          <button
            key={f.key}
            type="button"
            className="nkg-chip"
            aria-pressed={status === f.key}
            onClick={() => onStatus(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="nkg-side">
        {campaignOptions.length > 1 && (
          <select
            className="nkg-chip"
            value={campaignId}
            onChange={(e) => onCampaign(e.target.value)}
            aria-label="Campaign"
          >
            <option value="">All campaigns</option>
            {campaignOptions.map(([id, name]) => (
              <option key={id} value={String(id)}>
                {name}
              </option>
            ))}
          </select>
        )}
        <select className="nkg-chip" value={flag} onChange={(e) => onFlag(e.target.value)} aria-label="Check">
          {flagOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.value === '' ? 'Any check' : o.label}
            </option>
          ))}
        </select>
        <button type="button" className="nkg-chip" onClick={onAdd}>
          Add a creator
        </button>
        {!loading && total > 0 && <span className="nk-muted nk-sm" style={{ flex: 'none' }}>{num(total)} found</span>}
      </div>
    </>
  );
}

const ASK_STATUS: Record<string, { word: string; tone: string }> = {
  unverified: { word: 'Waiting', tone: 'wait' },
  new: { word: 'New', tone: 'move' },
  approved: { word: 'Approved', tone: 'go' },
  declined: { word: 'Said no', tone: '' },
  sent: { word: 'Parcel sent', tone: 'go' },
};

function orderTone(co: ContactOrder): string {
  if (orderIsDelivered(co)) return 'go';
  if (orderIsFailed(co)) return 'stop';
  if (orderIsActive(co)) return 'move';
  return '';
}

export function AskCardNew({
  s,
  order,
  busy,
  onSend,
  onDecide,
  onTrack,
  onChat,
  onCopyPhone,
  videos,
}: {
  s: PrSubmission;
  order: PrOrderRow | null;
  busy: boolean;
  onSend: () => void;
  onDecide: (d: 'approved' | 'declined') => void;
  onTrack: (o: ContactOrder) => void;
  onChat?: () => void;
  onCopyPhone: () => void;
  /** The video list of a sent parcel (the page passes its VideoManager). */
  videos?: ReactNode;
}) {
  const st = ASK_STATUS[s.status] ?? { word: s.status, tone: '' };
  const followers = s.form_data?.followersText ?? s.follower_count?.toLocaleString() ?? null;
  const videoTypes = s.form_data?.videoTypes ?? [];
  const hasDetails =
    videoTypes.length > 0 ||
    !!s.form_data?.about ||
    !!s.form_data?.whyCollaborate ||
    !!s.form_data?.contentPlan ||
    !!s.product_wishlist ||
    !!s.address;
  const sub = [s.campaign?.name, s.city, s.form_data?.category].filter(Boolean).join(' · ');
  const ig = socialHandle(s.instagram);
  const igUrl = socialUrl(s.instagram, 'instagram');
  const tt = socialHandle(s.tiktok);
  const ttUrl = socialUrl(s.tiktok, 'tiktok');
  const earlier = s.influencer?.packages_count ?? 0;
  const flags = (s.flags ?? []).filter((f) => PR_FLAG_META[f]);
  const co = order ? (order as ContactOrder) : null;

  return (
    <section className="nk-card nk-flush nkg-ask enter">
      <div className="nkg-ask-h">
        <span className="nk-av">{initials(s.influencer_name)}</span>
        <span className="nkg-grow">
          <b>{s.influencer_name}</b>
          {sub && <small>{sub}</small>}
        </span>
        {followers && (
          <span className="r">
            <span className="nk-code">{followers}</span>
            <small>followers</small>
          </span>
        )}
      </div>

      <div className="nkg-row nkg-wrap" style={{ gap: 6 }}>
        <span className={`nkg-tag ${st.tone}`}>{st.word}</span>
        {s.form_data?.videosCount ? <span className="nkg-tag">{s.form_data.videosCount} videos promised</span> : null}
        {earlier > 0 && (
          <span className="nkg-tag">
            {earlier} earlier {earlier === 1 ? 'parcel' : 'parcels'}
          </span>
        )}
      </div>

      {s.status === 'unverified' ? (
        <div className="nkg-proof wait">
          <Clock size={18} />
          <span>
            <b>Waiting for WhatsApp.</b> They have not sent their code yet, so this is not a real ask.
          </span>
        </div>
      ) : s.verified_at ? (
        <div className="nkg-proof ok">
          <ShieldCheck size={18} />
          <span>
            <b>WhatsApp confirmed.</b>
            {s.verified_phone ? ` From +${s.verified_phone}.` : ''}
          </span>
        </div>
      ) : (
        <div className="nkg-proof">
          <ShieldAlert size={18} />
          <span>No WhatsApp check on this one.</span>
        </div>
      )}
      {flags.map((f) => {
        const m = PR_FLAG_META[f];
        const tone = m.cls.includes('red') ? 'stop' : m.cls.includes('amber') ? 'wait' : '';
        return (
          <div key={f} className={`nkg-proof ${tone}`}>
            <ShieldAlert size={18} />
            <span>
              <b>{m.label}.</b> {m.hint}
            </span>
          </div>
        );
      })}

      {(ig || tt || s.phone) && (
        <div className="nkg-links">
          {ig && (
            <a href={igUrl ?? undefined} target="_blank" rel="noopener noreferrer">
              <span>Instagram {ig}</span>
            </a>
          )}
          {tt && (
            <a href={ttUrl ?? undefined} target="_blank" rel="noopener noreferrer">
              <span>TikTok {tt}</span>
            </a>
          )}
          {s.phone && (
            <button type="button" onClick={onCopyPhone} title="Copy the phone number">
              <span>{s.phone}</span>
            </button>
          )}
        </div>
      )}

      {/* the one next step */}
      {(s.status !== 'sent' || onChat) && (s.status !== 'unverified' || onChat) && (
        <div className="nkg-row nkg-wrap">
          {s.status === 'new' && (
            <button type="button" className="nkg-btn ink nkg-grow" disabled={busy} onClick={() => onDecide('approved')}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Approve
            </button>
          )}
          {s.status !== 'sent' && s.status !== 'unverified' && (
            <button
              type="button"
              className={`nkg-btn${s.status === 'approved' ? ' ink nkg-grow' : ''}`}
              onClick={onSend}
            >
              Send a parcel
            </button>
          )}
          {s.status === 'new' && (
            <button type="button" className="nkg-btn stop" disabled={busy} onClick={() => onDecide('declined')}>
              Say no
            </button>
          )}
          {onChat && (
            <button type="button" className="nkg-btn" onClick={onChat}>
              <MessageCircle size={16} /> Chat
            </button>
          )}
        </div>
      )}

      {s.status === 'sent' && co && order && (
        <div className="nkg-row nkg-wrap nkg-re">
          <span className="nk-code" style={{ fontSize: 20 }}>{order.orderName ?? 'Order'}</span>
          <span className={`nkg-tag ${orderTone(co)}`}>
            {orderDisplayStatus(co)}
            {order.courierType ? ` · ${order.courierType}` : ''}
          </span>
          {order.trackingNumber && <span className="nk-muted nk-sm nkg-grow">{order.trackingNumber}</span>}
          {order.shipmentId != null && (
            <button type="button" className="nkg-btn" onClick={() => onTrack(co)}>
              Track
            </button>
          )}
        </div>
      )}
      {s.status === 'sent' && videos}

      {hasDetails && (
        <details className="nkg-more">
          <summary>What they wrote</summary>
          <dl>
            {videoTypes.length > 0 && (
              <div>
                <dt>Makes</dt>
                <dd>{videoTypes.join(', ')}</dd>
              </div>
            )}
            {s.form_data?.about && (
              <div>
                <dt>About</dt>
                <dd>{s.form_data.about}</dd>
              </div>
            )}
            {s.form_data?.whyCollaborate && (
              <div>
                <dt>Why work together</dt>
                <dd>{s.form_data.whyCollaborate}</dd>
              </div>
            )}
            {s.form_data?.contentPlan && (
              <div>
                <dt>What they plan to post</dt>
                <dd>{s.form_data.contentPlan}</dd>
              </div>
            )}
            {s.product_wishlist && (
              <div>
                <dt>Products they want</dt>
                <dd>{s.product_wishlist}</dd>
              </div>
            )}
            {s.address && (
              <div>
                <dt>Address</dt>
                <dd>{s.address}</dd>
              </div>
            )}
          </dl>
        </details>
      )}

      <small className="nk-muted nk-sm">Asked {fmtDateTime(s.created_at)}</small>
    </section>
  );
}

// --------------------------------------------------------------- parcels

export type PrOrderFilter = 'all' | 'in_transit' | 'delivered' | 'issues';

const ORDER_CHIPS: Array<{ key: PrOrderFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'in_transit', label: 'On the way' },
  { key: 'delivered', label: 'Arrived' },
  { key: 'issues', label: 'Problems' },
];

export function PrParcelsNew({
  rows,
  shown,
  tiles,
  loading,
  q,
  onQ,
  filter,
  onFilter,
  refreshing,
  onRefresh,
  onTrack,
}: {
  rows: PrOrderRow[];
  shown: PrOrderRow[];
  tiles: { sent: number; active: number; delivered: number; issues: number };
  loading: boolean;
  q: string;
  onQ: (v: string) => void;
  filter: PrOrderFilter;
  onFilter: (f: PrOrderFilter) => void;
  refreshing: boolean;
  onRefresh: () => void;
  onTrack: (o: ContactOrder) => void;
}) {
  const counts: Record<PrOrderFilter, number> = {
    all: tiles.sent,
    in_transit: tiles.active,
    delivered: tiles.delivered,
    issues: tiles.issues,
  };
  return (
    <>
      {!loading && rows.length > 0 && (
        <p className="nkg-say">
          {num(tiles.sent)} {tiles.sent === 1 ? 'parcel' : 'parcels'} sent, {num(tiles.delivered)} arrived
          {tiles.issues > 0 ? `, ${num(tiles.issues)} with a problem` : ''}.
        </p>
      )}
      <label className="nkg-row" style={{ position: 'relative' }}>
        <Search size={18} style={{ position: 'absolute', left: 12, color: 'var(--nf-muted)' }} />
        <input
          className="nkg-inp"
          style={{ paddingLeft: 38 }}
          value={q}
          onChange={(e) => onQ(e.target.value)}
          placeholder="Find by creator, order or tracking"
          aria-label="Find a parcel"
        />
      </label>
      <div className="nkg-side">
        {ORDER_CHIPS.map((f) => (
          <button
            key={f.key}
            type="button"
            className="nkg-chip"
            aria-pressed={filter === f.key}
            onClick={() => onFilter(f.key)}
          >
            {f.label}
            <i>{num(counts[f.key])}</i>
          </button>
        ))}
        <button type="button" className="nkg-chip" onClick={onRefresh} disabled={refreshing}>
          <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} /> Check again
        </button>
      </div>

      {loading ? (
        <div className="nk-stack">
          <Skel />
          <Skel />
        </div>
      ) : shown.length === 0 ? (
        <section className="nk-card">
          <p className="nkg-say">{rows.length === 0 ? 'No parcels sent to creators yet.' : 'Nothing matches.'}</p>
        </section>
      ) : (
        <div className="nkg-slips">
          {shown.map((r) => {
            const co = r as ContactOrder;
            const delivered = orderIsDelivered(co);
            const failed = !delivered && orderIsFailed(co);
            const moving = delivered || failed || orderIsActive(co);
            const promised = r.videosPromised;
            const bars = Math.min(Math.max(promised ?? r.videosDelivered, r.videosDelivered), 6);
            const sub = [r.campaign?.name, r.courierType, r.trackingNumber].filter(Boolean).join(' · ');
            return (
              <article key={r.submissionId} className="nkg-slip enter">
                <div className="nkg-slip-top">
                  <div className="nkg-row">
                    <span className="nk-code nkg-grow">{r.orderName ?? 'Order'}</span>
                    <span className={`nkg-tag ${orderTone(co)}`}>{orderDisplayStatus(co)}</span>
                  </div>
                  <b>{r.influencerName}</b>
                  {sub && <small>{sub}</small>}
                  <div className="nkg-route">
                    <span className="done">
                      <i />
                      Sent
                    </span>
                    <span className={moving ? 'done' : undefined}>
                      <i />
                      On the way
                    </span>
                    <span className={delivered ? 'done' : failed ? 'broken' : undefined}>
                      <i />
                      {failed ? 'Did not arrive' : delivered ? 'Arrived' : 'Arrives'}
                    </span>
                  </div>
                </div>
                <div className="nkg-slip-stub">
                  {bars > 0 && (
                    <span className="nkg-v" aria-hidden>
                      {Array.from({ length: bars }).map((_, i) => (
                        <i key={i} className={i < r.videosDelivered ? 'on' : undefined} />
                      ))}
                    </span>
                  )}
                  <span className="nkg-grow">
                    {promised != null
                      ? `${r.videosDelivered} of ${promised} videos posted`
                      : `${r.videosDelivered} ${r.videosDelivered === 1 ? 'video' : 'videos'} posted`}
                  </span>
                  {r.shipmentId != null && (
                    <button type="button" className="nkg-btn" onClick={() => onTrack(co)}>
                      Track
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------- campaigns

export function PrCampaignsNew({
  rows,
  loading,
  copiedId,
  onNew,
  onRules,
  onCopy,
  onDelete,
}: {
  rows: PrCampaign[];
  loading: boolean;
  copiedId: number | null;
  onNew: () => void;
  onRules: (c: PrCampaign) => void;
  onCopy: (c: PrCampaign) => void;
  onDelete: (c: PrCampaign) => void;
}) {
  return (
    <>
      {loading ? (
        <div className="nk-stack">
          <Skel />
          <Skel />
        </div>
      ) : rows.length === 0 ? (
        <section className="nk-card">
          <p className="nkg-say">No campaigns yet.</p>
          <p className="nk-muted" style={{ padding: '6px 4px 0' }}>
            A campaign gives you a form link. Creators fill it in and confirm on WhatsApp.
          </p>
        </section>
      ) : (
        <div className="nkg-forms">
          {rows.map((c) => {
            const asks = c._count?.submissions ?? 0;
            const countries = c.allowed_countries ?? [];
            const rules = [
              `Open to ${countries.length ? countries.join(', ') : 'your country'}${c.strict_location ? ' only' : ''}`,
              c.min_followers ? `at least ${c.min_followers.toLocaleString()} followers` : null,
              c.max_submissions ? `stops at ${c.max_submissions} asks` : null,
              c.closes_at ? `closes ${fmtDate(c.closes_at)}` : null,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <section key={c.id} className={`nk-card enter${c.active ? '' : ' off'}`}>
                <div className="nkg-row">
                  <h3 className="nkg-grow">{c.name}</h3>
                  <span className={`nkg-tag ${c.active ? 'go' : ''}`}>{c.active ? 'Open' : 'Closed'}</span>
                </div>
                {c.intro && <p className="nk-muted nk-cut2">{c.intro}</p>}
                <p className="nk-sm">
                  {num(asks)} {asks === 1 ? 'ask' : 'asks'} · made {fmtDate(c.created_at)}
                </p>
                <p className="nk-sm nk-muted">{rules}</p>
                <div className="nkg-row nkg-wrap">
                  <button type="button" className="nkg-btn ink" onClick={() => onCopy(c)}>
                    {copiedId === c.id ? 'Link copied' : 'Copy the form link'}
                  </button>
                  <button type="button" className="nkg-btn" onClick={() => onRules(c)}>
                    Who can apply
                  </button>
                  <button type="button" className="nkg-btn stop" onClick={() => onDelete(c)}>
                    Delete
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}
      <div className="nkg-foot">
        <button type="button" className="nkg-btn go big" onClick={onNew}>
          New campaign
        </button>
      </div>
    </>
  );
}

// ----------------------------------------------------------------- chats

export function PrChatsNew({
  rows,
  loading,
  onOpen,
  onRefresh,
}: {
  rows: PrChat[];
  loading: boolean;
  onOpen: (r: PrChat) => void;
  onRefresh: () => void;
}) {
  const unread = rows.reduce((n, r) => n + (r.unread > 0 ? 1 : 0), 0);
  if (loading)
    return (
      <div className="nk-stack">
        <Skel h={72} />
        <Skel h={72} />
      </div>
    );
  return (
    <>
      <div className="nkg-row">
        <p className="nkg-say nkg-grow">
          {rows.length === 0
            ? 'No chats with creators yet.'
            : unread > 0
              ? `${num(unread)} ${unread === 1 ? 'creator waits' : 'creators wait'} for your answer.`
              : 'No creator waits for an answer.'}
        </p>
        <button type="button" className="nkg-icon" onClick={onRefresh} aria-label="Check again">
          <RefreshCw size={18} />
        </button>
      </div>
      <p className="nk-muted nk-sm" style={{ padding: '0 4px' }}>
        A chat shows up when a creator sends their code on WhatsApp. The AI stays off in these chats.
      </p>
      {rows.length > 0 && (
        <section className="nk-card nk-flush">
          {rows.map((r) => {
            const st = ASK_STATUS[r.status] ?? { word: r.status, tone: '' };
            const sub = [
              r.assignedTo ? r.assignedTo.name : 'Nobody has it',
              r.lastMessageAt ? fmtDateTime(r.lastMessageAt) : null,
              !r.windowOpen ? '24 hours are over' : null,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <button key={r.conversationId} type="button" className="nkg-line" onClick={() => onOpen(r)}>
                <span className="nk-av">{initials(r.influencerName)}</span>
                <span className="nkg-grow">
                  <span className="nkg-row nkg-wrap" style={{ gap: 6 }}>
                    <b>{r.influencerName}</b>
                    <span className={`nkg-tag ${st.tone}`}>{st.word}</span>
                    {r.unread > 0 && <span className="nkg-tag wait">{r.unread} new</span>}
                  </span>
                  <span className="nk-cut" style={{ display: 'block', fontWeight: r.unread > 0 ? 700 : 400 }}>
                    {r.lastMessage ?? ''}
                  </span>
                  <small className="nk-muted nk-sm">
                    {r.campaign ? `${r.campaign.name} · ` : ''}
                    {sub}
                  </small>
                </span>
              </button>
            );
          })}
        </section>
      )}
    </>
  );
}

// -------------------------------------------------------------- creators

const CREATOR_CHIPS: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'vip', label: 'VIP' },
  { key: 'blacklisted', label: 'Blocked' },
];
const CREATOR_STATE: Record<string, { word: string; tone: string }> = {
  active: { word: 'Active', tone: '' },
  vip: { word: 'VIP', tone: 'go' },
  blacklisted: { word: 'Blocked', tone: 'stop' },
};

export function PrCreatorsNew({
  rows,
  loading,
  q,
  onQ,
  status,
  onStatus,
  onOpen,
}: {
  rows: PrInfluencer[];
  loading: boolean;
  q: string;
  onQ: (v: string) => void;
  status: string;
  onStatus: (s: string) => void;
  onOpen: (id: number) => void;
}) {
  const filtered = !!q.trim() || status !== 'all';
  return (
    <>
      <label className="nkg-row" style={{ position: 'relative' }}>
        <Search size={18} style={{ position: 'absolute', left: 12, color: 'var(--nf-muted)' }} />
        <input
          className="nkg-inp"
          style={{ paddingLeft: 38 }}
          value={q}
          onChange={(e) => onQ(e.target.value)}
          placeholder="Find by name, handle, phone or email"
          aria-label="Find a creator"
        />
      </label>
      <div className="nkg-side">
        {CREATOR_CHIPS.map((f) => (
          <button
            key={f.key}
            type="button"
            className="nkg-chip"
            aria-pressed={status === f.key}
            onClick={() => onStatus(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>
      {loading ? (
        <div className="nk-stack">
          <Skel h={72} />
          <Skel h={72} />
        </div>
      ) : rows.length === 0 ? (
        <section className="nk-card">
          <p className="nkg-say">{filtered ? 'Nothing matches.' : 'No creators yet.'}</p>
          {filtered ? (
            <button
              type="button"
              className="nkg-btn"
              style={{ marginTop: 12 }}
              onClick={() => {
                onQ('');
                onStatus('all');
              }}
            >
              Show all
            </button>
          ) : (
            <p className="nk-muted" style={{ padding: '6px 4px 0' }}>
              Everyone who asks through a campaign form is kept here.
            </p>
          )}
        </section>
      ) : (
        <section className="nk-card nk-flush">
          {rows.map((inf) => {
            const st = CREATOR_STATE[inf.status] ?? { word: inf.status, tone: '' };
            const sub = [
              inf.instagram ? socialHandle(inf.instagram) : null,
              inf.follower_count != null ? `${inf.follower_count.toLocaleString()} followers` : null,
              inf.niche,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <button key={inf.id} type="button" className="nkg-line" onClick={() => onOpen(inf.id)}>
                <span className="nk-av">{initials(inf.name)}</span>
                <span className="nkg-grow">
                  <span className="nkg-row nkg-wrap" style={{ gap: 6 }}>
                    <b>{inf.name}</b>
                    {inf.status !== 'active' && <span className={`nkg-tag ${st.tone}`}>{st.word}</span>}
                  </span>
                  {sub && <small className="nk-muted nk-sm nk-cut" style={{ display: 'block' }}>{sub}</small>}
                </span>
                <span style={{ textAlign: 'right', flex: 'none' }}>
                  <span className="nk-code" style={{ fontSize: 24, display: 'block', lineHeight: 1 }}>{inf.packages_count}</span>
                  <small className="nk-muted nk-sm">{inf.packages_count === 1 ? 'parcel' : 'parcels'}</small>
                </span>
              </button>
            );
          })}
        </section>
      )}
    </>
  );
}

/** Loading and empty states of the asks list. */
export function AsksStateNew({ loading, filtered, onClear }: { loading: boolean; filtered: boolean; onClear: () => void }) {
  if (loading)
    return (
      <div className="nkg-asks">
        <Skel h={180} />
        <Skel h={180} />
      </div>
    );
  return (
    <section className="nk-card">
      <p className="nkg-say">{filtered ? 'Nothing matches.' : 'No asks yet.'}</p>
      {filtered ? (
        <button type="button" className="nkg-btn" style={{ marginTop: 12 }} onClick={onClear}>
          Show all
        </button>
      ) : (
        <p className="nk-muted" style={{ padding: '6px 4px 0' }}>
          Share a campaign form link. Asks show up here once the creator confirms on WhatsApp.
        </p>
      )}
    </section>
  );
}
