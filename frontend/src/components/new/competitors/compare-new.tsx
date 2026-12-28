'use client';

import { Skeleton } from '@/components/ui/skeleton';
import { num, pct, SPEND_BAND, type HeadToHead } from '@/lib/competitors';
import { money } from '@/components/competitors/shared';
import { Logo, MomentumTag, Tag } from './parts';

/** New design: head-to-head. The page owns the picks, the data and the requests. */

type Comp = HeadToHead['competitors'][number];

export function CompareNew({
  all,
  picked,
  onToggle,
  data,
  loading,
  labOn,
  drafting,
  onDraft,
}: {
  all: Array<{ id: number; name: string; logo: string | null }>;
  picked: number[];
  onToggle: (id: number) => void;
  data: HeadToHead | null;
  loading: boolean;
  labOn: boolean;
  drafting: string | null;
  onDraft: (key: string, body: { kind: string; note: string }) => void;
}) {
  const cur = data?.currency ?? null;
  const comps = data?.competitors ?? [];
  const glance: Array<{ label: string; you: React.ReactNode; them: (c: Comp) => React.ReactNode; quiet?: boolean }> = data
    ? [
        { label: 'Products', you: `${num(data.own?.products)} sold in 90 days`, them: (c) => (c.store ? `${num(c.store.products)} listed` : '—') },
        { label: 'Typical price', you: money(data.own?.medianPrice, cur), them: (c) => money(c.store?.medianPrice, cur) },
        { label: 'On sale', you: '—', them: (c) => (c.store ? `${num(c.store.onSale)} (avg ${c.store.avgDiscount}% off)` : '—') },
        { label: 'Live ads', you: num(data.own?.liveAds), them: (c) => (c.ads ? `${num(c.ads.live)} · ${c.ads.proven} proven · ${SPEND_BAND[c.ads.spendBand]}` : '—') },
        { label: 'Free delivery', you: '—', them: (c) => (c.offers ? (c.offers.freeDelivery ? 'Yes' : 'No') : '—') },
        { label: 'Instagram followers', you: '—', them: (c) => num(c.social?.instagram?.followers) },
        { label: 'Return rate', you: pct(data.own?.returnRate), them: () => 'not public', quiet: true },
      ]
    : [];

  return (
    <div className="nkq-stack">
      <div>
        <span className="nkq-lbl" style={{ marginBottom: 6 }}>Compare with (up to 3)</span>
        <div className="nkq-chips" role="group" aria-label="Competitors to compare">
          {all.map((c) => {
            const on = picked.includes(c.id);
            return (
              <button key={c.id} type="button" className="nkq-chip" aria-pressed={on} disabled={!on && picked.length >= 3} onClick={() => onToggle(c.id)}>
                <Logo name={c.name} logo={c.logo} size={24} /> {c.name}
              </button>
            );
          })}
        </div>
      </div>

      {loading && !data ? (
        <>
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-72 w-full" />
        </>
      ) : !data ? (
        <p className="nkq-empty">Pick at least one competitor to compare.</p>
      ) : (
        <>
          {data.insights.length > 0 && (
            <section className="nk-card nk-flush">
              <div className="nk-card-h" style={{ paddingBottom: 8 }}>
                <h2>What stands out</h2>
              </div>
              <p className="nkq-sm nkq-muted" style={{ padding: '0 16px 10px' }}>Found by comparing your last 90 days of sales with their store and ads.</p>
              {data.insights.map((i, k) => (
                <div key={k} className="nkq-find">
                  <span className={`nk-dot ${i.tone === 'warn' ? 'warn' : i.tone === 'good' ? 'good' : ''}`} />
                  <p>{i.text}</p>
                  {labOn && (
                    <button
                      type="button"
                      className="nkq-btn"
                      disabled={drafting === `i${k}`}
                      onClick={() => onDraft(`i${k}`, { kind: 'post', note: `Competitor insight to answer (our own words, no competitor names): ${i.text}` })}
                    >
                      {drafting === `i${k}` ? 'Drafting…' : 'Draft a post'}
                    </button>
                  )}
                </div>
              ))}
            </section>
          )}

          <section className="nk-card nk-flush">
            <div className="nk-card-h" style={{ paddingBottom: 8 }}>
              <h2>At a glance</h2>
            </div>
            {glance.map((g) => (
              <div key={g.label} className="nkq-vs">
                <h3>{g.label}</h3>
                <div className="cells">
                  <div className="cell you">
                    <span>You</span>
                    <span>{g.you}</span>
                  </div>
                  {comps.map((c) => (
                    <div key={c.id} className="cell">
                      <span>{c.name}</span>
                      <span className={g.quiet ? 'quiet' : undefined}>{g.them(c)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>

          <section className="nk-card nk-flush">
            <div className="nk-card-h" style={{ paddingBottom: 8 }}>
              <h2>Same products, side by side</h2>
            </div>
            <p className="nkq-sm nkq-muted" style={{ padding: '0 16px 10px' }}>Your best sellers matched to theirs by product name. % = how their price compares to yours.</p>
            {data.rows.length === 0 ? (
              <p className="nk-empty">No matching products found yet (needs their store read and your last 90 days of sales).</p>
            ) : (
              data.rows.map((r) => (
                <div key={r.ours.key} className="nkq-match">
                  <span className="nkq-name">{r.ours.title}</span>
                  <span className="nkq-sm nkq-muted">
                    <b className="nk-code" style={{ fontSize: 18, color: 'var(--nf-ink)' }}>{money(r.ours.price, cur)}</b> · {num(r.ours.units90)} sold · returns {pct(r.ours.returnRate)}
                  </span>
                  <div className="theirs">
                    {comps.map((c) => {
                      const t = r.theirs[String(c.id)];
                      if (!t)
                        return (
                          <div key={c.id} className="nkq-their none">
                            <span className="who">{c.name}</span>
                            No match
                          </div>
                        );
                      return (
                        <div key={c.id} className="nkq-their">
                          <span className="who">{c.name}</span>
                          <span className="what nkq-cut2">{t.title}</span>
                          <span className="line">
                            <b>{money(t.price, cur)}</b>
                            {t.pricePct != null && <Tag tone={t.pricePct < 0 ? 'danger' : 'neutral'}>{t.pricePct > 0 ? `+${t.pricePct}%` : `${t.pricePct}%`}</Tag>}
                            {t.discount > 0 && <Tag tone="warn">-{t.discount}%</Tag>}
                            <MomentumTag m={t.momentum} />
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </section>
        </>
      )}
    </div>
  );
}
