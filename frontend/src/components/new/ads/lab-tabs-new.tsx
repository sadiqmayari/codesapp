'use client';

import { useCallback, useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/money';
import { fmtDateTime } from '@/lib/utils';
import { draftNow, getLab, listAssets, retryAsset, runLab, usd, type GlAsset, type GlOverview, type LabRow, type Learning } from '@/lib/growth-lab';

/** New design: Growth Lab "make" (Studio) and "what works" (Creative lab). Same endpoints as the legacy tabs. */

const KINDS: Array<[string, string]> = [
  ['video', 'A video'],
  ['image', 'A picture'],
  ['post', 'A post'],
  ['broadcast', 'A WhatsApp message'],
  ['seo_product', 'A product page'],
  ['seo_article', 'A blog article'],
  ['ads', 'A check of my ads'],
];

const ASSET_STATUS: Record<string, { label: string; tone: string }> = {
  done: { label: 'Ready', tone: 'go' },
  failed: { label: 'Failed', tone: 'stop' },
  review: { label: 'Needs a look', tone: 'wait' },
};

export function StudioNew({ data }: { data: GlOverview }) {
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
      const r = await listAssets();
      setRows(Array.isArray(r?.rows) ? r.rows : []);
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
      if (r?.status === 'created' || 'results' in (r ?? {})) toast.success('Drafted. It waits for your yes in Approvals.');
      else toast.info(r?.reason ?? 'Nothing new to suggest. This was done lately.');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not draft');
    } finally {
      setBusy(false);
    }
  };

  const products = data.facts?.products ?? [];
  const segments = data.facts?.segments ?? [];
  const pv = data.providers;
  const tools: Array<[string, boolean]> = [['Voice', pv.elevenlabs], ['Presenter videos', pv.heygen], ['Product videos', pv.higgsfield], ['Pictures', pv.openai], ['Competitor ads', pv.adLibrary]];

  return (
    <div className="nka-stack">
      <section className="nk-card">
        <div className="nk-card-h"><h2>Ask for one thing now</h2></div>
        <p className="nka-sm nka-muted">It is drafted, checked against your store prices and brand, and then waits for your yes.</p>
        <div className="nka-side" style={{ marginTop: 10 }} role="group" aria-label="What to make">
          {KINDS.map(([key, label]) => (
            <button key={key} type="button" className="nka-chip" aria-pressed={kind === key} onClick={() => setKind(key)}>{label}</button>
          ))}
        </div>
        <div className="nka-form" style={{ marginTop: 10 }}>
          {kind === 'broadcast' ? (
            <label>
              <span>Send to</span>
              <select value={segmentId} onChange={(e) => setSegmentId(e.target.value)}>
                <option value="">The best customer group</option>
                {segments.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.count})</option>)}
              </select>
            </label>
          ) : kind !== 'ads' && kind !== 'seo_article' ? (
            <label>
              <span>About</span>
              <select value={variantId} onChange={(e) => setVariantId(e.target.value)}>
                <option value="">The best seller</option>
                {products.map((p) => <option key={p.variantId} value={p.variantId}>{p.title}</option>)}
              </select>
            </label>
          ) : null}
          {kind !== 'ads' && (
            <label>
              <span>{kind === 'seo_article' ? 'Topic, if you have one' : 'Angle, if you have one'}</span>
              <input value={angle} onChange={(e) => setAngle(e.target.value)} />
            </label>
          )}
          {kind === 'video' && (
            <label>
              <span>Style</span>
              <select value={style} onChange={(e) => setStyle(e.target.value)}>
                <option value="">Whatever fits best</option>
                <option value="avatar" disabled={!pv.heygen}>A presenter talks{!pv.heygen ? ' (off)' : ''}</option>
                <option value="product" disabled={!pv.higgsfield}>The product moves{!pv.higgsfield ? ' (off)' : ''}</option>
                <option value="slides">Product photos with a voice</option>
              </select>
            </label>
          )}
        </div>
        <button type="button" className="nka-btn ink" style={{ marginTop: 12, minHeight: 52, width: '100%' }} onClick={ask} disabled={busy}>
          {busy ? 'Drafting…' : 'Draft it'}
        </button>
        <div className="nka-row nka-wrap" style={{ gap: 6, marginTop: 12 }}>
          {tools.map(([label, on]) => <span key={label} className={on ? 'nka-tag move' : 'nka-tag'}>{label}: {on ? 'on' : 'off'}</span>)}
        </div>
      </section>

      <div className="nka-row nka-between" style={{ padding: '4px 4px 0' }}>
        <h2 className="nka-h">Made so far</h2>
        {rows && <span className="nka-sm nka-muted">{rows.length}</span>}
      </div>
      {!rows ? (
        <div className="nka-wall">{Array.from({ length: 4 }, (_, i) => <div key={i} className="nk-skel" style={{ aspectRatio: '4 / 5', borderRadius: 10 }} />)}</div>
      ) : !rows.length ? (
        <div className="nka-note">Nothing made yet. Videos and pictures you approve show here.</div>
      ) : (
        <div className="nka-wall">
          {rows.map((a) => {
            const f = a.outputs?.files?.[0];
            const st = ASSET_STATUS[a.status] ?? { label: 'Being made', tone: 'move' };
            return (
              <article key={a.id} className="nka-tile">
                <span className="pic">
                  {f ? (
                    f.type === 'video' ? (
                      <video src={f.webPath} controls preload="metadata" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={f.webPath} alt="" loading="lazy" />
                    )
                  ) : (
                    <ImageOff size={22} />
                  )}
                  <span className={`nka-tag ${st.tone}`}>{st.label}</span>
                </span>
                <span className="cap">
                  <b style={{ whiteSpace: 'normal' }} className="line-clamp-2">{a.concept}</b>
                  <span className="n"><span>{fmtDateTime(a.created_at)}</span><span>{usd(a.cost_micros)}</span></span>
                  {a.qa && !a.qa.ok && <span className="nka-sm nka-wait" style={{ display: 'block', marginTop: 4 }}>Check: {a.qa.problems.join(', ')}</span>}
                  {a.error && <span className="nka-sm nka-stop line-clamp-3" style={{ display: 'block', marginTop: 4 }}>{a.error}</span>}
                  {a.outputs?.files && a.outputs.files.length > 1 && (
                    <span className="nka-row nka-wrap nka-sm" style={{ marginTop: 4 }}>
                      {a.outputs.files.map((x) => <a key={x.webPath} href={x.webPath} download style={{ textDecoration: 'underline', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{x.aspect}</a>)}
                    </span>
                  )}
                  {a.status === 'failed' && a.kind === 'video' && (
                    <button type="button" className="nka-btn" style={{ marginTop: 6, width: '100%' }} onClick={async () => { await retryAsset(a.id); void load(); }}>Try again</button>
                  )}
                </span>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

const VERDICT: Record<string, { label: string; tone: string }> = {
  winner: { label: 'Winner', tone: 'go' },
  promising: { label: 'Looks good', tone: 'move' },
  testing: { label: 'Still testing', tone: '' },
  loser: { label: 'Loses', tone: 'stop' },
  fatigued: { label: 'Getting tired', tone: 'wait' },
};
const p1 = (v: number | null | undefined) => (v == null ? '—' : `${v.toFixed(1)}%`);

export function CreativeLabNew({ currency }: { currency: string }) {
  const toast = useToast();
  const [d, setD] = useState<{ own: LabRow[]; competitor: LabRow[]; recipe: Learning[] } | null>(null);
  const load = useCallback(async () => {
    try {
      const r = await getLab();
      setD({ own: Array.isArray(r?.own) ? r.own : [], competitor: Array.isArray(r?.competitor) ? r.competitor : [], recipe: Array.isArray(r?.recipe) ? r.recipe : [] });
    } catch {
      setD({ own: [], competitor: [], recipe: [] });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!d) return <div className="nk-skel" style={{ height: 220, borderRadius: 10 }} />;
  return (
    <div className="nka-stack">
      <section className="nka-ai">
        <div className="nka-row nka-between nka-wrap">
          <h2 className="nka-h">What your best ads have in common</h2>
          <button type="button" className="nka-btn" onClick={async () => { await runLab(); toast.success('Ranking your ads again. Look back in a minute.'); }}>Rank again</button>
        </div>
        {d.recipe.length ? (
          <ul style={{ marginTop: 8 }}>
            {d.recipe.map((r) => <li key={r.id} className="nka-say" style={{ padding: '6px 0', boxShadow: 'inset 0 -1px 0 var(--nf-line)' }}>{r.text}</li>)}
          </ul>
        ) : (
          <p className="nka-sm nka-muted" style={{ marginTop: 8 }}>Needs at least 3 judged ads with spend. Keep testing and it shows here. Every new ad is built from it.</p>
        )}
      </section>

      <section className="nk-card">
        <div className="nk-card-h"><h2>Your ads, by what customers did</h2></div>
        <p className="nka-sm nka-muted">Last 28 days. Back per rupee uses expected net after returns.</p>
        {!d.own.length ? (
          <p className="nka-sm nka-muted" style={{ padding: '16px 0' }}>No ads to rank yet. Connect an ad account in Ads, Connections.</p>
        ) : (
          <div className="nka-list">
            {d.own.map((r, i) => {
              const m = r.metrics ?? {};
              const v = VERDICT[r.verdict ?? ''] ?? { label: r.verdict ?? '', tone: '' };
              return (
                <div key={r.id} className="nka-item">
                  <div className="nka-row">
                    <span className="nk-code nka-muted" style={{ width: 26, fontSize: 20, flex: 'none' }}>{i + 1}</span>
                    {r.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.thumb} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-md object-cover" />
                    ) : (
                      <span className="h-11 w-11 shrink-0 rounded-md" style={{ background: 'var(--nf-inset)' }} />
                    )}
                    <div className="nka-grow">
                      <span className="name" title={r.name ?? undefined}>{r.name}</span>
                      {v.label && <span className={v.tone ? `nka-tag ${v.tone}` : 'nka-tag'}>{v.label}</span>}
                    </div>
                    <div style={{ textAlign: 'right', flex: 'none' }}>
                      <div className="roas">{m.expRoas != null ? m.expRoas.toFixed(2) : '—'}</div>
                      <div className="nka-sm nka-muted">score {r.score != null ? Math.round(r.score) : '—'}</div>
                    </div>
                  </div>
                  <div className="facts">
                    <span>Spent <b>{formatMoney(Math.round(m.spend ?? 0), currency)}</b></span>
                    <span>Orders <b>{m.orders ?? 0}</b></span>
                    <span>First 3 seconds <b>{p1(m.hookRate)}</b></span>
                    <span>Watched on <b>{p1(m.holdRate)}</b></span>
                    <span>Clicked <b>{p1(m.ctr)}</b></span>
                  </div>
                  {Object.values(r.tags ?? {}).length > 0 && (
                    <div className="nka-row nka-wrap" style={{ gap: 6, marginTop: 6 }}>
                      {Object.values(r.tags ?? {}).map((t) => <span key={t} className="nka-tag">{t.replace(/_/g, ' ')}</span>)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="nk-card">
        <div className="nk-card-h"><h2>Rival ads that ran 30 days or more</h2></div>
        <p className="nka-sm nka-muted">A long run is a sign an ad makes money. The team learns the pattern and never copies words or pictures.</p>
        {!d.competitor.length ? (
          <p className="nka-sm nka-muted" style={{ padding: '16px 0' }}>Add competitors with a Facebook page to see their long-running ads.</p>
        ) : (
          <div className="nka-wall" style={{ marginTop: 10 }}>
            {d.competitor.map((r) => (
              <article key={r.id} className="nka-tile">
                <span className="pic" style={{ aspectRatio: '1 / 1' }}>
                  {r.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.thumb} alt="" loading="lazy" />
                  ) : (
                    <ImageOff size={22} />
                  )}
                </span>
                <span className="cap">
                  <b style={{ whiteSpace: 'normal' }} className="line-clamp-2">{r.name}</b>
                  <span className="n"><i>{(r.metrics as { daysRunning?: number } | null)?.daysRunning ?? '?'}</i><span>days running</span></span>
                  <span className="nka-row nka-wrap" style={{ gap: 4, marginTop: 4 }}>
                    {Object.values(r.tags ?? {}).map((t) => <span key={t} className="nka-tag">{t.replace(/_/g, ' ')}</span>)}
                  </span>
                </span>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
