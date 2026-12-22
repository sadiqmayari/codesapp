'use client';

/**
 * Returns received, in the NEW design. Same data and downloads as the legacy
 * view (useReturnsHistory): period, each day's count by courier, PDF and CSV
 * per day and for the whole period.
 */
import { useMemo } from 'react';
import Link from 'next/link';
import { Download, Loader2, PackageCheck, ScanLine } from 'lucide-react';
import { useReturnsHistory, type ReturnsPreset } from '@/components/orders/use-returns-history';
import { cn } from '@/lib/utils';

const PRESETS: Array<[ReturnsPreset, string]> = [
  ['month', 'This month'],
  ['lastmonth', 'Last month'],
  ['custom', 'Custom'],
];

export function ReturnsNew({ canScan = true, embedded = false }: { canScan?: boolean; embedded?: boolean }) {
  const { preset, setPreset, customFrom, setCustomFrom, customTo, setCustomTo, data, loading, busy, range, download, dayLabel } =
    useReturnsHistory();

  // Period split by courier, added up from the days on screen.
  const byCourier = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of data?.days ?? []) for (const c of d.couriers) m.set(c.courier, (m.get(c.courier) ?? 0) + c.count);
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [data]);
  const total = data?.totalParcels ?? 0;
  const top = byCourier[0]?.[1] ?? 0;

  return (
    <div className={cn('nko-page', embedded && 'embedded')}>
      <div className="nko-head">
        <div className="nko-grow">
          <h1>Returns received</h1>
          <p>Parcels that came back, day by day. Download any day again.</p>
        </div>
        {canScan ? (
          <Link href="/orders/fulfillment/receive" className="nko-btn ink">
            <ScanLine size={18} /> Scan returns
          </Link>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="nko-seg" role="group" aria-label="Period">
          {PRESETS.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={preset === k} onClick={() => setPreset(k)}>
              {label}
            </button>
          ))}
        </div>
        {preset === 'custom' ? (
          <div className="nko-day">
            <input
              type="date"
              aria-label="From"
              value={customFrom}
              max={customTo || undefined}
              onChange={(e) => setCustomFrom(e.target.value)}
            />
            <span>to</span>
            <input
              type="date"
              aria-label="To"
              value={customTo}
              min={customFrom || undefined}
              onChange={(e) => setCustomTo(e.target.value)}
            />
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="nko-card pad flex justify-center py-14">
          <Loader2 size={28} className="animate-spin nko-muted" />
        </div>
      ) : (data?.days.length ?? 0) === 0 ? (
        <div className="nko-card pad flex flex-col items-center gap-2 py-14 text-center">
          <PackageCheck size={30} className="nko-muted" />
          <p className="text-[17px] font-bold">No returns received in this period.</p>
          {canScan ? (
            <Link href="/orders/fulfillment/receive" className="nko-btn sm mt-1">
              <ScanLine size={17} /> Scan some returns
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="nko-two">
          <div className="nko-card">
            <div className="nko-card-h">
              <h2>By day</h2>
            </div>
            {data!.days.map((d) => (
              <div key={d.day} className="nko-li top flex-wrap">
                <span className="nko-grow min-w-[150px]">
                  <span className="t">{dayLabel(d.from)}</span>
                  <span className="s">{d.couriers.map((c) => `${c.courier} ${c.count}`).join(' · ')}</span>
                </span>
                <span className="nko-code text-[26px] leading-none">{d.parcels}</span>
                <span className="flex gap-2">
                  <DlBtn label="PDF" busy={busy === `${d.day}-pdf`} onClick={() => download('pdf', d, `${d.day}-pdf`)} />
                  <DlBtn label="CSV" busy={busy === `${d.day}-csv`} onClick={() => download('csv', d, `${d.day}-csv`)} />
                </span>
              </div>
            ))}
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <div className="nko-card pad">
              <p className="text-[15px] font-bold nko-muted">Came back in this period</p>
              <p className="nko-hero mt-2">{total.toLocaleString()}</p>
              <p className="mt-1 text-[14px] nko-muted">
                parcel{total === 1 ? '' : 's'} over {data!.days.length} day{data!.days.length === 1 ? '' : 's'}
              </p>
              <div className="mt-3 flex gap-2">
                <DlBtn label="PDF, whole period" busy={busy === 'range-pdf'} onClick={() => download('pdf', range, 'range-pdf')} />
                <DlBtn label="CSV" busy={busy === 'range-csv'} onClick={() => download('csv', range, 'range-csv')} />
              </div>
            </div>
            {byCourier.length > 0 ? (
              <div className="nko-card pad">
                <p className="text-[15px] font-bold nko-muted">By courier</p>
                <div className="mt-3 flex flex-col gap-3">
                  {byCourier.map(([name, n]) => (
                    <div key={name}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[15px] font-bold nko-cut">{name}</span>
                        <span className="nko-code text-[20px] leading-none">{n}</span>
                      </div>
                      <div className="nko-meter mt-1.5">
                        <i style={{ width: `${top ? Math.max(4, Math.round((n / top) * 100)) : 0}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

function DlBtn({ label, busy, onClick }: { label: string; busy: boolean; onClick: () => void }) {
  return (
    <button type="button" className="nko-btn sm" onClick={onClick} disabled={busy}>
      {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
      {label}
    </button>
  );
}
