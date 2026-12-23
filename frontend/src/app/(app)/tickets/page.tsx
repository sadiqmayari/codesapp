'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LifeBuoy,
  RefreshCw,
  Clock,
  Tag,
  ChevronLeft,
  ChevronRight,
  Bot,
  Flag,
  UserRound,
  Download,
  BarChart3,
  List,
} from 'lucide-react';
import { useToast } from '@/components/toast';
import { useAuth } from '@/context/auth-context';
import { useSocket } from '@/context/socket-context';
import { cn } from '@/lib/utils';
import { ApiError, apiFetch } from '@/lib/api';
import { useLatestRequest, useSearchBox, useUrlFilters } from '@/lib/use-list-query';
import { SearchInput } from '@/components/ui/search-input';
import { ActiveFilters, FilterSelect, StatusChips } from '@/components/ui/filter-bar';
import { NoResults } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { TicketDetailModal } from '@/components/tickets/ticket-detail-modal';
import { TicketReportView } from '@/components/tickets/ticket-report';
import type { TeamMember } from '@/lib/crm-types';
import {
  bulkTickets,
  codeLabel,
  downloadTicketsCsv,
  durationLabel,
  getTicketSettings,
  listTickets,
  RESOLUTION_CODES,
  TICKET_STATUSES,
  TICKET_TYPES,
  ticketSlaHours,
  ticketStatusColor,
  ticketStatusLabel,
  ticketTypeLabel,
  DEFAULT_SLA,
  type TicketCounts,
  type TicketListItem,
} from '@/lib/tickets';
import { DataTable } from '@/components/ui/data-table';
import { useDesign } from '@/lib/design';
import { ticketColumnsNew, TicketsHead } from '@/components/new/help/tickets-new';

const OPEN_STATUSES = ['open', 'in_progress', 'awaiting_customer'];
const PAGE_SIZE = 50;
const isPrivileged = (r?: string) => r === 'owner' || r === 'admin';

/** Age (open → now, or → closed) and whether it is past the SLA for its priority. */
function ticketAge(t: TicketListItem, sla: { normal: number; high: number }) {
  const isOpen = OPEN_STATUSES.includes(t.status);
  const d = durationLabel(t.created_at, isOpen ? null : t.closed_at ?? t.updated_at);
  return { isOpen, ...d, breach: isOpen && d.mins >= ticketSlaHours(t.priority, sla) * 60 };
}

const CHANNEL_LABEL: Record<string, string> = { whatsapp: 'WhatsApp', messenger: 'Messenger', instagram: 'Instagram' };

