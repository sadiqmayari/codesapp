'use client';

import { useEffect, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { useToast } from '@/components/toast';
import { SaCard } from '../../_components/sa-ui';
import {
  CHANNELS, CHANNEL_LABEL, KIND_LABEL, composeStudio, fromPktInput, listSayings, toPktInput,
  type Channel, type ImageMode, type Kind, type Saying, type StudioAccount, type StudioPost,
} from '@/lib/admin-creative';
import { PostCard } from './post-card';

const KINDS: Array<Kind | 'auto'> = ['auto', 'market', 'data', 'product', 'story'];

/** "Write a post" — one click, previews per channel, then Post now / Approve. */
export function ComposeTab({ accounts, fail, onChanged }: { accounts: StudioAccount[]; fail: (e: unknown) => void; onChanged: () => void }) {
  const toast = useToast();
  const live = accounts.filter((a) => a.enabled).map((a) => a.channel);
  const [channels, setChannels] = useState<Channel[]>(live.length ? live : ['linkedin_page', 'linkedin_profile']);
  const [kind, setKind] = useState<Kind | 'auto'>('auto');
  const [topic, setTopic] = useState('');
  const [notes, setNotes] = useState('');
  const [links, setLinks] = useState('');
  const [sayingId, setSayingId] = useState<string>('auto');
  const [imageMode, setImageMode] = useState<ImageMode>('auto');
  const [when, setWhen] = useState<string>('');
  const [sayings, setSayings] = useState<Saying[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<StudioPost | null>(null);

  useEffect(() => { listSayings().then(setSayings).catch(() => undefined); }, []);

  const toggle = (c: Channel) => setChannels((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]));

  const write = async () => {
    if (!channels.length) { toast.error('Pick at least one channel'); return; }
    setBusy(true);
    try {
      const p = await composeStudio({
        kind: kind === 'auto' ? undefined : kind,
        topic: topic.trim() || undefined,
        notes: notes.trim() || undefined,
        links: links.split(/\s+/).filter((l) => /^https?:\/\//i.test(l)),
        sayingId: sayingId !== 'auto' && sayingId !== 'none' ? Number(sayingId) : undefined,
        useSaying: sayingId !== 'none',
        imageMode,
        channels,
        scheduledFor: when ? fromPktInput(when) : null,
      });
      setResult(p);
      onChanged();
      toast.success('Draft ready — check each channel, then approve');
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <SaCard title="Write a post">
        <div style={{ display: 'grid', gap: 12 }}>
          <div>
            <div className="sa-muted" style={{ fontSize: 12, marginBottom: 6 }}>Channels</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {CHANNELS.map((c) => (
                <label key={c} className="sa-btn" style={{ padding: '5px 10px', fontSize: 12, opacity: live.includes(c) ? 1 : 0.6 }} title={live.includes(c) ? undefined : 'Not connected — you can draft, but it will not post'}>
                  <input type="checkbox" checked={channels.includes(c)} onChange={() => toggle(c)} /> {CHANNEL_LABEL[c]}
                </label>
              ))}
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
              <span className="sa-muted">Type</span>
              <select className="sa-select" value={kind} onChange={(e) => setKind(e.target.value as Kind | 'auto')}>
                {KINDS.map((k) => <option key={k} value={k}>{k === 'auto' ? 'Pick for me' : KIND_LABEL[k]}</option>)}
              </select>
            </label>
            <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
              <span className="sa-muted">Image</span>
              <select className="sa-select" value={imageMode} onChange={(e) => setImageMode(e.target.value as ImageMode)}>
                <option value="auto">Pick for me</option>
                <option value="card">Branded card / mockup</option>
                <option value="ai">AI image</option>
                <option value="none">No image</option>
              </select>
            </label>
            <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
              <span className="sa-muted">My saying</span>
              <select className="sa-select" value={sayingId} onChange={(e) => setSayingId(e.target.value)}>
                <option value="auto">Pick for me</option>
                <option value="none">Don&apos;t use one</option>
                {sayings.map((s) => <option key={s.id} value={s.id}>{s.text.slice(0, 70)}{s.text.length > 70 ? '…' : ''}</option>)}
              </select>
            </label>
            <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
              <span className="sa-muted">Schedule (Pakistan time, optional)</span>
              <input type="datetime-local" className="sa-input" value={when} onChange={(e) => setWhen(e.target.value)} onFocus={() => { if (!when) setWhen(toPktInput(null)); }} />
            </label>
          </div>
          <input className="sa-input" placeholder="Topic (optional) — e.g. why COD returns spike in December" value={topic} onChange={(e) => setTopic(e.target.value)} />
          <textarea className="sa-input" rows={3} placeholder="Your notes or thoughts to build on (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <input className="sa-input" placeholder="News links to base it on (optional, space separated)" value={links} onChange={(e) => setLinks(e.target.value)} />
          <div>
            <button className="sa-btn primary" disabled={busy} onClick={write}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {busy ? 'Writing + making images… (up to a minute)' : 'Write it'}
            </button>
          </div>
        </div>
      </SaCard>
      {result && <PostCard key={result.id} post={result} fail={fail} onChanged={(p) => { if (p) setResult(p); onChanged(); }} />}
    </div>
  );
}
