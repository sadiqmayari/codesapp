'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, MessageSquareText, Pin, Sparkles, Users } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { useSocket } from '@/context/socket-context';
import { useToast } from '@/components/toast';
import { SideSheet } from '@/components/ui/side-sheet';
import { avatarColor, initialsOf } from '@/lib/avatar';
import { cn } from '@/lib/utils';

/**
 * Owner/admin "Team pins" — what each agent is keeping an eye on.
 * A toolbar launcher (avatar stack + count + red dot when a customer on a
 * pinned chat has waited > 1 h) opens a side sheet with:
 *   - 4 stat tiles that double as filters (Pinned · Waiting > 1h · Stale 3d+ · Resolved),
 *   - By agent (cards with capacity dots) / By chat (overlap) views,
 *   - Open / Unpin per pin, "Clear N stale", Undo on every removal.
 * Data: GET /inbox/pins/by-agent (stale + waiting are computed server-side so
 * the tiles always match). Live on `pins.updated` + new messages.
 */

interface TeamPin {
  conversationId: number;
  pinnedAt: string;
  contactName: string;
  phone: string | null;
  lastMessage: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  status: 'open' | 'resolved' | 'pending';
  assignedName: string | null;
  waitingSince: string | null;
  waitingLong: boolean;
  stale: boolean;
}
interface TeamAgent {
  user: { id: number; name: string; role: string };
  openChats: number;
  count: number;
  pins: TeamPin[];
}
interface TeamPinsBoard {
  max: number;
  summary: { total: number; waiting: number; stale: number; resolved: number };
  agents: TeamAgent[];
}
type Filter = 'all' | 'waiting' | 'stale' | 'resolved';
type RestoreRow = { userId: number; conversationId: number; pinnedAt?: string };

const ROLE_LABEL: Record<string, string> = { owner: 'Owner', admin: 'Admin', agent: 'Agent' };

