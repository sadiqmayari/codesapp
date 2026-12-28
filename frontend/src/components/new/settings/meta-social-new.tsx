'use client';

/**
 * Facebook & Instagram settings in the new design: the Page rows and the
 * grouped setup checklist. Requests and state stay in
 * components/settings/meta-social.tsx.
 */
import { RefreshCw } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { BrandMark } from '@/components/icons/brand-logo';
import { fmtDateTime } from '@/lib/utils';

export interface MetaPageRowView {
  pageId: string;
  name: string;
  pictureUrl: string | null;
  igUsername: string | null;
  on: boolean;
  status: 'active' | 'error' | 'disconnected' | null;
  lastError: string | null;
  lastEventAt: string | null;
  otherWorkspace: boolean;
  busy: boolean;
  retrying: boolean;
  canRetry: boolean;
}

export function MetaPagesNew({
  rows,
  loading,
  onToggle,
  onRetry,
  onRefresh,
}: {
  rows: MetaPageRowView[];
  loading: boolean;
  onToggle: (pageId: string, on: boolean) => void;
  onRetry: (pageId: string) => void;
  onRefresh: () => void;
}) {
  return (
    <section className="nks-pcard nks-pages">
      <div className="nks-pcard-h">
        <h3>Pages and Instagram accounts</h3>
        <button type="button" className="nks-btn2" onClick={onRefresh}>
          <RefreshCw size={16} aria-hidden /> Refresh
        </button>
      </div>
      <p className="nks-hint">Switch on the Pages whose messages and comments should come into CodesApp.</p>
      {loading ? (
        <p className="nks-tool-wait" role="status">
          Loading…
        </p>
      ) : rows.length === 0 ? (
        <p className="nks-hint">
          No Pages found. In Meta Business Settings, give the system user the Page and its Instagram account, then press
          Refresh.
        </p>
      ) : (
        <ul className="nks-rows">
          {rows.map((r) => {
            const line =
              r.status === 'error'
                ? r.lastError ?? 'Meta refused the connection'
                : r.otherWorkspace
                  ? 'Connected to another CodesApp workspace'
                  : r.on && r.status === 'active'
                    ? r.lastEventAt
                      ? `Receiving. Last message or comment ${fmtDateTime(r.lastEventAt)}`
                      : 'Receiving. Waiting for the first message'
                    : 'Off';
            const tone = r.status === 'error' ? 'stop' : r.otherWorkspace ? 'wait' : r.on ? 'ok' : 'off';
            return (
              <li key={r.pageId} className="nks-mpage" data-tone={tone}>
                {r.pictureUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.pictureUrl} alt="" className="nks-mpage-pic" />
                ) : (
                  <BrandMark brand="facebook" />
                )}
                <span className="nks-right-t">
                  <strong>{r.name}</strong>
                  <small>{r.igUsername ? `Instagram @${r.igUsername}` : 'No Instagram account linked'}</small>
                  <small className="nks-mpage-st">{line}</small>
                </span>
                {r.canRetry && (
                  <button type="button" className="nks-btn2" disabled={r.retrying} onClick={() => onRetry(r.pageId)}>
                    {r.retrying ? 'Trying…' : 'Try again'}
                  </button>
                )}
                <Switch
                  checked={r.on}
                  disabled={r.otherWorkspace || r.busy}
                  onChange={(v) => onToggle(r.pageId, v)}
                  label={`${r.name} ${r.on ? 'on' : 'off'}`}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export interface ChecklistStep {
  key: string;
  title: string;
  /** true = done, false = needs a fix, null = not known. */
  ok: boolean | null;
  detail: string;
}
export interface ChecklistGroup {
  name: string;
  steps: ChecklistStep[];
}

export function MetaChecklistNew({
  groups,
  busy,
  onCheck,
}: {
  groups: ChecklistGroup[];
  busy: boolean;
  onCheck: () => void;
}) {
  const todo = groups.reduce((n, g) => n + g.steps.filter((s) => s.ok === false).length, 0);
  return (
    <section className="nks-pcard nks-check">
      <div className="nks-pcard-h">
        <h3>{todo === 0 ? 'Setup is complete' : `${todo} thing${todo === 1 ? '' : 's'} to fix`}</h3>
        <button type="button" className="nks-btn2" disabled={busy} onClick={onCheck}>
          <RefreshCw size={16} aria-hidden className={busy ? 'animate-spin' : undefined} /> Check again
        </button>
      </div>
      <p className="nks-hint">Checked live with Meta.</p>
      {groups.map((g) => (
        <div key={g.name} className="nks-rights">
          <h3>{g.name}</h3>
          <ul>
            {g.steps.map((s) => (
              <li key={s.key} data-on={s.ok === false ? '0' : '1'}>
                <span className="nks-right-t">
                  <strong>{s.title}</strong>
                  <small>{s.detail}</small>
                </span>
                <span className="nks-yn" data-on={s.ok === true ? '1' : '0'} data-fix={s.ok === false ? '' : undefined}>
                  {s.ok === true ? 'Done' : s.ok === false ? 'Fix' : 'Not known'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
