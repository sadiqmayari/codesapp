'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Flame, Megaphone, Plus, Radar, RefreshCw, Sparkles, Store, Users } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonCards } from '@/components/ui/skeleton';
import { useToast } from '@/components/toast';
import { useSocket } from '@/context/socket-context';
import { ApiError } from '@/lib/api';
import { getOverview, makeSummary, num, SPEND_BAND, type CiCompetitor, type CiOverview } from '@/lib/competitors';
import { CompetitorAvatar, CompetitorSheet, EventLine, ago, money } from '@/components/competitors/shared';
import { useDesign } from '@/lib/design';
import { OverviewNew } from '@/components/new/competitors/overview-new';

export default function CompetitorsOverviewPage() {
  const toast = useToast();
  const design = useDesign();
  const { on } = useSocket();
  const [data, setData] = useState<CiOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [summing, setSumming] = useState(false);
  const [feedFilter, setFeedFilter] = useState<'all' | 'alerts'>('all');

  const load = useCallback(async () => {
    try {
      setData(await getOverview());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => on('competitors.event', () => void load()), [on, load]);

  const summary = async () => {
    setSumming(true);
    try {
      await makeSummary();
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not write the summary');
    } finally {
      setSumming(false);
    }
  };

  if (failed && !data) return <EmptyState icon={AlertTriangle} title="Could not load competitors" action={<Button onClick={() => void load()}>Retry</Button>} />;
  if (!data) return <SkeletonCards count={6} />;

  const feed = data.feed.filter((e) => feedFilter === 'all' || e.alert);
  const comps = data.competitors;
  const sheet = (
    <CompetitorSheet
      open={adding}
      onClose={() => setAdding(false)}
      onSaved={() => {
        setAdding(false);
        void load();
      }}
    />
  );

  if (design === 'new')
    return (
      <>
        <OverviewNew data={data} feedFilter={feedFilter} onFeedFilter={setFeedFilter} summing={summing} onSummary={() => void summary()} onAdd={() => setAdding(true)} />
        {sheet}
      </>
    );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {comps.length} of 15 competitors tracked
          {data.budget ? ` · data spend this month $${(data.budget.spentMicros / 1e6).toFixed(2)} of $${(data.budget.capCents / 100).toFixed(0)}` : ''}
        </p>
        <Button onClick={() => setAdding(true)} disabled={comps.length >= 15}>
          <Plus className="h-4 w-4" /> Add competitor
        </Button>
      </div>

      {!data.adLibrary && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Competitor ads and TikTok/Facebook pages are not switched on for this server yet. Stores, prices, offers and Instagram still work.
        </div>
      )}

      {comps.length === 0 ? (
        <EmptyState
          icon={Radar}
          title="No competitors yet"
          description="Add a competitor's store and pages, or let Discover find brands advertising the same products as you."
          action={
            <div className="flex gap-2">
              <Button onClick={() => setAdding(true)}>
                <Plus className="h-4 w-4" /> Add competitor
              </Button>
              <Link href="/competitors/discover">
                <Button variant="secondary">Discover</Button>
              </Link>
            </div>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {comps.map((c) => (
            <CompetitorCard key={c.id} c={c} currency={data.currency} />
          ))}
        </div>
      )}

      {comps.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader
              title="What changed"
              description="New products, price moves, sales, ads and offers — newest first."
              action={
                <div className="flex gap-1 rounded-lg bg-sunken p-0.5 text-xs font-semibold">
                  {(['all', 'alerts'] as const).map((k) => (
                    <button key={k} onClick={() => setFeedFilter(k)} className={`rounded-md px-2.5 py-1 ${feedFilter === k ? 'bg-surface text-ink shadow-sm' : 'text-muted'}`}>
                      {k === 'all' ? 'All' : 'Alerts'}
                    </button>
                  ))}
                </div>
              }
            />
            <CardBody>
              {feed.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">Nothing yet — the first reading sets the baseline, changes show from the next one.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {feed.slice(0, 40).map((e) => (
                    <EventLine key={e.id} e={e} showCompetitor />
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader
              title="Weekly summary"
              description={data.summary ? `Written ${ago(data.summary.at)}` : 'Every Monday morning'}
              action={
                <Button size="sm" variant="secondary" onClick={() => void summary()} loading={summing}>
                  <Sparkles className="h-3.5 w-3.5 text-violet-600" /> Write now
                </Button>
              }
            />
            <CardBody>
              {data.summary?.summary ? (
                <div className="space-y-3 text-sm">
                  <p className="text-ink">{data.summary.summary}</p>
                  {(data.summary.moves ?? []).map((m, i) => (
                    <div key={i} className="rounded-xl border border-line bg-sunken p-3">
                      <p className="font-semibold text-ink">{m.title}</p>
                      <p className="mt-0.5 text-muted">{m.why}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted">No summary yet.</p>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {sheet}
    </div>
  );
}

function CompetitorCard({ c, currency }: { c: CiCompetitor; currency: string | null }) {
  const ig = c.social?.instagram?.followers;
  const tt = c.social?.tiktok?.followers;
  return (
    <Link href={`/competitors/${c.id}`} className="enter hover-lift block rounded-2xl border border-line bg-surface p-4 transition-shadow hover:shadow-md">
      <div className="flex items-center gap-3">
        <CompetitorAvatar name={c.name} logo={c.logo} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold text-ink">{c.name}</p>
          <p className="truncate text-xs text-muted">{c.shopifyDomain ?? c.website ?? c.fbPage ?? '—'}</p>
        </div>
        {c.changes7d > 0 && <Badge tone="info">{c.changes7d} changes</Badge>}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat icon={Store} label="Products" value={c.store ? num(c.store.products) : '—'} sub={c.store ? `${c.store.onSale} on sale` : 'not read'} />
        <Stat icon={Flame} label="Selling fast" value={num(c.hotProducts)} sub={c.store?.medianPrice != null ? `mid ${money(c.store.medianPrice, currency)}` : ''} />
        <Stat icon={Megaphone} label="Live ads" value={c.ads ? num(c.ads.live) : '—'} sub={c.ads ? `${c.ads.proven} proven · ${SPEND_BAND[c.ads.spendBand]}` : 'not read'} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
        {c.offers?.freeDelivery && <Badge tone="warn">Free delivery</Badge>}
        {c.offers?.maxPercentOff ? <Badge tone="warn">Up to {c.offers.maxPercentOff}% off</Badge> : null}
        {c.offers?.bundle && <Badge tone="warn">Bundles</Badge>}
        {(ig != null || tt != null) && (
          <span className="inline-flex items-center gap-1 text-muted">
            <Users className="h-3 w-3" />
            {ig != null ? `IG ${num(ig)}` : ''}
            {ig != null && tt != null ? ' · ' : ''}
            {tt != null ? `TikTok ${num(tt)}` : ''}
          </span>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between text-xs text-muted">
        <span className="inline-flex items-center gap-1">
          <RefreshCw className="h-3 w-3" /> {ago(c.checkedAt)}
        </span>
        {c.error && (
          <span className="inline-flex max-w-[60%] items-center gap-1 truncate text-amber-700" title={c.error}>
            <AlertTriangle className="h-3 w-3 shrink-0" /> {c.error}
          </span>
        )}
      </div>
    </Link>
  );
}

function Stat({ icon: Icon, label, value, sub }: { icon: React.ElementType; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl bg-sunken px-2 py-2">
      <p className="flex items-center justify-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted">
        <Icon className="h-3 w-3" /> {label}
      </p>
      <p className="mt-0.5 text-lg font-extrabold text-ink">{value}</p>
      <p className="truncate text-xs text-muted">{sub}</p>
    </div>
  );
}
