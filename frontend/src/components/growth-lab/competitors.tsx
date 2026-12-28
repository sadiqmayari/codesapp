'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/auth-context';
import { Plus, Radar, RefreshCw, Trash2 } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SideSheet } from '@/components/ui/side-sheet';
import { SkeletonRows } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/ui/modal';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/utils';
import { useDesign } from '@/lib/design';
import { RivalsNew } from '@/components/new/ads/lab-more-new';
import {
  briefNow,
  checkCompetitor,
  competitorDetail,
  deleteCompetitor,
  getBrief,
  listCompetitors,
  saveCompetitor,
  ROLE_LABEL,
  type Competitor,
} from '@/lib/growth-lab';

const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm';
const EMPTY = { name: '', fb_page: '', ig_handle: '', tiktok_handle: '', website: '', shopify_domain: '', notes: '' };

export function CompetitorsTab({ adLibrary }: { adLibrary: boolean }) {
  const toast = useToast();
  const { user } = useAuth();
  const isNew = useDesign() === 'new';
  const intelOn = !!user?.company?.modules?.competitor_intel;
  const [rows, setRows] = useState<Competitor[] | null>(null);
  const [brief, setBrief] = useState<Awaited<ReturnType<typeof getBrief>>>(null);
  const [edit, setEdit] = useState<(typeof EMPTY & { id?: number }) | null>(null);
  const [view, setView] = useState<Awaited<ReturnType<typeof competitorDetail>> | null>(null);
  const [del, setDel] = useState<Competitor | null>(null);
  const [busy, setBusy] = useState<number | 'save' | 'brief' | null>(null);

  const load = useCallback(async () => {
    try {
      const [r, b] = await Promise.all([listCompetitors(), getBrief()]);
      setRows(r.rows);
      setBrief(b);
    } catch {
      setRows([]);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!edit?.name.trim()) return;
    setBusy('save');
    try {
      await saveCompetitor({ ...edit, active: true }, edit.id);
      setEdit(null);
      await load();
      toast.success('Saved — checking them now');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    } finally {
      setBusy(null);
    }
  };

  const check = async (c: Competitor) => {
    setBusy(c.id);
    try {
      const r = await checkCompetitor(c.id);
      if (r.ok) toast.success(`${c.name} refreshed`);
      else toast.error(r.errors.join(' · '));
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Check failed');
    } finally {
      setBusy(null);
    }
  };

  const toEdit = (c: Competitor) => ({ id: c.id, name: c.name, fb_page: c.fb_page ?? '', ig_handle: c.ig_handle ?? '', tiktok_handle: c.tiktok_handle ?? '', website: c.website ?? '', shopify_domain: c.shopify_domain ?? '', notes: c.notes ?? '' });

  return (
    <div className="space-y-4">
      {isNew && (
        <RivalsNew
          rows={rows} brief={brief} adLibrary={adLibrary} intelOn={intelOn} busy={busy}
          onBrief={async () => { setBusy('brief'); await briefNow().catch(() => null); setBusy(null); toast.success('Writing it now. It lands in Approvals.'); }}
          onAdd={() => setEdit({ ...EMPTY })}
          onOpen={async (c) => setView(await competitorDetail(c.id))}
          onCheck={(c) => void check(c)}
          onEdit={(c) => setEdit(toEdit(c))}
          onRemove={setDel}
        />
      )}
      {!isNew && intelOn && (
        <Link href="/competitors" className="flex items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900 hover:bg-violet-100">
          <span>
            <strong>Competitor intel</strong> tracks these competitors in depth: products selling fast, price history, ad strength, head-to-head and market view.
          </span>
          <span className="shrink-0 font-semibold">Open →</span>
        </Link>
      )}
      {!isNew && (<>
      <Card>
        <CardHeader
          title={<span className="inline-flex items-center gap-1.5"><Radar className="h-4 w-4 text-violet-600" /> This week’s competitor brief</span>}
          description={brief ? `Written ${fmtDateTime(brief.at)}` : 'Written every week the day before your plan.'}
          action={
            <Button size="sm" variant="secondary" loading={busy === 'brief'} onClick={async () => { setBusy('brief'); await briefNow().catch(() => null); setBusy(null); toast.success('Writing the brief — it lands in Approvals'); }}>
              Write now
            </Button>
          }
        />
        <CardBody>
          {brief?.summary ? (
            <div className="space-y-2 text-sm">
              <p className="text-ink">{brief.summary}</p>
              <ul className="space-y-1">
                {(brief.moves ?? []).map((m, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Badge tone="violet">{ROLE_LABEL[m.role as keyof typeof ROLE_LABEL] ?? m.role}</Badge>
                    <span><b>{m.title}</b> — {m.why}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-muted">No brief yet.</p>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Competitors you track"
          description={adLibrary ? 'Ads come from an ad-library data service; prices and launches from their store.' : 'Competitor ads are off on this server — prices and launches from their store still work.'}
          action={<Button size="sm" onClick={() => setEdit({ ...EMPTY })}><Plus className="h-4 w-4" /> Add</Button>}
        />
        <CardBody>
          {!rows ? (
            <SkeletonRows rows={3} />
          ) : !rows.length ? (
            <EmptyState compact icon={Radar} title="No competitors yet" description="Add 3–5 brands you compete with: their Facebook page and store website." />
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <button className="min-w-0 flex-1 text-left" onClick={async () => setView(await competitorDetail(c.id))}>
                    <p className="text-sm font-semibold text-ink">{c.name}</p>
                    <p className="text-xs text-muted">
                      {c.activeAds} live ads · {c.shopify_domain ?? 'no store'} · {c.last_checked_at ? `checked ${fmtDateTime(c.last_checked_at)}` : 'not checked yet'}
                    </p>
                    {c.last_error && <p className="text-xs text-red-700">{c.last_error}</p>}
                  </button>
                  <Button size="sm" variant="secondary" loading={busy === c.id} onClick={() => check(c)}><RefreshCw className="h-3.5 w-3.5" /> Check</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEdit({ id: c.id, name: c.name, fb_page: c.fb_page ?? '', ig_handle: c.ig_handle ?? '', tiktok_handle: c.tiktok_handle ?? '', website: c.website ?? '', shopify_domain: c.shopify_domain ?? '', notes: c.notes ?? '' })}>Edit</Button>
                  <Button size="sm" variant="ghost" onClick={() => setDel(c)} aria-label="Remove"><Trash2 className="h-4 w-4" /></Button>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
      </>)}

      <SideSheet
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? 'Edit competitor' : 'Add competitor'}
        footer={<Button onClick={save} loading={busy === 'save'} disabled={!edit?.name.trim()}>Save</Button>}
      >
        {edit && (
          <div className="space-y-3" data-nka="sheetform">
            {([
              ['name', 'Brand name'],
              ['fb_page', 'Facebook page (link, name or id)'],
              ['website', 'Website'],
              ['shopify_domain', 'Shopify store domain (if different)'],
              ['ig_handle', 'Instagram handle'],
              ['tiktok_handle', 'TikTok handle'],
              ['notes', 'Notes'],
            ] as const).map(([k, label]) => (
              <label key={k} className="block text-sm">
                <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
                <input value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} className={field} />
              </label>
            ))}
          </div>
        )}
      </SideSheet>

      <SideSheet open={!!view} onClose={() => setView(null)} title={view?.competitor.name ?? ''} width="lg">
        {view && (
          <div className="space-y-4">
            <div>
              <h4 className="mb-2 text-sm font-bold">Their ads ({view.ads.length})</h4>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {view.ads.map((a) => {
                  const img = a.media?.images?.[0] ?? a.media?.thumbs?.[0];
                  const days = a.started_at ? Math.round((Date.now() - new Date(a.started_at).getTime()) / 86_400_000) : null;
                  return (
                    <div key={a.id} className="rounded-lg border border-line p-1.5">
                      {img && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={img} alt="" className="aspect-square w-full rounded object-cover" />
                      )}
                      <p className="mt-1 line-clamp-3 text-xs">{a.body ?? a.title}</p>
                      <p className="text-[10px] text-muted">{a.active ? 'running' : 'stopped'}{days != null ? ` · ${days} days` : ''}</p>
                    </div>
                  );
                })}
              </div>
            </div>
            {view.latest && (
              <div>
                <h4 className="mb-2 text-sm font-bold">Their products ({view.latest.products.length}) · {view.latest.day}</h4>
                <ul className="divide-y divide-line text-sm">
                  {view.latest.products.slice(0, 40).map((p, i) => (
                    <li key={i} className="flex justify-between gap-2 py-1">
                      <span className="truncate">{p.title}</span>
                      <span className="shrink-0">{p.compareAt && p.price && p.compareAt > p.price ? <><s className="text-muted">{p.compareAt}</s> </> : null}{p.price ?? '—'}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </SideSheet>

      <ConfirmDialog
        open={!!del}
        title={`Stop tracking ${del?.name ?? ''}?`}
        message="Their saved ads and price history are removed."
        confirmLabel="Remove"
        danger
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          if (del) await deleteCompetitor(del.id).catch(() => null);
          setDel(null);
          await load();
        }}
      />
    </div>
  );
}
