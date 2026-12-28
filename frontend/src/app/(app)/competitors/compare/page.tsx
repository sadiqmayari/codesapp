'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Info, Swords, TriangleAlert } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonCards } from '@/components/ui/skeleton';
import { useToast } from '@/components/toast';
import { useAuth } from '@/context/auth-context';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { draftNow } from '@/lib/growth-lab';
import { getHeadToHead, getOverview, num, pct, SPEND_BAND, type HeadToHead } from '@/lib/competitors';
import { CompetitorAvatar, MomentumBadge, money } from '@/components/competitors/shared';
import { useDesign } from '@/lib/design';
import { CompareNew } from '@/components/new/competitors/compare-new';

export default function HeadToHeadPage() {
  const toast = useToast();
  const design = useDesign();
  const { user } = useAuth();
  const labOn = !!user?.company?.modules?.growth_lab;
  const [all, setAll] = useState<Array<{ id: number; name: string; logo: string | null }> | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [data, setData] = useState<HeadToHead | null>(null);
  const [loading, setLoading] = useState(false);
  const [drafting, setDrafting] = useState<string | null>(null);

  useEffect(() => {
    getOverview()
      .then((o) => {
        const list = o.competitors.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name, logo: c.logo }));
        setAll(list);
        setPicked(list.slice(0, 3).map((c) => c.id));
      })
      .catch(() => setAll([]));
  }, []);

  const load = useCallback(async (ids: number[]) => {
    if (!ids.length) {
      setData(null);
      return;
    }
    setLoading(true);
    try {
      setData(await getHeadToHead(ids));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not compare');
    } finally {
      setLoading(false);
    }
  }, [toast]);
  useEffect(() => {
    void load(picked);
  }, [picked, load]);

  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 3 ? p : [...p, id]));

  const draft = async (key: string, body: { kind: string; note: string }) => {
    setDrafting(key);
    try {
      const r = await draftNow(body);
      toast.success(r.reason ? r.reason : 'Draft sent to Growth Lab approvals');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not draft');
    } finally {
      setDrafting(null);
    }
  };

  if (all == null) return <SkeletonCards count={3} />;
  if (!all.length) return <EmptyState icon={Swords} title="Add competitors first" description="Head-to-head compares your products, prices and ads with up to 3 competitors." />;

  if (design === 'new') return <CompareNew all={all} picked={picked} onToggle={toggle} data={data} loading={loading} labOn={labOn} drafting={drafting} onDraft={(key, body) => void draft(key, body)} />;

  const cur = data?.currency ?? null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">Compare with (up to 3):</span>
        {all.map((c) => (
          <button
            key={c.id}
            onClick={() => toggle(c.id)}
            className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold', picked.includes(c.id) ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line text-muted hover:text-ink')}
          >
            <CompetitorAvatar name={c.name} logo={c.logo} size={18} /> {c.name}
          </button>
        ))}
      </div>

      {loading && !data ? (
        <SkeletonCards count={3} />
      ) : !data ? null : (
        <>
          {data.insights.length > 0 && (
            <Card>
              <CardHeader title="What stands out" description="Found by comparing your last 90 days of sales with their store and ads." />
              <CardBody>
                <ul className="space-y-2">
                  {data.insights.map((i, k) => (
                    <li key={k} className="flex items-start gap-2 text-sm">
                      {i.tone === 'warn' ? <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /> : i.tone === 'good' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />}
                      <span className="flex-1 text-ink">{i.text}</span>
                      {labOn && (
                        <Button size="sm" variant="ghost" loading={drafting === `i${k}`} onClick={() => void draft(`i${k}`, { kind: 'post', note: `Competitor insight to answer (our own words, no competitor names): ${i.text}` })}>
                          Draft a post
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="At a glance" />
            <CardBody className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                    <th className="py-2 pr-3" />
                    <th className="py-2 pr-3 text-ink">You</th>
                    {data.competitors.map((c) => (
                      <th key={c.id} className="py-2 pr-3 text-ink">
                        {c.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="[&_td]:py-2 [&_td]:pr-3">
                  <tr className="border-b border-line/60">
                    <td className="text-muted">Products</td>
                    <td>{num(data.own?.products)} sold in 90 days</td>
                    {data.competitors.map((c) => (
                      <td key={c.id}>{c.store ? `${num(c.store.products)} listed` : '—'}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-line/60">
                    <td className="text-muted">Typical price</td>
                    <td>{money(data.own?.medianPrice, cur)}</td>
                    {data.competitors.map((c) => (
                      <td key={c.id}>{money(c.store?.medianPrice, cur)}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-line/60">
                    <td className="text-muted">On sale</td>
                    <td>—</td>
                    {data.competitors.map((c) => (
                      <td key={c.id}>{c.store ? `${num(c.store.onSale)} (avg ${c.store.avgDiscount}% off)` : '—'}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-line/60">
                    <td className="text-muted">Live ads</td>
                    <td>{num(data.own?.liveAds)}</td>
                    {data.competitors.map((c) => (
                      <td key={c.id}>{c.ads ? `${num(c.ads.live)} · ${c.ads.proven} proven · ${SPEND_BAND[c.ads.spendBand]}` : '—'}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-line/60">
                    <td className="text-muted">Free delivery</td>
                    <td>—</td>
                    {data.competitors.map((c) => (
                      <td key={c.id}>{c.offers ? (c.offers.freeDelivery ? 'Yes' : 'No') : '—'}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-line/60">
                    <td className="text-muted">Instagram followers</td>
                    <td>—</td>
                    {data.competitors.map((c) => (
                      <td key={c.id}>{num(c.social?.instagram?.followers)}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="text-muted">Return rate</td>
                    <td>{pct(data.own?.returnRate)}</td>
                    {data.competitors.map((c) => (
                      <td key={c.id} className="text-muted">
                        not public
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Same products, side by side" description="Your best sellers matched to theirs by product name. % = how their price compares to yours." />
            <CardBody className="overflow-x-auto">
              {data.rows.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">No matching products found yet (needs their store read and your last 90 days of sales).</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                      <th className="py-2 pr-3">Your product</th>
                      {data.competitors.map((c) => (
                        <th key={c.id} className="py-2 pr-3">
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={r.ours.key} className="border-b border-line/60 align-top">
                        <td className="py-2 pr-3">
                          <p className="font-medium text-ink">{r.ours.title}</p>
                          <p className="text-xs text-muted">
                            {money(r.ours.price, cur)} · {num(r.ours.units90)} sold · returns {pct(r.ours.returnRate)}
                          </p>
                        </td>
                        {data.competitors.map((c) => {
                          const t = r.theirs[String(c.id)];
                          return (
                            <td key={c.id} className="py-2 pr-3">
                              {t ? (
                                <div className="space-y-1">
                                  <p className="line-clamp-2 text-xs text-muted">{t.title}</p>
                                  <p className="flex flex-wrap items-center gap-1">
                                    <span className="font-semibold text-ink">{money(t.price, cur)}</span>
                                    {t.pricePct != null && <Badge tone={t.pricePct < 0 ? 'danger' : t.pricePct > 0 ? 'success' : 'neutral'}>{t.pricePct > 0 ? `+${t.pricePct}%` : `${t.pricePct}%`}</Badge>}
                                    {t.discount > 0 && <Badge tone="warn">-{t.discount}%</Badge>}
                                  </p>
                                  <MomentumBadge m={t.momentum} />
                                </div>
                              ) : (
                                <span className="text-xs text-muted">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
