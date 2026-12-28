'use client';

import { useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck, ExternalLink, Loader2, Sparkles, Video } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SideSheet } from '@/components/ui/side-sheet';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { cn, fmtDate } from '@/lib/utils';
import { formatMoney } from '@/lib/money';
import {
  AD_LABEL_META,
  ANGLE_LABEL,
  EVENT_META,
  MOMENTUM_META,
  createCompetitor,
  explainAd,
  productHistory,
  saveAd,
  updateCompetitor,
  type AdLabel,
  type CiAd,
  type CiEvent,
  type CiProduct,
  type CompetitorInput,
  type Momentum,
} from '@/lib/competitors';

export const fieldCls =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-brand-500 focus:outline-none';

export const money = (v: number | null | undefined, currency: string | null) => (v == null ? '—' : formatMoney(v, currency));

export function ago(at: string | null | undefined): string {
  if (!at) return 'never';
  const s = Math.max(0, (Date.now() - Date.parse(at)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 30 * 86400) return `${Math.round(s / 86400)}d ago`;
  return fmtDate(at);
}

export function CompetitorAvatar({ name, logo, size = 40 }: { name: string; logo?: string | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-sunken text-sm font-bold text-muted"
      style={{ width: size, height: size }}
    >
      {logo && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" className="h-full w-full object-cover" onError={() => setBroken(true)} referrerPolicy="no-referrer" />
      ) : (
        initials || '?'
      )}
    </span>
  );
}

export function MomentumBadge({ m }: { m: Momentum }) {
  const meta = MOMENTUM_META[m] ?? MOMENTUM_META.unknown;
  return (
    <Badge tone={meta.tone} title={meta.hint}>
      {meta.label}
    </Badge>
  );
}

export function AdLabelBadge({ l }: { l: AdLabel | null }) {
  if (!l) return null;
  const meta = AD_LABEL_META[l];
  return (
    <Badge tone={meta.tone} title={meta.hint}>
      {meta.label}
    </Badge>
  );
}

export function EventLine({ e, showCompetitor }: { e: CiEvent; showCompetitor?: boolean }) {
  const meta = EVENT_META[e.kind] ?? { tone: 'neutral' as const, label: e.kind.replace(/_/g, ' ') };
  const samples = Array.isArray(e.data?.samples) ? (e.data?.samples as string[]) : [];
  return (
    <li className="flex items-start gap-3 py-2.5">
      <Badge tone={meta.tone} className="mt-0.5 shrink-0">
        {meta.label}
      </Badge>
      <div className="min-w-0 flex-1">
        <p className={cn('text-sm text-ink', e.alert && 'font-semibold')}>
          {showCompetitor && e.competitor ? <span className="text-muted">{e.competitor} · </span> : null}
          {e.title}
        </p>
        {samples.length > 0 && <p className="mt-0.5 truncate text-xs text-muted">e.g. {samples.slice(0, 3).join(' · ')}</p>}
      </div>
      <span className="shrink-0 text-xs text-muted">{ago(e.at)}</span>
    </li>
  );
}

const EMPTY: CompetitorInput = { name: '', website: '', fbPage: '', igHandle: '', tiktokHandle: '', notes: '' };

