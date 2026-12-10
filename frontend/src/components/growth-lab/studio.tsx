'use client';

import { useCallback, useEffect, useState } from 'react';
import { Clapperboard, RotateCcw, Wand2 } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonCards } from '@/components/ui/skeleton';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/utils';
import { draftNow, listAssets, retryAsset, usd, type GlAsset, type GlOverview } from '@/lib/growth-lab';

const KINDS = [
  { key: 'video', label: 'Video ad / reel' },
  { key: 'image', label: 'Image creative' },
  { key: 'post', label: 'Organic post' },
  { key: 'broadcast', label: 'WhatsApp broadcast' },
  { key: 'seo_product', label: 'Product page rewrite' },
  { key: 'seo_article', label: 'Blog article' },
  { key: 'ads', label: 'Check my ads now' },
];
const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm';

export function StudioTab({ data }: { data: GlOverview }) {
  const toast = useToast();
  const [rows, setRows] = useState<GlAsset[] | null>(null);
  const [kind, setKind] = useState('video');
  const [variantId, setVariantId] = useState('');
  const [segmentId, setSegmentId] = useState('');
  const [angle, setAngle] = useState('');
  const [style, setStyle] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows((await listAssets()).rows);
    } catch {
      setRows([]);
    }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 20_000);
    return () => clearInterval(t);
  }, [load]);

  const ask = async () => {
    setBusy(true);
    try {
      const r = await draftNow({ kind, variantId: variantId || undefined, segmentId: segmentId ? Number(segmentId) : undefined, angle: angle || undefined, style: style || undefined });
      if (r?.status === 'created' || 'results' in (r ?? {})) toast.success('Drafted — check Approvals');
      else toast.info(r?.reason ?? 'Nothing new to propose (already done recently)');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not draft');
    } finally {
      setBusy(false);
    }
  };

  const products = data.facts?.products ?? [];
  const segments = data.facts?.segments ?? [];
  const pv = data.providers;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title={<span className="inline-flex items-center gap-1.5"><Wand2 className="h-4 w-4 text-violet-600" /> Ask the team for one piece now</span>}
          description="It is drafted, checked against your store prices and brand, and lands in Approvals."
        />
        <CardBody className="grid gap-3 md:grid-cols-5">
          <select value={kind} onChange={(e) => setKind(e.target.value)} className={field}>
            {KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
          {kind === 'broadcast' ? (
            <select value={segmentId} onChange={(e) => setSegmentId(e.target.value)} className={field}>
              <option value="">Best customer group</option>
              {segments.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.count})</option>)}
            </select>
          ) : (
            <select value={variantId} onChange={(e) => setVariantId(e.target.value)} className={field} disabled={kind === 'ads' || kind === 'seo_article'}>
              <option value="">Best seller</option>
              {products.map((p) => <option key={p.variantId} value={p.variantId}>{p.title}</option>)}
            </select>
          )}
          <input value={angle} onChange={(e) => setAngle(e.target.value)} placeholder={kind === 'seo_article' ? 'Topic (optional)' : 'Angle (optional)'} className={field} />
          {kind === 'video' ? (
            <select value={style} onChange={(e) => setStyle(e.target.value)} className={field}>
              <option value="">Best style</option>
              <option value="avatar" disabled={!pv.heygen}>Presenter (HeyGen){!pv.heygen ? ' — off' : ''}</option>
              <option value="product" disabled={!pv.higgsfield}>Product clip (Higgsfield){!pv.higgsfield ? ' — off' : ''}</option>
              <option value="slides">Product photos + voice</option>
            </select>
          ) : (
            <span />
          )}
          <Button onClick={ask} loading={busy}>Draft it</Button>
        </CardBody>
        <CardBody className="-mt-2 flex flex-wrap gap-1.5 text-xs">
          {Object.entries({ 'Voice (ElevenLabs)': pv.elevenlabs, 'Avatars (HeyGen)': pv.heygen, 'Product video (Higgsfield)': pv.higgsfield, 'AI images': pv.openai, 'Competitor ads': pv.adLibrary }).map(([k, on]) => (
            <Badge key={k} tone={on ? 'success' : 'neutral'}>{k}: {on ? 'on' : 'off'}</Badge>
          ))}
        </CardBody>
      </Card>

      {!rows ? (
        <SkeletonCards />
      ) : !rows.length ? (
        <EmptyState icon={Clapperboard} title="No creatives yet" description="Approved videos and images appear here." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {rows.map((a) => {
            const f = a.outputs?.files?.[0];
            return (
              <Card key={a.id} className="overflow-hidden">
                <div className="aspect-[4/5] bg-sunken">
                  {f ? (
                    f.type === 'video' ? (
                      <video src={f.webPath} controls preload="metadata" className="h-full w-full object-cover" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={f.webPath} alt="" className="h-full w-full object-cover" />
                    )
                  ) : (
                    <div className="grid h-full place-items-center text-xs text-muted">{a.status === 'failed' ? 'Failed' : 'Being made…'}</div>
                  )}
                </div>
                <div className="space-y-1 p-3">
                  <div className="flex items-center gap-1.5">
                    <Badge tone={a.status === 'done' ? 'success' : a.status === 'failed' ? 'danger' : a.status === 'review' ? 'warn' : 'info'}>{a.status}</Badge>
                    <span className="text-xs text-muted">{usd(a.cost_micros)}</span>
                  </div>
                  <p className="line-clamp-2 text-sm font-semibold text-ink">{a.concept}</p>
                  <p className="text-xs text-muted">{fmtDateTime(a.created_at)}</p>
                  {a.qa && !a.qa.ok && <p className="text-xs text-amber-800">Check: {a.qa.problems.join(', ')}</p>}
                  {a.error && <p className="line-clamp-3 text-xs text-red-700">{a.error}</p>}
                  {a.outputs?.files && a.outputs.files.length > 1 && (
                    <div className="flex gap-2 text-xs">
                      {a.outputs.files.map((x) => <a key={x.webPath} href={x.webPath} download className="text-violet-700 underline">{x.aspect}</a>)}
                    </div>
                  )}
                  {a.status === 'failed' && a.kind === 'video' && (
                    <Button size="sm" variant="secondary" onClick={async () => { await retryAsset(a.id); void load(); }}>
                      <RotateCcw className="h-3.5 w-3.5" /> Retry
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
