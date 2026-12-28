'use client';

/**
 * Webhooks in the new design: endpoint list, the body of the endpoint form
 * (address, secret, events picker, on/off) and the delivery log with a detail
 * dialog. State and requests stay in app/(app)/webhooks/page.tsx.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Pencil, Plus, RefreshCw, Send, Trash2, Webhook } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Switch } from '@/components/ui/switch';
import { FilterSelect } from '@/components/ui/filter-bar';
import { fmtDateTime } from '@/lib/utils';
import type { WebhookEndpoint, WebhookLog, WebhookStatus } from '@/lib/crm-types';

const GROUP_NAMES: Record<string, string> = {
  message: 'Messages',
  keyword: 'Bots',
  contact: 'Contacts',
  template: 'Templates',
  subscription: 'Plan',
  lead: 'AI agent',
  booking: 'AI agent',
  inventory: 'Stock',
};

const EVENT_WORDS: Record<string, string> = {
  'message.sent': 'A message is sent',
  'message.received': 'A customer writes',
  'message.delivered': 'A message is delivered',
  'message.read': 'A message is read',
  'message.failed': 'A message fails',
  'keyword.triggered': 'A bot runs',
  'contact.created': 'A contact is added',
  'contact.updated': 'A contact changes',
  'template.approved': 'A template is approved',
  'template.rejected': 'A template is rejected',
  'subscription.limit.warning': 'A plan limit is close',
  'lead.qualified': 'The AI qualifies a lead',
  'booking.created': 'The AI makes a booking',
  'inventory.low': 'An item runs low',
  'inventory.out': 'An item runs out',
  'inventory.back_in_stock': 'An item is back in stock',
};

function groupEvents(events: string[]): Array<{ name: string; events: string[] }> {
  const out: Array<{ name: string; events: string[] }> = [];
  for (const ev of events) {
    const name = GROUP_NAMES[ev.split('.')[0]] ?? 'Other';
    const g = out.find((x) => x.name === name);
    if (g) g.events.push(ev);
    else out.push({ name, events: [ev] });
  }
  return out;
}

/** A random secret made in the browser. Never logged, never stored here. */
function makeSecret(): string {
  const bytes = new Uint8Array(24);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/* ------------------------------------------------------------ endpoints */

export function EndpointsListNew({
  rows,
  loading,
  busyId,
  onNew,
  onEdit,
  onDelete,
  onToggle,
  onTest,
}: {
  rows: WebhookEndpoint[];
  loading: boolean;
  busyId: number | null;
  onNew: () => void;
  onEdit: (ep: WebhookEndpoint) => void;
  onDelete: (ep: WebhookEndpoint) => void;
  onToggle: (ep: WebhookEndpoint) => void;
  onTest: (ep: WebhookEndpoint) => void;
}) {
  return (
    <div className="nks-tool">
      <div className="nks-tool-h nks-tool-h2">
        <p className="nks-tool-sub">
          CodesApp posts to these addresses when something happens.
        </p>
        <button type="button" className="nks-tool-new" onClick={onNew}>
          <Plus size={18} aria-hidden /> New endpoint
        </button>
      </div>

      {loading ? (
        <div className="nks-tool-wait" role="status">
          Loading…
        </div>
      ) : rows.length === 0 ? (
        <div className="nks-tool-none">
          <Webhook size={36} aria-hidden />
          <p>No endpoints yet.</p>
          <span>Add an https address to receive events.</span>
        </div>
      ) : (
        <ul className="nks-bots nks-eps">
          {rows.map((ep) => {
            const active = ep.status === 'active';
            const busy = busyId === ep.id;
            const events = ep.events || [];
            return (
              <li key={ep.id} className="nks-bot" data-on={active ? '1' : '0'}>
                <div className="nks-bot-top">
                  <div className="nks-bot-name">
                    <strong className="nks-url">{ep.endpoint_url}</strong>
                    <span>{active ? 'Sending' : 'Off'}</span>
                  </div>
                  <Switch
                    checked={active}
                    disabled={busy}
                    onChange={() => onToggle(ep)}
                    label={active ? 'Stop sending to this address' : 'Start sending to this address'}
                  />
                </div>
                <p className="nks-bot-when">
                  {events.length === 0
                    ? 'No events picked'
                    : `${events.length} event${events.length === 1 ? '' : 's'}`}
                </p>
                {events.length > 0 && (
                  <div className="nks-chips">
                    {events.map((ev) => (
                      <code key={ev}>{ev}</code>
                    ))}
                  </div>
                )}
                <div className="nks-bot-acts">
                  <button type="button" disabled={busy} onClick={() => onTest(ep)}>
                    <Send size={16} aria-hidden /> Send test
                  </button>
                  <button type="button" onClick={() => onEdit(ep)}>
                    <Pencil size={16} aria-hidden /> Edit
                  </button>
                  <button type="button" data-danger="" disabled={busy} onClick={() => onDelete(ep)}>
                    <Trash2 size={16} aria-hidden /> Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="nks-tool-foot">
        <button type="button" className="nks-tool-new" onClick={onNew}>
          <Plus size={18} aria-hidden /> New endpoint
        </button>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- form */

export interface EndpointFormValue {
  id?: number;
  endpointUrl: string;
  secret: string;
  events: string[];
  status: WebhookStatus;
}

export function EndpointFormBodyNew({
  form,
  setForm,
  allEvents,
}: {
  form: EndpointFormValue;
  setForm: (f: EndpointFormValue) => void;
  allEvents: string[];
}) {
  const [show, setShow] = useState(false);
  const groups = useMemo(() => groupEvents(allEvents), [allEvents]);
  // Events saved earlier that this list no longer names stay ticked and visible.
  const extra = form.events.filter((e) => !allEvents.includes(e));
  const urlBad = form.endpointUrl.length > 0 && !/^https:\/\//i.test(form.endpointUrl);
  const secretShort = form.secret.length > 0 && form.secret.length < 16;

  const toggle = (ev: string) =>
    setForm({
      ...form,
      events: form.events.includes(ev)
        ? form.events.filter((x) => x !== ev)
        : [...form.events, ev],
    });
  const setGroup = (evs: string[], on: boolean) =>
    setForm({
      ...form,
      events: on
        ? Array.from(new Set([...form.events, ...evs]))
        : form.events.filter((x) => !evs.includes(x)),
    });

  return (
    <div className="nks-form">
      <label className="nks-f">
        <span>Address</span>
        <input
          className="nks-inp"
          type="url"
          inputMode="url"
          autoCapitalize="none"
          value={form.endpointUrl}
          onChange={(e) => setForm({ ...form, endpointUrl: e.target.value })}
          placeholder="https://example.com/webhook"
          aria-invalid={urlBad || undefined}
        />
        {urlBad && <em className="nks-err">The address must start with https://</em>}
      </label>

      <div className="nks-f">
        <span>
          Secret{form.id ? <small> leave empty to keep the one saved</small> : null}
        </span>
        <div className="nks-secret">
          <input
            className="nks-inp"
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            autoCapitalize="none"
            spellCheck={false}
            aria-label="Secret"
            value={form.secret}
            onChange={(e) => setForm({ ...form, secret: e.target.value })}
            placeholder="16 characters or more"
            aria-invalid={secretShort || undefined}
          />
          <button
            type="button"
            className="nks-secret-eye"
            aria-label={show ? 'Hide the secret' : 'Show the secret'}
            aria-pressed={show}
            onClick={() => setShow((s) => !s)}
          >
            {show ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
          </button>
          <button
            type="button"
            className="nks-secret-make"
            onClick={() => {
              setForm({ ...form, secret: makeSecret() });
              setShow(true);
            }}
          >
            Make one
          </button>
        </div>
        {secretShort ? (
          <em className="nks-err">Use 16 characters or more.</em>
        ) : (
          <p className="nks-hint">
            Signs every post (header X-CodesApp-Signature). Copy it now: it is not shown
            again after you save.
          </p>
        )}
      </div>

      <section className="nks-fs">
        <h3>
          Send when <small>{form.events.length} picked</small>
        </h3>
        {groups.map((g) => {
          const all = g.events.every((e) => form.events.includes(e));
          return (
            <div key={g.name} className="nks-evg">
              <div className="nks-evg-h">
                <strong>{g.name}</strong>
                {g.events.length > 1 && (
                  <button type="button" onClick={() => setGroup(g.events, !all)}>
                    {all ? 'Clear' : 'Pick all'}
                  </button>
                )}
              </div>
              {g.events.map((ev) => (
                <label key={ev} className="nks-ev">
                  <input
                    type="checkbox"
                    checked={form.events.includes(ev)}
                    onChange={() => toggle(ev)}
                  />
                  <span>
                    {EVENT_WORDS[ev] ?? ev}
                    <code>{ev}</code>
                  </span>
                </label>
              ))}
            </div>
          );
        })}
        {extra.length > 0 && (
          <div className="nks-evg">
            <div className="nks-evg-h">
              <strong>Other</strong>
            </div>
            {extra.map((ev) => (
              <label key={ev} className="nks-ev">
                <input type="checkbox" checked onChange={() => toggle(ev)} />
                <span>
                  {ev}
                  <code>{ev}</code>
                </span>
              </label>
            ))}
          </div>
        )}
      </section>

      <div className="nks-onoff">
        <div>
          <strong>Sending</strong>
          <span>{form.status === 'active' ? 'On' : 'Off: nothing is posted'}</span>
        </div>
        <Switch
          checked={form.status === 'active'}
          onChange={(v) => setForm({ ...form, status: v ? 'active' : 'inactive' })}
          label="Sending to this address"
        />
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- logs */

type LogStatus = 'all' | 'pending' | 'success' | 'failed';

const STATUS_WORDS: Record<string, string> = {
  success: 'Delivered',
  failed: 'Failed',
  pending: 'Waiting',
};

function payloadText(p: unknown): string {
  try {
    return JSON.stringify(p ?? {}, null, 2);
  } catch {
    return String(p);
  }
}

export function LogsNew({
  rows,
  loading,
  status,
  setStatus,
  event,
  setEvent,
  fromDay,
  setFromDay,
  toDay,
  setToDay,
  onClear,
  page,
  pages,
  total,
  setPage,
  busyId,
  onRetry,
  allEvents,
}: {
  rows: WebhookLog[];
  loading: boolean;
  status: LogStatus;
  setStatus: (s: LogStatus) => void;
  event: string;
  setEvent: (v: string) => void;
  fromDay: string;
  setFromDay: (v: string) => void;
  toDay: string;
  setToDay: (v: string) => void;
  onClear: () => void;
  page: number;
  pages: number;
  total: number;
  setPage: (p: number) => void;
  busyId: number | null;
  onRetry: (id: number) => void;
  allEvents: string[];
}) {
  const [openId, setOpenId] = useState<number | null>(null);
  const open = rows.find((r) => r.id === openId) ?? null;

  // /webhooks?tab=logs&log=<id> opens that row once it has loaded.
  const linked = useRef(false);
  useEffect(() => {
    if (linked.current || loading || rows.length === 0) return;
    linked.current = true;
    const id = Number(new URLSearchParams(window.location.search).get('log'));
    if (id && rows.some((r) => r.id === id)) setOpenId(id);
  }, [loading, rows]);

  return (
    <div className="nks-tool">
      <div className="nks-logf">
        <div className="nk-seg nks-seg4" role="group" aria-label="Result">
          {(['all', 'success', 'failed', 'pending'] as LogStatus[]).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
            >
              {s === 'all' ? 'All' : STATUS_WORDS[s]}
            </button>
          ))}
        </div>
        <div className="nks-logf2">
          <FilterSelect
            label="Event"
            value={event}
            options={[{ value: '', label: 'Any' }, ...allEvents.map((e) => ({ value: e, label: e }))]}
            onChange={setEvent}
          />
          <div className="nks-days">
            <input
              type="date"
              aria-label="From date"
              value={fromDay}
              max={toDay || undefined}
              onChange={(e) => setFromDay(e.target.value)}
            />
            <span aria-hidden>to</span>
            <input
              type="date"
              aria-label="To date"
              value={toDay}
              min={fromDay || undefined}
              onChange={(e) => setToDay(e.target.value)}
            />
          </div>
          {(event || fromDay || toDay) && (
            <button type="button" className="nks-clear" onClick={onClear}>
              Clear
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="nks-tool-wait" role="status">
          Loading…
        </div>
      ) : rows.length === 0 ? (
        <div className="nks-tool-none">
          <Send size={36} aria-hidden />
          <p>No deliveries here.</p>
          <span>
            {status !== 'all' || event || fromDay || toDay
              ? 'Nothing matches these filters.'
              : 'Posts to your endpoints show up here.'}
          </span>
        </div>
      ) : (
        <ul className="nks-logs">
          {rows.map((lg) => (
            <li key={lg.id}>
              <button
                type="button"
                className="nks-log"
                data-st={lg.delivery_status}
                onClick={() => setOpenId(lg.id)}
              >
                <span className="nks-log-dot" aria-hidden />
                <span className="nks-log-main">
                  <strong>{lg.event_name}</strong>
                  <span>
                    {STATUS_WORDS[lg.delivery_status] ?? lg.delivery_status}
                    {lg.http_status ? ` · HTTP ${lg.http_status}` : ''}
                    {lg.attempts > 1 ? ` · ${lg.attempts} tries` : ''}
                  </span>
                </span>
                <span className="nks-log-when">{fmtDateTime(lg.created_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <div className="nks-pager">
          <span>
            Page {page} of {pages} · {total} in all
          </span>
          <div>
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Back
            </button>
            <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next
            </button>
          </div>
        </div>
      )}

      <Modal
        open={!!open}
        onClose={() => setOpenId(null)}
        title="Delivery"
        footer={
          <>
            <button type="button" className="nks-foot-quiet" onClick={() => setOpenId(null)}>
              Close
            </button>
            {open?.delivery_status === 'failed' && (
              <button
                type="button"
                className="nks-foot-go"
                disabled={busyId === open.id}
                onClick={() => {
                  onRetry(open.id);
                  setOpenId(null);
                }}
              >
                <RefreshCw size={16} aria-hidden /> Send again
              </button>
            )}
          </>
        }
      >
        {open && (
          <div className="nks-logd">
            <p className="nks-logd-ev" data-st={open.delivery_status}>
              <span className="nks-log-dot" aria-hidden />
              <strong>{open.event_name}</strong>
            </p>
            <dl>
              <div>
                <dt>Result</dt>
                <dd>{STATUS_WORDS[open.delivery_status] ?? open.delivery_status}</dd>
              </div>
              <div>
                <dt>Answer</dt>
                <dd>{open.http_status ? `HTTP ${open.http_status}` : 'None yet'}</dd>
              </div>
              <div>
                <dt>Tries</dt>
                <dd>{open.attempts}</dd>
              </div>
              <div>
                <dt>Made</dt>
                <dd>{fmtDateTime(open.created_at)}</dd>
              </div>
              {open.next_retry_at && (
                <div>
                  <dt>Next try</dt>
                  <dd>{fmtDateTime(open.next_retry_at)}</dd>
                </div>
              )}
              <div>
                <dt>Endpoint</dt>
                <dd>Number {open.webhook_id}</dd>
              </div>
            </dl>
            <h3>What was sent</h3>
            <pre className="nks-pre">{payloadText(open.payload)}</pre>
          </div>
        )}
      </Modal>
    </div>
  );
}
