'use client';

import Link from 'next/link';
import { Pin, PinOff, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { fmtDate, fmtDateTime } from '@/lib/utils';
import { ROLE_LABEL, type Competitor, type Learning } from '@/lib/growth-lab';

/** New design: Growth Lab "what it knows" (Memory) and "who you compete with" (Competitors). Drawn from the tabs' own state. */

const SOURCE: Record<string, string> = { owner: 'From you', ai: 'From the weekly review', lab: 'From your ads' };

export function MemoryNew({ rows, kind, setKind, text, setText, add, togglePin, remove }: {
  rows: Learning[] | null;
  kind: 'never_do' | 'lesson';
  setKind: (k: 'never_do' | 'lesson') => void;
  text: string;
  setText: (v: string) => void;
  add: () => void;
  togglePin: (r: Learning) => void;
  remove: (r: Learning) => void;
}) {
  const groups: Array<{ kind: Learning['kind']; title: string; hint: string }> = [
    { kind: 'never_do', title: 'Never do', hint: 'Hard rules. Every role follows them, always.' },
    { kind: 'recipe', title: 'What wins', hint: 'Rebuilt every day from your own ads.' },
    { kind: 'lesson', title: 'Lessons', hint: 'From measured results and from what you said no to. They run out, so old truths do not stick.' },
  ];
  const count = (k: Learning['kind']) => (rows ?? []).filter((r) => r.kind === k).length;
  return (
    <div className="nka-stack" data-nka="memory">
      <p className="nka-say">
        {rows == null
          ? 'Everything here goes into every draft.'
          : `The team follows ${count('never_do')} hard rule${count('never_do') === 1 ? '' : 's'} and remembers ${count('lesson') + count('recipe')} lesson${count('lesson') + count('recipe') === 1 ? '' : 's'}. It also remembers what it already did, so it does not repeat itself too soon.`}
      </p>
      <section className="nk-card">
        <div className="nk-card-h"><h2>Teach the team</h2></div>
        <div className="nk-seg" role="group" aria-label="What kind">
          <button type="button" aria-pressed={kind === 'never_do'} onClick={() => setKind('never_do')}>A hard rule</button>
          <button type="button" aria-pressed={kind === 'lesson'} onClick={() => setKind('lesson')}>A lesson</button>
        </div>
        <div className="nka-form nka-form1" style={{ marginTop: 10 }}>
          <label>
            <span>{kind === 'never_do' ? 'What must it never do?' : 'What should it remember?'}</span>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && text.trim() && add()}
              placeholder={kind === 'never_do' ? 'Never offer more than 15% off on new arrivals' : 'Our buyers respond to Roman Urdu hooks'}
            />
          </label>
        </div>
        <div className="nka-foot">
          <button type="button" className="nka-btn ink nka-grow" disabled={!text.trim()} onClick={add}>Add</button>
        </div>
      </section>

      {!rows ? <div className="nk-skel" style={{ height: 160 }} /> : groups.map((g) => {
        const list = rows.filter((r) => r.kind === g.kind);
        return (
          <section key={g.kind} className="nk-card">
            <div className="nk-card-h"><h2>{g.title}</h2><span className="nk-count">{list.length}</span></div>
            <p className="nka-sm nka-muted">{g.hint}</p>
            {!list.length ? <p className="nka-sm nka-muted" style={{ marginTop: 8 }}>Nothing yet.</p> : (
              <ul className="nka-list">
                {list.map((r) => (
                  <li key={r.id} className="nka-item">
                    <div className="nka-row">
                      <div className="nka-grow">
                        <div className="nka-memo">{r.text}</div>
                        <div className="nka-sm nka-muted">
                          {SOURCE[r.source] ?? r.source}
                          {r.kind !== 'never_do' ? ` · ${r.confidence}% sure` : ''}
                          {r.expires_at ? ` · until ${fmtDate(r.expires_at)}` : ''}
                          {r.pinned ? ' · kept' : ''}
                        </div>
                      </div>
                      <button type="button" className="nka-ib" aria-label={r.pinned ? 'Stop keeping' : 'Keep'} aria-pressed={!!r.pinned} onClick={() => togglePin(r)}>
                        {r.pinned ? <PinOff size={18} /> : <Pin size={18} />}
                      </button>
                      <button type="button" className="nka-ib" aria-label="Delete" onClick={() => remove(r)}><Trash2 size={18} /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function RivalsNew({ rows, brief, adLibrary, intelOn, busy, onBrief, onAdd, onOpen, onCheck, onEdit, onRemove }: {
  rows: Competitor[] | null;
  brief: { at: string; summary?: string | null; moves?: Array<{ role: string; title: string; why: string }> | null } | null;
  adLibrary: boolean;
  intelOn: boolean;
  busy: number | 'save' | 'brief' | null;
  onBrief: () => void;
  onAdd: () => void;
  onOpen: (c: Competitor) => void;
  onCheck: (c: Competitor) => void;
  onEdit: (c: Competitor) => void;
  onRemove: (c: Competitor) => void;
}) {
  const n = rows?.length ?? 0;
  const live = (rows ?? []).reduce((a, c) => a + (c.activeAds ?? 0), 0);
  return (
    <div className="nka-stack" data-nka="rivals">
      <p className="nka-say">
        {rows == null
          ? 'The team watches the brands you compete with.'
          : n === 0
            ? 'You track nobody yet. Add 3 to 5 brands you compete with.'
            : `You track ${n} brand${n === 1 ? '' : 's'}. Together they run ${live} ad${live === 1 ? '' : 's'} right now.`}
        {!adLibrary ? ' Their ads are switched off on this server. Prices and new products still work.' : ''}
      </p>

      <section className="nka-ai">
        <div className="nka-row nka-between nka-wrap">
          <div className="nka-grow">
            <div className="nka-lbl">This week about your competitors</div>
            <div className="nka-sm nka-muted">{brief ? `Written ${fmtDateTime(brief.at)}` : 'Written every week, the day before your plan.'}</div>
          </div>
          <button type="button" className="nka-btn" disabled={busy === 'brief'} onClick={onBrief}>{busy === 'brief' ? 'Writing…' : 'Write it now'}</button>
        </div>
        {brief?.summary ? (
          <>
            <p className="nka-say" style={{ marginTop: 10 }}>{brief.summary}</p>
            {(brief.moves ?? []).length > 0 && (
              <ul className="nka-diary" style={{ marginTop: 6 }}>
                {(brief.moves ?? []).map((m, i) => (
                  <li key={i}>
                    <span className="who">{ROLE_LABEL[m.role as keyof typeof ROLE_LABEL] ?? m.role}</span>
                    <span className="what">{m.title}<small>{m.why}</small></span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : <p className="nka-sm nka-muted" style={{ marginTop: 10 }}>Nothing written yet.</p>}
      </section>

      <section className="nk-card">
        <div className="nk-card-h">
          <h2>Brands you track</h2>
          <button type="button" className="nka-btn ink" onClick={onAdd}><Plus size={16} /> Add</button>
        </div>
        {!rows ? <div className="nk-skel" style={{ height: 120 }} /> : !rows.length ? (
          <div className="nka-nothing"><b>Nobody yet</b><span>Add their Facebook page and their store website.</span></div>
        ) : (
          <ul className="nka-list">
            {rows.map((c) => (
              <li key={c.id} className="nka-item">
                <button type="button" className="nka-pick" onClick={() => onOpen(c)}>
                  <b className="nka-xname">{c.name}</b>
                  <span className="nka-sm nka-muted" style={{ display: 'block' }}>
                    {c.activeAds} live ad{c.activeAds === 1 ? '' : 's'} · {c.shopify_domain ?? 'no store given'} · {c.last_checked_at ? `looked at ${fmtDateTime(c.last_checked_at)}` : 'not looked at yet'}
                  </span>
                </button>
                {c.last_error && <p className="nka-sm nka-stop">{c.last_error}</p>}
                <div className="nka-row nka-wrap nka-acts">
                  <button type="button" className="nka-btn" disabled={busy === c.id} onClick={() => onCheck(c)}><RefreshCw size={16} className={busy === c.id ? 'animate-spin' : ''} /> Look now</button>
                  <button type="button" className="nka-btn quiet" onClick={() => onEdit(c)}>Edit</button>
                  <button type="button" className="nka-ib" aria-label={`Stop tracking ${c.name}`} onClick={() => onRemove(c)}><Trash2 size={18} /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {intelOn && (
        <Link href="/competitors" className="nka-note" style={{ display: 'block' }}>
          The Competitors page goes deeper: what sells fast, price history, how strong their ads are. <b>Open it</b>
        </Link>
      )}
    </div>
  );
}
