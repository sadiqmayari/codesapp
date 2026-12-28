'use client';

/**
 * Profit and loss in the new design: the one figure that matters (what was
 * kept), where every 100 of sales went, then the statement line by line.
 * Presentation only. The page owns the data, the month and the drill-down.
 */
import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { DRILLABLE, changeText, lineSub } from '@/components/pnl/profit-view';
import { monthLabel, type PnlMonth, type PnlReport } from '@/lib/pnl';
import { Paper, Rs, num, sym } from './parts';

const COSTS = new Set(['cost', 'deduction']);

export function PnlNew({
  r,
  months,
  onLine,
}: {
  r: PnlReport;
  months: PnlMonth[] | null;
  onLine: (key: string, label: string) => void;
}) {
  const s = r.statement;
  const cur = r.currency;
  const loss = s.netProfit < 0;
  const period = r.period.month ? monthLabel(r.period.month) : r.period.label;
  const prev = r.previous ? monthLabel(r.previous.label.slice(0, 7)) : null;

  // Where every 100 of net sales went. Same lines, same amounts as the statement.
  const after = s.lines.slice(s.lines.findIndex((l) => l.key === 'net_sales') + 1);
  const groups =
    s.netSales > 0
      ? after
          .filter((l) => l.kind === 'cost' && Math.abs(l.amount) > 0)
          .map((l) => ({ key: l.key, label: l.label, n: Math.round((Math.abs(l.amount) / s.netSales) * 100) }))
          .filter((g) => g.n > 0)
      : [];
  const kept = s.netSales > 0 ? Math.round((s.netProfit / s.netSales) * 100) : 0;
  const top = Math.max(1, ...s.lines.map((l) => Math.abs(l.amount)));

  return (
    <>
      <Paper>
        <p className="nkm-lbl">{loss ? `You lost in ${period}` : `You kept in ${period}`}</p>
        <p className={`nk-hero nkm-hero ${loss ? 'nkm-stop' : ''}`}>
          <small>{sym(cur)}</small>
          {loss ? '−' : ''}
          {num(Math.abs(s.netProfit))}
        </p>
        <p className="nkm-say">
          {s.margins.net != null ? s.margins.net < 0 ? `For every 100 in sales you lost ${Math.abs(s.margins.net)}.` : `${s.margins.net} of every 100 in sales stayed with you.` : 'No sales in this period yet.'}
          {r.previous
            ? ` ${prev} ${r.previous.netProfit < 0 ? 'lost' : 'kept'} ${sym(cur)} ${num(Math.abs(r.previous.netProfit))}.`
            : ''}
        </p>
      </Paper>

      <div className="nk-grid">
        {groups.length > 0 && (
          <Paper title="Where every 100 of sales went">
            <div className="nkm-hb" role="img" aria-label={`${groups.map((g) => `${g.label} ${g.n}`).join(', ')}, kept ${kept}`}>
              {groups.map((g) => (
                <span key={g.key} style={{ flex: `${g.n} 1 0` }}>
                  <span>
                    {Array.from({ length: Math.min(g.n, 60) }, (_, i) => (
                      <i key={i} />
                    ))}
                  </span>
                  <em>{g.n}</em>
                </span>
              ))}
              {kept > 0 && (
                <span className="k" style={{ flex: `${kept} 1 0` }}>
                  <span>
                    {Array.from({ length: Math.min(kept, 60) }, (_, i) => (
                      <i key={i} />
                    ))}
                  </span>
                  <em>{kept}</em>
                </span>
              )}
            </div>
            <div className="nkm-hl">
              {groups.map((g) => (
                <span key={g.key}>
                  <b>{g.n}</b>
                  {g.label}
                </span>
              ))}
              <span className="k">
                <b>{kept}</b>
                {loss ? 'Lost' : 'Kept'}
              </span>
            </div>
          </Paper>
        )}

        <Paper title="The main figures">
          <div className="nkm-figs">
            <div>
              <span>
                Net sales
                <small>{r.mode === 'with_unfulfilled' ? 'Shipped and not shipped yet, less returns' : 'Shipped, less returns'}</small>
              </span>
              <Rs v={s.netSales} cur={cur} size={28} />
            </div>
            <div>
              <span>
                Left after product cost
                <small>{s.margins.gross != null ? `${s.margins.gross} of every 100` : 'No sales yet'}</small>
              </span>
              <Rs v={s.grossProfit} cur={cur} size={28} />
            </div>
            <div>
              <span>
                All other costs
                <small>Ads, delivery, fees, pay and bills</small>
              </span>
              <Rs v={s.totalCosts} cur={cur} size={28} />
            </div>
          </div>
        </Paper>
      </div>

      <Paper
        flush
        title={`Statement, ${period}`}
        link={
          <span className="nk-muted nk-sm">
            {r.counts.shippedOrders.toLocaleString()} shipped · {r.counts.returnsParcels.toLocaleString()} came back
          </span>
        }
      >
        <div className="nkm-st">
          {s.lines.map((l) => {
            const total = l.kind === 'subtotal' || l.kind === 'total';
            const final = l.kind === 'total';
            const neg = final && l.amount < 0;
            const projected = l.key === 'unfulfilled_gross';
            const drill = DRILLABLE.has(l.key);
            const sub = lineSub(l, r);
            const chg = changeText(l);
            const cls = [l.kind === 'deduction' || projected ? 'child' : '', total ? 'tot' : '', final ? 'end' : '', neg ? 'loss' : '', projected ? 'plus' : '']
              .filter(Boolean)
              .join(' ');
            const body = (
              <>
                <span className="nkm-st-t">
                  <span>
                    {COSTS.has(l.kind) ? '− ' : projected ? '+ ' : ''}
                    {final && neg ? 'Net loss' : l.label}
                    {drill && <ChevronRight className="ml-1 inline h-4 w-4 align-[-2px] text-muted" aria-hidden />}
                  </span>
                  <span className="nkm-st-v">
                    {l.amount < 0 ? '−' : ''}
                    {num(Math.abs(l.amount))}
                  </span>
                </span>
                <span className="nkm-st-b">
                  <i style={{ width: `${(Math.abs(l.amount) / top) * 100}%` }} />
                </span>
                {sub && <small>{sub}</small>}
                <span className="nkm-st-m">
                  {l.pct != null && <span>{l.pct} of every 100 in sales</span>}
                  {prev && l.previous != null && (
                    <span>
                      {prev.split(' ')[0]}: {num(l.previous)}
                      {chg && chg !== '—' ? ` (${chg})` : ''}
                    </span>
                  )}
                </span>
              </>
            );
            return drill ? (
              <button key={l.key} type="button" className={cls} onClick={() => onLine(l.key, l.label)}>
                {body}
              </button>
            ) : (
              <div key={l.key} className={cls}>
                {body}
              </div>
            );
          })}
        </div>
      </Paper>

      <MonthsNew months={months} cur={cur} />
    </>
  );
}

