'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, ExternalLink, Plus, X } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { fullMoney, money, useNumberMode } from '@/lib/format-number';
import { calendarApi, LINK_LABEL, rangeText, TYPE_DOT, TYPE_LABEL, type EventDetail, type PlanEvent, type Suggestion } from '@/lib/marketing-calendar';
import { useToast } from '@/components/toast';
import { blockedModuleFor, lockedAccessFor } from '@/components/app-shell/nav-config';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/modal';
import { SideSheet } from '@/components/ui/side-sheet';
import { SkeletonRows } from '@/components/ui/skeleton';

const STEP = { plan: 'Plan', brief: 'Brief', content: 'Content', stock: 'Stock', live: 'Live', result: 'Result' } as const;
const sign = (v: number | null) => (v == null ? null : `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`);
const diff = (a: number, b: number) => (b > 0 ? sign(a / b - 1) : null);

/** One campaign: how far along it is, what belongs to it, and what it brought. */
export function EventSheet({ id, brands, nonce, onClose, onEdit, onChanged }: { id: number | null; brands: Array<{ id: number; name: string }>; nonce: number; onClose: () => void; onEdit: (e: PlanEvent) => void; onChanged: () => void }) {
  const toast = useToast();
  const { user } = useAuth();
  const mods = user?.company?.modules;
  // Only offer screens this person can really open.
  const open = (path: string) => (lockedAccessFor(user?.role)?.allowed(path) ?? true) && !blockedModuleFor(path, mods);
  const mode = useNumberMode()[0];
  const [e, setE] = useState<EventDetail | null>(null);
  const [sug, setSug] = useState<Suggestion[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [del, setDel] = useState(false);
  const cur = e?.currency ?? null;
  const load = useCallback(async () => {
    if (!id) return;
    try {
      const r = await calendarApi.event(id);
      setE(r);
      if (r.canEdit) calendarApi.suggestions(id).then(setSug).catch(() => setSug([]));
    } catch (x) {
      toast.error(x instanceof ApiError ? x.userMessage : 'Could not load the campaign.');
      onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => { setE(null); setSug(null); void load(); }, [load]);
  useEffect(() => { if (nonce) void load(); }, [nonce, load]);
  const run = async (key: string, job: () => Promise<unknown>, said?: string) => {
    setBusy(key);
    try { await job(); if (said) toast.success(said); await load(); } catch (x) { toast.error(x instanceof ApiError ? x.userMessage : 'Could not save.'); } finally { setBusy(null); }
  };
  const r = e?.result;
  const adHref = e ? `/growth/campaigns/new?${new URLSearchParams({ name: e.title }).toString()}` : '#';

  return (
    <SideSheet
      open={!!id} onClose={onClose} width="lg" title={e?.title ?? 'Campaign'}
      subtitle={e ? <span className="inline-flex flex-wrap items-center gap-x-2"><i className={cn('h-2.5 w-2.5 rounded-sm', TYPE_DOT[e.type])} />{rangeText(e.from, e.to)} · {TYPE_LABEL[e.type]}{e.brandId ? ` · ${brands.find((b) => b.id === e.brandId)?.name ?? 'Brand'}` : ''}</span> : undefined}
      footer={e?.canEdit ? <div className="flex justify-between"><Button variant="ghost" onClick={() => setDel(true)}>Delete</Button><Button variant="secondary" onClick={() => onEdit(e)}>Change</Button></div> : undefined}
    >
      {!e ? <SkeletonRows rows={8} /> : (
        <div className="space-y-6">
          <ol className="space-y-0">
            {e.steps.map((s, i) => (
              <li key={s.key} className="relative flex gap-3 pb-3 last:pb-0">
                {i < e.steps.length - 1 && <i className={cn('absolute left-[11px] top-6 h-full w-0.5', s.state === 'done' ? 'bg-brand-500' : 'bg-line')} />}
                <span className={cn('relative grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold', s.state === 'done' ? 'bg-brand-500 text-white' : s.state === 'warn' ? 'bg-amber-400 text-black' : 'border-2 border-line bg-surface text-muted')}>{s.state === 'done' ? <Check size={13} /> : s.state === 'warn' ? '!' : ''}</span>
                <span className="text-sm"><b className="text-ink">{STEP[s.key]}</b> <span className={s.state === 'warn' ? 'font-semibold text-amber-800 dark:text-amber-300' : 'text-muted'}>{s.text}</span></span>
              </li>
            ))}
          </ol>

          {r && (
            <section>
              <h3 className="text-sm font-bold text-ink">{r.over ? 'Result' : 'So far'}, {r.days} {r.days === 1 ? 'day' : 'days'}</h3>
              <p className="text-xs text-muted">Against the {r.days === 1 ? 'day' : `${r.days} days`} before, {rangeText(r.prev.from, r.prev.to)}.</p>
              <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3">
                <Num k="Gross sales" v={r.sales != null ? money(r.sales, cur, mode) : sign(r.salesChange) ?? '–'} title={r.sales != null ? fullMoney(r.sales, cur) : undefined} change={r.sales != null ? sign(r.salesChange) : null} />
                <Num k="Orders" v={r.orders.toLocaleString('en-US')} change={diff(r.orders, r.ordersWas)} />
                <Num k="Units" v={r.units.toLocaleString('en-US')} change={diff(r.units, r.unitsWas)} />
                <Num k="First-time buyers" v={r.newCustomers.toLocaleString('en-US')} change={diff(r.newCustomers, r.newCustomersWas)} />
                {r.ads && <Num k="Orders from linked ads" v={r.ads.orders.toLocaleString('en-US')} change={null} note={r.ads.spend != null ? `${money(r.ads.spend, cur, mode)} spent, ${money(r.ads.sales, cur, mode)} net sales` : undefined} />}
              </dl>
              <p className="mt-2 text-xs text-muted">This is what sold on these days. It doesn’t prove the campaign caused all of it.</p>
            </section>
          )}

          {(e.offer || e.brief) && <section><h3 className="text-sm font-bold text-ink">Offer and brief</h3>{e.offer && <p className="text-sm font-semibold text-ink">{e.offer}</p>}{e.brief && <p className="whitespace-pre-line text-sm text-ink">{e.brief}</p>}</section>}

          {e.products.length > 0 && (
            <section>
              <h3 className="text-sm font-bold text-ink">Products</h3>
              <ul className="mt-1 divide-y divide-line">
                {e.products.map((p) => {
                  const s = e.stock?.find((x) => x.title === p.title);
                  return <li key={p.key} className="flex items-start justify-between gap-3 py-2 text-sm"><span className="text-ink">{p.title}</span><span className={cn('shrink-0 text-right', s?.short ? 'font-bold text-red-600 dark:text-red-400' : 'text-muted')}>{!s ? 'Stock not counted' : `${s.ready.toLocaleString('en-US')} ready${s.days != null ? `, ${s.days} days` : ''}`}{s && s.incoming > 0 && <span className="block text-xs font-normal text-muted">{s.incoming.toLocaleString('en-US')} on the way</span>}</span></li>;
                })}
              </ul>
            </section>
          )}

          <section>
            <h3 className="text-sm font-bold text-ink">What belongs to it</h3>
            <ul className="mt-1 divide-y divide-line">
              {e.links.map((l) => (
                <li key={l.id} className="flex items-center gap-3 py-2">
                  <span className="w-24 shrink-0 text-xs font-semibold text-muted">{LINK_LABEL[l.kind]}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-ink">{l.name}</span><span className="block text-xs text-muted first-letter:uppercase">{l.state}</span></span>
                  {l.href && (l.href.startsWith('http') || open(l.href)) && (l.href.startsWith('http') ? <a href={l.href} target="_blank" rel="noreferrer" aria-label={`Open ${l.name}`} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"><ExternalLink size={14} /></a> : <Link href={l.href} aria-label={`Open ${l.name}`} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"><ExternalLink size={14} /></Link>)}
                  {e.canEdit && <button type="button" aria-label={`Unlink ${l.name}`} disabled={!!busy} onClick={() => void run(`u${l.id}`, () => calendarApi.unlink(e.id, l.id))} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"><X size={14} /></button>}
                </li>
              ))}
              {!e.links.length && <li className="py-2 text-sm text-muted">Nothing linked yet.</li>}
            </ul>
            {e.canEdit && (
              <div className="mt-2 flex flex-wrap gap-2">
                {mods?.content && open('/content') && !e.links.some((l) => l.kind === 'content') && <Button size="sm" variant="secondary" loading={busy === 'folder'} onClick={() => void run('folder', () => calendarApi.contentFolder(e.id), 'Content folder made')}>Make a content folder</Button>}
                {mods?.growth_publish && <Link href={adHref}><Button size="sm" variant="secondary">Create ads</Button></Link>}
                {open('/broadcasts/new') && <Link href="/broadcasts/new"><Button size="sm" variant="secondary">New broadcast</Button></Link>}
                {mods?.social_publish && open('/content/posts') && <Link href="/content/posts"><Button size="sm" variant="secondary">New post</Button></Link>}
              </div>
            )}
          </section>

          {e.canEdit && !!sug?.length && (
            <section>
              <h3 className="text-sm font-bold text-ink">Is this part of it?</h3>
              <ul className="mt-1 divide-y divide-line">
                {sug.map((s) => (
                  <li key={`${s.kind}${s.ref}`} className="flex items-center gap-3 py-2">
                    <span className="w-24 shrink-0 text-xs font-semibold text-muted">{LINK_LABEL[s.kind]}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-ink">{s.name}</span><span className="text-xs text-muted">{s.why}</span></span>
                    <Button size="sm" variant="secondary" loading={busy === s.ref} disabled={!!busy} onClick={() => void run(s.ref, () => calendarApi.link(e.id, s.kind, s.ref))}><Plus size={14} /> Add</Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      <ConfirmDialog open={del} danger title={`Delete ${e?.title ?? 'this campaign'}?`} message="It disappears from the calendar. Ads, content, posts and broadcasts stay as they are." confirmLabel="Delete" busy={busy === 'del'} onCancel={() => setDel(false)}
        onConfirm={() => { if (!e) return; setBusy('del'); calendarApi.remove(e.id).then(() => { toast.success('Campaign deleted'); setDel(false); onClose(); onChanged(); }).catch((x) => toast.error(x instanceof ApiError ? x.userMessage : 'Could not delete it.')).finally(() => setBusy(null)); }} />
    </SideSheet>
  );
}

function Num({ k, v, change, note, title }: { k: string; v: string; change: string | null; note?: string; title?: string }) {
  return (
    <div title={title}>
      <dt className="text-xs font-semibold text-muted">{k}</dt>
      <dd className="text-lg font-extrabold tabular-nums text-ink">{v}{change && <span className={cn('ml-1.5 text-xs font-bold', change.startsWith('+') ? 'text-emerald-700 dark:text-emerald-400' : change.startsWith('-') ? 'text-red-600 dark:text-red-400' : 'text-muted')}>{change}</span>}</dd>
      {note && <dd className="text-xs text-muted">{note}</dd>}
    </div>
  );
}
