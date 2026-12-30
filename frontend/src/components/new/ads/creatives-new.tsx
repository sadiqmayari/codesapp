'use client';

import { useMemo, useState } from 'react';
import { ImageOff, Images } from 'lucide-react';
import { fullMoney, money, pct, ratio } from '@/lib/format-number';
import { growthApi, type Creative } from '@/lib/growth';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Modal } from '@/components/ui/modal';
import { useGrowth } from '@/components/growth/growth-filters';
import { AdPlayer } from '@/components/growth/posts/ad-player';
import { ErrorNote, useGrowthData } from '@/components/growth/ui';

type SortKey = 'spend' | 'platformRoas' | 'ctr' | 'hookRate' | 'holdRate' | 'cpa';
const SORTS: Array<[SortKey, string]> = [
  ['spend', 'Most spend'],
  ['platformRoas', 'Best back per rupee'],
  ['ctr', 'Most link clicks'],
  ['hookRate', 'Best first 3 seconds'],
  ['holdRate', 'Watched to the end'],
  ['cpa', 'Lowest cost per order'],
];

const metaCpa = (r: Creative) => (r.platformPurchases > 0 ? r.spend / r.platformPurchases : null);

/** New design: creatives as a wall of pictures. Same endpoint, sort and filter as the legacy page. */
export function CreativesNew() {
  const { mode } = useGrowth();
  const [sort, setSort] = useState<SortKey>('spend');
  const [onlyTired, setOnlyTired] = useState(false);
  const [open, setOpen] = useState<Creative | null>(null);
  const { data, loading, error } = useGrowthData((q, signal) => growthApi.creatives(q, { signal }));

  const rows = useMemo(() => {
    const list = (data?.rows ?? []).filter((r) => !onlyTired || r.fatigued);
    const get = (r: Creative) => (sort === 'cpa' ? metaCpa(r) : (r[sort] as number | null)) ?? (sort === 'cpa' ? Infinity : -Infinity);
    return [...list].sort((a, b) => (sort === 'cpa' ? get(a) - get(b) : get(b) - get(a)));
  }, [data, sort, onlyTired]);

  if (error) return <ErrorNote message={error} />;
  const cur = data?.currency ?? null;
  const tired = (data?.rows ?? []).filter((r) => r.fatigued).length;
  const trend = open?.ctrTrend && open.ctrTrend.prevCtr > 0 ? ((open.ctrTrend.ctr - open.ctrTrend.prevCtr) / open.ctrTrend.prevCtr) * 100 : null;

  return (
    <div className="nka-stack">
      <div className="nka-side">
        <select aria-label="Sort creatives" className="nka-chip" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          {SORTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        {tired > 0 && (
          <button type="button" className="nka-chip" aria-pressed={onlyTired} onClick={() => setOnlyTired((v) => !v)}>
            {tired} getting tired
          </button>
        )}
        <span className="nka-sm nka-muted">{rows.length} ad{rows.length === 1 ? '' : 's'} with spend</span>
      </div>

      {loading && !data ? (
        <div className="nka-wall">
          {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-[4/5] w-full" />)}
        </div>
      ) : !rows.length ? (
        <EmptyState icon={Images} title="No ads with spend in this period" description="Ads show here once an ad account is connected and synced." compact />
      ) : (
        <div className="nka-wall">
          {rows.map((r) => (
            <button key={r.id} type="button" className="nka-tile" onClick={() => setOpen(r)} aria-label={`${r.name}, open figures`}>
              <span className="pic">
                {r.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.thumb} alt="" loading="lazy" />
                ) : (
                  <ImageOff size={22} />
                )}
                {r.fatigued && <span className="nka-tag wait">Getting tired</span>}
              </span>
              <span className="cap">
                <b title={r.name}>{r.name}</b>
                <span className="n">
                  <i title="Purchase value ÷ spend, as the ad platform reports it">{ratio(r.platformRoas)}</i>
                  <span title={fullMoney(r.spend, cur)}>{money(r.spend, cur, mode)}</span>
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ''} size="md">
        {open && (
          <div>
            <p className="nka-sm nka-muted">{open.campaign}</p>
            {open.fatigued && <p className="nka-note wait" style={{ marginTop: 10 }}>This ad is getting tired: fewer people click than a week ago and they see it often.</p>}
            {open.platform === 'meta' && <div style={{ marginTop: 10 }}><AdPlayer key={open.id} adId={open.id} name={open.name} thumb={open.thumb} /></div>}
            <dl className="nka-dl" style={{ marginTop: 10 }}>
              <dt>Spend</dt>
              <dd title={fullMoney(open.spend, cur)}>{money(open.spend, cur, mode)}</dd>
              <dt>Back per rupee, as the platform reports it (ROAS)</dt>
              <dd>{ratio(open.platformRoas)}</dd>
              <dt>Cost per order, as the platform reports it (CPA)</dt>
              <dd>{money(metaCpa(open), cur, mode)}</dd>
              <dt>Watched the first 3 seconds (hook)</dt>
              <dd>{pct(open.hookRate, 0)}</dd>
              <dt>Kept watching to the end (hold)</dt>
              <dd>{pct(open.holdRate, 0)}</dd>
              <dt>Clicked the link (link CTR)</dt>
              <dd>{pct(open.ctr, 2)}</dd>
              <dt>Times each person saw it</dt>
              <dd>{open.frequency?.toFixed(1) ?? '—'}</dd>
              {trend != null && (
                <>
                  <dt>Link clicks, last 7 days vs the 7 before</dt>
                  <dd className={trend >= 0 ? 'nka-go' : 'nka-stop'}>{trend >= 0 ? '+' : '−'}{Math.abs(trend).toFixed(0)}%</dd>
                </>
              )}
            </dl>
          </div>
        )}
      </Modal>
    </div>
  );
}
