'use client';

// Approved messages (templates), new design: each message drawn as the
// WhatsApp bubble a customer gets, with what Meta said about it. The page
// (app/(app)/templates/page.tsx) keeps the data, dialogs and handlers.

import { RefreshCw, Search } from 'lucide-react';
import type { Template, TemplateStatus } from '@/lib/crm-types';
import { Skel, WaBubble } from './parts';

type Filter = TemplateStatus | 'all';

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'approved', label: 'Approved' },
  { key: 'pending', label: 'Waiting' },
  { key: 'rejected', label: 'Meta said no' },
  { key: 'paused', label: 'Paused' },
];

const STATE: Record<string, { word: string; cls: string; tag: string }> = {
  approved: { word: 'Approved, ready to send', cls: '', tag: 'go' },
  pending: { word: 'Waits at Meta', cls: 'wait', tag: 'wait' },
  rejected: { word: 'Meta said no', cls: 'no', tag: 'stop' },
  paused: { word: 'Paused by Meta', cls: 'wait', tag: 'wait' },
};

const KIND: Record<string, string> = {
  marketing: 'Offer',
  utility: 'Order news',
  authentication: 'Sign-in code',
};

const ORDER: Record<string, number> = { rejected: 0, pending: 1, paused: 2, approved: 3 };

export function TemplatesNew({
  items,
  shown,
  loading,
  filter,
  onFilter,
  category,
  onCategory,
  query,
  onQuery,
  filtersOn,
  syncing,
  onSync,
  onNew,
  onOpen,
}: {
  items: Template[];
  shown: Template[];
  loading: boolean;
  filter: Filter;
  onFilter: (f: Filter) => void;
  category: string;
  onCategory: (c: string) => void;
  query: string;
  onQuery: (q: string) => void;
  filtersOn: boolean;
  syncing: boolean;
  onSync: () => void;
  onNew: () => void;
  onOpen: (t: Template) => void;
}) {
  // Messages that need you come first: refused, then waiting.
  const sorted = [...shown].sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9));
  return (
    <div className="nk-page nkg-page">
      <div className="nk-head">
        <div>
          <h1>Approved messages</h1>
          <p>Meta checks each one before you can send it to many people.</p>
        </div>
      </div>

      <label className="nkg-row" style={{ position: 'relative' }}>
        <Search size={18} style={{ position: 'absolute', left: 12, color: 'var(--nf-muted)' }} />
        <input
          className="nkg-inp"
          style={{ paddingLeft: 38 }}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Find by name or words"
          aria-label="Find a message by name or words"
        />
      </label>

      <div className="nkg-side">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className="nkg-chip"
            aria-pressed={filter === f.key}
            onClick={() => onFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
        <select
          className="nkg-chip"
          value={category}
          onChange={(e) => onCategory(e.target.value)}
          aria-label="Kind of message"
        >
          <option value="">Any kind</option>
          <option value="marketing">Offers</option>
          <option value="utility">Order news</option>
          <option value="authentication">Sign-in codes</option>
        </select>
        <button type="button" className="nkg-chip" onClick={onSync} disabled={syncing}>
          <RefreshCw size={16} className={syncing ? 'animate-spin' : ''} />
          {syncing ? 'Asking Meta' : 'Ask Meta again'}
        </button>
      </div>

      {loading ? (
        <div className="nk-stack">
          <Skel h={160} />
          <Skel h={160} />
        </div>
      ) : shown.length === 0 && filtersOn ? (
        <section className="nk-card">
          <p className="nkg-say">Nothing matches.</p>
          <button
            type="button"
            className="nkg-btn"
            style={{ marginTop: 12 }}
            onClick={() => {
              onQuery('');
              onCategory('');
              onFilter('all');
            }}
          >
            Show all
          </button>
        </section>
      ) : items.length === 0 ? (
        <section className="nk-card">
          <p className="nkg-say">No messages yet.</p>
          <p className="nk-muted" style={{ padding: '6px 4px 0' }}>
            Write one here, or ask Meta again to bring in the ones you already have.
          </p>
        </section>
      ) : (
        <div className="nkg-tpl">
          {sorted.map((t) => {
            const st = STATE[t.status] ?? { word: t.status, cls: '', tag: '' };
            return (
              <article key={t.id} className={st.cls}>
                <button type="button" className="nkg-tpl-open" onClick={() => onOpen(t)}>
                  <header>
                    <span className="nkg-grow">
                      <b style={{ overflowWrap: 'anywhere' }}>{t.name}</b>
                      <small>
                        {st.word} · {KIND[t.category] ?? t.category}
                      </small>
                    </span>
                  </header>
                  <WaBubble template={t} bare clamp />
                </button>
                {t.status === 'rejected' && t.rejection_reason && (
                  <p className="nkg-tpl-no">Why: {t.rejection_reason}</p>
                )}
              </article>
            );
          })}
        </div>
      )}

      <div className="nkg-foot">
        <button type="button" className="nkg-btn go big" onClick={onNew}>
          Write a message
        </button>
      </div>
    </div>
  );
}

/** The state line inside the open-message dialog. */
export function TemplateStateTag({ status }: { status: TemplateStatus }) {
  const st = STATE[status] ?? { word: status, cls: '', tag: '' };
  return <span className={`nkg-tag ${st.tag}`}>{st.word}</span>;
}
