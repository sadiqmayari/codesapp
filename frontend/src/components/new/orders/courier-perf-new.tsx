'use client';

/**
 * Courier performance in the NEW design. The panel
 * (components/orders/board/courier-performance.tsx) owns the data, the period
 * and the parcel list; this file only draws them. Same figures as the old page:
 * rates count finished parcels only (delivered + failed).
 */
import Link from 'next/link';
import { ChevronRight, Loader2, RefreshCw, Search, X } from 'lucide-react';
import type { CourierPerfBucket, CourierPerfCity, CourierPerfRow, CourierPerformance } from '@/lib/couriers';
import type { RoutingOpportunity } from '@/components/orders/board/courier-performance';
import { Courier, Paper, Tag } from '@/components/new/money/parts';
import { CityCode } from '@/components/orders/board/slip-parts';

const n0 = (v: number) => v.toLocaleString('en-US');
const pc = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}%`);
const PERIODS: Array<[number, string]> = [[7, '7 days'], [30, '30 days'], [90, '90 days']];
/** Finished parcels a courier needs before it is called best or fastest. */
const ENOUGH = 15;
const parcels = (n: number) => `${n0(n)} parcel${n === 1 ? '' : 's'}`;

function CourierLine({ c, best, fastest, onDrill }: {
  c: CourierPerfRow; best: boolean; fastest: boolean; onDrill: (c: CourierPerfRow, b: CourierPerfBucket) => void;
}) {
  const coming = Math.max(0, c.failed - c.returnedReceived);
  const base = Math.max(1, c.delivered + c.failed);
  const facts: Array<[CourierPerfBucket, number, string, string]> = [
    ['delivered', c.delivered, 'delivered', 'go'],
    ['in_return', coming, 'not delivered, still out', 'wait'],
    ['received', c.returnedReceived, 'back with you', 'stop'],
  ];
  return (
    <li className="nko-perf">
      <div className="nko-perf-h">
        <span className="nko-grow">
          <Courier k={c.courierType} big />
          <span className="sr-only">{c.courier}</span>
          <span className="nko-perf-tags">
            {best ? <Tag tone="go">Delivers best</Tag> : null}
            {fastest ? <Tag tone="move">Fastest</Tag> : null}
          </span>
        </span>
        <span className="text-right">
          <b className="nk-code nko-perf-n">{pc(c.deliveryRate)}</b>
          <small className="nko-muted">delivered</small>
        </span>
      </div>
      <div className="nko-split" aria-hidden="true">
        <i className="go" style={{ width: `${(c.delivered / base) * 100}%` }} />
        <i className="wait" style={{ width: `${(coming / base) * 100}%` }} />
        <i className="stop" style={{ width: `${(c.returnedReceived / base) * 100}%` }} />
      </div>
      <div className="nko-perf-f nko-key">
        {facts.map(([bucket, n, label, tone]) =>
          n > 0 ? (
            <button key={bucket} type="button" onClick={() => onDrill(c, bucket)} title={`See the ${n0(n)} parcels`}>
              <i className={tone} /><b>{n0(n)}</b> {label}
            </button>
          ) : null,
        )}
      </div>
      <p className="nko-muted text-[14px]">
        {parcels(c.total)} given{c.inProgress > 0 ? `, ${n0(c.inProgress)} not finished yet` : ''}.
        {c.avgLeadDays != null ? ` ${c.avgLeadDays.toFixed(1)} days from order to door.` : ''}
      </p>
    </li>
  );
}

function CityLine({ city }: { city: CourierPerfCity }) {
  const list = city.couriers.filter((c) => c.courier.toLowerCase() !== 'manual');
  const rated = list.filter((c) => c.deliveryRate != null && c.delivered + c.returned + c.failed >= 3);
  const best = [...rated].sort((a, b) => (b.deliveryRate ?? 0) - (a.deliveryRate ?? 0))[0];
  return (
    <li className="nko-perf-city">
      <CityCode city={city.city} size="sm" />
      <span className="nko-grow">
        <b className="block font-bold leading-tight">{city.city}</b>
        <span className="nko-perf-c">
          {[...list].sort((a, b) => b.total - a.total).map((c) => (
            <span key={c.courier} data-best={(rated.length > 1 && c === best) || undefined} title={`${n0(c.delivered)} delivered, ${n0(c.returned)} returned, ${n0(c.failed)} failed of ${n0(c.total)}`}>
              {c.courier} <b>{pc(c.deliveryRate)}</b>
            </span>
          ))}
        </span>
      </span>
      <span className="nko-muted whitespace-nowrap text-[14px]">{parcels(city.total)}</span>
    </li>
  );
}

export function CourierPerfNew({
  data, ranked: every, loading, days, setDays, onRefresh, storeSelect, opportunities, cities, cityQuery, setCityQuery, onDrill,
}: {
  data: CourierPerformance | null;
  ranked: CourierPerfRow[];
  loading: boolean;
  days: number;
  setDays: (d: number) => void;
  onRefresh: () => void;
  storeSelect?: React.ReactNode;
  opportunities: RoutingOpportunity[];
  cities: CourierPerfCity[];
  cityQuery: string;
  setCityQuery: (v: string) => void;
  onDrill: (c: CourierPerfRow, b: CourierPerfBucket) => void;
}) {
  // Orders delivered by hand are not a courier; a handful of parcels proves nothing.
  const ranked = every.filter((c) => c.courierType !== 'manual');
  const rated = ranked.filter((c) => c.deliveryRate != null);
  const sure = rated.filter((c) => c.delivered + c.failed >= ENOUGH);
  const lead = sure.filter((c) => c.avgLeadDays != null).map((c) => c.avgLeadDays as number);
  const quickest = lead.length > 1 ? Math.min(...lead) : null;
  const done = rated.reduce((s, c) => s + c.delivered, 0);
  const failed = rated.reduce((s, c) => s + c.failed, 0);
  const q = cityQuery.trim();
  const all = data?.cities.length ?? 0;

  return (
    <div className="nko-page embedded">
      <div className="nko-head">
        <div className="nko-grow">
          <h1>Couriers</h1>
          <p>Orders placed in the last {days} days, from the couriers&apos; own tracking.</p>
        </div>
      </div>
      <div className="nko-tools">
        <div className="nko-seg" role="group" aria-label="Period">
          {PERIODS.map(([d, l]) => <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>{l}</button>)}
        </div>
        {storeSelect}
        <button type="button" className="nko-btn sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw size={17} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {!data ? (
        <div className="nko-card pad flex justify-center py-14"><Loader2 size={28} className="animate-spin nko-muted" /></div>
      ) : rated.length === 0 ? (
        <div className="nko-card pad py-10 text-center">
          <b className="text-[18px]">No finished parcels in these {days} days</b>
          <p className="nko-muted mt-1">Rates appear once couriers report parcels as delivered or returned.</p>
        </div>
      ) : (
        <div className="nk-grid" style={loading ? { opacity: 0.6, pointerEvents: 'none' } : undefined}>
          <div className="nk-stack">
            <Paper>
              <p className="nkm-lbl">Delivered, all couriers</p>
              <p className="nk-hero nkm-hero">{pc(done / Math.max(1, done + failed))}</p>
              <p className="nkm-say">
                {n0(done)} of {n0(done + failed)} finished parcels reached the customer.
                {sure.length > 1 ? ` ${sure[0].courier} does best with ${pc(sure[0].deliveryRate)}, ${sure[sure.length - 1].courier} least with ${pc(sure[sure.length - 1].deliveryRate)}.` : ''}
              </p>
            </Paper>
            <Paper title="Best first">
              <ol>
                {ranked.map((c) => (
                  <CourierLine
                    key={c.courierType}
                    c={c}
                    best={sure.length > 1 && c === sure[0]}
                    fastest={quickest != null && sure.includes(c) && c.avgLeadDays != null && Math.abs(c.avgLeadDays - quickest) < 0.05}
                    onDrill={onDrill}
                  />
                ))}
              </ol>
              <p className="nko-muted mt-2 text-[14px]">Rates leave out parcels still on the way and orders you delivered by hand. Tap a number to see its parcels.</p>
            </Paper>
          </div>

          <div className="nk-stack">
            {opportunities.length > 0 ? (
              <Paper title="Change the courier in these cities" flush>
                <ul>
                  {opportunities.map((o) => (
                    <li key={o.city} className="nko-perf-city">
                      <CityCode city={o.city} size="sm" />
                      <span className="nko-grow">
                        <b className="block font-bold leading-tight">{o.toCourier} instead of {o.fromCourier}</b>
                        <span className="nko-muted block text-[14px]">
                          {o.city}: {pc(o.toRate)} against {pc(o.fromRate)}. About {n0(o.avoidable)} more delivered out of {n0(o.fromVolume)}.
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                <Link href="/settings/couriers" className="nk-li"><span className="grow"><b>Set the courier for a city</b></span><ChevronRight size={20} /></Link>
              </Paper>
            ) : null}

            <Paper title="City by city" flush>
              <div className="px-4 pb-3">
                <label className="nko-find" style={{ maxWidth: 'none' }}>
                  <Search size={18} />
                  <input value={cityQuery} onChange={(e) => setCityQuery(e.target.value)} placeholder="Find a city" aria-label="Find a city" />
                  {q ? <button type="button" onClick={() => setCityQuery('')} aria-label="Clear"><X size={18} /></button> : null}
                </label>
              </div>
              {cities.length === 0 ? (
                <p className="nk-empty">{q ? `No parcels to “${q}” in these ${days} days.` : 'No city data yet.'}</p>
              ) : (
                <ul>{cities.map((c) => <CityLine key={c.city} city={c} />)}</ul>
              )}
              {!q && all > cities.length ? <p className="nk-empty">The {cities.length} busiest of {n0(all)} cities. Search to find another.</p> : null}
            </Paper>
          </div>
        </div>
      )}
    </div>
  );
}
