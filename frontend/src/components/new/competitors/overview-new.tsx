'use client';

import Link from 'next/link';
import { Plus } from 'lucide-react';
import { num, SPEND_BAND, type CiCompetitor, type CiOverview } from '@/lib/competitors';
import { ago, money } from '@/components/competitors/shared';
import { EventRow, Fig, Logo, Tag } from './parts';

/** New design: Competitors overview. The page owns the data, the dialogs and the requests. */
export function OverviewNew({
  data,
  feedFilter,
  onFeedFilter,
  summing,
  onSummary,
  onAdd,
}: {
  data: CiOverview;
  feedFilter: 'all' | 'alerts';
  onFeedFilter: (f: 'all' | 'alerts') => void;
  summing: boolean;
  onSummary: () => void;
  onAdd: () => void;
}) {
  const comps = data.competitors;
  const feed = data.feed.filter((e) => feedFilter === 'all' || e.alert);
  const full = comps.length >= 15;
  const alerts = data.feed.filter((e) => e.alert).length;

  return (
    <div className="nkq-stack">
      <div className="nkq-row between wrap">
        <p className="nkq-sm nkq-muted">
          <b className="nk-code" style={{ fontSize: 18, color: 'var(--nf-ink)' }}>{comps.length}</b> of 15 competitors tracked
          {data.budget ? ` · data spend this month $${(data.budget.spentMicros / 1e6).toFixed(2)} of $${(data.budget.capCents / 100).toFixed(0)}` : ''}
        </p>
        <button type="button" className="nkq-btn go nkq-only-wide" onClick={onAdd} disabled={full}>
          <Plus size={18} /> Add competitor
        </button>
      </div>

      {!data.adLibrary && (
        <div className="nkq-note wait">Competitor ads and TikTok/Facebook pages are not switched on for this server yet. Stores, prices, offers and Instagram still work.</div>
      )}

      {comps.length === 0 ? (
        <section className="nk-card">
          <p className="nkq-name">No competitors yet</p>
          <p className="nkq-say nkq-muted" style={{ marginTop: 4 }}>
            Add a competitor&apos;s store and pages, or let Discover find brands advertising the same products as you.
          </p>
          <div className="nkq-row wrap" style={{ marginTop: 14 }}>
            <button type="button" className="nkq-btn go" onClick={onAdd}>
              <Plus size={18} /> Add competitor
            </button>
            <Link href="/competitors/discover" className="nkq-btn">
              Discover
            </Link>
          </div>
        </section>
      ) : (
        <>
          <div className="nkq-grid three">
            {comps.map((c) => (
              <CompetitorCard key={c.id} c={c} currency={data.currency} />
            ))}
          </div>

          <div className="nkq-two">
            <section className="nk-card nk-flush">
              <div className="nk-card-h" style={{ paddingBottom: 8 }}>
                <h2>What changed</h2>
                <div className="nk-seg" role="group" aria-label="Which changes">
                  <button type="button" aria-pressed={feedFilter === 'all'} onClick={() => onFeedFilter('all')}>
                    All
                  </button>
                  <button type="button" aria-pressed={feedFilter === 'alerts'} onClick={() => onFeedFilter('alerts')}>
                    Alerts{alerts ? ` ${alerts}` : ''}
                  </button>
                </div>
              </div>
              {feed.length === 0 ? (
                <p className="nk-empty">Nothing yet — the first reading sets the baseline, changes show from the next one.</p>
              ) : (
                <ul>
                  {feed.slice(0, 40).map((e) => (
                    <EventRow key={e.id} e={e} showCompetitor />
                  ))}
                </ul>
              )}
            </section>

            <section className="nk-card">
              <div className="nk-card-h">
                <h2>Weekly summary</h2>
                <span className="nkq-sm nkq-muted">{data.summary ? `Written ${ago(data.summary.at)}` : 'Every Monday morning'}</span>
              </div>
              {data.summary?.summary ? (
                <div className="nkq-stack" style={{ gap: 10 }}>
                  <p className="nkq-say">{data.summary.summary}</p>
                  {(data.summary.moves ?? []).map((m, i) => (
                    <div key={i} className="nkq-ai">
                      <b>{m.title}</b>
                      <span>{m.why}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="nkq-sm nkq-muted">No summary yet.</p>
              )}
              <button type="button" className="nkq-btn" style={{ marginTop: 12 }} onClick={onSummary} disabled={summing}>
                {summing ? 'Writing…' : 'Write now'}
              </button>
            </section>
          </div>
        </>
      )}

      {comps.length > 0 && (
        <div className="nkq-foot">
          <button type="button" className="nkq-btn go full" onClick={onAdd} disabled={full}>
            <Plus size={20} /> Add competitor
          </button>
        </div>
      )}
    </div>
  );
}

function CompetitorCard({ c, currency }: { c: CiCompetitor; currency: string | null }) {
  const ig = c.social?.instagram?.followers;
  const tt = c.social?.tiktok?.followers;
  const offers = c.offers;
  return (
    <Link href={`/competitors/${c.id}`} className="nkq-comp">
      <div className="nkq-row">
        <Logo name={c.name} logo={c.logo} />
        <div className="nkq-grow">
          <span className="nkq-name nkq-cut">{c.name}</span>
          <span className="nkq-sm nkq-muted nkq-cut" style={{ display: 'block' }}>{c.shopifyDomain ?? c.website ?? c.fbPage ?? '—'}</span>
        </div>
        {c.changes7d > 0 && <Tag tone="info">{c.changes7d} changes</Tag>}
      </div>
      <div className="nkq-figs">
        <Fig k="Products" v={c.store ? num(c.store.products) : '—'} s={c.store ? `${c.store.onSale} on sale` : 'not read'} />
        <Fig k="Selling fast" v={num(c.hotProducts)} s={c.store?.medianPrice != null ? `mid ${money(c.store.medianPrice, currency)}` : ''} />
        <Fig k="Live ads" v={c.ads ? num(c.ads.live) : '—'} s={c.ads ? `${c.ads.proven} proven · ${SPEND_BAND[c.ads.spendBand]}` : 'not read'} />
      </div>
      {(offers?.freeDelivery || offers?.maxPercentOff || offers?.bundle || ig != null || tt != null) && (
        <div className="nkq-tags">
          {offers?.freeDelivery && <Tag tone="warn">Free delivery</Tag>}
          {offers?.maxPercentOff ? <Tag tone="warn">Up to {offers.maxPercentOff}% off</Tag> : null}
          {offers?.bundle && <Tag tone="warn">Bundles</Tag>}
          {(ig != null || tt != null) && (
            <span className="nkq-sm nkq-muted">
              {ig != null ? `IG ${num(ig)}` : ''}
              {ig != null && tt != null ? ' · ' : ''}
              {tt != null ? `TikTok ${num(tt)}` : ''}
            </span>
          )}
        </div>
      )}
      <div className="nkq-compfoot">
        <span>Read {ago(c.checkedAt)}</span>
        {c.error && (
          <span className="err nkq-cut" title={c.error}>
            {c.error}
          </span>
        )}
      </div>
    </Link>
  );
}
