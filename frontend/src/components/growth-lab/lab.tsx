'use client';

import { useCallback, useEffect, useState } from 'react';
import { Microscope, RefreshCw, Trophy } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonCards } from '@/components/ui/skeleton';
import { useToast } from '@/components/toast';
import { formatMoney } from '@/lib/money';
import { getLab, runLab, type LabRow, type Learning } from '@/lib/growth-lab';

const VERDICT_TONE: Record<string, BadgeTone> = { winner: 'success', promising: 'info', testing: 'neutral', loser: 'danger', fatigued: 'warn' };
const pct = (v: number | null | undefined) => (v == null ? '—' : `${v.toFixed(1)}%`);

export function LabTab({ currency }: { currency: string }) {
  const toast = useToast();
  const [d, setD] = useState<{ own: LabRow[]; competitor: LabRow[]; recipe: Learning[] } | null>(null);
  const load = useCallback(async () => {
    try {
      setD(await getLab());
    } catch {
      setD({ own: [], competitor: [], recipe: [] });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!d) return <SkeletonCards />;
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title={<span className="inline-flex items-center gap-1.5"><Trophy className="h-4 w-4 text-violet-600" /> Winning recipe</span>}
          description="What your best ads have in common — every new creative is built from this."
          action={
            <Button size="sm" variant="secondary" onClick={async () => { await runLab(); toast.success('Re-ranking your ads — refresh in a minute'); }}>
              <RefreshCw className="h-4 w-4" /> Re-rank now
            </Button>
          }
        />
        <CardBody>
          {d.recipe.length ? (
            <ul className="space-y-1.5">{d.recipe.map((r) => <li key={r.id} className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900 dark:bg-violet-950 dark:text-violet-100">{r.text}</li>)}</ul>
          ) : (
            <p className="text-sm text-muted">Needs at least 3 judged ads with spend. Keep testing — the recipe appears here.</p>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Your ads, ranked by what customers did" description="Last 28 days. Hook = 3-second views ÷ impressions · Hold = full views ÷ 3-second views · ROAS uses expected net after returns." />
        <CardBody>
          {!d.own.length ? (
            <EmptyState compact icon={Microscope} title="No ads to rank yet" description="Connect an ad account in Growth → Connections." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-2 pr-3">Ad</th>
                    <th className="px-2">Verdict</th>
                    <th className="px-2 text-right">Score</th>
                    <th className="px-2 text-right">Spend</th>
                    <th className="px-2 text-right">Orders</th>
                    <th className="px-2 text-right">ROAS</th>
                    <th className="px-2 text-right">Hook</th>
                    <th className="px-2 text-right">Hold</th>
                    <th className="px-2 text-right">CTR</th>
                    <th className="px-2">Tags</th>
                  </tr>
                </thead>
                <tbody>
                  {d.own.map((r) => {
                    const m = r.metrics ?? {};
                    return (
                      <tr key={r.id} className="border-t border-line">
                        <td className="py-2 pr-3">
                          <div className="flex items-center gap-2">
                            {r.thumb ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={r.thumb} alt="" className="h-10 w-10 rounded object-cover" />
                            ) : (
                              <span className="h-10 w-10 rounded bg-sunken" />
                            )}
                            <span className="line-clamp-2 max-w-[220px]">{r.name}</span>
                          </div>
                        </td>
                        <td className="px-2"><Badge tone={VERDICT_TONE[r.verdict ?? ''] ?? 'neutral'}>{r.verdict}</Badge></td>
                        <td className="px-2 text-right font-semibold">{r.score != null ? Math.round(r.score) : '—'}</td>
                        <td className="px-2 text-right">{formatMoney(Math.round(m.spend ?? 0), currency)}</td>
                        <td className="px-2 text-right">{m.orders ?? 0}</td>
                        <td className="px-2 text-right">{m.expRoas != null ? `${m.expRoas.toFixed(2)}×` : '—'}</td>
                        <td className="px-2 text-right">{pct(m.hookRate)}</td>
                        <td className="px-2 text-right">{pct(m.holdRate)}</td>
                        <td className="px-2 text-right">{pct(m.ctr)}</td>
                        <td className="px-2">
                          <div className="flex flex-wrap gap-1">
                            {Object.values(r.tags ?? {}).map((t) => <span key={t} className="rounded bg-sunken px-1.5 py-0.5 text-[10px]">{t.replace(/_/g, ' ')}</span>)}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Competitor long-runners" description="Ads competitors kept running 30+ days — a sign they make money. The team learns the pattern, never copies them." />
        <CardBody>
          {!d.competitor.length ? (
            <p className="text-sm text-muted">Add competitors with a Facebook page to see their long-running ads.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {d.competitor.map((r) => (
                <div key={r.id} className="rounded-xl border border-line p-2">
                  {r.thumb && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.thumb} alt="" className="aspect-square w-full rounded-lg object-cover" />
                  )}
                  <p className="mt-1.5 line-clamp-2 text-xs font-semibold">{r.name}</p>
                  <p className="text-xs text-muted">{(r.metrics as { daysRunning?: number } | null)?.daysRunning ?? '?'} days running</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {Object.values(r.tags ?? {}).map((t) => <span key={t} className="rounded bg-sunken px-1.5 py-0.5 text-[10px]">{t.replace(/_/g, ' ')}</span>)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
