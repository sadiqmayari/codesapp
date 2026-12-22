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
