'use client';

/** Contacts, new design: the sentence on top of the list and of a person. */
import type { ReactNode } from 'react';

export function PeopleSay({
  loading,
  total,
  filtered,
  deleted,
}: {
  loading: boolean;
  total: number;
  filtered: boolean;
  deleted: boolean;
}) {
  const n = total.toLocaleString();
  return (
    <>
      <div className="nk-head">
        <div>
          <h1>Contacts</h1>
          <p>Everyone who wrote to you or bought from you.</p>
        </div>
      </div>
      <section className="nkx-say">
        <b>
          {loading
            ? 'Reading your contacts'
            : deleted
              ? `${n} deleted ${total === 1 ? 'person' : 'people'}.`
              : filtered
                ? `${n} ${total === 1 ? 'person matches' : 'people match'}.`
                : `${n} ${total === 1 ? 'person' : 'people'}.`}
        </b>
      </section>
    </>
  );
}

/** One line that answers "who is this" on the person page. */
export function PersonSay({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <section className="nkx-say">
      <b>{children}</b>
      {sub ? <p>{sub}</p> : null}
    </section>
  );
}

export interface GroupRow {
  id: number;
  name: string;
  count: number | null;
  smart: boolean;
}

/** Groups (segments) as rows with their size: tap one to see its people. */
export function GroupRows({
  groups,
  activeId,
  onPick,
  onAll,
}: {
  groups: GroupRow[];
  activeId?: number;
  onPick: (id: number | undefined) => void;
  onAll: () => void;
}) {
  if (!groups.length) return null;
  return (
    <section className="nk-card nk-flush nkx-groups">
      <div className="nk-card-h">
        <h2>Groups</h2>
        <button type="button" className="nk-a" onClick={onAll}>
          All groups
        </button>
      </div>
      <div className="nkx-group-list">
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            className="nkx-group"
            aria-pressed={activeId === g.id}
            onClick={() => onPick(activeId === g.id ? undefined : g.id)}
          >
            <span>
              {g.name}
              {g.smart ? <small>kept up to date for you</small> : null}
            </span>
            <b className="nk-code">{g.count == null ? '' : g.count.toLocaleString()}</b>
          </button>
        ))}
      </div>
    </section>
  );
}
