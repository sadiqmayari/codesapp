'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fullMoney } from '@/lib/format-number';
import { Button } from '@/components/ui/button';
import type { PostCampaign, PostSet, RunMode } from '@/lib/growth-posts';
import { Thumb } from './thumb';

export interface Place {
  mode: RunMode;
  campaignId?: string;
  adsetId?: string;
}

const times = (v: number | null) => (v == null ? '–' : `${v}×`);

/** The running campaigns, as places to put a post: tap one, or drop a photo on it. */
export function CampaignsSide({
  campaigns, currency, bestSetId, picked, dragging, canRun, reason, open, onClose, onPlace, onTurnOn,
}: {
  campaigns: PostCampaign[];
  currency: string | null;
  bestSetId: string | null;
  picked: number;
  dragging: boolean;
  canRun: boolean;
  reason: string | null;
  open: boolean;
  onClose: () => void;
  /** `dropped` = came from drag and drop (the dragged post is added to the picks). */
  onPlace: (place: Place, dropped: boolean) => void;
  onTurnOn: (c: PostCampaign) => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const armed = canRun && (picked > 0 || dragging);
  const drop = (key: string, place: Place, ok = true) =>
    !ok || !canRun
      ? {}
      : {
          onDragOver: (e: React.DragEvent) => {
            if (!dragging) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            if (over !== key) setOver(key);
          },
          onDragLeave: () => setOver((o) => (o === key ? null : o)),
          onDrop: (e: React.DragEvent) => {
            e.preventDefault();
            setOver(null);
            onPlace(place, true);
          },
        };

  const set = (c: PostCampaign, s: PostSet) => (
    <button key={s.id} type="button" disabled={!s.website || !canRun} className={cn('gp-set', over === s.id && 'gp-over')}
      onClick={() => onPlace({ mode: 'existing', campaignId: c.id, adsetId: s.id }, false)} {...drop(s.id, { mode: 'existing', campaignId: c.id, adsetId: s.id }, s.website)}>
      <span>
        <span className="min-w-0 [overflow-wrap:anywhere]">{s.name ?? 'Ad set'}</span>
        {!s.website ? <span className="gp-tag">Chat ads</span>
          : s.id === bestSetId ? <span className="gp-tag go">Best return</span>
            : s.tired ? <span className="gp-tag wait">Tired</span> : null}
      </span>
      <span className="gp-ads">
        {s.ads.slice(0, 4).map((a) => <Thumb key={a.id} src={a.thumb} className={a.on ? '' : 'off'} title={a.on ? a.name ?? undefined : `${a.name ?? 'Ad'} (switched off)`} />)}
        {s.ads.length > 4 && <span className="gp-mut gp-sm">+{s.ads.length - 4}</span>}
        <i className="add not-italic" aria-hidden><Plus size={18} /></i>
        <span className="gp-mut gp-sm ml-auto text-right">
          {s.roas != null && <><span className="gp-num text-ink">{times(s.roas)}</span> back</>}
          {s.dailyBudget != null && <span className="block">{fullMoney(s.dailyBudget, currency)} a day</span>}
        </span>
      </span>
    </button>
  );

  return (
    <aside className={cn('gp-side sheet', armed && 'arm', open && 'open')} aria-label="Campaigns">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3>{picked ? (picked > 1 ? 'Where should they run?' : 'Where should it run?') : 'Your campaigns'}</h3>
          <p className="gp-mut gp-sm">{!canRun ? reason ?? 'Ads can’t be made on this account yet.' : picked ? 'Choose a place below.' : 'Pick a post, or drag one here.'}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="gp-only-phone h-11 w-11 justify-center rounded-lg text-muted"><X size={20} /></button>
      </div>
      <button type="button" disabled={!canRun} className={cn('gp-slot new', over === 'new' && 'gp-over')} onClick={() => onPlace({ mode: 'campaign' }, false)} {...drop('new', { mode: 'campaign' })}>
        <Plus size={19} aria-hidden /> New campaign
      </button>
      {!campaigns.length && <p className="gp-mut py-4">No campaign is running on this account.</p>}
      {campaigns.map((c) => {
        const off = c.sets.reduce((n, s) => n + s.ads.filter((a) => !a.on).length, 0);
        return (
          <section key={c.id} className="gp-camp">
            <header>
              <div className="min-w-0">
                <b>{c.name ?? 'Campaign'}</b>
                <span className="gp-mut gp-sm">
                  {c.on ? '' : 'Switched off'}{!c.on && c.sharedBudget && c.dailyBudget != null ? ', ' : ''}
                  {c.sharedBudget && c.dailyBudget != null ? `${fullMoney(c.dailyBudget, currency)} a day, shared` : ''}
                </span>
              </div>
              <span className="gp-num" title="Net sales for every rupee spent, last 30 days">{times(c.roas)}</span>
            </header>
            {c.sets.map((s) => set(c, s))}
            <button type="button" disabled={!canRun || !c.canAddSet} title={c.canAddSet ? undefined : 'This campaign has no website ad set to copy the goal from.'}
              className={cn('gp-slot mt-1', over === c.id && 'gp-over')} onClick={() => onPlace({ mode: 'adset', campaignId: c.id }, false)} {...drop(c.id, { mode: 'adset', campaignId: c.id }, c.canAddSet)}>
              <Plus size={17} aria-hidden /> New ad set here
            </button>
            {off > 0 && canRun && <Button className="mt-2 w-full" onClick={() => onTurnOn(c)}>Turn on {off} new {off > 1 ? 'ads' : 'ad'}</Button>}
          </section>
        );
      })}
      {campaigns.length > 0 && <p className="gp-mut gp-sm px-1">× = net sales for each rupee spent, last 30 days.</p>}
    </aside>
  );
}
