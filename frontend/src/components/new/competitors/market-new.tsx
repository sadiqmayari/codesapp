'use client';

import { ANGLE_LABEL, type Market, type MarketMetric } from '@/lib/competitors';
import { money } from '@/components/competitors/shared';
import { Tag } from './parts';

/** New design: the market view. Anonymous numbers from other stores; the page loads them. */

const POSITION: Record<string, { label: string; tone: 'success' | 'info' | 'warn' | 'danger' }> = {
  top: { label: 'Top quarter', tone: 'success' },
  above: { label: 'Better than most', tone: 'info' },
  below: { label: 'Below most', tone: 'warn' },
  bottom: { label: 'Bottom quarter', tone: 'danger' },
};

export function MarketNew({ m }: { m: Market }) {
  const fmt = (x: MarketMetric, v: number | null | undefined) => (v == null ? '—' : x.unit === 'pct' ? `${Math.round(v * 1000) / 10}%` : money(v, m.currency ?? null));
  return (
    <div className="nkq-stack">
      <p className="nkq-say nkq-muted">
        How you compare with other stores on CodesApp selling in {m.currency ?? 'your currency'}. Everything is anonymous: no store is named and a number is only shown when at least {m.minStores ?? 3} other stores have
        enough data. Delivery and returns use parcels booked 3–16 weeks ago (settled).
      </p>

      {m.metrics.length === 0 ? (
        <section className="nk-card">
          <p className="nkq-name">Not enough stores yet</p>
          <p className="nkq-say nkq-muted" style={{ marginTop: 4 }}>A number appears once enough other stores have enough orders to compare fairly.</p>
        </section>
      ) : (
        <div className="nkq-grid three">
          {m.metrics.map((x) => {
            const q = x.market;
            if (!q) return null;
            const pos = x.position ? POSITION[x.position] : null;
            const lo = Math.min(q.p25, x.mine ?? q.p25);
            const hi = Math.max(q.p75, x.mine ?? q.p75);
            const span = hi - lo || 1;
            const at = (v: number) => `${((v - lo) / span) * 100}%`;
            return (
              <section key={x.key} className="nk-card">
                <div className="nk-card-h">
                  <h2>{x.label}</h2>
                  {pos && <Tag tone={pos.tone}>{pos.label}</Tag>}
                </div>
                <div className="nk-pair" style={{ justifyContent: 'space-between' }}>
                  <span>
                    <small>You</small>
                    <b className="nk-big" style={{ fontSize: 40 }}>{fmt(x, x.mine)}</b>
                  </span>
                  <span style={{ textAlign: 'right' }}>
                    <small>Typical store</small>
                    <b className="nk-big">{fmt(x, q.median)}</b>
                  </span>
                </div>
                <div className="nkq-band" aria-hidden>
                  <b style={{ left: at(q.p25), width: `calc(${at(q.p75)} - ${at(q.p25)})` }} />
                  <i style={{ left: at(q.median) }} />
                  {x.mine != null && <u style={{ left: at(x.mine) }} />}
                </div>
                <p className="nkq-sm nkq-muted">
                  Middle half of {q.n} stores: {fmt(x, q.p25)} – {fmt(x, q.p75)}
                </p>
              </section>
            );
          })}
        </div>
      )}

      {m.angles.length > 0 && (
        <section className="nk-card">
          <div className="nk-card-h">
            <h2>Angles in proven competitor ads</h2>
          </div>
          <p className="nkq-sm nkq-muted" style={{ marginBottom: 8 }}>What the ads that keep running lean on, across every store tracking competitors (3+ stores per angle).</p>
          {m.angles.map((a) => (
            <div key={a.angle} className="nkq-angle">
              <span className="nkq-cut">{ANGLE_LABEL[a.angle] ?? a.angle}</span>
              <span className="bar">
                <b style={{ width: `${Math.min(100, a.share * 100 * 2.5)}%` }} />
              </span>
              <span className="nk-code">{Math.round(a.share * 100)}%</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
