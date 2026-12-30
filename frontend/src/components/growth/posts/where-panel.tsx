'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fullMoney } from '@/lib/format-number';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/icons/brand-logo';
import { postsApi, type GrowthPost, type PostCampaign, type RunMode } from '@/lib/growth-posts';
import { Thumb } from './thumb';

export interface Place {
  mode: RunMode;
  campaignId?: string;
  adsetId?: string;
  budget?: string;
}

export const MetaMarks = () => <span className="gp-duo"><BrandMark brand="facebook" size="sm" /><BrandMark brand="instagram" size="sm" /></span>;

/** Where the picked posts should run. The form with link, button and people opens after it. */
export function WherePanel({ accountId, posts, campaigns, currency, bestSetId, open, onClose, onClear, onNext }: {
  accountId: number;
  posts: GrowthPost[];
  campaigns: PostCampaign[];
  currency: string | null;
  bestSetId: string | null;
  /** Phones: the sheet is up. */
  open: boolean;
  onClose: () => void;
  onClear: () => void;
  onNext: (place: Place) => void;
}) {
  const [at, setAt] = useState('new');
  const [budget, setBudget] = useState('');
  const [apps, setApps] = useState<{ id: string; facebook: boolean; instagram: boolean } | null>(null);
  const usable = campaigns.filter((c) => c.canAddSet);
  const [kind, id] = [at.slice(0, 1), at.slice(2)];
  const camp = kind === 'c' ? usable.find((c) => c.id === id) : kind === 's' ? usable.find((c) => c.sets.some((s) => s.id === id)) : undefined;
  const set = kind === 's' ? camp?.sets.find((s) => s.id === id) : undefined;
  const isNew = !camp;
  const ownBudget = isNew || (!set && !camp.sharedBudget);

  useEffect(() => {
    if (kind !== 's') return;
    let live = true;
    postsApi.places(accountId, id).then((r) => live && setApps({ id, ...r })).catch(() => undefined);
    return () => { live = false; };
  }, [accountId, kind, id]);
  const shows = set && apps?.id === set.id ? apps : null;
  const back = (v: number | null) => (v == null ? '' : `, ${v}× back`);
  const line = isNew ? 'Shows on Facebook and Instagram.'
    : !set ? (camp.sharedBudget && camp.dailyBudget != null ? `Shares the ${fullMoney(camp.dailyBudget, currency)} a day this campaign has. Shows on Facebook and Instagram.` : 'Its own budget. Shows on Facebook and Instagram.')
      : `Joins the ads already there, same people and budget${set.dailyBudget != null ? ` (${fullMoney(set.dailyBudget, currency)} a day)` : ''}.`;
  const only = shows && (!shows.facebook || !shows.instagram) ? `This ad set is set to ${shows.instagram ? 'Instagram only, so Facebook is left out' : shows.facebook ? 'Facebook only, so Instagram is left out' : 'neither Facebook nor Instagram'}.` : null;

  const stuck = shows && !shows.facebook ? posts.filter((p) => !p.instagram).length : 0;

  return (
    <aside className={cn('gp-side', open && 'open')} aria-label="Where to run">
      <div className="flex items-start justify-between gap-3">
        <h3>Where should {posts.length > 1 ? 'they' : 'it'} run?</h3>
        <span className="flex gap-1">
          <Button variant="secondary" onClick={onClear}>Clear</Button>
          <button type="button" onClick={onClose} aria-label="Close" className="gp-only-phone h-11 w-11 justify-center rounded-lg text-muted"><X size={20} /></button>
        </span>
      </div>

      <section className="gp-to on">
        <header><MetaMarks /><span><b>Facebook and Instagram</b><span className="gp-mut gp-sm">One ad on both</span></span></header>
        <div className="gp-how">
          {posts.map((p) => (
            <div key={p.id}><Thumb src={p.thumb} /><span><b>The original post</b><span className="gp-mut gp-sm">{p.instagram ? 'Its likes and comments stay on it' : 'Meta allows this one on Facebook only'}</span></span></div>
          ))}
        </div>
        <label htmlFor="gp-at">Campaign</label>
        <select id="gp-at" value={camp ? at : 'new'} onChange={(e) => setAt(e.target.value)}>
          <option value="new">New campaign</option>
          {usable.map((c) => (
            <optgroup key={c.id} label={`${c.name ?? 'Campaign'}${c.on ? '' : ' (switched off)'}`}>
              <option value={`c:${c.id}`}>New ad set in {c.name ?? 'this campaign'}</option>
              {c.sets.filter((s) => s.website).map((s) => <option key={s.id} value={`s:${s.id}`}>{s.name ?? 'Ad set'}{back(s.roas)}{s.id === bestSetId ? ' (best return)' : s.tired ? ' (tired)' : ''}</option>)}
            </optgroup>
          ))}
        </select>
        <p className="gp-mut gp-sm mt-1.5">{line}</p>
        {only && <p className="gp-stop mt-2">{only}{stuck > 0 && ` ${stuck === 1 ? 'One picked post' : `${stuck} picked posts`} can only show on Facebook. Choose another place.`}</p>}
        {ownBudget && (
          <>
            <label htmlFor="gp-day">Budget a day{currency ? `, in ${currency}` : ''}</label>
            <input id="gp-day" type="number" inputMode="decimal" min={1} placeholder="For example 2500" value={budget} onChange={(e) => setBudget(e.target.value)} />
          </>
        )}
      </section>
      {([['tiktok', 'TikTok'], ['youtube', 'YouTube']] as const).map(([b, name]) => (
        <section key={b} className="gp-to"><header><BrandMark brand={b} size="sm" /><span><b>{name}</b><span className="gp-mut gp-sm">Coming soon</span></span></header></section>
      ))}

      <div className="gp-sum">
        <div><span>New spend once turned on</span><span>{ownBudget && !(Number(budget) > 0) ? <span className="gp-mut">Set a budget</span> : <><span className="gp-num">{ownBudget ? fullMoney(Number(budget), currency) : fullMoney(0, currency)}</span> <span className="gp-mut gp-sm">a day</span></>}</span></div>
        <Button className="!h-12 w-full" disabled={stuck > 0} onClick={() => onNext({ mode: isNew ? 'campaign' : set ? 'existing' : 'adset', campaignId: camp?.id, adsetId: set?.id, budget })}>
          Next: people, link and button
        </Button>
      </div>
    </aside>
  );
}
