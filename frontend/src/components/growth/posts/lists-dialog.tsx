'use client';

import { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { postsApi, type CreativeLists, type LabelItem } from '@/lib/growth-posts';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';

type Row = { key: number; id?: string; name: string; words: string };
const MAX = 30;

/** The tenant's own categories and product types, with extra words to look for in captions. */
export function ListsDialog({ lists, fromStore, onClose, onSaved }: { lists: CreativeLists; fromStore: string[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const next = useRef(1);
  const rows = (l: LabelItem[]): Row[] => l.map((x) => ({ key: next.current++, id: x.id, name: x.name, words: x.words.join(', ') }));
  const [cats, setCats] = useState<Row[]>(() => (lists.categories.length ? rows(lists.categories) : rows(fromStore.map((name) => ({ id: '', name, words: [] }))).map((r) => ({ ...r, id: undefined }))));
  const [types, setTypes] = useState<Row[]>(() => rows(lists.types));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const out = (l: Row[]) => l.filter((r) => r.name.trim()).map((r) => ({ ...(r.id ? { id: r.id } : {}), name: r.name.trim(), words: r.words.split(',').map((w) => w.trim()).filter(Boolean) }));
    try {
      await postsApi.saveLists({ categories: out(cats), types: out(types) });
      toast.success('Lists saved');
      onSaved();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save your lists.');
      setBusy(false);
    }
  };

  const list = (title: string, hint: string, example: string, l: Row[], set: React.Dispatch<React.SetStateAction<Row[]>>) => (
    <fieldset className="gp-list">
      <legend>{title}</legend>
      <p className="gp-mut gp-sm">{hint}</p>
      {l.map((r) => (
        <div key={r.key} className="gp-listrow">
          <input type="text" aria-label={`${title}: name`} placeholder={example} maxLength={60} value={r.name} onChange={(e) => set((v) => v.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x)))} />
          <input type="text" aria-label={`${r.name || 'New'}: other words in captions`} placeholder="Other words in captions" maxLength={300} value={r.words} onChange={(e) => set((v) => v.map((x) => (x.key === r.key ? { ...x, words: e.target.value } : x)))} />
          <button type="button" aria-label={`Remove ${r.name || 'this line'}`} onClick={() => set((v) => v.filter((x) => x.key !== r.key))}><Trash2 size={18} aria-hidden /></button>
        </div>
      ))}
      {l.length < MAX && <Button variant="secondary" onClick={() => set((v) => [...v, { key: next.current++, name: '', words: '' }])}><Plus size={16} aria-hidden /> Add one</Button>}
    </fieldset>
  );

  return (
    <Modal open onClose={() => !busy && onClose()} title="Categories and product types" size="lg"
      footer={<><Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
      <div className="space-y-6 text-[15px] text-ink">
        <p className="gp-mut">A post gets a label when its caption or hashtags have the name, or one of the other words you add (separate them with commas). What you pick yourself on a post is never changed.</p>
        {list('Categories', 'Each one becomes a shelf at the top of the library.', 'Protein bars', cats, setCats)}
        {list('Product types', 'A second label to filter by.', 'Variety pack', types, setTypes)}
      </div>
    </Modal>
  );
}
