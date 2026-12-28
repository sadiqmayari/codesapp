'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BarChart3 } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonCards } from '@/components/ui/skeleton';
import { ANGLE_LABEL, getMarket, type Market, type MarketMetric } from '@/lib/competitors';
import { money } from '@/components/competitors/shared';
import { useDesign } from '@/lib/design';
import { MarketNew } from '@/components/new/competitors/market-new';

const POSITION: Record<string, { label: string; tone: 'success' | 'info' | 'warn' | 'danger' }> = {
  top: { label: 'Top quarter', tone: 'success' },
  above: { label: 'Better than most', tone: 'info' },
  below: { label: 'Below most', tone: 'warn' },
  bottom: { label: 'Bottom quarter', tone: 'danger' },
};

export default function MarketPage() {
  const design = useDesign();
  const [m, setM] = useState<Market | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    getMarket()
      .then(setM)
      .catch(() => setFailed(true));
  }, []);
  if (failed) return <EmptyState icon={BarChart3} title="Could not load the market view" />;
  if (!m) return <SkeletonCards count={4} />;
  if (!m.enabled)
    return (
      <EmptyState
        icon={BarChart3}
        title="Market view is off"
        description={
          <>
            Switch it on in <Link href="/competitors/settings" className="font-semibold text-brand-700">Settings</Link>.
          </>
        }
      />
    );
  if (design === 'new') return <MarketNew m={m} />;
  const fmt = (x: MarketMetric, v: number | null | undefined) => (v == null ? '—' : x.unit === 'pct' ? `${Math.round(v * 1000) / 10}%` : money(v, m.currency ?? null));

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted">
        How you compare with other stores on CodesApp selling in {m.currency ?? 'your currency'}. Everything is anonymous: no store is named and a number is only shown when at least {m.minStores ?? 3} other stores have enough
        data. Delivery and returns use parcels booked 3–16 weeks ago (settled).
      </p>
      {m.metrics.length === 0 ? (
        <EmptyState icon={BarChart3} title="Not enough stores yet" description="A number appears once enough other stores have enough orders to compare fairly." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {m.metrics.map((x) => {
            const q = x.market!;
            const pos = x.position ? POSITION[x.position] : null;
            const lo = Math.min(q.p25, x.mine ?? q.p25);
            const hi = Math.max(q.p75, x.mine ?? q.p75);
            const span = hi - lo || 1;
            const at = (v: number) => `${((v - lo) / span) * 100}%`;
            return (
              <Card key={x.key}>
                <CardHeader title={x.label} description={`${q.n} stores`} action={pos ? <Badge tone={pos.tone}>{pos.label}</Badge> : undefined} />
                <CardBody className="space-y-3">
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-xs text-muted">You</p>
                      <p className="text-2xl font-extrabold text-ink">{fmt(x, x.mine)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-muted">Typical store</p>
                      <p className="text-lg font-bold text-ink">{fmt(x, q.median)}</p>
                    </div>
                  </div>
                  <div className="relative h-2 rounded-full bg-sunken">
                    <span className="absolute h-2 rounded-full bg-brand-200" style={{ left: at(q.p25), width: `calc(${at(q.p75)} - ${at(q.p25)})` }} />
                    <span className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-ink/40" style={{ left: at(q.median) }} />
                    {x.mine != null && <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-brand-600 shadow" style={{ left: at(x.mine) }} />}
                  </div>
                  <p className="text-xs text-muted">
                    Middle half of stores: {fmt(x, q.p25)} – {fmt(x, q.p75)}
                  </p>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
      {m.angles.length > 0 && (
        <Card>
          <CardHeader title="Angles in proven competitor ads" description="What the ads that keep running lean on, across every store tracking competitors (3+ stores per angle)." />
          <CardBody className="space-y-2">
            {m.angles.map((a) => (
              <div key={a.angle} className="flex items-center gap-3 text-sm">
                <span className="w-40 shrink-0 text-ink">{ANGLE_LABEL[a.angle] ?? a.angle}</span>
                <span className="h-2 flex-1 rounded-full bg-sunken">
                  <span className="block h-2 rounded-full bg-violet-500" style={{ width: `${Math.min(100, a.share * 100 * 2.5)}%` }} />
                </span>
                <span className="w-12 text-right text-muted">{Math.round(a.share * 100)}%</span>
              </div>
            ))}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
