'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';
import { fullMoney, money, ratio, type NumberMode } from '@/lib/format-number';
import type { CampaignAccount, CampaignNode } from '@/lib/growth';
import { BrandMark, type MarkBrand } from '@/components/icons/brand-logo';
import { evenWord } from './even-bar';

/**
 * New design, Campaigns page: pick a platform, then one ad account. "All" lists
 * every account, grouped under its own heading with a subtotal.
 */
export interface CampaignScope {
  platform: string;
  accountId: number | null;
  /** "All": one block per account (true) or one ranked list (false). */
  grouped: boolean;
}

export interface AccountGroup {
  key: string;
  account: CampaignAccount | null;
  rows: CampaignNode[];
  total: CampaignNode;
}

const SCOPE_KEY = 'ca_growth_campaign_scope';
const LABEL: Record<string, string> = { meta: 'Meta', tiktok: 'TikTok', google: 'Google', snap: 'Snapchat' };
const MARK: Record<string, MarkBrand> = { meta: 'meta', tiktok: 'tiktok', google: 'googleads', snap: 'snapchat' };
const ORDER = ['meta', 'tiktok', 'google', 'snap'];
const NO_ACCOUNT = 'From order links only';

export function loadScope(): CampaignScope {
  try {
    const v = JSON.parse(localStorage.getItem(SCOPE_KEY) ?? 'null') as Partial<CampaignScope> | null;
    return { platform: typeof v?.platform === 'string' ? v.platform : 'all', accountId: typeof v?.accountId === 'number' ? v.accountId : null, grouped: v?.grouped !== false };
  } catch {
    return { platform: 'all', accountId: null, grouped: true };
  }
}