const M_ROWS: Array<{ k: keyof PnlMonth; label: string }> = [
  { k: 'netSales', label: 'Net sales' },
  { k: 'grossProfit', label: 'Left after product cost' },
  { k: 'adSpend', label: 'Ad spend' },
  { k: 'adTax', label: 'Tax on ads' },
  { k: 'delivery', label: 'Delivery' },
  { k: 'payroll', label: 'Pay' },
  { k: 'expenses', label: 'Bills' },
];

/** Month by month: one month at a time on a phone, the whole table on a laptop. */
function MonthsNew({ months, cur }: { months: PnlMonth[] | null; cur: string }) {
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => {
    setPick(null);
  }, [months]);
  if (!months || months.length === 0) return null;
  const m = months.find((x) => x.month === pick) ?? months.find((x) => x.current) ?? months[months.length - 1];
  return (
    <Paper flush title="Month by month">
      <div className="nkm-only-phone" style={{ padding: '0 16px 14px' }}>
        <div className="nk-seg" style={{ display: 'flex', flexWrap: 'wrap', marginBottom: 8 }}>
          {months.map((x) => (
            <button key={x.month} type="button" aria-pressed={x.month === m.month} onClick={() => setPick(x.month)} style={{ minHeight: 44, flex: '1 1 0' }}>
              {monthLabel(x.month).slice(0, 3)}
            </button>
          ))}
        </div>
        <dl className="nkm-kv">
          {M_ROWS.map((row) => (
            <div key={row.k}>
              <dt>{row.label}</dt>
              <dd>{num(m[row.k] as number)}</dd>
            </div>
          ))}
          <div className="sum">
            <dt>
              {m.netProfit < 0 ? 'Lost' : 'Kept'} in {monthLabel(m.month)}
              {m.margin != null ? `, ${m.margin} of every 100` : ''}
            </dt>
            <dd className={m.netProfit < 0 ? 'nkm-stop' : 'nkm-go'}>
              {m.netProfit < 0 ? '−' : ''}
              {num(Math.abs(m.netProfit))}
            </dd>
          </div>
        </dl>
      </div>
      <div className="nkm-only-wide">
        <table className="nkm-mt" data-keep-table>
          <thead>
            <tr>
              <th scope="col">Month</th>
              {M_ROWS.map((row) => (
                <th key={row.k} scope="col">{row.label}</th>
              ))}
              <th scope="col">Kept</th>
              <th scope="col">Of every 100</th>
            </tr>
          </thead>
          <tbody>
            {months.map((x) => (
              <tr key={x.month}>
                <td>
                  {monthLabel(x.month)}
                  {x.current ? ' (now)' : ''}
                </td>
                {M_ROWS.map((row) => (
                  <td key={row.k}>{num(x[row.k] as number)}</td>
                ))}
                <td className={x.netProfit < 0 ? 'nkm-stop' : 'nkm-go'}>
                  {x.netProfit < 0 ? '−' : ''}
                  {num(Math.abs(x.netProfit))}
                </td>
                <td>{x.margin != null ? x.margin : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nk-muted nk-sm" style={{ padding: '0 16px 14px' }}>
        Delivery is the courier statements received that month. All figures in {sym(cur)}.
      </p>
    </Paper>
  );
}
