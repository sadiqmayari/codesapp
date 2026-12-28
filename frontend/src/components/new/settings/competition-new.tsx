'use client';

/**
 * Competition settings in the new design. State, load and save stay in
 * components/settings/competition.tsx; this is the view.
 */
import { Minus, Plus } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import type { GameConfig } from '@/lib/gamification';

type PointKey = keyof GameConfig['points'];

const POINT_ROWS: Array<[PointKey, string, string, number]> = [
  ['perOrder', 'Each order created', 'For every order the agent makes', 1],
  ['perRevenue1000', 'Each 1,000 of sales', 'Grows with the value of the orders', 1],
  ['perChat', 'Each chat handled', 'Rewards answering more customers', 1],
  ['perCartRecovered', 'Each cart recovered', 'An abandoned cart that became an order', 1],
  ['conversionBonusMax', 'Most for turning chats into orders', 'Multiplied by the share of chats that became orders', 5],
  ['speedBonusMax', 'Most for fast replies', 'Full when replies are fast, less as they slow down', 5],
];

/** A made-up but typical day, scored with the weights in the form. Same rule as the server (salesPoints in performance-math): a recovered cart scores the cart rate INSTEAD of the order rate. */
const DAY = { orders: 12, sales: 60000, chats: 40, carts: 2, conversion: 0.3 };

function exampleDay(p: GameConfig['points']) {
  const parts: Array<[string, number]> = [
    [`${DAY.orders - DAY.carts} orders`, (DAY.orders - DAY.carts) * p.perOrder],
    [`Rs ${DAY.sales.toLocaleString()} of sales`, (DAY.sales / 1000) * p.perRevenue1000],
    [`${DAY.chats} chats`, DAY.chats * p.perChat],
    [`${DAY.carts} carts recovered`, DAY.carts * p.perCartRecovered],
    [`${Math.round(DAY.conversion * 100)}% of chats became orders`, DAY.conversion * p.conversionBonusMax],
    ['fast replies', p.speedBonusMax],
  ];
  const clean = parts.map(([l, v]) => [l, Number.isFinite(v) ? Math.round(v) : 0] as [string, number]);
  return { parts: clean, total: clean.reduce((n, [, v]) => n + v, 0) };
}

function Stepper({
  label,
  value,
  step,
  onChange,
}: {
  label: string;
  value: number;
  step: number;
  onChange: (n: number) => void;
}) {
  const v = Number.isFinite(value) ? value : 0;
  return (
    <div className="nks-stepper">
      <button type="button" aria-label={`Less: ${label}`} disabled={v <= 0} onClick={() => onChange(Math.max(0, v - step))}>
        <Minus size={18} aria-hidden />
      </button>
      <input
        type="number"
        min={0}
        inputMode="numeric"
        aria-label={label}
        value={v}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
      />
      <button type="button" aria-label={`More: ${label}`} onClick={() => onChange(v + step)}>
        <Plus size={18} aria-hidden />
      </button>
    </div>
  );
}

export function CompetitionNew({
  config,
  setPoint,
  setSpeed,
  setBadge,
  setVisibility,
}: {
  config: GameConfig;
  setPoint: (key: PointKey, value: number) => void;
  setSpeed: (key: keyof GameConfig['speed'], value: number) => void;
  setBadge: (idx: number, patch: Partial<GameConfig['badges'][number]>) => void;
  setVisibility: (patch: Partial<GameConfig['visibility']>) => void;
}) {
  const ex = exampleDay(config.points);
  return (
    <div className="nks-comp">
      <section className="nks-pcard">
        <h3>What agents see about each other</h3>
        <p className="nks-hint">Owners and admins always see everything.</p>
        <ul className="nks-rows">
          <li>
            <span className="nks-right-t">
              <strong>Team sales</strong>
              <small>Each colleague&apos;s net sales and delivered orders on the leaderboard.</small>
            </span>
            <Switch
              label="Show team sales to agents"
              checked={config.visibility?.shareSales ?? true}
              onChange={(v) => setVisibility({ shareSales: v })}
            />
          </li>
          <li>
            <span className="nks-right-t">
              <strong>Team commission</strong>
              <small>What each colleague has earned in commission this month.</small>
            </span>
            <Switch
              label="Show team commission to agents"
              checked={config.visibility?.shareCommission ?? true}
              onChange={(v) => setVisibility({ shareCommission: v })}
            />
          </li>
        </ul>
      </section>

      <section className="nks-pcard">
        <h3>Points</h3>
        <ul className="nks-rows">
          {POINT_ROWS.map(([key, label, hint, step]) => (
            <li key={key}>
              <span className="nks-right-t">
                <strong>{label}</strong>
                <small>{hint}</small>
              </span>
              <Stepper label={label} value={config.points[key]} step={step} onChange={(n) => setPoint(key, n)} />
            </li>
          ))}
        </ul>
        <div className="nks-example" aria-live="polite">
          <p>
            An example day scores <b>{ex.total.toLocaleString()} points</b> with these numbers.
          </p>
          <ul>
            {ex.parts.map(([l, v]) => (
              <li key={l}>
                <span>{l}</span>
                <b>{v.toLocaleString()}</b>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="nks-pcard">
        <h3>Fast replies</h3>
        <p className="nks-hint">
          Full points at or under the fast time, fewer as replies slow down, none at the slow time.
        </p>
        <ul className="nks-rows">
          <li>
            <span className="nks-right-t">
              <strong>Fast</strong>
              <small>Seconds to the first reply</small>
            </span>
            <Stepper label="Fast reply, seconds" value={config.speed.fastSec} step={30} onChange={(n) => setSpeed('fastSec', n)} />
          </li>
          <li>
            <span className="nks-right-t">
              <strong>Slow</strong>
              <small>Seconds to the first reply</small>
            </span>
            <Stepper label="Slow reply, seconds" value={config.speed.slowSec} step={60} onChange={(n) => setSpeed('slowSec', n)} />
          </li>
        </ul>
      </section>

      {config.badges.length > 0 && (
        <section className="nks-pcard">
          <h3>Badges</h3>
          <p className="nks-hint">The name of each badge and the number an agent must reach.</p>
          <ul className="nks-badges">
            {config.badges.map((b, i) => (
              <li key={b.id}>
                <input
                  className="nks-inp"
                  value={b.label}
                  aria-label="Badge name"
                  onChange={(e) => setBadge(i, { label: e.target.value })}
                />
                <div>
                  <span>
                    {b.type === 'rank' ? 'rank in ' : ''}
                    {b.metric} {b.op}
                  </span>
                  <input
                    className="nks-inp"
                    type="number"
                    inputMode="numeric"
                    aria-label={`${b.label} number`}
                    value={b.threshold}
                    onChange={(e) => setBadge(i, { threshold: Number(e.target.value) })}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