export default function TicketsPage() {
  const isNew = useDesign() === 'new';
  const toast = useToast();
  const { user } = useAuth();
  const { on, reconnectSeq } = useSocket();
  const canManage = isPrivileged(user?.role);
  const [rows, setRows] = useState<TicketListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<TicketCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<number | null>(null);
  const [sla, setSla] = useState(DEFAULT_SLA);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [selected, setSelected] = useState<Set<string | number>>(new Set());
  const [closeAsk, setCloseAsk] = useState<{ status: string } | null>(null);
  const [closeCode, setCloseCode] = useState('');
  const [busy, setBusy] = useState(false);
  // Filters live in the URL (refresh + Back keep them).
  const { values: f, set, clearAll, ready } = useUrlFilters({
    view: 'list',
    status: 'open_any',
    type: '',
    q: '',
    sort: 'overdue',
    page: '1',
    assignee: '',
    priority: '',
    by: '',
  });
  // deep link: /tickets?ticket=<id> opens that ticket
  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get('ticket'));
    if (Number.isInteger(id) && id > 0) setOpenId(id);
  }, []);
  const [qInput, setQInput] = useSearchBox(f.q, ready, (q) => set({ q }));
  const run = useLatestRequest();
  const page = Math.max(1, Number(f.page) || 1);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => {
    getTicketSettings().then((s) => setSla(s.slaHours)).catch(() => undefined);
    if (canManage) {
      apiFetch<TeamMember[]>('/team')
        .then((r) =>
          setMembers(
            (Array.isArray(r) ? r : []).filter(
              (m) => m.status === 'active' && ['owner', 'admin', 'agent'].includes(m.role),
            ),
          ),
        )
        .catch(() => setMembers([]));
    }
  }, [canManage]);

  const params = useMemo(
    () => ({
      status: f.status === 'all' ? '' : f.status,
      type: f.type,
      search: f.q,
      sort: (f.sort === 'recent' ? 'recent' : 'overdue') as 'recent' | 'overdue',
      page,
      limit: PAGE_SIZE,
      assignee: f.assignee,
      priority: f.priority,
      createdBy: f.by,
    }),
    [f.status, f.type, f.q, f.sort, page, f.assignee, f.priority, f.by],
  );

  // Server-side: paginated, filtered, sorted (overdue = high priority, then oldest open).
  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const data = await run((signal) => listTickets(params, signal));
        if (!data) return; // superseded by a newer request
        setRows(data.rows);
        setTotal(data.total);
        setCounts(data.counts ?? null);
        setLoading(false);
      } catch (e) {
        if (!silent) toast.error(e instanceof ApiError ? e.userMessage : 'Failed to load tickets');
        setLoading(false);
      }
    },
    [params, run, toast],
  );

  useEffect(() => {
    if (ready && f.view !== 'report') load();
  }, [load, ready, f.view]);

  // Live: any ticket change (AI opened one, a teammate assigned, the customer
  // replied) refreshes the list silently. Coalesced so a burst = one fetch.
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const off = on<{ ticketId: number }>('ticket.updated', () => {
      if (pending.current) return;
      pending.current = setTimeout(() => {
        pending.current = null;
        void load(true);
      }, 800);
    });
    return () => {
      off();
      if (pending.current) clearTimeout(pending.current);
      pending.current = null;
    };
  }, [on, load]);
  const seenSeq = useRef(reconnectSeq);
  useEffect(() => {
    if (reconnectSeq !== seenSeq.current) {
      seenSeq.current = reconnectSeq;
      void load(true);
    }
  }, [reconnectSeq, load]);

  // Closed tickets can leave us past the last page.
  useEffect(() => {
    if (!loading && page > pages) set({ page: String(pages) });
  }, [loading, page, pages, set]);

  // Selection is per page.
  useEffect(() => setSelected(new Set()), [params]);

  const c = (k: string) => (counts ? counts[k] ?? 0 : null);
  const statusOptions = [
    { value: 'open_any', label: 'All open', count: c('open_any') },
    { value: 'open', label: 'Open', count: c('open') },
    { value: 'in_progress', label: 'In progress', count: c('in_progress') },
    { value: 'awaiting_customer', label: 'Awaiting customer', count: c('awaiting_customer') },
    { value: 'resolved', label: 'Resolved', count: c('resolved') },
    { value: 'rejected', label: 'Rejected', count: c('rejected') },
    { value: 'all', label: 'Everything', count: c('all') },
  ];

  const memberName = (id: string) => members.find((m) => String(m.id) === id)?.name ?? `#${id}`;
  const active = [
    f.q && { key: 'q', label: `“${f.q}”`, onRemove: () => set({ q: '' }) },
    f.type && { key: 'type', label: `Type: ${ticketTypeLabel(f.type)}`, onRemove: () => set({ type: '' }) },
    f.priority && { key: 'priority', label: `Priority: ${f.priority === 'high' ? 'High' : 'Normal'}`, onRemove: () => set({ priority: '' }) },
    f.by && { key: 'by', label: `Opened by ${f.by === 'ai' ? 'AI' : 'agent'}`, onRemove: () => set({ by: '' }) },
    f.assignee && {
      key: 'assignee',
      label: f.assignee === 'me' ? 'Mine' : f.assignee === 'none' ? 'Unassigned' : `Assignee: ${memberName(f.assignee)}`,
      onRemove: () => set({ assignee: '' }),
    },
  ].filter(Boolean) as { key: string; label: string; onRemove: () => void }[];
  const clearFilters = () => clearAll(['sort', 'view', 'status']);

  const runBulk = async (action: 'assign' | 'status' | 'priority', value: number | string | null, resolutionCode?: string) => {
    const ids = Array.from(selected).map(Number);
    if (!ids.length) return;
    setBusy(true);
    try {
      const r = await bulkTickets({ ids, action, value, resolutionCode });
      if (r.failed.length) toast.error(`${r.updated} updated · ${r.failed.length} failed: ${r.failed[0].reason}`);
      else toast.success(`${r.updated} ticket${r.updated === 1 ? '' : 's'} updated`);
      setSelected(new Set());
      setCloseAsk(null);
      setCloseCode('');
      void load(true);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Bulk update failed');
    } finally {
      setBusy(false);
    }
  };

  const assigneeOptions = [
    { value: '', label: 'Anyone' },
    { value: 'me', label: 'Mine' },
    { value: 'none', label: 'Unassigned' },
    ...members.map((m) => ({ value: String(m.id), label: m.name })),
  ];

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto" data-nkx={isNew ? 'tickets' : undefined}>
      {isNew && f.view !== 'report' && <TicketsHead counts={counts} />}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        {!(isNew && f.view !== 'report') && <div className="flex items-center gap-2">
          <LifeBuoy className="text-brand-600" size={22} />
          <h1 className="text-xl font-semibold text-ink">Support tickets</h1>
        </div>}
        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <div className="flex items-center rounded-lg border border-line overflow-hidden text-xs font-semibold" role="tablist">
              {(
                [
                  ['list', 'Tickets', List],
                  ['report', 'Report', BarChart3],
                ] as const
              ).map(([v, label, Icon]) => (
                <button
                  key={v}
                  role="tab"
                  aria-selected={f.view === v}
                  onClick={() => set({ view: v })}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5',
                    f.view === v ? 'bg-brand-600 text-white' : 'text-muted hover:bg-sunken',
                  )}
                >
                  <Icon size={13} /> {label}
                </button>
              ))}
            </div>
          )}
          {f.view !== 'report' && (
            <>
              <div className="flex items-center rounded-lg border border-line overflow-hidden text-xs font-semibold">
                {(
                  [
                    ['overdue', 'Most overdue'],
                    ['recent', 'Recent'],
                  ] as ['overdue' | 'recent', string][]
                ).map(([v, label]) => (
                  <button
                    key={v}
                    onClick={() => set({ sort: v })}
                    aria-pressed={f.sort === v}
                    className={cn('px-3 py-1.5', f.sort === v ? 'bg-ink text-surface' : 'text-muted hover:bg-sunken')}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {canManage && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    downloadTicketsCsv(params).catch(() => toast.error('Export failed'))
                  }
                >
                  <Download size={14} /> Export
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => load()}>
                <RefreshCw size={14} /> Refresh
              </Button>
            </>
          )}
        </div>
      </div>

      {f.view === 'report' && canManage ? (
        <TicketReportView sla={sla} />
      ) : (
        <>
          <div className="flex flex-col gap-2 mb-4">
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput
                value={qInput}
                onChange={setQInput}
                placeholder="Search ticket #, order, customer or phone"
                loading={loading && !!qInput}
                slashShortcut
                className="w-full sm:w-80"
              />
              <div className="flex items-center rounded-lg border border-line overflow-hidden text-xs font-semibold">
                <button
                  onClick={() => set({ assignee: f.assignee === 'me' ? '' : 'me' })}
                  aria-pressed={f.assignee === 'me'}
                  className={cn('px-3 py-1.5', f.assignee === 'me' ? 'bg-brand-50 text-brand-700' : 'text-muted hover:bg-sunken')}
                >
                  Mine <span className="opacity-70">{counts?.mine ?? ''}</span>
                </button>
                <button
                  onClick={() => set({ assignee: f.assignee === 'none' ? '' : 'none' })}
                  aria-pressed={f.assignee === 'none'}
                  className={cn(
                    'px-3 py-1.5 border-l border-line',
                    f.assignee === 'none' ? 'bg-brand-50 text-brand-700' : 'text-muted hover:bg-sunken',
                  )}
                >
                  Unassigned <span className="opacity-70">{counts?.unassigned ?? ''}</span>
                </button>
              </div>
              <FilterSelect
                icon={Tag}
                label="Type"
                value={f.type}
                options={[{ value: '', label: 'Any' }, ...TICKET_TYPES.map((t) => ({ value: t, label: ticketTypeLabel(t) }))]}
                onChange={(v) => set({ type: v })}
              />
              <FilterSelect
                icon={Flag}
                label="Priority"
                value={f.priority}
                options={[
                  { value: '', label: 'Any' },
                  { value: 'high', label: 'High' },
                  { value: 'normal', label: 'Normal' },
                ]}
                onChange={(v) => set({ priority: v })}
              />
              <FilterSelect
                icon={Bot}
                label="Opened by"
                value={f.by}
                options={[
                  { value: '', label: 'Anyone' },
                  { value: 'ai', label: 'AI' },
                  { value: 'agent', label: 'Agent' },
                ]}
                onChange={(v) => set({ by: v })}
              />
              {canManage && (
                <FilterSelect
                  icon={UserRound}
                  label="Assignee"
                  value={f.assignee}
                  options={assigneeOptions}
                  onChange={(v) => set({ assignee: v })}
                />
              )}
            </div>
            <StatusChips options={statusOptions} value={f.status} onChange={(v) => set({ status: v })} />
            <ActiveFilters filters={active} onClearAll={clearFilters} />
          </div>

          <DataTable<TicketListItem>
            rows={rows}
            loading={loading && rows.length === 0}
            rowKey={(t) => t.id}
            onRowClick={(t) => setOpenId(t.id)}
            selectable
            selectedKeys={selected}
            onSelectedKeysChange={setSelected}
            rowLabel={(t) => t.ticket_number}
            bulkActions={(sel) => (
              <div className="flex flex-wrap items-center gap-2">
                {canManage && members.length > 0 && (
                  <select
                    aria-label="Assign selected"
                    disabled={busy}
                    value=""
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v) void runBulk('assign', v === 'none' ? null : Number(v));
                    }}
                    className="rounded-lg bg-white/10 px-2 py-1.5 text-sm text-white"
                  >
                    <option value="">Assign…</option>
                    <option value="none">Unassigned</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                )}
                {!canManage && user && (
                  <button disabled={busy} onClick={() => runBulk('assign', user.id)} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
                    Assign to me
                  </button>
                )}
                <select
                  aria-label="Set status for selected"
                  disabled={busy}
                  value=""
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return;
                    if (v === 'resolved' || v === 'rejected') setCloseAsk({ status: v });
                    else void runBulk('status', v);
                  }}
                  className="rounded-lg bg-white/10 px-2 py-1.5 text-sm text-white"
                >
                  <option value="">Set status…</option>
                  {TICKET_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {ticketStatusLabel(s)}
                    </option>
                  ))}
                </select>
                <button disabled={busy} onClick={() => runBulk('priority', 'high')} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
                  Mark high
                </button>
                <span className="text-xs opacity-70">{sel.length} selected</span>
              </div>
            )}
            emptyNode={
              active.length || f.status !== 'all' ? (
                <NoResults query={f.q} noun="tickets" onClear={clearFilters} compact />
              ) : undefined
            }
            empty={{
              icon: LifeBuoy,
              title: 'No tickets yet',
              description: 'Problems customers report in chat (by an agent or the AI) appear here.',
            }}
            columns={isNew ? ticketColumnsNew(sla) : [
              {
                key: 'ticket',
                header: 'Ticket',
                render: (t) => (
                  <span className="whitespace-nowrap">
                    <span className="font-semibold text-ink">{t.ticket_number}</span>
                    {t.created_by === 'ai' && (
                      <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-700" title="Opened by the AI">
                        <Bot size={10} /> AI
                      </span>
                    )}
                  </span>
                ),
              },
              {
                key: 'priority',
                header: 'Priority',
                render: (t) =>
                  t.priority === 'high' ? (
                    <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">High</span>
                  ) : (
                    <span className="text-xs text-muted">Normal</span>
                  ),
              },
              {
                key: 'customer',
                header: 'Customer',
                render: (t) => (
                  <span className="text-ink">
                    {t.contact?.name || t.contact?.phone || '—'}
                    {t.conversation?.channel && t.conversation.channel !== 'whatsapp' && (
                      <span className="ml-1 text-xs text-muted">· {CHANNEL_LABEL[t.conversation.channel] ?? t.conversation.channel}</span>
                    )}
                  </span>
                ),
              },
              { key: 'type', header: 'Type', render: (t) => <span className="text-ink">{ticketTypeLabel(t.type)}</span> },
              {
                key: 'status',
                header: 'Status',
                render: (t) => {
                  const outcome = codeLabel(RESOLUTION_CODES, t.resolution_code ?? null);
                  return (
                    <>
                      <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${ticketStatusColor(t.status)}`}>
                        {ticketStatusLabel(t.status)}
                      </span>
                      {outcome && <span className="mt-1 block text-xs text-muted">{outcome}</span>}
                    </>
                  );
                },
              },
              { key: 'order', header: 'Order', render: (t) => <span className="text-muted">{t.linked_order_name || '—'}</span> },
              {
                key: 'assignee',
                header: 'Assignee',
                render: (t) => <span className="text-muted">{t.assigned_user?.name || 'Unassigned'}</span>,
              },
              {
                key: 'age',
                header: 'Age',
                render: (t) => {
                  const age = ticketAge(t, sla);
                  return (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold',
                        age.breach ? 'text-rose-600' : age.isOpen ? 'text-ink' : 'text-muted',
                      )}
                      title={
                        age.isOpen
                          ? `Open · SLA ${ticketSlaHours(t.priority, sla)}h${age.breach ? ' — overdue' : ''}`
                          : 'Time to close'
                      }
                    >
                      <Clock size={12} /> {age.isOpen ? age.label : `closed in ${age.label}`}
                    </span>
                  );
                },
              },
            ]}
          />

          {total > PAGE_SIZE && (
            <div className="mt-3 flex items-center justify-between text-sm text-muted">
              <span className="tabular-nums">
                {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => set({ page: String(page - 1) })}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line disabled:opacity-40"
                  aria-label="Previous page"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="px-2 tabular-nums">
                  {page} / {pages}
                </span>
                <button
                  type="button"
                  disabled={page >= pages}
                  onClick={() => set({ page: String(page + 1) })}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line disabled:opacity-40"
                  aria-label="Next page"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {closeAsk && (
        <Modal open onClose={() => setCloseAsk(null)} title={`Close ${selected.size} ticket${selected.size === 1 ? '' : 's'}`}>
          <div className="space-y-3 p-5">
            <p className="text-sm text-muted">Pick the outcome. Tickets that already have one keep it.</p>
            <select
              value={closeCode}
              onChange={(e) => setCloseCode(e.target.value)}
              className="block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm"
            >
              <option value="">Outcome…</option>
              {RESOLUTION_CODES.map((c2) => (
                <option key={c2.value} value={c2.value}>
                  {c2.label}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setCloseAsk(null)}>
                Cancel
              </Button>
              <Button
                loading={busy}
                disabled={!closeCode}
                onClick={() => runBulk('status', closeAsk.status, closeCode)}
              >
                {ticketStatusLabel(closeAsk.status)}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {openId != null && (
        <TicketDetailModal
          id={openId}
          onClose={() => setOpenId(null)}
          onChanged={() => load(true)}
          members={members}
          sla={sla}
        />
      )}
    </div>
  );
}
