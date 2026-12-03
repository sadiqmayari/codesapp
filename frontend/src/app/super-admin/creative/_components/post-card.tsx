'use client';

import { useRef, useState } from 'react';
import {
  AlertTriangle, CalendarClock, Check, ExternalLink, ImageIcon, Loader2, RefreshCw, RotateCcw, Send, Sparkles,
  Undo2, Upload, Wand2, X,
} from 'lucide-react';
import { useToast } from '@/components/toast';
import {
  ASPECT_OF, CHANNEL_COLOR, CHANNEL_SHORT, KIND_LABEL, approveStudio, channelLength, fromPktInput, pkt,
  postNowStudio, regenerateStudioImage, rejectStudio, retryStudio, rewriteStudio, rewriteStudioVariant,
  scheduleStudio, toPktInput, unapproveStudio, updateStudioVariant, uploadStudioImage,
  type StudioPost, type StudioVariant,
} from '@/lib/admin-creative';

const STATUS_PILL: Record<string, string> = {
  draft: 'warn', approved: 'info', publishing: 'info', published: 'good', partial: 'warn', failed: 'crit',
  rejected: 'slate', expired: 'slate', cancelled: 'slate',
};
const STATUS_LABEL: Record<string, string> = {
  draft: 'Needs your OK', approved: 'Approved · will post', publishing: 'Posting…', published: 'Posted',
  partial: 'Partly posted', failed: 'Failed', rejected: 'Rejected', expired: 'Expired', cancelled: 'Cancelled',
};
const V_PILL: Record<string, string> = { pending: 'slate', publishing: 'info', published: 'good', failed: 'crit', skipped: 'slate' };

