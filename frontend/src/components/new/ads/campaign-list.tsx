'use client';

import { Fragment, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { count, fullMoney, money, ratio, type NumberMode } from '@/lib/format-number';
import type { CampaignAccount, CampaignNode } from '@/lib/growth';
import { useStaged } from '@/components/growth/manage/staged';
import { BudgetCell, StatusSwitch } from '@/components/growth/manage/budget-cell';
import { AccountLine, GroupHead, type AccountGroup } from './campaign-accounts';
import { EvenBar, evenWord } from './even-bar';

const LEVEL: Record<CampaignNode['level'], string> = { campaign: 'Campaign', adset: 'Ad set', ad: 'Ad' };

/**
 * New design, phones and tablets: campaigns → ad sets → ads as a list you can
 * read. Uses the same staged-change parts as the table (switch, budget, the
 * settings drawer), so nothing goes live before "Look and publish".
 */
export function CampaignList({
  rows,
  total,
  be,
  cur,
  mode,
  canEdit,
  onInspect,
  roasOf,
  roasLabel,
  sortOptions,
  sortId,
  onSort,
  groups,
  accountOf,
}: {
  rows: CampaignNode[];
  total: CampaignNode | null;
  be: number | null;
  cur: string | null;
  mode: NumberMode;
  canEdit: (n: CampaignNode) => boolean;
  onInspect: (n: CampaignNode) => void;
  roasOf: (n: CampaignNode) => number | null;
  roasLabel: string;
  sortOptions: Array<[string, string]>;
  sortId: string;
  onSort: (id: string) => void;
  /** One block per ad account (heading + its campaigns); null = one plain list. */
  groups?: AccountGroup[] | null;
  /** Account line under each campaign when several accounts are listed together. */
  accountOf?: (n: CampaignNode) => CampaignAccount | null;
}) {
  const { pendingFor, scaleFor } = useStaged();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [shut, setShut] = useState<Record<string, boolean>>({});

  const item = (n: CampaignNode, depth: number): React.ReactNode => {
    const key = `${n.level}:${n.id}`;
    const isOpen = !!open[key];
    const staged = !!pendingFor(n.level, n.id) || (n.level === 'campaign' && scaleFor(n.id) != null);
    const r = roasOf(n);
    const word = n.spend > 0 ? evenWord(r, be) : null;
    const live = !!n.status && /ACTIVE|ENABLE/i.test(n.status);
    return (
      <Fragment key={key}>
        <div className={cn('nka-item', depth === 1 && 'kid', depth >= 2 && 'kid2', staged && 'staged')}>
          <div className="nka-row">
            {n.matched && <span className="nka-sw"><StatusSwitch n={n} canEdit={canEdit(n)} /></span>}
            {n.thumb && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={n.thumb} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-md object-cover" />
            )}
            <div className="nka-grow">
              {n.matched ? (
                <button type="button" className="name" onClick={() => onInspect(n)} title={`${n.name} (open settings)`}>{n.name}</button>
              ) : (
                <span className="name" title={n.name}>{n.name}</span>
              )}
              <div className="nka-row nka-sm nka-muted" style={{ gap: 6 }}>
                <span>{LEVEL[n.level]}</span>
                {n.status && <span className={live ? 'nka-tag move' : 'nka-tag'}>{live ? 'On' : n.status.toLowerCase().replace(/_/g, ' ')}</span>}
                {staged && <span className="nka-tag">Not live yet</span>}
                {!n.matched && n.level === 'campaign' && <span title="Order links name a campaign that is not in the connected ad account">From order links only</span>}
              </div>
              {n.level === 'campaign' && accountOf && <AccountLine account={accountOf(n)} />}
            </div>
            <div style={{ textAlign: 'right', flex: 'none' }}>
              <div className="roas" title={roasLabel}>{ratio(r)}</div>
              {word && <div className={cn('word', word === 'earns' ? 'nka-go' : 'nka-stop')}>{word}</div>}
            </div>
            {n.children.length > 0 && (
              <button
                type="button"
                className="nka-open"
                aria-expanded={isOpen}
                aria-label={isOpen ? `Hide what is inside ${n.name}` : `Show what is inside ${n.name}`}
                onClick={() => setOpen((o) => ({ ...o, [key]: !isOpen }))}
              >
                {isOpen ? <ChevronDown size={20} /> : <ChevronRight size={20} />}
              </button>
            )}
          </div>
          {n.spend > 0 && be != null && r != null && (
            <div style={{ marginTop: 8 }}><EvenBar value={r} even={be} small /></div>
          )}
          <div className="facts">
            <span>Spent <b title={fullMoney(n.spend, cur)}>{money(n.spend, cur, mode)}</b></span>
            <span>Net <b title={fullMoney(n.net, cur)}>{money(n.net, cur, mode)}</b></span>
            <span>Orders <b>{count(n.orders, mode)}</b></span>
            {n.cpa != null && <span>Per order <b title={fullMoney(n.cpa, cur)}>{money(n.cpa, cur, mode)}</b></span>}
            {n.matched && n.level !== 'ad' && (
              <span className="nka-row" style={{ gap: 6 }}>Budget <BudgetCell n={n} canEdit={canEdit(n)} /></span>
            )}
          </div>
        </div>
        {isOpen && n.children.map((ch) => item(ch, depth + 1))}
      </Fragment>
    );
  };

  return (
    <div>
      <div className="nka-side" style={{ marginBottom: 4, flexWrap: 'wrap', overflow: 'visible' }}>
        <select aria-label="Sort campaigns" className="nka-chip" value={sortId} onChange={(e) => onSort(e.target.value)}>
          {sortOptions.map(([id, label]) => <option key={id} value={id}>Sort: {label}</option>)}
        </select>
        {be != null && <span className="nka-sm nka-muted">You break even at <b className="nk-code">{be.toFixed(2)}</b></span>}
      </div>
      {groups ? groups.map((g) => (
        <section key={g.key}>
          <GroupHead group={g} open={!shut[g.key]} onToggle={() => setShut((s) => ({ ...s, [g.key]: !s[g.key] }))} cur={cur} mode={mode} be={be} roas={roasOf(g.total)} roasLabel={roasLabel} />
          {!shut[g.key] && <div className="nka-list">{g.rows.map((n) => item(n, 0))}</div>}
        </section>
      )) : <div className="nka-list">{rows.map((n) => item(n, 0))}</div>}
      {total && (
        <div className="nka-total">
          <div className="nka-row nka-between nka-base">
            <b>Total · {rows.length} campaign{rows.length === 1 ? '' : 's'}</b>
            <span className="nk-code" style={{ fontSize: 24 }} title={roasLabel}>{ratio(roasOf(total))}</span>
          </div>
          <div className="nka-item" style={{ padding: 0, boxShadow: 'none' }}>
            <div className="facts">
              <span>Spent <b title={fullMoney(total.spend, cur)}>{money(total.spend, cur, mode)}</b></span>
              <span>Net <b title={fullMoney(total.net, cur)}>{money(total.net, cur, mode)}</b></span>
              <span>Orders <b>{count(total.orders, mode)}</b></span>
              {total.cpa != null && <span>Per order <b title={fullMoney(total.cpa, cur)}>{money(total.cpa, cur, mode)}</b></span>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