function ago(iso: string | null): string {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60 ? `${m % 60}m` : ''}`.trim();
  const d = Math.floor(h / 24);
  return d === 1 ? '1 day' : `${d} days`;
}

function matches(p: TeamPin, f: Filter) {
  if (f === 'waiting') return p.waitingLong;
  if (f === 'stale') return p.stale;
  if (f === 'resolved') return p.status === 'resolved';
  return true;
}

function Avatar({ name, size = 'md', ring }: { name: string; size?: 'xs' | 'sm' | 'md'; ring?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full font-bold text-white',
        avatarColor(name),
        size === 'xs' && 'h-6 w-6 text-[10px]',
        size === 'sm' && 'h-8 w-8 text-xs',
        size === 'md' && 'h-9 w-9 text-sm',
        ring && 'ring-2 ring-surface',
      )}
    >
      {initialsOf(name)}
    </span>
  );
}

function Flags({ p }: { p: TeamPin }) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {p.waitingSince && (
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
            p.waitingLong ? 'bg-red-50 text-red-700' : 'bg-sunken text-muted',
          )}
        >
          <Clock size={11} /> Waiting {ago(p.waitingSince)}
        </span>
      )}
      {p.status === 'resolved' && (
        <span className="rounded-full bg-sunken px-2 py-0.5 text-xs font-semibold text-muted">Resolved</span>
      )}
      {p.stale && p.status !== 'resolved' && (
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
          Stale · no reply in {ago(p.pinnedAt)}
        </span>
      )}
      {p.assignedName && (
        <span className="rounded-full bg-sunken px-2 py-0.5 text-xs font-medium text-muted">
          Assigned to {p.assignedName.split(' ')[0]}
        </span>
      )}
    </div>
  );
}

/** Shared data hook (launcher + sheet read the same board). */
function useTeamPins(enabled: boolean) {
  const { on, status } = useSocket();
  const [board, setBoard] = useState<TeamPinsBoard | null>(null);
  const load = useCallback(async () => {
    try {
      setBoard(await apiFetch<TeamPinsBoard>('/inbox/pins/by-agent'));
    } catch {
      /* keep the last board; the launcher just hides on first failure */
    }
  }, []);
  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load, status]);
  useEffect(() => {
    if (!enabled) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => void load(), 800);
    };
    const offs = [
      on('pins.updated', soon),
      on('message.received', soon),
      on('message.sent', soon),
      on('conversation.updated', soon),
    ];
    // Waiting times / stale flags age — refresh every 2 minutes.
    const iv = setInterval(() => void load(), 120_000);
    return () => {
      offs.forEach((off) => off());
      if (t) clearTimeout(t);
      clearInterval(iv);
    };
  }, [enabled, on, load, status]);
  return { board, reload: load };
}

export function TeamPinsLauncher({ onOpenChat }: { onOpenChat: (conversationId: number) => void }) {
  const { board, reload } = useTeamPins(true);
  const [open, setOpen] = useState(false);
  const total = board?.summary.total ?? 0;
  const stack = useMemo(
    () => (board?.agents ?? []).filter((a) => a.count > 0).slice(0, 3),
    [board],
  );
  if (!board) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        title="What each agent has pinned"
        data-nkc-chip=""
        className={cn(
          'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-semibold',
          open ? 'border-violet-300 bg-violet-50 text-violet-800' : 'border-dashed border-line text-muted hover:text-ink',
        )}
      >
        {stack.length > 0 ? (
          <span className="flex">
            {stack.map((a, i) => (
              <span key={a.user.id} className={cn(i > 0 && '-ml-1.5')}>
                <Avatar name={a.user.name} size="xs" ring />
              </span>
            ))}
          </span>
        ) : (
          <Users size={13} />
        )}
        Team pins
        <span className="rounded-full bg-violet-100 px-1.5 tabular-nums text-violet-800">{total}</span>
        {board.summary.waiting > 0 && (
          <span
            className="h-2 w-2 rounded-full bg-red-600"
            aria-label={`${board.summary.waiting} pinned chats with a customer waiting over 1 hour`}
          />
        )}
      </button>
      <TeamPinsSheet
        open={open}
        onClose={() => setOpen(false)}
        board={board}
        reload={reload}
        onOpenChat={(id) => {
          setOpen(false);
          onOpenChat(id);
        }}
      />
    </>
  );
}

function TeamPinsSheet({
  open,
  onClose,
  board,
  reload,
  onOpenChat,
}: {
  open: boolean;
  onClose: () => void;
  board: TeamPinsBoard;
  reload: () => Promise<void>;
  onOpenChat: (id: number) => void;
}) {
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [view, setView] = useState<'agent' | 'chat'>('agent');
  const [hidden, setHidden] = useState<Set<string>>(new Set()); // optimistic removals
  const [busy, setBusy] = useState(false);
  const key = (u: number, c: number) => `${u}:${c}`;

  // Board refresh → drop optimistic markers that the server has caught up with.
  useEffect(() => setHidden(new Set()), [board]);

  const agents = useMemo(
    () =>
      board.agents.map((a) => ({
        ...a,
        pins: a.pins.filter((p) => !hidden.has(key(a.user.id, p.conversationId))),
      })),
    [board, hidden],
  );

  const restore = useCallback(
    async (rows: RestoreRow[]) => {
      try {
        await apiFetch('/inbox/pins/restore', { method: 'POST', body: { rows } });
        await reload();
      } catch (e) {
        toast.error(e instanceof ApiError ? e.userMessage : 'Could not restore');
      }
    },
    [reload, toast],
  );

  const unpin = async (a: TeamAgent, p: TeamPin) => {
    setHidden((h) => new Set(h).add(key(a.user.id, p.conversationId)));
    try {
      await apiFetch(`/inbox/pins/${a.user.id}/${p.conversationId}`, { method: 'DELETE' });
      toast.info(`Unpinned ${p.contactName} for ${a.user.name.split(' ')[0]}`, {
        action: {
          label: 'Undo',
          onClick: () =>
            void restore([{ userId: a.user.id, conversationId: p.conversationId, pinnedAt: p.pinnedAt }]),
        },
      });
      void reload();
    } catch (e) {
      setHidden((h) => {
        const n = new Set(h);
        n.delete(key(a.user.id, p.conversationId));
        return n;
      });
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to unpin');
    }
  };

  const clearStale = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ cleared: number; rows: RestoreRow[] }>('/inbox/pins/clear-stale', {
        method: 'POST',
      });
      setFilter('all');
      await reload();
      if (res.cleared) {
        toast.info(`Cleared ${res.cleared} stale ${res.cleared === 1 ? 'pin' : 'pins'}`, {
          action: { label: 'Undo', onClick: () => void restore(res.rows) },
        });
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to clear');
    } finally {
      setBusy(false);
    }
  };

  const s = board.summary;
  const tiles: { key: Filter; value: number; label: string; tone: string; onTone: string }[] = [
    { key: 'all', value: s.total, label: 'Pinned chats', tone: 'text-ink', onTone: 'border-ink bg-ink text-surface' },
    { key: 'waiting', value: s.waiting, label: 'Waiting > 1h', tone: 'text-red-700', onTone: 'border-red-600 bg-red-50 text-red-800' },
    { key: 'stale', value: s.stale, label: 'Stale 3d+', tone: 'text-amber-700', onTone: 'border-amber-500 bg-amber-50 text-amber-900' },
    { key: 'resolved', value: s.resolved, label: 'Resolved', tone: 'text-muted', onTone: 'border-muted bg-sunken text-ink' },
  ];

  const visibleAgents = agents
    .map((a) => ({ ...a, shown: a.pins.filter((p) => matches(p, filter)) }))
    .filter((a) => filter === 'all' || a.shown.length > 0);

  const chats = useMemo(() => {
    const m = new Map<number, { pin: TeamPin; by: TeamAgent['user'][] }>();
    for (const a of agents) {
      for (const p of a.pins) {
        if (!matches(p, filter)) continue;
        const cur = m.get(p.conversationId);
        if (cur) cur.by.push(a.user);
        else m.set(p.conversationId, { pin: p, by: [a.user] });
      }
    }
    return Array.from(m.values()).sort(
      (x, y) => y.by.length - x.by.length || Number(y.pin.waitingLong) - Number(x.pin.waitingLong),
    );
  }, [agents, filter]);

  const empty = view === 'agent' ? visibleAgents.every((a) => a.shown.length === 0) && filter !== 'all' : chats.length === 0;

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      width="lg"
      title="Team pins"
      subtitle={<span className="text-sm text-muted">What each agent is keeping an eye on</span>}
      icon={
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-50 text-violet-700">
          <Pin size={18} />
        </span>
      }
      footer={
        <p className="mr-auto text-xs text-muted">
          Agents only see their own pins. Unpinning here removes it from that agent&apos;s list right away.
        </p>
      }
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map((t) => {
          const on = filter === t.key;
          return (
            <button
              key={t.key}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter(on && t.key !== 'all' ? 'all' : t.key)}
              className={cn(
                'flex min-h-[64px] flex-col items-start justify-between rounded-xl border-2 px-3 py-2.5 text-left transition-colors',
                on ? t.onTone : cn('border-line bg-surface hover:bg-sunken', t.tone),
              )}
            >
              <span className="text-2xl font-extrabold leading-none tabular-nums">{t.value}</span>
              <span className="text-xs font-semibold">{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-sunken p-0.5" role="group" aria-label="Group pins">
          {(['agent', 'chat'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(
                'rounded-md px-3 py-1.5 text-xs font-bold',
                view === v ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink',
              )}
            >
              {v === 'agent' ? 'By agent' : 'By chat'}
            </button>
          ))}
        </div>
        {s.stale > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={clearStale}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
          >
            <Sparkles size={13} /> Clear {s.stale} stale
          </button>
        )}
      </div>

      {empty ? (
        <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
          {filter === 'all' ? (
            'Nobody on the team has pinned a chat yet.'
          ) : (
            <>
              Nothing matches this filter.{' '}
              <button type="button" onClick={() => setFilter('all')} className="font-bold text-brand-700 hover:underline">
                Show all pins
              </button>
            </>
          )}
        </div>
      ) : view === 'agent' ? (
        <div className="space-y-3">
          {visibleAgents.map((a) => (
            <section key={a.user.id} className="overflow-hidden rounded-xl border border-line">
              <header className="flex items-center gap-3 bg-sunken/60 px-3 py-2.5">
                <Avatar name={a.user.name} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold text-ink">{a.user.name}</p>
                  <p className="text-xs text-muted">
                    {ROLE_LABEL[a.user.role] ?? a.user.role} · {a.openChats} open {a.openChats === 1 ? 'chat' : 'chats'}
                  </p>
                </div>
                <span className="ml-auto flex items-center gap-1" aria-label={`${a.pins.length} of ${board.max} pins used`}>
                  {Array.from({ length: board.max }, (_, i) => (
                    <span
                      key={i}
                      className={cn('h-2 w-2 rounded-full', i < a.pins.length ? avatarColor(a.user.name) : 'bg-line')}
                    />
                  ))}
                  <span className="ml-1.5 text-xs tabular-nums text-muted">
                    {a.pins.length} of {board.max}
                  </span>
                </span>
              </header>
              {a.shown.length === 0 ? (
                <p className="px-4 py-3 pl-[60px] text-sm text-muted">No pins</p>
              ) : (
                <ul className="divide-y divide-line">
                  {a.shown.map((p) => (
                    <li key={p.conversationId} className="group flex items-start gap-3 px-3 py-2.5 hover:bg-sunken/60">
                      <Avatar name={p.contactName} size="sm" />
                      <button
                        type="button"
                        onClick={() => onOpenChat(p.conversationId)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-bold text-ink">{p.contactName}</span>
                          {p.unreadCount > 0 && (
                            <span className="min-w-[18px] rounded-full bg-brand-600 px-1.5 text-center text-xs font-bold tabular-nums text-white">
                              {p.unreadCount}
                            </span>
                          )}
                          <span className="ml-auto shrink-0 text-xs text-muted">pinned {ago(p.pinnedAt)} ago</span>
                        </span>
                        {p.lastMessage && (
                          <span className="mt-0.5 block truncate text-[13px] text-muted">{p.lastMessage}</span>
                        )}
                        <Flags p={p} />
                      </button>
                      <div className="flex shrink-0 flex-col gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
                        <button
                          type="button"
                          onClick={() => onOpenChat(p.conversationId)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-xs font-bold text-ink hover:bg-sunken"
                        >
                          <MessageSquareText size={12} /> Open
                        </button>
                        <button
                          type="button"
                          onClick={() => void unpin(a, p)}
                          aria-label={`Unpin ${p.contactName} for ${a.user.name}`}
                          className="inline-flex h-8 items-center justify-center rounded-lg bg-red-50 px-2.5 text-xs font-bold text-red-700 hover:bg-red-100"
                        >
                          Unpin
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
          {chats.map(({ pin: p, by }) => (
            <li key={p.conversationId}>
              <button
                type="button"
                onClick={() => onOpenChat(p.conversationId)}
                className="flex w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-sunken/60"
              >
                <Avatar name={p.contactName} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-bold text-ink">{p.contactName}</span>
                    <span className="ml-auto flex">
                      {by.map((u, i) => (
                        <span key={u.id} title={u.name} className={cn(i > 0 && '-ml-1.5')}>
                          <Avatar name={u.name} size="xs" ring />
                        </span>
                      ))}
                    </span>
                  </span>
                  {p.lastMessage && <span className="mt-0.5 block truncate text-[13px] text-muted">{p.lastMessage}</span>}
                  <span className="mt-1.5 flex flex-wrap gap-1.5">
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-xs font-semibold',
                        by.length > 1 ? 'bg-violet-50 text-violet-800' : 'bg-sunken text-muted',
                      )}
                    >
                      {by.length > 1 ? `Pinned by ${by.length} agents` : `Pinned by ${by[0].name.split(' ')[0]}`}
                    </span>
                  </span>
                  <Flags p={p} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </SideSheet>
  );
}