export function saveScope(s: CampaignScope) {
  try {
    localStorage.setItem(SCOPE_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

/** Campaigns of the picked account / platform. Order-link rows have no real account, so they show under All only. */
export function scopeRows(rows: CampaignNode[], s: CampaignScope): CampaignNode[] {
  if (s.accountId) return rows.filter((r) => r.accountId === s.accountId);
  if (s.platform !== 'all') return rows.filter((r) => r.platform === s.platform && r.accountId != null);
  return rows;
}

/** One block per ad account, biggest spend first; the row order inside a block is kept. */
export function groupByAccount(rows: CampaignNode[], accounts: CampaignAccount[], totalOf: (l: CampaignNode[]) => CampaignNode): AccountGroup[] {
  const by = new Map<string, CampaignNode[]>();
  for (const r of rows) {
    const known = accounts.some((a) => a.id === r.accountId);
    const key = known ? String(r.accountId) : 'none';
    by.set(key, [...(by.get(key) ?? []), r]);
  }
  return Array.from(by, ([key, list]) => ({ key, account: accounts.find((a) => String(a.id) === key) ?? null, rows: list, total: totalOf(list) }))
    .sort((a, b) => Number(!a.account) - Number(!b.account) || b.total.spend - a.total.spend);
}

const isOn = (n: CampaignNode) => /^(ACTIVE|ENABLED?)$/i.test(n.status ?? '');
const tone = (r: number | null, be: number | null) => {
  const w = evenWord(r, be);
  return w === 'earns' ? 'nka-go' : w === 'loses' ? 'nka-stop' : undefined;
};

export function PlatformMark({ platform }: { platform: string }) {
  const brand = MARK[platform];
  return brand ? <BrandMark brand={brand} size="xs" /> : null;
}

/** Small "logo + account name" line under a campaign name. */
export function AccountLine({ account }: { account: CampaignAccount | null }) {
  if (!account) return null; // the row already says it comes from order links
  return (
    <span className="nka-accline">
      <PlatformMark platform={account.platform} />
      <span className="nka-cut" title={`${LABEL[account.platform] ?? account.platform} · ${account.name}`}>{account.name}</span>
    </span>
  );
}

/** Heading of one account block. `bare` = inside the wide table, where the columns carry the numbers. */
export function GroupHead({ group, open, onToggle, cur, mode, be, roas, roasLabel, bare }: {
  group: AccountGroup;
  open: boolean;
  onToggle: () => void;
  cur: string | null;
  mode: NumberMode;
  be: number | null;
  roas: number | null;
  roasLabel: string;
  bare?: boolean;
}) {
  const a = group.account;
  const n = group.rows.length;
  return (
    <button type="button" className="nka-ghead" aria-expanded={open} onClick={onToggle}>
      {open ? <ChevronDown size={18} className="shrink-0" /> : <ChevronRight size={18} className="shrink-0" />}
      {a && <PlatformMark platform={a.platform} />}
      <span className="nka-grow">
        <b className="nka-cut" style={{ display: 'block' }}>{a?.name ?? NO_ACCOUNT}</b>
        <small>{n} campaign{n === 1 ? '' : 's'}{!bare && group.total.spend > 0 ? ` · ${money(group.total.spend, cur, mode)}` : ''}</small>
      </span>
      {!bare && roas != null && <span className={cn('roas', tone(roas, be))} title={roasLabel}>{ratio(roas)}</span>}
    </button>
  );
}

/** Platform tabs + one card per ad account. Hidden when only one account is connected. */
export function AccountCards({ rows, accounts, scope, onScope, cur, mode, be, totalOf, roasOf, roasLabel }: {
  rows: CampaignNode[];
  accounts: CampaignAccount[];
  scope: CampaignScope;
  onScope: (s: CampaignScope) => void;
  cur: string | null;
  mode: NumberMode;
  be: number | null;
  totalOf: (l: CampaignNode[]) => CampaignNode;
  roasOf: (n: CampaignNode) => number | null;
  roasLabel: string;
}) {
  const many = accounts.length > 1;
  const [stores, setStores] = useState<Array<{ id: number; label: string }>>([]);
  useEffect(() => {
    if (!many) return;
    apiFetch<Array<{ id: number; label: string }>>('/shopify/stores').then((r) => setStores(Array.isArray(r) ? r : [])).catch(() => setStores([]));
  }, [many]);
  if (!many) return null;

  const platforms = ORDER.filter((p) => accounts.some((a) => a.platform === p));
  const cards = accounts
    .filter((a) => scope.platform === 'all' || a.platform === scope.platform)
    .map((a) => {
      const list = rows.filter((r) => r.accountId === a.id);
      return { a, total: totalOf(list), on: list.filter(isOn).length };
    })
    .sort((x, y) => y.total.spend - x.total.spend || y.on - x.on);

  return (
    <div className="nka-stack">
      {platforms.length > 1 && (
        <div className="nka-side" role="group" aria-label="Ad platform">
          {['all', ...platforms].map((p) => (
            <button key={p} type="button" className="nka-chip" aria-pressed={scope.platform === p} onClick={() => onScope({ ...scope, platform: p, accountId: null })}>
              {p !== 'all' && <PlatformMark platform={p} />}{p === 'all' ? 'All' : LABEL[p]}
            </button>
          ))}
        </div>
      )}
      <div className="nka-accs" role="group" aria-label="Ad account">
        {cards.map(({ a, total, on }) => {
          const r = roasOf(total);
          const picked = scope.accountId === a.id;
          const store = stores.length > 1 ? stores.find((s) => s.id === a.storeId)?.label : null;
          return (
            <button
              key={a.id}
              type="button"
              className="nka-acc"
              aria-pressed={picked}
              title={picked ? 'Show every account again' : `Show only ${a.name}`}
              onClick={() => onScope(picked ? { ...scope, accountId: null } : { ...scope, platform: scope.platform === 'all' ? 'all' : a.platform, accountId: a.id })}
            >
              <span className="nka-row">
                <PlatformMark platform={a.platform} />
                <span className="who nka-grow">
                  <b className="nka-cut">{a.name}</b>
                  <small className="nka-cut">
                    {[store, on ? `${on} active` : 'None active', a.currency && cur && a.currency !== cur ? `${a.currency}, shown in ${cur}` : null].filter(Boolean).join(' · ')}
                  </small>
                </span>
              </span>
              <span className="nums">
                <span>Spent <b title={fullMoney(total.spend, cur)}>{money(total.spend, cur, mode)}</b></span>
                <span title={roasLabel}>ROAS <b className={tone(r, be)}>{ratio(r)}</b></span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
