'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import { useToast } from '@/components/toast';
import { SaCard, SaSpinner } from '../../_components/sa-ui';
import {
  KIND_LABEL, addSayings, addTopic, deleteSaying, deleteTopic, listSayings, listTopics, updateSaying,
  type Kind, type Saying, type Topic,
} from '@/lib/admin-creative';

/** The owner's sayings — posts are built around these. */
export function SayingsTab({ fail }: { fail: (e: unknown) => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<Saying[] | null>(null);
  const [text, setText] = useState('');
  const [edit, setEdit] = useState<Record<number, string>>({});
  const load = useCallback(() => listSayings().then(setRows).catch(fail), [fail]);
  useEffect(() => { void load(); }, [load]);

  const add = async () => {
    try {
      const r = await addSayings(text);
      toast.success(`${r.added} saying${r.added > 1 ? 's' : ''} added`);
      setText('');
      await load();
    } catch (e) { fail(e); }
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <SaCard title="Add your sayings">
        <div style={{ display: 'grid', gap: 8 }}>
          <p className="sa-muted" style={{ margin: 0, fontSize: 13 }}>
            One per line. Things you say to clients, lessons, opinions. Every founder story and most other posts are built around one, in your words — least-used first.
          </p>
          <textarea className="sa-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={'A store does not lose money on ads. It loses it on returns.\nWhatsApp is the new shop counter.'} />
          <div><button className="sa-btn primary" disabled={!text.trim()} onClick={add}><Plus size={14} /> Add</button></div>
        </div>
      </SaCard>
      {!rows ? <SaSpinner /> : (
        <SaCard title={`${rows.length} sayings`}>
          {!rows.length ? <p className="sa-muted" style={{ margin: 0 }}>None yet.</p> : (
            <div style={{ display: 'grid', gap: 8 }}>
              {rows.map((s) => (
                <div key={s.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', borderBottom: '1px solid var(--sa-border)', paddingBottom: 8 }}>
                  {edit[s.id] != null ? (
                    <>
                      <textarea className="sa-input" rows={2} style={{ flex: 1 }} value={edit[s.id]} onChange={(e) => setEdit({ ...edit, [s.id]: e.target.value })} />
                      <button className="sa-btn primary" onClick={() => updateSaying(s.id, edit[s.id]).then(() => { setEdit((x) => { const n = { ...x }; delete n[s.id]; return n; }); return load(); }).catch(fail)}>Save</button>
                    </>
                  ) : (
                    <>
                      <div style={{ flex: 1, fontSize: 13 }}>
                        “{s.text}”
                        <div className="sa-muted" style={{ fontSize: 11 }}>used {s.used_count}×</div>
                      </div>
                      <button className="sa-btn" onClick={() => setEdit({ ...edit, [s.id]: s.text })}>Edit</button>
                      <button className="sa-btn danger" aria-label="Remove" onClick={() => deleteSaying(s.id).then(load).catch(fail)}><Trash2 size={14} /></button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </SaCard>
      )}
    </div>
  );
}

/** Topic ideas — used in order for market insights and stories. */
export function TopicsTab({ fail }: { fail: (e: unknown) => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<Topic[] | null>(null);
  const [topic, setTopic] = useState('');
  const [notes, setNotes] = useState('');
  const [kind, setKind] = useState('');
  const load = useCallback(() => listTopics().then(setRows).catch(fail), [fail]);
  useEffect(() => { void load(); }, [load]);

  const add = async (input: { topic?: string; notes?: string; kind?: string; csv?: string }) => {
    try {
      const r = await addTopic(input);
      toast.success(`${r.added} topic${r.added > 1 ? 's' : ''} added`);
      setTopic('');
      setNotes('');
      await load();
    } catch (e) { fail(e); }
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <SaCard title="Add a topic">
        <div style={{ display: 'grid', gap: 8 }}>
          <input className="sa-input" placeholder="Topic" value={topic} onChange={(e) => setTopic(e.target.value)} />
          <textarea className="sa-input" rows={2} placeholder="Notes / angle (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select className="sa-select" value={kind} onChange={(e) => setKind(e.target.value)} style={{ width: 'auto' }}>
              <option value="">Any type</option>
              {(['market', 'story', 'product', 'data'] as Kind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
            <button className="sa-btn primary" disabled={topic.trim().length < 4} onClick={() => add({ topic, notes, kind })}><Plus size={14} /> Add</button>
            <label className="sa-btn">
              <Upload size={14} /> Import CSV
              <input
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) await add({ csv: await f.text() });
                }}
              />
            </label>
          </div>
          <p className="sa-muted" style={{ margin: 0, fontSize: 12 }}>CSV columns: topic, notes, type (market / story / product / data). Your old Google Sheet export works.</p>
        </div>
      </SaCard>
      {!rows ? <SaSpinner /> : (
        <SaCard title={`${rows.filter((t) => !t.used_at).length} unused · ${rows.length} total`}>
          {!rows.length ? <p className="sa-muted" style={{ margin: 0 }}>No topics — the AI picks fresh ones itself.</p> : (
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead><tr><th>Topic</th><th>Type</th><th>Used</th><th /></tr></thead>
                <tbody>
                  {rows.map((t) => (
                    <tr key={t.id}>
                      <td>{t.topic}{t.notes && <div className="sa-muted" style={{ fontSize: 11 }}>{t.notes}</div>}</td>
                      <td>{t.kind ? KIND_LABEL[t.kind] : 'Any'}</td>
                      <td>{t.used_at ? new Date(t.used_at).toLocaleDateString() : '—'}</td>
                      <td><button className="sa-btn danger" aria-label="Remove" onClick={() => deleteTopic(t.id).then(load).catch(fail)}><Trash2 size={14} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SaCard>
      )}
    </div>
  );
}
