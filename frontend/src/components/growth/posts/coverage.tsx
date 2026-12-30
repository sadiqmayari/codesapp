'use client';

import { Pencil } from 'lucide-react';
import { TRACK_LABEL, type GrowthPost, type LabelItem, type Track } from '@/lib/growth-posts';
import { Button } from '@/components/ui/button';
import { Thumb } from './thumb';

const ORDER: Track[] = ['live', 'ended', 'pending', 'error', 'none'];
const FACTS: Array<[Track, string]> = [['live', 'live'], ['none', 'no ad yet'], ['pending', 'pending'], ['error', 'error'], ['ended', 'ended']];
const ON_SHELF = 14;
/** Shelf key for posts without a category. */
export const NO_CATEGORY = '-';

/** How much of what was posted has run as an ad: every post is a picture, faded until it has. */
export function Coverage({ posts, categories, picked, onPick, onEdit, fromStore }: {
  posts: GrowthPost[];
  categories: LabelItem[];
  picked: string | null;
  onPick: (id: string | null) => void;
  onEdit: () => void;
  fromStore: string[];
}) {
  const count = (t: Track, rows = posts) => rows.filter((p) => p.track === t).length;
  const covered = count('live') + count('ended');
  const shelf = (id: string, name: string, rows: GrowthPost[]) => {
    const waiting = count('none', rows);
    const sorted = [...rows].sort((a, b) => ORDER.indexOf(a.track) - ORDER.indexOf(b.track));
    return (
      <button key={id} type="button" className="gp-shelf" aria-pressed={picked === id} onClick={() => onPick(picked === id ? null : id)}>
        <b>{name}</b>
        <span className="gp-mini">
          {sorted.slice(0, ON_SHELF).map((p) => <span key={p.id} className={p.track} title={TRACK_LABEL[p.track]}><Thumb src={p.thumb} /></span>)}
          {rows.length > ON_SHELF && <em>+{rows.length - ON_SHELF}</em>}
        </span>
        <span className="gp-left">{waiting ? <><span className="gp-num">{waiting}</span> waiting</> : rows.length ? 'All covered' : 'No posts'}</span>
      </button>
    );
  };
  const loose = posts.filter((p) => !p.category.id);
  return (
    <section className="gp-cov" aria-label="Ad coverage">
      <div>
        <div className="gp-num gp-pct">{posts.length ? Math.round((covered / posts.length) * 100) : 0}<small>%</small></div>
        <p>of {posts.length} {posts.length === 1 ? 'post' : 'posts'} {covered === 1 ? 'has' : 'have'} run as an ad</p>
        <div className="gp-facts">{FACTS.map(([t, l]) => <span key={t}><span className="gp-num">{count(t)}</span> {l}</span>)}</div>
      </div>
      <div>
        {categories.length ? (
          <>
            <div className="gp-shelves">
              {categories.map((c) => shelf(c.id, c.name, posts.filter((p) => p.category.id === c.id)))}
              {loose.length > 0 && shelf(NO_CATEGORY, 'No category yet', loose)}
            </div>
            <div className="gp-key">
              {ORDER.map((t) => <span key={t}><i className={t} />{TRACK_LABEL[t]}</span>)}
              <button type="button" onClick={onEdit}><Pencil size={14} aria-hidden /> Edit categories</button>
            </div>
          </>
        ) : (
          <div className="gp-start">
            <b>See which products have no ad</b>
            <p>Add your categories, for example {fromStore.length ? fromStore.slice(0, 3).join(', ') : 'Protein bars, Granola bars'}. CodesApp sorts your posts into them from the captions.</p>
            <Button onClick={onEdit}>Add categories</Button>
          </div>
        )}
      </div>
    </section>
  );
}