/** Add / edit a competitor. */
export function CompetitorSheet({
  open,
  initial,
  id,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial?: CompetitorInput | null;
  id?: number | null;
  onClose: () => void;
  onSaved: (id: number) => void;
}) {
  const toast = useToast();
  const [f, setF] = useState<CompetitorInput>(EMPTY);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setF({ ...EMPTY, ...(initial ?? {}) });
  }, [open, initial]);
  const set = (k: keyof CompetitorInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const save = async () => {
    if (!f.name.trim()) return;
    setBusy(true);
    try {
      const body = { ...f, name: f.name.trim() };
      const r = id ? await updateCompetitor(id, body) : await createCompetitor(body);
      toast.success(id ? 'Saved' : 'Added — reading their store now');
      onSaved(r.id);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    } finally {
      setBusy(false);
    }
  };
  return (
    <SideSheet
      open={open}
      onClose={onClose}
      title={id ? 'Edit competitor' : 'Add a competitor'}
      subtitle="Only public data is read: their store, home page, ads and social pages."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy} disabled={!f.name.trim()}>
            {id ? 'Save' : 'Add competitor'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Name" hint="How you call them">
          <input className={fieldCls} value={f.name} onChange={set('name')} placeholder="e.g. Khaadi" maxLength={191} autoFocus />
        </Field>
        <Field label="Website" hint="Their online store. Shopify and WooCommerce stores are read in full (products, prices, stock movement).">
          <input className={fieldCls} value={f.website ?? ''} onChange={set('website')} placeholder="https://example.pk" maxLength={255} />
        </Field>
        <Field label="Facebook page" hint="Page name, link or id — used for their ads.">
          <input className={fieldCls} value={f.fbPage ?? ''} onChange={set('fbPage')} placeholder="facebook.com/brand" maxLength={255} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Instagram">
            <input className={fieldCls} value={f.igHandle ?? ''} onChange={set('igHandle')} placeholder="@brand" maxLength={64} />
          </Field>
          <Field label="TikTok">
            <input className={fieldCls} value={f.tiktokHandle ?? ''} onChange={set('tiktokHandle')} placeholder="@brand" maxLength={64} />
          </Field>
        </div>
        <Field label="Notes">
          <textarea className={cn(fieldCls, 'min-h-[72px]')} value={f.notes ?? ''} onChange={set('notes')} maxLength={500} />
        </Field>
      </div>
    </SideSheet>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold text-ink">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

/** One competitor ad: creative, copy, strength, AI breakdown, save to swipe file. */
export function AdCard({ ad, onChange, showCompetitor }: { ad: CiAd; onChange?: (a: CiAd) => void; showCompetitor?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState<'save' | 'explain' | null>(null);
  const [open, setOpen] = useState(false);
  const img = ad.images[0] ?? ad.thumbs[0] ?? null;
  const toggleSave = async () => {
    setBusy('save');
    try {
      const r = await saveAd(ad.id, !ad.saved);
      onChange?.({ ...ad, saved: r.saved });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    } finally {
      setBusy(null);
    }
  };
  const explain = async () => {
    setBusy('explain');
    try {
      const t = await explainAd(ad.id);
      onChange?.({ ...ad, tags: t });
      setOpen(true);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not explain this ad');
    } finally {
      setBusy(null);
    }
  };
  return (
    <article data-nkq="ad" className="enter flex flex-col overflow-hidden rounded-2xl border border-line bg-surface">
      <div data-nkq="ad-pic" className="relative aspect-square bg-sunken">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt="" className="h-full w-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
        ) : (
          <div className="grid h-full place-items-center p-4 text-center text-xs text-muted">No picture</div>
        )}
        {ad.videos.length > 0 && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">
            <Video className="h-3 w-3" /> Video
          </span>
        )}
        {ad.strength != null && (
          <span
            data-nkq="ad-score"
            className="absolute right-2 top-2 rounded-full bg-navy px-2 py-0.5 text-xs font-bold text-white"
            title="Strength score 0–100: days running, copies and versions"
          >
            {ad.strength}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <AdLabelBadge l={ad.label} />
          <span className="text-xs text-muted">
            {ad.days}d{ad.active ? ' live' : ''}
            {ad.copies > 1 ? ` · ${ad.copies} copies` : ''}
            {ad.versions > 1 ? ` · ${ad.versions} versions` : ''}
          </span>
        </div>
        {showCompetitor && ad.competitor && <p className="text-xs font-semibold text-muted">{ad.competitor.name}</p>}
        <p data-nkq="ad-copy" className="line-clamp-4 whitespace-pre-line text-sm text-ink">{ad.body || ad.title || '—'}</p>
        {ad.tags?.angles?.length ? (
          <div className="flex flex-wrap gap-1">
            {ad.tags.angles.map((a) => (
              <Badge key={a} tone="violet">
                {ANGLE_LABEL[a] ?? a}
              </Badge>
            ))}
          </div>
        ) : null}
        <div data-nkq="ad-acts" className="mt-auto flex items-center gap-1.5 pt-1">
          <Button size="sm" variant="secondary" onClick={() => (ad.tags ? setOpen(true) : void explain())} disabled={busy === 'explain'}>
            {busy === 'explain' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-violet-600" />}
            Why it works
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void toggleSave()}
            disabled={busy === 'save'}
            aria-label={ad.saved ? 'Remove from swipe file' : 'Save to swipe file'}
            title={ad.saved ? 'Saved' : 'Save to swipe file'}
          >
            {ad.saved ? <BookmarkCheck className="h-4 w-4 text-brand-600" /> : <Bookmark className="h-4 w-4" />}
          </Button>
          <a
            href={ad.libraryUrl}
            target="_blank"
            rel="noreferrer"
            className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"
          >
            Ad library <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
      <SideSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Why this ad works"
        subtitle="Learn the pattern — don't copy their words or pictures."
        icon={<Sparkles className="h-5 w-5 text-violet-600" />}
      >
        {ad.tags && (
          <div className="space-y-4 text-sm">
            {img && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={img} alt="" className="max-h-64 w-full rounded-xl object-contain bg-sunken" referrerPolicy="no-referrer" />
            )}
            <Row k="Hook" v={ad.tags.hook} />
            <Row k="Angles" v={ad.tags.angles.map((a) => ANGLE_LABEL[a] ?? a).join(', ') || '—'} />
            <Row k="Format" v={ad.tags.format?.replace(/_/g, ' ') ?? '—'} />
            <Row k="Offer" v={ad.tags.offer ?? '—'} />
            <Row k="Language" v={ad.tags.language ?? '—'} />
            <Row k="Why it likely works" v={ad.tags.why} />
            <div data-nkq="ad-idea" className="rounded-xl border border-violet-200 bg-violet-50 p-3">
              <p className="text-xs font-bold uppercase tracking-wide text-violet-700">Idea for you</p>
              <p className="mt-1 text-ink">{ad.tags.idea}</p>
            </div>
            <p className="text-xs text-muted">
              Based on: running {ad.days} days, {ad.copies} cop{ad.copies === 1 ? 'y' : 'ies'} at once, {ad.versions} version{ad.versions === 1 ? '' : 's'} of
              the same idea. Spend and results of other brands&apos; ads are never public.
            </p>
          </div>
        )}
      </SideSheet>
    </article>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{k}</p>
      <p className="mt-0.5 text-ink">{v || '—'}</p>
    </div>
  );
}

export type ProductHistory = Awaited<ReturnType<typeof productHistory>>;

/** Readings of one competitor product (price, stock) — loaded when a product is opened. Shared by both designs. */
export function useProductHistory(product: CiProduct | null): ProductHistory | null {
  const [h, setH] = useState<ProductHistory | null>(null);
  useEffect(() => {
    setH(null);
    if (product) productHistory(product.id).then(setH).catch(() => setH(null));
  }, [product]);
  return h;
}