/** One idea: channel strip, the selected channel's own preview, actions. */
export function PostCard({ post, onChanged, fail }: { post: StudioPost; onChanged: (p?: StudioPost) => void; fail: (e: unknown) => void }) {
  const toast = useToast();
  const [sel, setSel] = useState<number>(post.variants.find((v) => v.enabled)?.id ?? post.variants[0]?.id ?? 0);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ text: string; title: string } | null>(null);
  const [scheduling, setScheduling] = useState<string | null>(null);
  const [ask, setAsk] = useState<'variant' | 'post' | null>(null);
  const [instruction, setInstruction] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const v = post.variants.find((x) => x.id === sel) ?? post.variants[0];
  const editable = ['draft', 'approved'].includes(post.status);
  const canRetry = post.variants.some((x) => x.enabled && x.status === 'failed');

  const run = async (key: string, fn: () => Promise<unknown>, msg?: string) => {
    setBusy(key);
    try {
      const r = await fn();
      if (msg) toast.success(msg);
      onChanged(r && typeof r === 'object' && 'variants' in (r as object) ? (r as StudioPost) : undefined);
    } catch (e) { fail(e); } finally { setBusy(null); }
  };

  const approve = async (now: boolean) => {
    setBusy(now ? 'now' : 'approve');
    try {
      const r = now ? await postNowStudio(post.id) : await approveStudio([post.id]);
      if (r.problems.length) toast.error(r.problems[0].error);
      else {
        toast.success(now ? 'Posting now' : `Approved — posts ${pkt(post.scheduledFor)}`);
        onChanged();
      }
    } catch (e) { fail(e); } finally { setBusy(null); }
  };

  if (!v) return null;
  const len = channelLength(v.channel, editing?.text ?? v.text);
  const statsOf = (x: StudioVariant) => (x.stats ? Object.entries(x.stats).map(([k, n]) => `${n} ${k}`).join(' · ') : null);

  return (
    <section className="sa-card">
      <div className="sa-card-head" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className={`sa-pill ${STATUS_PILL[post.status] ?? 'slate'}`}>{STATUS_LABEL[post.status] ?? post.status}</span>
          <span className="sa-pill info">{KIND_LABEL[post.kind]}</span>
          <span className="sa-muted" style={{ fontWeight: 500, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <CalendarClock size={13} /> {post.publishedAt ? `Posted ${pkt(post.publishedAt)}` : pkt(post.scheduledFor)}
          </span>
          {post.createdBy === 'auto' && <span className="sa-muted" style={{ fontSize: 12 }}>· drafted automatically</span>}
        </h3>
      </div>
      <div className="sa-card-body" style={{ display: 'grid', gap: 12 }}>
        {post.topic && <div style={{ fontSize: 13 }}><b>Topic:</b> {post.topic}</div>}
        {post.error && <div className="sa-muted" style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}><AlertTriangle size={13} /> {post.error}</div>}

        {/* Channel strip */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {post.variants.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => { setSel(x.id); setEditing(null); setAsk(null); }}
              className="sa-btn"
              style={{
                padding: '5px 10px', fontSize: 12,
                borderColor: x.id === v.id ? CHANNEL_COLOR[x.channel] : undefined,
                boxShadow: x.id === v.id ? `inset 0 0 0 1px ${CHANNEL_COLOR[x.channel]}` : undefined,
                opacity: x.enabled ? 1 : 0.5,
              }}
              title={x.error ?? undefined}
            >
              {editable && (x.status === 'pending' || x.status === 'failed') ? (
                <input
                  type="checkbox"
                  checked={x.enabled}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => run(`tick-${x.id}`, () => updateStudioVariant(x.id, { enabled: e.target.checked }))}
                  aria-label={`Post to ${x.label}`}
                />
              ) : null}
              <span style={{ width: 8, height: 8, borderRadius: 4, background: CHANNEL_COLOR[x.channel], display: 'inline-block' }} />
              {CHANNEL_SHORT[x.channel]}
              {x.status !== 'pending' && <span className={`sa-pill ${V_PILL[x.status] ?? 'slate'}`} style={{ fontSize: 10, padding: '1px 6px' }}>{x.status}</span>}
              {x.problems.length > 0 && x.enabled && x.status === 'pending' && <AlertTriangle size={12} color="#d97706" />}
            </button>
          ))}
        </div>

        {/* Selected channel preview */}
        <div className="studio-prev" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 260px) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
          <div style={{ width: '100%', maxWidth: v.channel === 'tiktok' ? 200 : 260 }}>
            {v.image ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={v.image.webPath} alt="" style={{ width: '100%', aspectRatio: ASPECT_OF[v.channel], objectFit: 'cover', borderRadius: 10, display: 'block', background: 'var(--sa-surface-2)' }} />
            ) : (
              <div style={{ aspectRatio: ASPECT_OF[v.channel], borderRadius: 10, background: 'var(--sa-surface-2)', display: 'grid', placeItems: 'center' }} className="sa-muted">
                <ImageIcon size={22} />
              </div>
            )}
            {v.image && <div className="sa-muted" style={{ fontSize: 11, marginTop: 4 }}>{v.image.source === 'ai' ? 'AI image' : v.image.source === 'upload' ? 'Your picture' : 'Branded card'} · {ASPECT_OF[v.channel].replace(/ /g, '')}</div>}
          </div>
          <div style={{ display: 'grid', gap: 8, minWidth: 0 }}>
            {editing ? (
              <>
                {v.channel === 'tiktok' && (
                  <input className="sa-input" placeholder="Title" maxLength={90} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
                )}
                <textarea className="sa-input" rows={10} value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} />
              </>
            ) : (
              <>
                {v.title && <b style={{ fontSize: 13 }}>{v.title}</b>}
                <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, background: 'var(--sa-surface-2)', borderRadius: 10, padding: 12, maxHeight: 320, overflow: 'auto', wordBreak: 'break-word' }}>
                  {v.text || <span className="sa-muted">No text for this channel.</span>}
                </div>
              </>
            )}
            <div className="sa-muted" style={{ fontSize: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ color: len > v.maxChars ? '#dc2626' : undefined }}>{len.toLocaleString()} / {v.maxChars.toLocaleString()} characters</span>
              {v.problems.map((p) => <span key={p} style={{ color: '#d97706' }}>⚠ {p}</span>)}
              {v.error && <span style={{ color: v.status === 'failed' ? '#dc2626' : undefined }}>{v.error}</span>}
              {statsOf(v) && <span>{statsOf(v)}</span>}
              {v.permalink && <a href={v.permalink} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>Open post <ExternalLink size={11} /></a>}
            </div>

            {ask && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <input className="sa-input" style={{ flex: '1 1 240px' }} autoFocus placeholder={ask === 'post' ? 'e.g. "different angle, more personal"' : 'e.g. "shorter", "add a question at the end"'} value={instruction} onChange={(e) => setInstruction(e.target.value)} />
                <button className="sa-btn primary" disabled={!!busy} onClick={() => run('ask', () => (ask === 'post' ? rewriteStudio(post.id, instruction) : rewriteStudioVariant(v.id, instruction)), 'Rewritten').then(() => { setAsk(null); setInstruction(''); })}>
                  {busy === 'ask' ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />} Rewrite
                </button>
                <button className="sa-btn" onClick={() => setAsk(null)}>Cancel</button>
              </div>
            )}

            {editable && (v.status === 'pending' || v.status === 'failed') && !ask && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {editing ? (
                  <>
                    <button className="sa-btn primary" disabled={!!busy} onClick={() => run('save', () => updateStudioVariant(v.id, { text: editing.text, title: v.channel === 'tiktok' ? editing.title : undefined }), 'Saved').then(() => setEditing(null))}>
                      <Check size={14} /> Save
                    </button>
                    <button className="sa-btn" onClick={() => setEditing(null)}>Cancel</button>
                  </>
                ) : (
                  <>
                    <button className="sa-btn" onClick={() => setEditing({ text: v.text, title: v.title ?? '' })}>Edit text</button>
                    <button className="sa-btn" onClick={() => { setAsk('variant'); setInstruction(''); }}><Wand2 size={14} /> Rewrite this one</button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {post.facts.length > 0 && (
          <details>
            <summary className="sa-muted" style={{ fontSize: 12, cursor: 'pointer' }}>Real numbers used ({post.facts.length})</summary>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12 }}>
              {post.facts.map((f) => <li key={f.key}>{f.text} <span className="sa-muted">({f.tenants} stores · {f.sample.toLocaleString()} records)</span></li>)}
            </ul>
          </details>
        )}

        {scheduling != null && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <input type="datetime-local" className="sa-input" style={{ width: 'auto' }} value={scheduling} onChange={(e) => setScheduling(e.target.value)} />
            <span className="sa-muted" style={{ fontSize: 12 }}>Pakistan time</span>
            <button className="sa-btn primary" disabled={!!busy} onClick={() => run('sched', () => scheduleStudio(post.id, fromPktInput(scheduling)), 'Time changed').then(() => setScheduling(null))}>Save time</button>
            <button className="sa-btn" onClick={() => setScheduling(null)}>Cancel</button>
          </div>
        )}

        {/* Post actions */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', borderTop: '1px solid var(--sa-border)', paddingTop: 10 }}>
          {post.status === 'draft' && (
            <>
              <button className="sa-btn primary" disabled={!!busy} onClick={() => approve(false)}>
                {busy === 'approve' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Approve
              </button>
              <button className="sa-btn" disabled={!!busy} onClick={() => approve(true)}>
                {busy === 'now' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Post now
              </button>
            </>
          )}
          {post.status === 'approved' && (
            <>
              <button className="sa-btn" disabled={!!busy} onClick={() => approve(true)}><Send size={14} /> Post now</button>
              <button className="sa-btn" disabled={!!busy} onClick={() => run('unapprove', () => unapproveStudio(post.id), 'Back to draft')}><Undo2 size={14} /> Un-approve</button>
            </>
          )}
          {editable && (
            <>
              <button className="sa-btn" onClick={() => setScheduling(toPktInput(post.scheduledFor))}><CalendarClock size={14} /> Time</button>
              <button className="sa-btn" disabled={!!busy} onClick={() => { setAsk('post'); setInstruction(''); }}><Sparkles size={14} /> Rewrite all</button>
              <button className="sa-btn" disabled={!!busy} onClick={() => run('card', () => regenerateStudioImage(post.id, { source: 'card' }), 'New card')}>
                {busy === 'card' ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} New card
              </button>
              <button className="sa-btn" disabled={!!busy} onClick={() => run('ai', () => regenerateStudioImage(post.id, { source: 'ai' }), 'New AI image')}>
                {busy === 'ai' ? <Loader2 size={14} className="animate-spin" /> : <ImageIcon size={14} />} AI image
              </button>
              <button className="sa-btn" disabled={!!busy} onClick={() => fileRef.current?.click()}><Upload size={14} /> My picture</button>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void run('upload', () => uploadStudioImage(post.id, f), 'Picture added to every channel');
                }}
              />
              <button className="sa-btn danger" disabled={!!busy} onClick={() => run('reject', () => rejectStudio(post.id), post.status === 'draft' ? 'Rejected' : 'Cancelled')}>
                <X size={14} /> {post.status === 'draft' ? 'Reject' : 'Cancel'}
              </button>
            </>
          )}
          {canRetry && !editable && (
            <button className="sa-btn primary" disabled={!!busy} onClick={() => run('retry', () => retryStudio(post.id), 'Retrying the failed channels')}>
              <RotateCcw size={14} /> Retry failed channels
            </button>
          )}
        </div>
      </div>
      <style>{`@media(max-width:700px){.studio-prev{grid-template-columns:minmax(0,1fr)!important}}`}</style>
    </section>
  );
}
