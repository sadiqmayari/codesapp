'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Pencil, Plus } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { blockedModuleFor, lockedAccessFor } from '@/components/app-shell/nav-config';
import { ApiError } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { cn } from '@/lib/utils';
import { monthLabel } from '@/lib/growth-plan';
import { calendarApi, dayText, rangeText, TYPE_DOT, TYPE_LABEL, type CalendarMonth, type CalendarYear, type CampaignType, type Occasion, type PlanEvent } from '@/lib/marketing-calendar';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import { SkeletonCards } from '@/components/ui/skeleton';
import { ErrorNote } from '@/components/growth/ui';
import { Seg } from '@/components/growth/targets/parts';
import { EventForm } from './event-form';
import { EventSheet } from './event-sheet';

const monthsOf = (y: number) => Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
const last = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).getUTCDate();
const inMonth = (x: { from: string; to: string }, m: string) => x.from.slice(0, 7) <= m && x.to.slice(0, 7) >= m;
/** Long spans (Ramadan, a league) are background, not a mark on one day. */
const long = (o: Occasion) => Date.parse(o.to) - Date.parse(o.from) > 6 * 86_400_000;

function exportCalendar(d: CalendarYear) {
  const brand = (id: number) => d.brands.find((b) => b.id === id)?.name ?? 'All brands';
  const rows = [
    ...d.events.map((e) => [e.from, e.to, 'Campaign', TYPE_LABEL[e.type], e.title, brand(e.brandId), e.offer, e.quiet ? 'yes' : '', e.datesOpen ? 'days not fixed' : '']),
    ...d.occasions.filter((o) => !o.hidden).map((o) => [o.from, o.to, 'Occasion', o.type, o.title, '', '', o.quiet ? 'yes' : '', o.moon ? 'moon date, may move' : '']),
  ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  downloadCsv(`calendar-${d.year}.csv`, [['First day', 'Last day', 'Kind', 'Type', 'Name', 'Brand', 'Offer', 'Quiet', 'Note'], ...rows]);
}

/** Campaigns of the year beside occasions, and one month day by day. */
export function CalendarView({ month, onMonth, openId, onOpen }: { month: string; onMonth: (m: string) => void; openId: number | null; onOpen: (id: number | null) => void }) {
  const year = Number(month.slice(0, 4));
  const [d, setD] = useState<CalendarYear | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'year' | 'month'>('year');
  const [type, setType] = useState<'all' | CampaignType>('all');
  const [brand, setBrand] = useState(0);
  const [form, setForm] = useState<PlanEvent | 'new' | null>(null);
  const [nonce, setNonce] = useState(0);
  const again = useCallback(() => setNonce((x) => x + 1), []);
  useEffect(() => {
    let live = true;
    calendarApi.year(year).then((r) => { if (live) { setD(r); setError(null); } }).catch((e) => live && setError(e instanceof ApiError ? e.userMessage : 'Could not load the calendar.'));
    return () => { live = false; };
  }, [year, nonce]);
  const events = useMemo(() => (d?.events ?? []).filter((e) => (type === 'all' || e.type === type) && (!brand || !e.brandId || e.brandId === brand)), [d, type, brand]);

  if (error) return <ErrorNote message={error} />;
  if (!d || d.year !== year) return <SkeletonCards count={3} />;
  const types = (['macro', 'micro', 'sale', 'gift', 'campaign'] as CampaignType[]).filter((t) => d.events.some((e) => e.type === t));
  const step = (k: number) => onMonth(new Date(Date.UTC(year, Number(month.slice(5)) - 1 + k, 1)).toISOString().slice(0, 7));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Seg label="View" value={view} options={[['year', 'Year'], ['month', 'Month']]} onChange={setView} />
          <div className="inline-flex items-center rounded-lg bg-sunken p-1">
            <button type="button" aria-label={view === 'year' ? 'Earlier year' : 'Earlier month'} onClick={() => step(view === 'year' ? -12 : -1)} className="grid h-9 w-9 place-items-center rounded-md text-muted hover:text-ink"><ChevronLeft size={16} /></button>
            <span className="min-w-[56px] px-1 text-center text-sm font-bold tabular-nums text-ink">{view === 'year' ? year : monthLabel(month, true)}</span>
            <button type="button" aria-label={view === 'year' ? 'Later year' : 'Later month'} onClick={() => step(view === 'year' ? 12 : 1)} className="grid h-9 w-9 place-items-center rounded-md text-muted hover:text-ink"><ChevronRight size={16} /></button>
          </div>
          {types.length > 1 && (
            <select aria-label="Campaign type" value={type} onChange={(e) => setType(e.target.value as 'all' | CampaignType)} className="h-11 rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink"><option value="all">All types</option>{types.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select>
          )}
          {d.brands.length > 1 && (
            <select aria-label="Brand" value={brand} onChange={(e) => setBrand(Number(e.target.value))} className="h-11 rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink"><option value={0}>All brands</option>{d.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          )}
        </div>
        <div className="flex items-center gap-2">
        <Button variant="secondary" onClick={() => exportCalendar(d)}>Download CSV</Button>
        {d.canEdit && <Button onClick={() => setForm('new')}><Plus size={16} /> Add campaign</Button>}
        </div>
      </div>

      {view === 'year' ? (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div>
            <Card className="divide-y divide-line overflow-hidden">
              {monthsOf(year).map((m) => <YearRow key={m} m={m} events={events.filter((e) => inMonth(e, m))} occasions={d.occasions.filter((o) => !o.hidden && inMonth(o, m))} active={m === month} now={m === d.today.slice(0, 7)} onPick={() => { onMonth(m); if (window.matchMedia('(max-width: 1023px)').matches) document.getElementById('plan-month')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} />)}
            </Card>
            <p className="mt-2 text-xs text-muted">Blocks are campaigns. Thin lines are occasions, red lines are quiet days.</p>
          </div>
          <MonthSide d={d} month={month} events={events.filter((e) => inMonth(e, month))} onOpen={onOpen} onChanged={again} />
        </div>
      ) : (
        <MonthGrid d={d} month={month} events={events.filter((e) => inMonth(e, month))} onOpen={onOpen} />
      )}

      <EventSheet id={openId} brands={d.brands} nonce={nonce} onClose={() => onOpen(null)} onEdit={(e) => setForm(e)} onChanged={again} />
      <EventForm value={form} brands={d.brands} month={month} onClose={() => setForm(null)} onSaved={(e) => { setForm(null); again(); onMonth(e.from.slice(0, 7)); onOpen(e.id); }} />
    </div>
  );
}

function YearRow({ m, events, occasions, active, now, onPick }: { m: string; events: PlanEvent[]; occasions: Occasion[]; active: boolean; now: boolean; onPick: () => void }) {
  const n = last(m);
  const pos = (x: { from: string; to: string }) => {
    const a = x.from.slice(0, 7) < m ? 1 : Number(x.from.slice(8));
    const b = x.to.slice(0, 7) > m ? n : Number(x.to.slice(8));
    return { left: `${((a - 1) / n) * 100}%`, width: `${((b - a + 1) / n) * 100}%` };
  };
  return (
    <button type="button" aria-pressed={active} onClick={onPick} data-no-press className={cn('grid w-full grid-cols-[48px_minmax(0,1fr)] gap-3 px-4 py-3 text-left hover:bg-sunken/60', active && 'bg-sunken')}>
      <span className="text-base font-extrabold text-ink">{monthLabel(m)}{now && <span className="block text-xs font-semibold text-muted">now</span>}</span>
      <span className="min-w-0">
        <span className={cn('relative block h-6 overflow-hidden rounded-md', active ? 'bg-surface' : 'bg-sunken')}>
          {events.map((e) => <i key={e.id} className={cn('absolute top-1 h-4 rounded', TYPE_DOT[e.type], e.datesOpen && 'opacity-50')} style={pos(e)} />)}
          {occasions.filter((o) => !long(o)).map((o) => <u key={o.key} className={cn('absolute inset-y-0', o.quiet ? 'bg-red-500' : 'bg-ink')} style={{ left: `calc(${pos(o).left} + 1px)`, width: 2 }} />)}
        </span>
        <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink">
          {events.map((e) => <span key={e.id} className="inline-flex items-center gap-1.5"><i className={cn('h-2.5 w-2.5 shrink-0 rounded-sm', TYPE_DOT[e.type])} />{e.title}</span>)}
          {!events.length && <span className="text-muted">No campaign</span>}
        </span>
      </span>
    </button>
  );
}

/** The picked month in words: mood, campaigns, occasions. */
function MonthSide({ d, month, events, onOpen, onChanged }: { d: CalendarYear; month: string; events: PlanEvent[]; onOpen: (id: number) => void; onChanged: () => void }) {
  const toast = useToast();
  const note = d.notes.find((n) => n.month === month);
  const [editNote, setEditNote] = useState<string | null>(null);
  const [occ, setOcc] = useState<Occasion | null>(null);
  const [busy, setBusy] = useState(false);
  const list = d.occasions.filter((o) => inMonth(o, month) && (!o.hidden || d.canEdit));
  const brand = (id: number) => d.brands.find((b) => b.id === id)?.name;
  const run = async (job: () => Promise<unknown>) => {
    setBusy(true);
    try { await job(); setEditNote(null); setOcc(null); onChanged(); } catch (e) { toast.error(e instanceof ApiError ? e.userMessage : 'Could not save.'); } finally { setBusy(false); }
  };
  return (
    <div id="plan-month" className="scroll-mt-4 lg:sticky lg:top-4">
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-lg font-bold text-ink">{monthLabel(month, true)}</h2>
        {d.canEdit && <button type="button" aria-label="Change the month note" onClick={() => setEditNote(note?.note ?? '')} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"><Pencil size={14} /></button>}
      </div>
      <p className="text-sm text-muted">{note?.note ?? 'No note for this month.'}</p>
      <h3 className="mt-4 text-sm font-bold text-ink">Campaigns</h3>
      <ul className="divide-y divide-line">
        {events.map((e) => (
          <li key={e.id}>
            <button type="button" onClick={() => onOpen(e.id)} className="flex w-full items-start gap-3 py-2.5 text-left hover:bg-sunken/60">
              <i className={cn('mt-1.5 h-3 w-3 shrink-0 rounded-sm', TYPE_DOT[e.type])} />
              <span className="min-w-0"><span className="text-sm font-semibold text-ink">{e.title}</span><span className="block text-xs text-muted">{rangeText(e.from, e.to)}{e.datesOpen && ', days not fixed'} · {TYPE_LABEL[e.type]}{e.brandId ? ` · ${brand(e.brandId) ?? 'Brand'}` : ''}</span>{e.offer && <span className="block text-xs text-ink">{e.offer}</span>}</span>
            </button>
          </li>
        ))}
        {!events.length && <li className="py-2.5 text-sm text-muted">Nothing planned.</li>}
      </ul>
      <h3 className="mt-4 text-sm font-bold text-ink">Occasions</h3>
      <ul className="divide-y divide-line">
        {list.map((o) => (
          <li key={o.key} className={cn('flex items-start gap-3 py-2', o.hidden && 'opacity-50')}>
            <span className="w-24 shrink-0 text-sm font-semibold tabular-nums text-ink">{rangeText(o.from, o.to)}</span>
            <span className="min-w-0 flex-1 text-sm text-ink">{o.title}
              {o.moon && <span className="block text-xs text-muted">Moon date, may move</span>}
              {o.quiet && <span className="block text-xs font-semibold text-red-600 dark:text-red-400">Quiet day, no sale posts</span>}
              {o.hidden && <span className="block text-xs text-muted">Hidden</span>}
            </span>
            {d.canEdit && <button type="button" aria-label={`Change ${o.title}`} onClick={() => setOcc(o)} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"><Pencil size={14} /></button>}
          </li>
        ))}
        {!list.length && <li className="py-2 text-sm text-muted">None.</li>}
      </ul>

      <Modal open={editNote != null} onClose={() => setEditNote(null)} title={`Note for ${monthLabel(month, true)}`} footer={<Button loading={busy} onClick={() => void run(() => calendarApi.note(month, editNote))}>Save note</Button>}>
        <textarea aria-label="Season and buying mood" rows={6} maxLength={2000} value={editNote ?? ''} onChange={(e) => setEditNote(e.target.value)} className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink" />
        <p className="mt-1 text-xs text-muted">Season and buying mood. Empty brings the ready-made note back.</p>
      </Modal>
      <Modal open={!!occ} onClose={() => setOcc(null)} title={occ?.title ?? ''} footer={<>{occ && (occ.changed || occ.hidden) && <Button variant="secondary" disabled={busy} onClick={() => void run(() => calendarApi.occasion(occ.key, { reset: true }))}>Put back</Button>}<Button loading={busy} onClick={() => occ && void run(() => calendarApi.occasion(occ.key, { from: occ.from, to: occ.to < occ.from ? occ.from : occ.to, quiet: occ.quiet, hidden: occ.hidden }))}>Save</Button></>}>
        {occ && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {(['from', 'to'] as const).map((k) => <label key={k} className="text-sm font-semibold text-muted">{k === 'from' ? 'First day' : 'Last day'}<input type="date" value={occ[k]} onChange={(e) => e.target.value && setOcc({ ...occ, [k]: e.target.value })} className="mt-1 block h-11 w-full rounded-lg border border-line bg-surface px-3 text-base text-ink" /></label>)}
            </div>
            <label className="flex min-h-[44px] items-center gap-3 text-sm text-ink"><input type="checkbox" checked={occ.quiet} onChange={(e) => setOcc({ ...occ, quiet: e.target.checked })} className="h-5 w-5 accent-brand-600" />Quiet day: warn when a post or broadcast is planned</label>
            <label className="flex min-h-[44px] items-center gap-3 text-sm text-ink"><input type="checkbox" checked={occ.hidden} onChange={(e) => setOcc({ ...occ, hidden: e.target.checked })} className="h-5 w-5 accent-brand-600" />Hide from the calendar</label>
          </div>
        )}
      </Modal>
    </Card>
    </div>
  );
}

const ITEM = { content: 'Content', broadcast: 'Broadcast', social_post: 'Post' } as const;
const ITEM_HREF = { content: (id: number) => `/content/${id}`, broadcast: () => '/broadcasts', social_post: () => '/content/posts' } as const;

/** One month day by day, with what the other modules already have on those days. */
function MonthGrid({ d, month, events, onOpen }: { d: CalendarYear; month: string; events: PlanEvent[]; onOpen: (id: number) => void }) {
  const [m, setM] = useState<CalendarMonth | null>(null);
  useEffect(() => {
    let live = true;
    setM(null);
    calendarApi.month(month).then((r) => live && setM(r)).catch(() => live && setM({ month, items: [], daysOff: [] }));
    return () => { live = false; };
  }, [month]);
  const { user } = useAuth();
  const canOpen = (path: string) => (lockedAccessFor(user?.role)?.allowed(path) ?? true) && !blockedModuleFor(path, user?.company?.modules);
  const lead = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;
  const days = Array.from({ length: last(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const at = (day: string) => ({
    ev: events.filter((e) => day >= e.from && day <= e.to), occ: d.occasions.filter((o) => !o.hidden && !long(o) && day >= o.from && day <= o.to),
    items: m?.items.filter((i) => i.day === day) ?? [], off: m?.daysOff.filter((x) => x.day === day) ?? [],
  });
  const cell = (day: string) => {
    const x = at(day);
    const quiet = x.occ.some((o) => o.quiet) || x.ev.some((e) => e.quiet);
    return (
      <>
        <span className={cn('inline-grid h-7 min-w-7 place-items-center rounded-full px-1 text-sm font-bold tabular-nums', day === d.today ? 'bg-ink text-surface' : 'text-ink')}><span className="sm:hidden">{dayText(day)}</span><span className="max-sm:hidden">{Number(day.slice(8))}</span></span>
        {x.occ.map((o) => <span key={o.key} className={cn('block text-xs font-semibold', o.quiet ? 'text-red-600 dark:text-red-400' : 'text-muted')}>{o.title}{o.quiet && ', quiet'}</span>)}
        {x.off.map((o) => <span key={o.title} className="block text-xs text-muted">Office closed: {o.title}</span>)}
        {x.ev.map((e) => <button key={e.id} type="button" onClick={() => onOpen(e.id)} className="mt-1 flex w-full items-center gap-1.5 rounded bg-sunken px-1.5 py-1 text-left text-xs font-semibold text-ink hover:underline"><i className={cn('h-2.5 w-2.5 shrink-0 rounded-sm', TYPE_DOT[e.type])} /><span className="truncate">{e.title}</span></button>)}
        {x.items.map((i) => {
          const href = ITEM_HREF[i.kind](i.id);
          const p = { title: `${ITEM[i.kind]}: ${i.title}`, className: cn('mt-1 block truncate text-xs', quiet ? 'font-bold text-red-600 dark:text-red-400' : 'text-ink') };
          const key = `${i.kind}${i.id}`;
          return canOpen(href) ? <Link key={key} href={href} {...p}>{p.title}</Link> : <span key={key} {...p}>{p.title}</span>;
        })}
      </>
    );
  };
  const busy = days.filter((day) => { const x = at(day); return x.ev.length || x.occ.length || x.items.length || x.off.length || day === d.today; });
  return (
    <Card className="overflow-hidden">
      <div className="hidden sm:block">
        <div className="grid grid-cols-7 border-b border-line">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => <span key={w} className="px-2 py-2 text-xs font-semibold text-muted">{w}</span>)}</div>
        <div className="grid grid-cols-7">
          {Array.from({ length: lead }, (_, i) => <div key={`l${i}`} className="border-b border-r border-line bg-sunken/40" />)}
          {days.map((day) => <div key={day} className="min-h-[104px] min-w-0 border-b border-r border-line p-1.5">{cell(day)}</div>)}
        </div>
      </div>
      <ul className="divide-y divide-line sm:hidden">
        {busy.map((day) => <li key={day} className="px-4 py-3">{cell(day)}</li>)}
        {!busy.length && <li className="p-6 text-center text-sm text-muted">Nothing on any day yet.</li>}
      </ul>
    </Card>
  );
}
