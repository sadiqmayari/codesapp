'use client';

import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowUp,
  Bot,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  FileText,
  GripVertical,
  Image as ImageIcon,
  LayoutTemplate,
  MailOpen,
  MessageSquare,
  MessagesSquare,
  Mic,
  MoreVertical,
  Phone,
  Pin,
  PinOff,
  RotateCcw,
  Search,
  SearchX,
  Sticker,
  Tag,
  UserCheck,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import CallsPanel from '@/components/inbox/calls-panel';
import { apiFetch, apiFetchEnvelope, ApiError } from '@/lib/api';
import { useAuth } from '@/context/auth-context';
import { useSocket } from '@/context/socket-context';
import { useToast } from '@/components/toast';
import { cn, fmtListTime } from '@/lib/utils';
import { stripWaFormatting } from '@/lib/url-detect';
import { prefetchThread } from '@/lib/thread-cache';
import { useDraftText } from '@/lib/draft-store';
import { avatarColor, initialsOf } from '@/lib/avatar';
import { BrandMark } from '@/components/icons/brand-logo';
import type {
  ConversationRow,
  MessageStatus,
  MessageType,
} from '@/lib/inbox-types';
import { freeEntryLeft, freeLeftLabel } from '@/lib/free-entry';
import type { TeamMember } from '@/lib/crm-types';
import { TeamPinsLauncher } from '@/components/inbox/team-pins';
import { Modal } from '@/components/ui/modal';
import { SkeletonRows } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Dropdown, type DropdownItem } from '@/components/ui/dropdown';
import { AnchoredPopover } from '@/components/ui/popover';
import { resolveMotion } from '@/lib/motion';

const STATUSES = ['all', 'unread', 'open', 'pending', 'resolved'] as const;
type ListStatus = (typeof STATUSES)[number];
const STATUS_LABEL: Record<ListStatus, string> = {
  all: 'All',
  unread: 'Unread',
  open: 'Open',
  pending: 'Pending',
  resolved: 'Resolved',
};

// useLayoutEffect on the client (to correct scroll before paint), useEffect on
// the server (avoids the SSR "useLayoutEffect does nothing" warning).
const useIsoLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

type SetPinFn = (
  id: number,
  name: string,
  pin: boolean,
  replace?: { id: number; name: string },
  undoable?: boolean,
) => Promise<void>;

// Server-mirrored list order (Shell-Polish-B): pinned conversations sticky-top
// (newest pin first), then most-recent message first. Used by the realtime
// splice so a new/updated chat lands exactly where the server would put it.
function sortConversationRows(rows: ConversationRow[]): ConversationRow[] {
  const t = (s: string | null) => (s ? new Date(s).getTime() : 0);
  return rows.slice().sort((a, b) => {
    const ap = t(a.pinned_at);
    const bp = t(b.pinned_at);
    if (ap !== bp) return bp - ap;
    return (
      t(b.last_message_at ?? b.updated_at) - t(a.last_message_at ?? a.updated_at)
    );
  });
}

// Filters persist in the URL query (Inbox-v2) so a reload / shared link keeps
// the view. Read once on mount from window.location (useSearchParams would
// force a Suspense boundary around the whole inbox layout).
type ChannelFilter = '' | 'whatsapp' | 'messenger' | 'instagram';
const CHANNELS: Exclude<ChannelFilter, ''>[] = ['whatsapp', 'messenger', 'instagram'];
interface ListFilters {
  status: ListStatus;
  mine: boolean;
  assignee: string;
  label: string;
  search: string;
  channel: ChannelFilter;
}
const DEFAULT_FILTERS: ListFilters = {
  status: 'all',
  mine: false,
  assignee: '',
  label: '',
  search: '',
  channel: '',
};
function readFiltersFromUrl(): ListFilters {
  if (typeof window === 'undefined') return DEFAULT_FILTERS;
  const q = new URLSearchParams(window.location.search);
  const st = q.get('status') as ListStatus | null;
  return {
    status: st && STATUSES.includes(st) ? st : 'all',
    mine: q.get('mine') === '1',
    // Numeric agent id only — a junk ?assignee=x became Number('x') = NaN and
    // a 400 error toast.
    assignee: /^\d+$/.test(q.get('assignee') ?? '') ? (q.get('assignee') as string) : '',
    label: q.get('label') ?? '',
    search: q.get('q') ?? '',
    channel: (CHANNELS as string[]).includes(q.get('ch') ?? '') ? (q.get('ch') as ChannelFilter) : '',
  };
}
function filtersToQuery(f: ListFilters): string {
  const q = new URLSearchParams();
  if (f.status !== 'all') q.set('status', f.status);
  if (f.mine) q.set('mine', '1');
  if (f.assignee) q.set('assignee', f.assignee);
  if (f.label) q.set('label', f.label);
  if (f.search) q.set('q', f.search);
  if (f.channel) q.set('ch', f.channel);
  const s = q.toString();
  return s ? `?${s}` : '';
}

function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    el.isContentEditable === true
  );
}

export default function InboxLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const params = useParams();
  const activeId = params?.id ? Number(params.id) : null;
  // Remember where the agent was before the current view, so the mobile
  // thread's Back can use history.back() when they came from the list.
  const prevViewRef = useRef<string | null>(null);
  useEffect(() => {
    const here = activeId == null ? '/inbox' : `/inbox/${activeId}`;
    try {
      if (prevViewRef.current && prevViewRef.current !== here) {
        sessionStorage.setItem('ca_inbox_prev_path', prevViewRef.current);
      }
    } catch {
      /* storage blocked */
    }
    prevViewRef.current = here;
  }, [activeId]);
  const { user } = useAuth();
  const { on, reconnectSeq } = useSocket();
  const toast = useToast();

  const [panel, setPanel] = useState<'chats' | 'calls'>('chats');
  const [rows, setRows] = useState<ConversationRow[]>([]);
  const [filters, setFilters] = useState<ListFilters>(DEFAULT_FILTERS);
  const { status, mine, assignee, label, search, channel } = filters;
  // Facebook / Instagram chats exist only when the module is granted.
  const socialOn = user?.company?.modules?.meta_inbox === true;
  // The search box updates instantly; the QUERY follows 300ms later so typing
  // "ayesha" is one request, not six (and an older slow response can never
  // overwrite a newer one — see filterSeq below).
  const [searchInput, setSearchInput] = useState('');
  const canManage = user?.role === 'owner' || user?.role === 'admin';
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [labelOptions, setLabelOptions] = useState<{ label: string; count: number }[]>([]);
  const [total, setTotal] = useState(0);
  // Live count of unread conversations (chip count on every tab). null = unknown.
  const [unreadCount, setUnreadCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  // Teammates currently replying in a chat (from typing.start/stop), keyed by
  // conversation. Names are shown to owners/admins only (collision rule).
  const [typingMap, setTypingMap] = useState<Record<number, { name: string; at: number }>>({});
  // "N new chats ↑" pill when the agent is scrolled down and new activity
  // lands at the top out of view.
  const [newAbove, setNewAbove] = useState(0);
  // Pinning: the viewer's own capacity (list meta), the row that just landed in
  // Pinned (animation), the "Pins are full" swap target, the phone action
  // sheet, and an in-progress drag of a pinned row.
  const [pinMeta, setPinMeta] = useState<{ used: number; max: number }>({ used: 0, max: 3 });
  const pinMetaRef = useRef(pinMeta);
  pinMetaRef.current = pinMeta;
  const [landedId, setLandedId] = useState<number | null>(null);
  const [swapFor, setSwapFor] = useState<{ id: number; name: string } | null>(null);
  const [sheetRow, setSheetRow] = useState<ConversationRow | null>(null);
  const [dragPin, setDragPin] = useState<{ from: number; over: number | null } | null>(null);
  const dragPinRef = useRef(dragPin);
  dragPinRef.current = dragPin;
  const pageRef = useRef(1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const limit = 20;

  const rowsRef = useRef<ConversationRow[]>([]);
  rowsRef.current = rows;
  const activeIdRef = useRef<number | null>(activeId);
  activeIdRef.current = activeId;
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  // Bumped on every filter change. A response is only applied if the filter
  // it was requested under is still the current one — stops a slow search /
  // loadMore from an old filter landing in the new list.
  const filterSeq = useRef(0);

  // Restore filters from the URL once on mount.
  const hydratedRef = useRef(false);
  // State twin of hydratedRef: the first list fetch waits for it so the list
  // isn't fetched twice on load (once with defaults, then with the URL's).
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    const f = readFiltersFromUrl();
    hydratedRef.current = true;
    setFilters(f);
    setSearchInput(f.search);
    setHydrated(true);
  }, []);

  // Mirror filters into the URL (replaceState keeps history clean).
  const queryString = filtersToQuery(filters);
  useEffect(() => {
    if (!hydratedRef.current || typeof window === 'undefined') return;
    const url = `${window.location.pathname}${queryString}`;
    if (url !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(window.history.state, '', url);
    }
  }, [queryString, activeId]);

  // Debounce search input → filter.
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((f) => (f.search === searchInput.trim() ? f : { ...f, search: searchInput.trim() }));
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const patchFilters = useCallback((p: Partial<ListFilters>) => {
    setFilters((f) => ({ ...f, ...p }));
  }, []);
  const clearFilters = useCallback(() => {
    setSearchInput('');
    setFilters(DEFAULT_FILTERS);
  }, []);
  const filtersActive =
    !!search || !!label || mine || (canManage && !!assignee) || !!channel;

  // Optimistically clear the opened chat's unread badge the instant it opens.
  useEffect(() => {
    if (activeId == null) return;
    const wasUnread = rowsRef.current.some(
      (r) => r.id === activeId && (r.unread_count ?? 0) > 0,
    );
    if (wasUnread) {
      setRows((cur) =>
        cur.map((r) => (r.id === activeId ? { ...r, unread_count: 0 } : r)),
      );
      setUnreadCount((c) => (c == null ? c : Math.max(0, c - 1)));
    }
  }, [activeId]);

  const fetchPage = useCallback(
    async (pageNum: number) => {
      const env = await apiFetchEnvelope<ConversationRow[]>(
        '/inbox/conversations',
        {
          params: {
            status: status === 'all' ? undefined : status,
            assignedUserId: mine
              ? user?.id
              : canManage && assignee && assignee !== 'unassigned'
                ? Number(assignee)
                : undefined,
            unassigned:
              !mine && canManage && assignee === 'unassigned'
                ? 'true'
                : undefined,
            label: label || undefined,
            search: search || undefined,
            channel: channel || undefined,
            page: pageNum,
            limit,
          },
        },
      );
      const pm = env.meta?.pins as { used?: number; max?: number } | undefined;
      if (pageNum === 1 && pm && typeof pm.used === 'number') {
        setPinMeta({ used: pm.used, max: pm.max ?? 3 });
      }
      return {
        data: env.data,
        total: (env.meta?.total as number) ?? env.data.length,
      };
    },
    // user?.id, not user: refreshCompany() makes a new user object (module or
    // timezone change) and that used to reset the whole list to the top.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [status, mine, assignee, canManage, label, search, channel, user?.id],
  );

  // Authoritative unread-conversation count (cheap: limit 1, read meta.total).
  // Seeded on mount, after every reconnect and when the tab regains focus, so
  // socket-delta drift (off-page chats, other agents) self-heals.
  const refreshUnreadCount = useCallback(() => {
    apiFetchEnvelope<ConversationRow[]>('/inbox/conversations', {
      params: { status: 'unread', page: 1, limit: 1 },
    })
      .then((env) => setUnreadCount((env.meta?.total as number) ?? 0))
      .catch(() => {});
  }, []);
  useEffect(() => {
    refreshUnreadCount();
    let last = Date.now();
    const onFocus = () => {
      if (Date.now() - last < 30_000) return;
      last = Date.now();
      refreshUnreadCount();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshUnreadCount]);

  useEffect(() => {
    if (!canManage) return;
    apiFetch<TeamMember[]>('/team')
      .then((r) => setMembers(Array.isArray(r) ? r : []))
      .catch(() => setMembers([]));
  }, [canManage]);

  const loadLabelOptions = useCallback(() => {
    apiFetch<{ label: string; count: number }[]>('/inbox/labels')
      .then((r) => setLabelOptions(Array.isArray(r) ? r : []))
      .catch(() => {});
  }, []);
  useEffect(() => {
    loadLabelOptions();
  }, [loadLabelOptions]);

  // (Re)load. `silent` = background refresh of every loaded page (keeps scroll
  // and pagination); non-silent = fresh page 1 for a new filter.
  const load = useCallback(
    async (silent = false) => {
      const seq = filterSeq.current;
      if (!silent) {
        setLoading(true);
        setLoadError(false);
      }
      const pagesToLoad = silent ? Math.max(1, pageRef.current) : 1;
      try {
        const results = await Promise.all(
          Array.from({ length: pagesToLoad }, (_, i) => fetchPage(i + 1)),
        );
        if (seq !== filterSeq.current) return; // filter changed mid-flight
        if (!silent) pageRef.current = 1;
        const seen = new Set<number>();
        const data = results
          .flatMap((r) => r.data)
          .filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
        const t = results[results.length - 1]?.total ?? data.length;
        // WhatsApp-style sticky unread: keep the open chat visible under the
        // Unread filter even after it's read — placed in its sorted slot, not
        // forced to the top.
        let merged = data;
        const aid = activeIdRef.current;
        if (status === 'unread' && aid != null && !data.some((r) => r.id === aid)) {
          const cached = rowsRef.current.find((r) => r.id === aid);
          if (cached) merged = sortConversationRows([cached, ...data]);
        }
        setRows((prev) => reconcileRows(prev, merged));
        setTotal(t);
        setLoadError(false);
        if (status === 'unread') setUnreadCount(t);
      } catch (e) {
        if (seq !== filterSeq.current) return;
        if (!silent) {
          setLoadError(true);
          toast.error(
            e instanceof ApiError ? e.userMessage : 'Failed to load conversations',
          );
        }
      } finally {
        if (!silent && seq === filterSeq.current) setLoading(false);
      }
    },
    [fetchPage, toast, status],
  );

  // Coalesce bursty socket-triggered refreshes into one silent refetch.
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleLoad = useCallback(
    (delay = 500) => {
      if (loadTimer.current) clearTimeout(loadTimer.current);
      loadTimer.current = setTimeout(() => {
        loadTimer.current = null;
        void load(true);
      }, delay);
    },
    [load],
  );
  useEffect(
    () => () => {
      if (loadTimer.current) clearTimeout(loadTimer.current);
    },
    [],
  );

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current) return;
    if (rowsRef.current.length >= total) return;
    const seq = filterSeq.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const next = pageRef.current + 1;
      const { data, total: t } = await fetchPage(next);
      if (seq !== filterSeq.current) return;
      pageRef.current = next;
      if (data.length === 0) {
        // Nothing more on the server — stop asking (an inflated total used to
        // keep firing empty-page requests on every scroll).
        setTotal(rowsRef.current.length);
        return;
      }
      setTotal(t);
      setRows((cur) => {
        const seen = new Set(cur.map((r) => r.id));
        return [...cur, ...data.filter((r) => !seen.has(r.id))];
      });
    } catch {
      /* keep what we have; scroll again to retry */
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [fetchPage, total]);

  // New filter → fresh list from the top.
  useEffect(() => {
    if (!hydrated) return;
    filterSeq.current += 1;
    anchorsRef.current = [];
    setNewAbove(0);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchPage, hydrated]);

  // ── Scroll-anchor preservation (unchanged behaviour) ─────────────────────
  const anchorsRef = useRef<{ id: number; delta: number }[]>([]);
  const captureAnchors = useCallback(() => {
    const el = scrollRef.current;
    if (!el) {
      anchorsRef.current = [];
      return;
    }
    const s = el.scrollTop;
    if (s <= 4) {
      anchorsRef.current = [];
      return;
    }
    const out: { id: number; delta: number }[] = [];
    for (const child of Array.from(el.children) as HTMLElement[]) {
      const cid = child.dataset?.cid;
      if (!cid) continue;
      const top = child.offsetTop;
      if (top + child.offsetHeight > s + 1) {
        out.push({ id: Number(cid), delta: top - s });
        if (out.length >= 4) break;
      }
    }
    anchorsRef.current = out;
  }, []);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    captureAnchors();
    if (el.scrollTop <= 4) setNewAbove(0);
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) {
      void loadMore();
    }
  }, [loadMore, captureAnchors]);

  /** Note activity that landed above the viewport while scrolled down. */
  const noteNewAbove = useCallback(() => {
    const el = scrollRef.current;
    if (el && el.scrollTop > 120) setNewAbove((n) => n + 1);
  }, []);

  // ── Realtime ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const offRecv = on<{
      conversationId: number;
      contactId?: number;
      contactName?: string;
      contactPhone?: string;
      channel?: ConversationRow['channel'];
      windowExpiresAt?: string;
      status?: ConversationRow['status'];
      unreadCount?: number;
      message?: {
        id?: number;
        content?: string | null;
        message_type?: string | null;
        timestamp?: string | null;
      };
    }>('message.received', (p) => {
      const f = filtersRef.current;
      const isActive = p.conversationId === activeIdRef.current;
      const when = p.message?.timestamp ?? new Date().toISOString();
      const idx = rowsRef.current.findIndex((r) => r.id === p.conversationId);
      // A typing teammate is no longer "replying" once the customer writes
      // again? No — keep it; only typing.stop / expiry clears it.
      if (idx === -1) {
        // Only splice when the row is guaranteed to belong in this view. Under
        // any narrowing filter we can't tell (assignee/label/search), so refetch.
        const narrow =
          !!f.search || !!f.label || f.mine || !!f.assignee || !!f.channel ||
          (f.status !== 'all' && f.status !== 'unread' && f.status !== 'open');
        if (narrow) {
          scheduleLoad();
          refreshUnreadCount();
          return;
        }
        const newRow: ConversationRow = {
          id: p.conversationId,
          contact: {
            id: p.contactId ?? 0,
            name: p.contactName ?? p.contactPhone ?? 'Unknown',
            phone: p.contactPhone ?? '',
            email: null,
          },
          assigned_user: null,
          labels: [],
          status: p.status ?? 'open',
          last_message: p.message?.content ?? null,
          last_message_at: when,
          last_message_id: p.message?.id ?? null,
          last_message_type: (p.message?.message_type as MessageType) ?? null,
          last_message_direction: 'inbound',
          last_message_status: null,
          unread_count: isActive ? 0 : p.unreadCount ?? 1,
          window_expires_at: p.windowExpiresAt ?? null,
          pinned_at: null,
          ai_autoreply: null,
          channel: p.channel ?? 'whatsapp',
          updated_at: when,
        };
        setRows((cur) =>
          cur.some((r) => r.id === p.conversationId)
            ? cur
            : sortConversationRows([newRow, ...cur]),
        );
        setTotal((t) => t + 1);
        if (!isActive && (p.unreadCount ?? 1) <= 1) {
          setUnreadCount((c) => (c == null ? c : c + 1));
        }
        noteNewAbove();
        if (!isActive) flashRow(p.conversationId);
        // The placeholder lacks labels/assignee/AI flag — fill them in with a
        // slow, coalesced background refetch (never a per-message storm).
        scheduleLoad(3000);
        return;
      }
      const prev = rowsRef.current[idx];
      if (prev && (prev.unread_count ?? 0) === 0 && !isActive) {
        setUnreadCount((c) => (c == null ? c : c + 1));
      }
      if (idx > 0) noteNewAbove();
      if (!isActive) flashRow(p.conversationId);
      setRows((cur) => {
        const i = cur.findIndex((r) => r.id === p.conversationId);
        if (i === -1) return cur;
        const existing = cur[i];
        const updated: ConversationRow = {
          ...existing,
          // The backend reopens a resolved chat on inbound + extends the window.
          status: p.status ?? (existing.status === 'resolved' ? 'open' : existing.status),
          window_expires_at: p.windowExpiresAt ?? existing.window_expires_at,
          unread_count: isActive
            ? 0
            : p.unreadCount ?? (existing.unread_count ?? 0) + 1,
          updated_at: when,
          last_message_at: when,
          last_message: p.message?.content ?? existing.last_message ?? null,
          last_message_id: p.message?.id ?? existing.last_message_id ?? null,
          last_message_type: (p.message?.message_type as MessageType) ?? null,
          last_message_direction: 'inbound',
          last_message_status: null,
        };
        // Under Resolved / Pending the customer's reply reopens the chat, so it
        // no longer belongs in that list.
        const fs = f.status;
        if (fs !== 'all' && fs !== 'unread' && fs !== 'open' && updated.status !== fs && !isActive) {
          return [...cur.slice(0, i), ...cur.slice(i + 1)];
        }
        return sortConversationRows([updated, ...cur.slice(0, i), ...cur.slice(i + 1)]);
      });
    });

    const offSent = on<{
      message: {
        id?: number;
        conversation_id: number;
        content?: string | null;
        message_type?: MessageType | null;
        status?: MessageStatus | null;
        timestamp?: string | null;
      };
    }>('message.sent', (p) => {
      const m = p.message;
      if (!m || typeof m.conversation_id !== 'number') return;
      const idx = rowsRef.current.findIndex((r) => r.id === m.conversation_id);
      if (idx === -1) {
        scheduleLoad();
        return;
      }
      setRows((cur) => {
        const i = cur.findIndex((r) => r.id === m.conversation_id);
        if (i === -1) return cur;
        const existing = cur[i];
        const when = m.timestamp ?? new Date().toISOString();
        const updated: ConversationRow = {
          ...existing,
          updated_at: when,
          last_message_at: when,
          last_message: m.content ?? existing.last_message ?? null,
          last_message_id: m.id ?? existing.last_message_id ?? null,
          last_message_type: (m.message_type as MessageType) ?? null,
          last_message_direction: 'outbound',
          last_message_status: (m.status as MessageStatus) ?? 'sent',
        };
        return sortConversationRows([updated, ...cur.slice(0, i), ...cur.slice(i + 1)]);
      });
    });

    // Live preview ticks (✓ → ✓✓ → blue, ✕ on failure). The row only changes
    // when the status is for ITS latest message.
    const offStatus = on<{
      messageId: number;
      conversationId?: number;
      status: MessageStatus;
    }>('message.status', (p) => {
      setRows((cur) => {
        let changed = false;
        const next = cur.map((r) => {
          if (
            r.last_message_id === p.messageId &&
            r.last_message_direction === 'outbound' &&
            r.last_message_status !== p.status &&
            (p.status === 'failed' || tickRank(p.status) > tickRank(r.last_message_status))
          ) {
            changed = true;
            return { ...r, last_message_status: p.status };
          }
          return r;
        });
        return changed ? next : cur;
      });
    });

    const offRemoved = on<{ conversationId: number; messageId: number }>(
      'message.removed',
      (p) => {
        if (rowsRef.current.some((r) => r.id === p.conversationId && r.last_message_id === p.messageId)) {
          scheduleLoad();
        }
      },
    );

    const offRead = on<{ conversationId: number }>('message.read.bulk', (p) => {
      const wasUnread = rowsRef.current.some(
        (r) => r.id === p.conversationId && (r.unread_count ?? 0) > 0,
      );
      if (wasUnread) {
        setUnreadCount((c) => (c == null ? c : Math.max(0, c - 1)));
        setRows((cur) =>
          cur.map((r) =>
            r.id === p.conversationId ? { ...r, unread_count: 0 } : r,
          ),
        );
      } else if (!rowsRef.current.some((r) => r.id === p.conversationId)) {
        // Off-page chat read elsewhere — our delta can't know; re-seed.
        refreshUnreadCount();
      }
    });

    const offAssigned = on('conversation.assigned', () => scheduleLoad());
    const offUpdated = on<{ conversationId: number; markedUnread?: boolean; freeEntryUntil?: string }>(
      'conversation.updated',
      (p) => {
        if (p?.freeEntryUntil) {
          // Free window opened / extended: patch in place, nothing else changed.
          setRows((cur) =>
            cur.map((r) => (r.id === p.conversationId ? { ...r, free_entry_until: p.freeEntryUntil } : r)),
          );
          return;
        }
        if (p?.markedUnread) refreshUnreadCount();
        // An update to a chat we don't show, under the plain "All" view, can't
        // change this page — skip the refetch (every update used to re-pull
        // every loaded page for every agent).
        const f = filtersRef.current;
        const narrow =
          !!f.search || !!f.label || f.mine || !!f.assignee || !!f.channel || f.status !== 'all';
        if (!narrow && p?.conversationId && !rowsRef.current.some((r) => r.id === p.conversationId)) return;
        scheduleLoad();
      },
    );
    const offReassigned = on('conversations.reassigned', () => scheduleLoad());
    // WhatsApp Coexistence: past chats imported from the Business app.
    const offHistory = on('conversations.changed', () => scheduleLoad());
    const offContact = on<{ contactId: number }>('contact.updated', (p) => {
      if (rowsRef.current.some((r) => r.contact?.id === p.contactId)) scheduleLoad();
    });

    // Teammate typing → "Sara is replying…" on the row (expires after 6s).
    const offTypeStart = on<{ conversationId: number; userId: number; userName?: string }>(
      'typing.start',
      (p) => {
        if (p.userId === user?.id) return;
        setTypingMap((m) => ({
          ...m,
          [p.conversationId]: { name: p.userName ?? '', at: Date.now() },
        }));
      },
    );
    const offTypeStop = on<{ conversationId: number; userId: number }>(
      'typing.stop',
      (p) => {
        if (p.userId === user?.id) return;
        setTypingMap((m) => {
          if (!m[p.conversationId]) return m;
          const n = { ...m };
          delete n[p.conversationId];
          return n;
        });
      },
    );
    return () => {
      offRecv();
      offSent();
      offStatus();
      offRemoved();
      offRead();
      offAssigned();
      offUpdated();
      offReassigned();
      offHistory();
      offContact();
      offTypeStart();
      offTypeStop();
    };
  }, [on, scheduleLoad, noteNewAbove, refreshUnreadCount, user?.id]);

  // Expire stale "replying…" markers (a teammate who closed the tab mid-typing
  // never sends typing.stop).
  useEffect(() => {
    if (Object.keys(typingMap).length === 0) return;
    const t = setInterval(() => {
      setTypingMap((m) => {
        const now = Date.now();
        let changed = false;
        const n: typeof m = {};
        for (const [k, v] of Object.entries(m)) {
          if (now - v.at < 6000) n[Number(k)] = v;
          else changed = true;
        }
        return changed ? n : m;
      });
    }, 2000);
    return () => clearInterval(t);
  }, [typingMap]);

  // Catch up after ANY reconnect (raw, not debounced): socket.io never replays
  // events missed while offline. Silent = keeps loaded pages + scroll.
  const seenReconnect = useRef(reconnectSeq);
  useEffect(() => {
    if (reconnectSeq === seenReconnect.current) return;
    seenReconnect.current = reconnectSeq;
    void load(true);
    refreshUnreadCount();
  }, [reconnectSeq, load, refreshUnreadCount]);

  const hasMore = rows.length < total;

  const displayRows = useMemo(() => {
    if (status !== 'unread') return rows;
    return rows.filter((r) => (r.unread_count ?? 0) > 0 || r.id === activeId);
  }, [rows, status, activeId]);

  useIsoLayoutEffect(() => {
    const el = scrollRef.current;
    const anchors = anchorsRef.current;
    if (!el || anchors.length === 0) return;
    for (const a of anchors) {
      const rowEl = el.querySelector<HTMLElement>(`[data-cid="${a.id}"]`);
      if (!rowEl) continue;
      const target = rowEl.offsetTop - a.delta;
      if (Math.abs(target - el.scrollTop) < 1) return;
      if (target < 24) continue;
      el.scrollTop = target;
      return;
    }
  }, [displayRows]);

  const routerRef = useRef(router);
  routerRef.current = router;
  const queryRef = useRef(queryString);
  queryRef.current = queryString;
  const openConversation = useCallback((rowId: number) => {
    // Keep the list's filters in the URL across chat opens.
    routerRef.current.push(`/inbox/${rowId}${queryRef.current}`);
  }, []);

  // ── Pinning (optimistic, with Undo; full → "Pins are full" swap) ──────────
  const landTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const land = useCallback((id: number) => {
    setLandedId(id);
    if (landTimer.current) clearTimeout(landTimer.current);
    landTimer.current = setTimeout(() => setLandedId(null), 650);
  }, []);
  const setPinRef = useRef<SetPinFn | null>(null);
  const setPin = useCallback<SetPinFn>(
    async (id, name, pin, replace, undoable = true) => {
      const row = rowsRef.current.find((r) => r.id === id);
      if (pin && !replace && !row?.pinned_at && pinMetaRef.current.used >= pinMetaRef.current.max) {
        setSwapFor({ id, name });
        return;
      }
      const now = new Date().toISOString();
      setRows((cur) =>
        sortConversationRows(
          cur.map((r) =>
            r.id === id
              ? { ...r, pinned_at: pin ? now : null }
              : replace && r.id === replace.id
                ? { ...r, pinned_at: null }
                : r,
          ),
        ),
      );
      setPinMeta((m) => ({
        ...m,
        used: Math.max(0, Math.min(m.max, m.used + (pin ? (replace ? 0 : 1) : -1))),
      }));
      if (pin) land(id);
      try {
        await apiFetch(`/inbox/conversations/${id}/${pin ? 'pin' : 'unpin'}`, {
          method: 'POST',
          body: pin && replace ? { replaceConversationId: replace.id } : undefined,
        });
        if (undoable) {
          const msg = pin
            ? replace
              ? `Pinned ${name} · unpinned ${replace.name}`
              : `Pinned ${name}`
            : `Unpinned ${name}`;
          toast.success(msg, {
            action: {
              label: 'Undo',
              onClick: () => {
                const again = setPinRef.current;
                if (!again) return;
                if (pin && replace) {
                  void again(id, name, false, undefined, false).then(() =>
                    again(replace.id, replace.name, true, undefined, false),
                  );
                } else {
                  void again(id, name, !pin, undefined, false);
                }
              },
            },
          });
        }
        scheduleLoad(900);
      } catch (e) {
        scheduleLoad(0);
        if (pin && e instanceof ApiError && e.status === 400) {
          setSwapFor({ id, name });
          return;
        }
        toast.error(e instanceof ApiError ? e.userMessage : 'Could not update the pin');
      }
    },
    [land, scheduleLoad, toast],
  );
  setPinRef.current = setPin;

  // The thread header asks the list to open "Pins are full" (it owns the dialog).
  useEffect(() => {
    const onFull = (e: Event) => {
      const d = (e as CustomEvent<{ id: number; name: string }>).detail;
      if (d?.id) setSwapFor({ id: d.id, name: d.name || 'this chat' });
    };
    window.addEventListener('ca:pin-full', onFull);
    return () => window.removeEventListener('ca:pin-full', onFull);
  }, []);

  // Drag to reorder pinned rows (desktop, unfiltered list only).
  const canReorderPins = status === 'all' && !filtersActive;
  const onPinDragStart = useCallback((id: number) => setDragPin({ from: id, over: null }), []);
  const onPinDragOver = useCallback((id: number) => {
    setDragPin((d) => (d && d.over !== id ? { ...d, over: id } : d));
  }, []);
  const onPinDragEnd = useCallback(() => setDragPin(null), []);
  const onPinDrop = useCallback(
    (targetId: number) => {
      const d = dragPinRef.current;
      setDragPin(null);
      if (!d || d.from === targetId) return;
      const pinnedIds = rowsRef.current.filter((r) => r.pinned_at).map((r) => r.id);
      if (!pinnedIds.includes(targetId)) return;
      const next = pinnedIds.filter((x) => x !== d.from);
      next.splice(next.indexOf(targetId), 0, d.from);
      const base = Date.now();
      setRows((cur) =>
        sortConversationRows(
          cur.map((r) => {
            const i = next.indexOf(r.id);
            return i >= 0 ? { ...r, pinned_at: new Date(base - i * 1000).toISOString() } : r;
          }),
        ),
      );
      land(d.from);
      apiFetch('/inbox/pins/order', { method: 'PUT', body: { conversationIds: next } }).catch(() => {
        toast.error('Could not save the pin order');
        scheduleLoad(0);
      });
    },
    [land, scheduleLoad, toast],
  );

  const openRowSheet = useCallback((r: ConversationRow) => setSheetRow(r), []);

  // ── Row actions (row menu) ────────────────────────────────────────────────
  const rowAction = useCallback(
    async (row: ConversationRow, action: 'unread' | 'read' | 'pin' | 'unpin' | 'resolve' | 'reopen' | 'assign-me') => {
      const paths: Record<typeof action, string> = {
        unread: `/inbox/conversations/${row.id}/unread`,
        read: `/inbox/conversations/${row.id}/mark-read`,
        pin: `/inbox/conversations/${row.id}/pin`,
        unpin: `/inbox/conversations/${row.id}/unpin`,
        resolve: `/inbox/conversations/${row.id}/resolve`,
        reopen: `/inbox/conversations/${row.id}/reopen`,
        'assign-me': `/inbox/conversations/${row.id}/assign`,
      };
      if (action === 'pin' || action === 'unpin') {
        const name = row.contact?.name || row.contact?.phone || 'chat';
        void setPinRef.current?.(row.id, name, action === 'pin');
        return;
      }
      // Optimistic patch for the instant-feedback ones.
      if (action === 'unread' || action === 'read') {
        setRows((cur) =>
          cur.map((r) =>
            r.id === row.id ? { ...r, unread_count: action === 'unread' ? Math.max(1, r.unread_count) : 0 } : r,
          ),
        );
        setUnreadCount((c) =>
          c == null ? c : action === 'unread' ? (row.unread_count > 0 ? c : c + 1) : Math.max(0, c - (row.unread_count > 0 ? 1 : 0)),
        );
      }
      try {
        await apiFetch(paths[action], {
          method: 'POST',
          body: action === 'assign-me' ? { userId: user?.id } : undefined,
        });
        if (action === 'resolve' || action === 'reopen' || action === 'assign-me') {
          scheduleLoad(150);
        }
        const msg: Partial<Record<typeof action, string>> = {
          unread: 'Marked as unread',
          resolve: 'Conversation resolved',
          reopen: 'Conversation reopened',
          'assign-me': 'Assigned to you',
        };
        if (msg[action]) toast.success(msg[action]!);
      } catch (e) {
        toast.error(e instanceof ApiError ? e.userMessage : 'Action failed');
        scheduleLoad(0);
      }
    },
    [toast, scheduleLoad, user?.id],
  );

  const displayRowsRef = useRef(displayRows);
  displayRowsRef.current = displayRows;

  // ── Keyboard: j/k (or ↑/↓ outside inputs) step chats, "/" focuses search ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      // Never steal keys from an open drawer/dialog (CLAUDE.md rule).
      if (document.querySelector('[data-order-drawer],[aria-modal="true"]')) return;
      if (panel !== 'chats') return;
      if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key !== 'j' && e.key !== 'k') return;
      const list = displayRowsRef.current;
      if (!list.length) return;
      const i = list.findIndex((r) => r.id === activeIdRef.current);
      const next =
        e.key === 'j'
          ? list[Math.min(list.length - 1, i + 1)]
          : list[Math.max(0, i === -1 ? 0 : i - 1)];
      if (next && next.id !== activeIdRef.current) {
        e.preventDefault();
        openConversation(next.id);
        scrollRef.current
          ?.querySelector<HTMLElement>(`[data-cid="${next.id}"]`)
          ?.scrollIntoView({ block: 'nearest' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openConversation, panel]);
  const unreadTabCount = unreadCount ?? 0;
  const assigneeName = (id: string) =>
    id === 'unassigned' ? 'Unassigned' : members.find((m) => String(m.id) === id)?.name ?? 'Agent';

  const busy = loading && rows.length > 0;

  return (
    <div className="flex h-full">
      <div
        className={cn(
          'w-full md:w-80 lg:w-96 shrink-0 border-r border-line bg-surface flex flex-col',
          activeId != null && 'hidden md:flex',
        )}
        data-nkc="list"
      >
        <div className="px-2 pt-2" data-nkc="list-top">
          {socialOn && (
            <div className="mb-2 flex items-center gap-1" role="group" aria-label="Filter by channel" data-nkc="channels">
              {([''] as ChannelFilter[]).concat(CHANNELS).map((c) => (
                <button
                  key={c || 'all'}
                  type="button"
                  onClick={() => {
                    patchFilters({ channel: c });
                    if (c && c !== 'whatsapp') setPanel('chats');
                  }}
                  aria-pressed={channel === c}
                  title={c ? CHANNEL_LABEL[c] : 'All channels'}
                  className={cn(
                    'flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold',
                    channel === c
                      ? 'border-brand-600 bg-brand-50 text-brand-700'
                      : 'border-line text-muted hover:text-ink',
                  )}
                >
                  {c ? <ChannelDot channel={c} /> : 'All'}
                  {c && <span className="hidden lg:inline">{CHANNEL_LABEL[c]}</span>}
                </button>
              ))}
            </div>
          )}
          <div role="tablist" aria-label="Inbox view" className="flex gap-1 rounded-lg bg-sunken p-1" data-nkc="seg">
            {(['chats', 'calls'] as const).map((p) => (
              <button
                key={p}
                role="tab"
                aria-selected={panel === p}
                onClick={() => setPanel(p)}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-sm font-semibold',
                  panel === p
                    ? 'bg-surface text-brand-700 shadow-sm'
                    : 'text-muted hover:text-ink',
                )}
              >
                {p === 'chats' ? <MessageSquare size={15} /> : <Phone size={15} />}
                {p === 'chats' ? 'Chats' : 'Calls'}
              </button>
            ))}
          </div>
        </div>

        {panel === 'calls' ? (
          <CallsPanel onOpen={openConversation} activeId={activeId} />
        ) : (
          <>
            <div className="p-3 border-b border-line space-y-2" data-nkc="tools">
              <div className="relative" data-nkc="search">
                <Search size={16} className="absolute left-3 top-2.5 text-muted" aria-hidden />
                <input
                  ref={searchRef}
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchInput('');
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  placeholder="Search name, phone or message"
                  aria-label="Search conversations"
                  type="search"
                  name="inbox-conversation-search"
                  autoComplete="off"
                  className="w-full pl-9 pr-10 py-2 text-sm bg-surface border border-line rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500 [&::-webkit-search-cancel-button]:hidden"
                />
                {searchInput ? (
                  // Explicit clear (search & filter conventions) — the native
                  // type=search × only shows in some browsers and the "/" hint
                  // used to sit on top of it.
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      searchRef.current?.focus();
                    }}
                    className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-sunken text-muted hover:text-ink"
                    aria-label="Clear search"
                  >
                    <X size={12} />
                  </button>
                ) : (
                  <kbd className="pointer-events-none absolute right-2.5 top-2 hidden rounded border border-line px-1.5 text-xs text-muted md:inline">
                    /
                  </kbd>
                )}
              </div>
              {/* One wrapper around both filter rows: no effect in the old design
                  (same spacing); the new design lays them on ONE scrolling line. */}
              <div className="space-y-2" data-nkc="line">
              <div className="flex gap-1 flex-wrap" role="group" aria-label="Filter by status" data-nkc="status">
                {STATUSES.map((s) => (
                  <button
                    key={s}
                    onClick={() => patchFilters({ status: s })}
                    aria-pressed={status === s}
                    data-nkc-chip=""
                    className={cn(
                      'inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full',
                      status === s
                        ? 'bg-brand-600 text-white'
                        : 'bg-sunken text-muted hover:text-ink',
                    )}
                  >
                    {STATUS_LABEL[s]}
                    {s === 'unread' && unreadTabCount > 0 && (
                      <span
                        className={cn(
                          'rounded-full px-1.5 tabular-nums',
                          status === s ? 'bg-white/25' : 'bg-brand-600 text-white',
                        )}
                        aria-label={`${unreadTabCount} unread conversations`}
                        data-nkc="n"
                      >
                        {unreadTabCount}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap" data-nkc="filters">
                <button
                  onClick={() => patchFilters({ mine: !mine, assignee: '' })}
                  aria-pressed={mine}
                  data-nkc-chip=""
                  className={cn(
                    'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold',
                    mine ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-dashed border-line text-muted hover:text-ink',
                  )}
                >
                  <UserCheck size={13} /> Mine
                </button>
                <LabelFilter
                  value={label}
                  options={labelOptions}
                  onOpen={loadLabelOptions}
                  onChange={(v) => patchFilters({ label: v })}
                />
                {canManage && !mine && (
                  <select
                    value={assignee}
                    onChange={(e) => patchFilters({ assignee: e.target.value })}
                    aria-label="Filter by assigned agent"
                    data-nkc-chip=""
                    data-on={assignee ? '' : undefined}
                    className={cn(
                      'rounded-lg border px-2 py-1 text-xs font-semibold bg-surface max-w-[9.5rem]',
                      assignee ? 'border-brand-600 text-brand-700' : 'border-dashed border-line text-muted',
                    )}
                  >
                    <option value="">Anyone</option>
                    <option value="unassigned">Unassigned</option>
                    {members.map((mem) => (
                      <option key={mem.id} value={String(mem.id)}>
                        {mem.name}
                        {mem.id === user?.id ? ' (me)' : ''}
                      </option>
                    ))}
                  </select>
                )}
                {canManage && <TeamPinsLauncher onOpenChat={openConversation} />}
                {filtersActive && (
                  <button
                    onClick={clearFilters}
                    className="ml-auto text-xs font-semibold text-brand-700 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
              </div>
            </div>

            <div className="relative flex-1 min-h-0" data-nkc="rows">
              {/* Thin progress bar while a new filter loads over the old rows. */}
              {busy && (
                <div className="absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden bg-brand-100" aria-hidden>
                  <div className="h-full w-1/3 animate-[inboxbar_1s_ease-in-out_infinite] bg-brand-600" />
                </div>
              )}
              {newAbove > 0 && (
                <button
                  onClick={() => {
                    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    setNewAbove(0);
                  }}
                  className="animate-rise absolute left-1/2 top-2 z-20 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold text-white shadow-md"
                >
                  <ArrowUp size={13} /> {newAbove} new {newAbove === 1 ? 'update' : 'updates'}
                </button>
              )}
              <div
                ref={scrollRef}
                onScroll={onScroll}
                className={cn('relative h-full overflow-y-auto', busy && 'opacity-60 transition-opacity')}
                aria-busy={loading}
              >
                {loading && rows.length === 0 ? (
                  <SkeletonRows rows={8} avatar />
                ) : loadError && rows.length === 0 ? (
                  <EmptyState
                    compact
                    icon={WifiOff}
                    title="Couldn't load conversations"
                    description="Check your connection and try again."
                    action={
                      <button
                        onClick={() => void load()}
                        className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Retry
                      </button>
                    }
                  />
                ) : displayRows.length === 0 ? (
                  filtersActive ? (
                    <EmptyState
                      compact
                      icon={SearchX}
                      title="No conversations match"
                      description={search ? `Nothing found for "${search}".` : 'Try a different filter.'}
                      action={
                        <button
                          onClick={clearFilters}
                          className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold"
                        >
                          Clear filters
                        </button>
                      }
                    />
                  ) : (
                    <EmptyState
                      compact
                      icon={MessagesSquare}
                      title={status === 'unread' ? 'No unread conversations' : status === 'all' ? 'No conversations yet' : `No ${STATUS_LABEL[status].toLowerCase()} conversations`}
                      description={
                        status === 'unread'
                          ? 'You are all caught up.'
                          : status === 'all'
                            ? 'New WhatsApp chats appear here as customers message you.'
                            : undefined
                      }
                    />
                  )
                ) : (
                  displayRows.map((r, i) => {
                    const pinned = !!r.pinned_at;
                    const firstPinned = pinned && i === 0;
                    const lastPinned = pinned && !displayRows[i + 1]?.pinned_at;
                    return (
                      <Fragment key={r.id}>
                        {firstPinned && (
                          <PinnedHeader used={pinMeta.used} max={pinMeta.max} canReorder={canReorderPins} />
                        )}
                        <ConversationRowItem
                          row={r}
                          active={activeId === r.id}
                          onOpen={openConversation}
                          onAction={rowAction}
                          showAssignee={canManage}
                          isMine={r.assigned_user?.id === user?.id}
                          typingName={
                            typingMap[r.id]
                              ? canManage && typingMap[r.id].name
                                ? `${typingMap[r.id].name.split(' ')[0]} is replying…`
                                : 'Teammate replying…'
                              : null
                          }
                          landed={landedId === r.id}
                          reorderable={pinned && canReorderPins}
                          dropTarget={!!dragPin && dragPin.over === r.id && dragPin.from !== r.id}
                          onPinDragStart={onPinDragStart}
                          onPinDragOver={onPinDragOver}
                          onPinDrop={onPinDrop}
                          onPinDragEnd={onPinDragEnd}
                          onLongPress={openRowSheet}
                        />
                        {lastPinned && displayRows.length > i + 1 && (
                          <div data-nkc="allhead" className="border-b border-line bg-sunken/50 px-4 pb-1 pt-2 text-xs font-bold text-muted">
                            All chats
                          </div>
                        )}
                      </Fragment>
                    );
                  })
                )}

                {loadingMore && (
                  <div className="p-4 flex justify-center">
                    <div className="w-5 h-5 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
                  </div>
                )}
                {!loading && rows.length > 0 && !hasMore && (
                  <p className="p-4 text-center text-xs text-muted">
                    {filtersActive ? 'End of results' : 'No more conversations'}
                  </p>
                )}
              </div>
            </div>
            {canManage && assignee && !mine && (
              <p className="sr-only" aria-live="polite">Showing chats for {assigneeName(assignee)}</p>
            )}
          </>
        )}
      </div>

      <div className={cn('flex-1 min-w-0', activeId == null && 'hidden md:block')}>
        {children}
      </div>

      <ReplacePinDialog
        target={swapFor}
        onClose={() => setSwapFor(null)}
        onReplace={(old) => {
          const t = swapFor;
          setSwapFor(null);
          if (t) void setPin(t.id, t.name, true, old);
        }}
      />
      <RowActionSheet
        row={sheetRow}
        isMine={!!sheetRow && sheetRow.assigned_user?.id === user?.id}
        onClose={() => setSheetRow(null)}
        onAction={(r, a) => {
          setSheetRow(null);
          rowAction(r, a);
        }}
      />
    </div>
  );
}

/** Label filter: a picker of labels in use (was free text). */
function LabelFilter({
  value,
  options,
  onOpen,
  onChange,
}: {
  value: string;
  options: { label: string; count: number }[];
  onOpen: () => void;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const btnRef = useRef<HTMLButtonElement>(null);
  const filtered = options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())).slice(0, 40);
  return (
    <div className="relative">
      <button
        ref={btnRef}
        onClick={() => {
          if (!open) onOpen();
          setOpen((o) => !o);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-nkc-chip=""
        data-on={value ? '' : undefined}
        className={cn(
          'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold max-w-[9rem]',
          value ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-dashed border-line text-muted hover:text-ink',
        )}
      >
        <Tag size={13} />
        <span className="truncate">{value || 'Label'}</span>
        {value && (
          <span
            role="button"
            tabIndex={0}
            aria-label="Clear label filter"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.stopPropagation();
                onChange('');
              }
            }}
            className="-mr-0.5 rounded hover:bg-brand-100"
          >
            <X size={12} />
          </span>
        )}
      </button>
      <AnchoredPopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={btnRef}
        align="start"
        className="w-56 rounded-xl border border-line bg-surface p-1 shadow-lg"
      >
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
              if (e.key === 'Enter' && filtered[0]) {
                onChange(filtered[0].label);
                setOpen(false);
              }
            }}
            placeholder="Find a label"
            aria-label="Find a label"
            className="mb-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-brand-500"
          />
          <ul role="listbox" className="max-h-60 overflow-y-auto">
            {filtered.length === 0 && (
              <li className="px-2 py-2 text-xs text-muted">No labels yet</li>
            )}
            {filtered.map((o) => (
              <li key={o.label}>
                <button
                  role="option"
                  aria-selected={o.label === value}
                  onClick={() => {
                    onChange(o.label);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-sunken',
                    o.label === value && 'bg-brand-50 text-brand-700',
                  )}
                >
                  <span className="truncate">{o.label}</span>
                  <span className="tabular-nums text-muted">{o.count}</span>
                </button>
              </li>
            ))}
          </ul>
      </AnchoredPopover>
    </div>
  );
}

// Merge a freshly-fetched list into the previous one, REUSING the previous
// object for byte-identical rows so memoized rows skip re-rendering.
function reconcileRows(
  prev: ConversationRow[],
  next: ConversationRow[],
): ConversationRow[] {
  const prevById = new Map(prev.map((r) => [r.id, r]));
  const out = next.map((r) => {
    const old = prevById.get(r.id);
    return old && JSON.stringify(old) === JSON.stringify(r) ? old : r;
  });
  const identical =
    out.length === prev.length && out.every((r, i) => r === prev[i]);
  return identical ? prev : out;
}

type RowActionKind = 'unread' | 'read' | 'pin' | 'unpin' | 'resolve' | 'reopen' | 'assign-me';

/** The ONE list of row actions — used by the desktop ⋯ menu and the phone sheet. */
function rowMenuItems(
  r: ConversationRow,
  isMine: boolean,
  onAction: (row: ConversationRow, action: RowActionKind) => void,
): DropdownItem[] {
  const unread = r.unread_count > 0;
  return [
    unread
      ? { key: 'read', label: 'Mark as read', icon: CheckCheck, onSelect: () => onAction(r, 'read') }
      : { key: 'unread', label: 'Mark as unread', icon: MailOpen, onSelect: () => onAction(r, 'unread') },
    r.pinned_at
      ? { key: 'unpin', label: 'Unpin', icon: PinOff, onSelect: () => onAction(r, 'unpin') }
      : { key: 'pin', label: 'Pin to top', icon: Pin, onSelect: () => onAction(r, 'pin') },
    ...(isMine
      ? []
      : [{ key: 'assign-me', label: 'Assign to me', icon: UserCheck, onSelect: () => onAction(r, 'assign-me') }]),
    r.status === 'resolved'
      ? { key: 'reopen', label: 'Reopen', icon: RotateCcw, onSelect: () => onAction(r, 'reopen') }
      : { key: 'resolve', label: 'Resolve', icon: CheckCircle2, onSelect: () => onAction(r, 'resolve') },
  ];
}

/** "Pinned · ●●○ 2 of 3" above the viewer's pinned rows. */
function PinnedHeader({ used, max, canReorder }: { used: number; max: number; canReorder: boolean }) {
  return (
    <div data-nkc="pinhead" className="flex items-center gap-2 border-b border-line bg-brand-50/60 px-4 pb-1.5 pt-2.5">
      <Pin size={12} className="fill-brand-600 text-brand-600" aria-hidden />
      <span className="text-xs font-extrabold text-brand-800">Pinned</span>
      <span className="flex items-center gap-[3px]" aria-label={`${used} of ${max} pins used`}>
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className={cn('h-1.5 w-1.5 rounded-full', i < used ? 'bg-brand-600' : 'bg-brand-200')} />
        ))}
      </span>
      <span className="text-xs text-muted tabular-nums">
        {used} of {max}
      </span>
      {canReorder && used > 1 && (
        <span className="ml-auto hidden text-xs text-muted md:inline">Drag to reorder</span>
      )}
    </div>
  );
}

/**
 * "Pins are full" — instead of an error, offer to swap one of the viewer's
 * pins out. Reads the viewer's pins fresh (the list may be filtered).
 */
function ReplacePinDialog({
  target,
  onClose,
  onReplace,
}: {
  target: { id: number; name: string } | null;
  onClose: () => void;
  onReplace: (old: { id: number; name: string }) => void;
}) {
  const [pins, setPins] = useState<ConversationRow[] | null>(null);
  useEffect(() => {
    if (!target) return;
    let live = true;
    setPins(null);
    apiFetchEnvelope<ConversationRow[]>('/inbox/conversations', { params: { page: 1, limit: 5 } })
      .then((env) => live && setPins(env.data.filter((r) => r.pinned_at)))
      .catch(() => live && setPins([]));
    return () => {
      live = false;
    };
  }, [target]);
  return (
    <Modal open={!!target} onClose={onClose} title="Pins are full">
      <p className="text-sm text-muted">
        You can pin up to 3 chats. Swap one out to pin{' '}
        <span className="font-semibold text-ink">{target?.name}</span>.
      </p>
      <div className="mt-3 space-y-1">
        {pins === null ? (
          <SkeletonRows rows={3} avatar />
        ) : pins.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted">Couldn&apos;t load your pins — try again.</p>
        ) : (
          pins.map((p) => {
            const n = p.contact?.name || p.contact?.phone || 'Unknown';
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onReplace({ id: p.id, name: n })}
                className="flex min-h-[52px] w-full items-center gap-3 rounded-xl px-2 text-left hover:bg-sunken"
              >
                <span
                  aria-hidden
                  className={cn(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white',
                    avatarColor(n),
                  )}
                >
                  {initialsOf(n)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{n}</span>
                  {p.last_message && (
                    <span className="block truncate text-xs text-muted">{stripWaFormatting(p.last_message)}</span>
                  )}
                </span>
                <span className="shrink-0 text-sm font-bold text-brand-700">Replace</span>
              </button>
            );
          })
        )}
      </div>
    </Modal>
  );
}

/** Phone: press-and-hold a row → bottom sheet with every row action. */
function RowActionSheet({
  row,
  isMine,
  onClose,
  onAction,
}: {
  row: ConversationRow | null;
  isMine: boolean;
  onClose: () => void;
  onAction: (row: ConversationRow, action: RowActionKind) => void;
}) {
  useEffect(() => {
    if (!row) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [row, onClose]);
  if (!row || typeof document === 'undefined') return null;
  const name = row.contact?.name || row.contact?.phone || 'Unknown';
  const items = rowMenuItems(row, isMine, onAction);
  return createPortal(
    <div className="fixed inset-0 z-[90] flex flex-col justify-end md:hidden" role="dialog" aria-modal="true" aria-label={`Actions for ${name}`}>
      <button type="button" aria-label="Close" onClick={onClose} className="flex-1 bg-black/40 animate-fade-in" />
      <div className="animate-[sheetup_.22s_cubic-bezier(.2,.8,.2,1)] rounded-t-2xl bg-surface px-3 pb-[max(16px,env(safe-area-inset-bottom))] pt-2 shadow-2xl">
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-line" aria-hidden />
        <p className="truncate px-2 pb-2 text-base font-extrabold text-ink">{name}</p>
        {items.map((it) => {
          const Icon = it.icon;
          return (
            <button
              key={it.key}
              type="button"
              onClick={it.onSelect}
              className="flex min-h-[52px] w-full items-center gap-3 rounded-xl px-2 text-left text-[15px] font-semibold text-ink active:bg-sunken"
            >
              {Icon && <Icon size={18} className="text-muted" />}
              {it.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={onClose}
          className="mt-1 min-h-[48px] w-full rounded-xl bg-sunken text-[15px] font-bold text-ink"
        >
          Cancel
        </button>
      </div>
    </div>,
    document.body,
  );
}

const SWIPE_COMMIT = 72;
const SWIPE_MAX = 112;

/**
 * One conversation row, MEMOIZED (unchanged rows keep their object reference,
 * so a busy tenant's socket churn only repaints the row that changed).
 * Structure: a full-width open button + a sibling hover menu (a menu button
 * nested inside a button was invalid markup).
 * Phone gestures (touch only, WhatsApp convention): swipe right = read/unread,
 * swipe left = pin/unpin, press-and-hold = the full action sheet.
 * Desktop: ⋯ menu; pinned rows can be dragged to reorder.
 */
/**
 * Motion: a short brand-tint flash on a chat row when a new message lands
 * (after React has re-sorted it). Web Animations on the existing element —
 * no re-render, no layout animation on the long list.
 */
function flashRow(id: number) {
  if (typeof window === 'undefined' || resolveMotion() !== 'full') return;
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>(`[data-cid="${id}"]`);
    if (!el || typeof el.animate !== 'function') return;
    const tint = getComputedStyle(document.documentElement).getPropertyValue('--brand-100').trim();
    el.animate(
      [{ backgroundColor: tint ? `rgb(${tint})` : '#dcfce7' }, { backgroundColor: 'transparent' }],
      { duration: 1300, easing: 'ease-out' },
    );
  });
}

const ConversationRowItem = memo(function ConversationRowItem({
  row: r,
  active,
  onOpen,
  onAction,
  showAssignee,
  isMine,
  typingName,
  landed,
  reorderable,
  dropTarget,
  onPinDragStart,
  onPinDragOver,
  onPinDrop,
  onPinDragEnd,
  onLongPress,
}: {
  row: ConversationRow;
  active: boolean;
  onOpen: (id: number) => void;
  onAction: (row: ConversationRow, action: RowActionKind) => void;
  showAssignee: boolean;
  isMine: boolean;
  typingName: string | null;
  landed: boolean;
  reorderable: boolean;
  dropTarget: boolean;
  onPinDragStart: (id: number) => void;
  onPinDragOver: (id: number) => void;
  onPinDrop: (id: number) => void;
  onPinDragEnd: () => void;
  onLongPress: (row: ConversationRow) => void;
}) {
  const draft = useDraftText(r.id);
  const name = r.contact?.name || r.contact?.phone || 'Unknown';
  const unread = r.unread_count > 0;
  const windowClosed =
    r.status !== 'resolved' &&
    r.last_message_direction === 'inbound' &&
    !!r.window_expires_at &&
    new Date(r.window_expires_at).getTime() < Date.now();
  const teamPins = showAssignee ? r.team_pinned_by ?? [] : [];
  const freeLeft = freeEntryLeft(r.free_entry_until, Date.now());

  const items = rowMenuItems(r, isMine, onAction);

  // ── Touch gestures ──
  const [dx, setDx] = useState(0);
  const dxRef = useRef(0);
  const touch = useRef<{ x: number; y: number; axis: 'x' | 'y' | null; timer: ReturnType<typeof setTimeout> | null } | null>(null);
  const suppressClick = useRef(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setOffset = (v: number) => {
    dxRef.current = v;
    setDx(v);
  };
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    const st: { x: number; y: number; axis: 'x' | 'y' | null; timer: ReturnType<typeof setTimeout> | null } = {
      x: t.clientX,
      y: t.clientY,
      axis: null,
      timer: null,
    };
    st.timer = setTimeout(() => {
      if (touch.current === st && st.axis === null) {
        suppressClick.current = true;
        touch.current = null;
        try {
          navigator.vibrate?.(12);
        } catch {
          /* not supported */
        }
        onLongPress(r);
      }
    }, 480);
    touch.current = st;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const st = touch.current;
    if (!st) return;
    const t = e.touches[0];
    const mx = t.clientX - st.x;
    const my = t.clientY - st.y;
    if (st.axis === null) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      st.axis = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
      if (st.timer) clearTimeout(st.timer);
    }
    if (st.axis === 'x') setOffset(Math.max(-SWIPE_MAX, Math.min(SWIPE_MAX, mx)));
  };
  const onTouchEnd = () => {
    const st = touch.current;
    touch.current = null;
    if (st?.timer) clearTimeout(st.timer);
    if (st?.axis === 'x') {
      suppressClick.current = true;
      const d = dxRef.current;
      if (d >= SWIPE_COMMIT) onAction(r, unread ? 'read' : 'unread');
      else if (d <= -SWIPE_COMMIT) onAction(r, r.pinned_at ? 'unpin' : 'pin');
    }
    setOffset(0);
  };
  const swiping = dx !== 0;
  const committed = Math.abs(dx) >= SWIPE_COMMIT;

  return (
    <div
      data-cid={r.id}
      data-nkc="row"
      data-unread={unread ? '' : undefined}
      data-on={active ? '' : undefined}
      draggable={reorderable || undefined}
      onDragStart={
        reorderable
          ? (e) => {
              e.dataTransfer.effectAllowed = 'move';
              try {
                e.dataTransfer.setData('text/plain', String(r.id));
              } catch {
                /* some browsers reject custom data */
              }
              onPinDragStart(r.id);
            }
          : undefined
      }
      onDragOver={
        reorderable
          ? (e) => {
              e.preventDefault();
              onPinDragOver(r.id);
            }
          : undefined
      }
      onDrop={
        reorderable
          ? (e) => {
              e.preventDefault();
              onPinDrop(r.id);
            }
          : undefined
      }
      onDragEnd={reorderable ? onPinDragEnd : undefined}
      className={cn(
        'group relative overflow-hidden border-b border-line',
        active ? 'bg-brand-50' : r.pinned_at ? 'bg-brand-50/30 hover:bg-sunken' : 'hover:bg-sunken',
        landed && 'pin-land',
        dropTarget && 'shadow-[inset_0_2px_0_rgb(var(--brand-600))]',
      )}
    >
      {swiping && (
        <div
          aria-hidden
          data-nkc="swipe"
          className={cn(
            'absolute inset-0 flex items-center px-5 text-sm font-extrabold text-white',
            dx > 0
              ? cn('justify-start', committed ? 'bg-blue-600' : 'bg-blue-400')
              : cn('justify-end', committed ? (r.pinned_at ? 'bg-slate-600' : 'bg-brand-600') : r.pinned_at ? 'bg-slate-400' : 'bg-brand-400'),
          )}
        >
          {dx > 0 ? (
            <span className="flex items-center gap-2">
              {unread ? <CheckCheck size={18} /> : <MailOpen size={18} />}
              {unread ? 'Read' : 'Unread'}
            </span>
          ) : (
            <span className="flex items-center gap-2">
              {r.pinned_at ? 'Unpin' : 'Pin'}
              {r.pinned_at ? <PinOff size={18} /> : <Pin size={18} className="fill-white" />}
            </span>
          )}
        </div>
      )}
      <div
        className={cn('relative bg-inherit', !swiping && 'transition-transform duration-200')}
        style={swiping ? { transform: `translateX(${dx}px)`, background: 'rgb(var(--surface))' } : undefined}
      >
        {active && (
          <span data-nkc="bar" className="absolute left-0 top-0 bottom-0 w-[3px] bg-brand-600" aria-hidden />
        )}
        <button
          onClick={() => {
            if (suppressClick.current) {
              suppressClick.current = false;
              return;
            }
            onOpen(r.id);
          }}
          // Prefetch only when the pointer RESTS on a row (~150 ms) — sweeping
          // down the list fired two requests per row passed over.
          onMouseEnter={() => {
            if (hoverTimer.current) clearTimeout(hoverTimer.current);
            hoverTimer.current = setTimeout(() => prefetchThread(r.id), 150);
          }}
          onMouseLeave={() => {
            if (hoverTimer.current) clearTimeout(hoverTimer.current);
          }}
          onPointerDown={() => prefetchThread(r.id)}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onTouchCancel={onTouchEnd}
          onContextMenu={(e) => {
            // Long-press on a phone must not open the browser's context menu.
            if (touch.current || suppressClick.current) e.preventDefault();
          }}
          aria-current={active ? 'true' : undefined}
          data-nkc="row-b"
          className="flex w-full touch-pan-y select-none items-start gap-3 px-4 py-3 text-left [-webkit-touch-callout:none] md:select-auto"
        >
          {reorderable && (
            <GripVertical
              size={14}
              aria-hidden
              className="-ml-3 mr-[-6px] mt-3 hidden shrink-0 cursor-grab text-muted opacity-0 transition-opacity group-hover:opacity-100 md:block"
            />
          )}
          <span
            aria-hidden
            data-nkc="av"
            className={cn(
              'relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white',
              avatarColor(name),
            )}
          >
            {initialsOf(name)}
            {r.channel && r.channel !== 'whatsapp' && (
              <span data-nkc="chn" className="absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-surface">
                <ChannelDot channel={r.channel} />
              </span>
            )}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5" data-nkc="row-c">
            <span className="flex items-center justify-between gap-2" data-nkc="r1">
              <span
                data-nkc="name"
                className={cn(
                  'flex min-w-0 items-center gap-1 truncate text-ink',
                  unread ? 'font-bold' : 'font-medium',
                )}
              >
                {r.pinned_at && (
                  <Pin data-nkc="pin" size={12} className="shrink-0 fill-brand-600 text-brand-600" aria-label="Pinned" />
                )}
                {r.ai_autoreply === true && (
                  <Bot data-nkc="ai-ic" size={12} className="shrink-0 text-emerald-600" aria-label="AI auto-pilot on" />
                )}
                <span className="truncate">{name}</span>
              </span>
              <ListTime row={r} unread={unread} />
            </span>
            <span className="flex items-center justify-between gap-2" data-nkc="r2">
              <span
                data-nkc="prev"
                className={cn(
                  'flex min-w-0 items-center gap-1 truncate text-[13px]',
                  unread ? 'text-ink' : 'text-muted',
                )}
              >
                {/* New design only: the dotted "AI" mark (hidden in the old one). */}
                {r.ai_autoreply === true && (
                  <span className="hidden" data-nkc="ai-tag" aria-hidden>AI</span>
                )}
                {typingName ? (
                  <span data-nkc="typing" className="truncate font-semibold italic text-brand-700">{typingName}</span>
                ) : draft.trim() && !active ? (
                  <>
                    <span data-nkc="draft" className="shrink-0 font-semibold text-red-600">Draft:</span>
                    <span dir="auto" className="truncate">{draft}</span>
                  </>
                ) : (
                  <PreviewLine row={r} />
                )}
              </span>
              <span className="flex shrink-0 items-center gap-1.5" data-nkc="r2e">
                <WaitChip row={r} />
                {unread && (
                  <span
                    data-nkc="n"
                    className="min-w-[20px] rounded-full bg-brand-600 px-1.5 text-center text-xs font-bold text-white tabular-nums"
                    aria-label={`${r.unread_count} unread messages`}
                  >
                    {r.unread_count}
                  </span>
                )}
              </span>
            </span>
            {(r.labels?.length > 0 || r.status === 'pending' || windowClosed || freeLeft > 0 || (showAssignee && r.assigned_user) || teamPins.length > 0) && (
              <span className="mt-1 flex flex-wrap items-center gap-1" data-nkc="tags">
                {r.status === 'pending' && (
                  <span data-nkc-tag="wait" className="rounded bg-amber-100 px-1.5 text-xs font-semibold text-amber-800">Pending</span>
                )}
                {windowClosed && (
                  <span data-nkc-tag="" className="rounded bg-sunken px-1.5 text-xs font-semibold text-muted" title={r.channel && r.channel !== 'whatsapp' ? 'The 24h window closed: wait for the customer to write again' : 'The 24h window closed — only templates can be sent'}>
                    Window closed
                  </span>
                )}
                {freeLeft > 0 && (
                  <span
                    data-nkc-tag="move"
                    className="rounded bg-violet-50 px-1.5 text-xs font-semibold text-violet-800"
                    title="Chat from an ad: messages are free until this runs out"
                  >
                    Free {freeLeftLabel(freeLeft)}
                  </span>
                )}
                {teamPins.length > 0 && (
                  <span
                    data-nkc-tag=""
                    className="inline-flex items-center gap-1 rounded bg-violet-50 px-1.5 text-xs font-semibold text-violet-800"
                    title={`Pinned by ${teamPins.join(', ')}`}
                  >
                    <Pin size={10} className="fill-violet-600 text-violet-600" aria-hidden />
                    {teamPins.length > 1 ? `Pinned by ${teamPins.length}` : `Pinned by ${teamPins[0]}`}
                  </span>
                )}
                {r.labels?.slice(0, 3).map((l) => (
                  <span key={l.label} data-nkc-tag="" className="rounded bg-sky-50 px-1.5 text-xs font-medium text-sky-800">
                    {l.label}
                  </span>
                ))}
                {r.labels?.length > 3 && (
                  <span className="text-xs text-muted">+{r.labels.length - 3}</span>
                )}
                {showAssignee && r.assigned_user && (
                  <span data-nkc-tag="who" className="inline-flex items-center gap-1 rounded bg-sunken px-1 text-xs font-medium text-ink" title={`Assigned to ${r.assigned_user.name}`}>
                    <span className={cn('flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white', avatarColor(r.assigned_user.name))}>
                      {initialsOf(r.assigned_user.name)}
                    </span>
                    {r.assigned_user.name.split(' ')[0]}
                  </span>
                )}
              </span>
            )}
          </span>
        </button>
      </div>
      {/* Desktop hover menu, over the timestamp. Phones use swipe / hold. */}
      <div className="absolute right-2 top-2 hidden opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 md:block">
        <Dropdown
          label={`Actions for ${name}`}
          items={items}
          trigger={
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface text-muted shadow-sm hover:text-ink">
              <MoreVertical size={15} />
            </span>
          }
        />
      </div>
    </div>
  );
});

// ── Shared 60s ticker: wait chips + row times re-render on the minute ───────
let nowTick = Date.now();
const nowListeners = new Set<() => void>();
let nowTimer: ReturnType<typeof setInterval> | null = null;
function subscribeNow(cb: () => void) {
  nowListeners.add(cb);
  if (!nowTimer) {
    nowTimer = setInterval(() => {
      nowTick = Date.now();
      nowListeners.forEach((l) => l());
    }, 60_000);
  }
  return () => {
    nowListeners.delete(cb);
    if (nowListeners.size === 0 && nowTimer) {
      clearInterval(nowTimer);
      nowTimer = null;
    }
  };
}
function useNowMinute(): number {
  return useSyncExternalStore(subscribeNow, () => nowTick, () => nowTick);
}

/** Row time — subscribes to the ticker so "Yesterday"/weekday roll over at midnight. */
function ListTime({ row, unread }: { row: ConversationRow; unread: boolean }) {
  useNowMinute();
  return (
    <span data-nkc="time" className={cn('shrink-0 text-xs tabular-nums', unread ? 'font-semibold text-brand-700' : 'text-muted')}>
      {fmtListTime(row.last_message_at ?? row.updated_at)}
    </span>
  );
}

function WaitChip({ row }: { row: ConversationRow }) {
  const now = useNowMinute();
  if (row.last_message_direction !== 'inbound' || row.status === 'resolved') {
    return null;
  }
  const at = row.last_message_at ? new Date(row.last_message_at).getTime() : NaN;
  if (!Number.isFinite(at)) return null;
  const mins = Math.floor((now - at) / 60_000);
  if (mins < 5 || mins >= 24 * 60) return null;
  const label = mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h`;
  return (
    <span
      title={`Customer waiting ${label} for a reply`}
      data-nkc="wt"
      data-tone={mins < 15 ? undefined : mins < 60 ? 'wait' : 'stop'}
      className={cn(
        'inline-flex items-center gap-0.5 rounded px-1 text-xs font-semibold leading-4 tabular-nums',
        mins < 15
          ? 'bg-sunken text-muted'
          : mins < 60
            ? 'bg-amber-100 text-amber-800'
            : 'bg-red-100 text-red-700',
      )}
    >
      <Clock size={11} aria-hidden />
      {label}
    </span>
  );
}

const MEDIA_PREVIEW: Partial<
  Record<MessageType, { Icon: typeof Mic; label: string }>
> = {
  audio: { Icon: Mic, label: 'Voice message' },
  image: { Icon: ImageIcon, label: 'Photo' },
  video: { Icon: Video, label: 'Video' },
  document: { Icon: FileText, label: 'Document' },
  sticker: { Icon: Sticker, label: 'Sticker' },
  template: { Icon: LayoutTemplate, label: 'Template' },
};

const SENTINEL_RE = /^\[(audio|video|image|document|sticker|template)\]$/i;

function PreviewTick({ status }: { status?: MessageStatus | null }) {
  if (status === 'sending')
    return <Clock size={13} className="shrink-0 text-muted" aria-label="Sending" />;
  if (status === 'failed')
    return <X size={13} className="shrink-0 text-red-600" aria-label="Not delivered" />;
  if (status === 'read' || status === 'played')
    return <CheckCheck size={13} className="shrink-0 text-blue-500" aria-label="Read" />;
  if (status === 'delivered')
    return <CheckCheck size={13} className="shrink-0 text-muted" aria-label="Delivered" />;
  return <Check size={13} className="shrink-0 text-muted" aria-label="Sent" />;
}

function PreviewLine({ row }: { row: ConversationRow }) {
  const raw = stripWaFormatting((row.last_message ?? '').trim());
  const hasCaption = raw !== '' && !SENTINEL_RE.test(raw);
  const media = row.last_message_type
    ? MEDIA_PREVIEW[row.last_message_type]
    : undefined;
  const outbound = row.last_message_direction === 'outbound';
  const failed = outbound && row.last_message_status === 'failed';
  const tick = outbound ? <PreviewTick status={row.last_message_status} /> : null;

  if (failed) {
    return (
      <>
        {tick}
        <span data-nkc="fail" className="truncate font-medium text-red-600">Not delivered · open to retry</span>
      </>
    );
  }
  if (media) {
    const Icon = media.Icon;
    return (
      <>
        {tick}
        <Icon size={13} className="shrink-0 text-muted" aria-hidden />
        <span dir="auto" className="truncate">{hasCaption ? raw : media.label}</span>
      </>
    );
  }
  return (
    <>
      {tick}
      {/* Never fall back to the phone number — it read as a message. */}
      <span dir="auto" className={cn('truncate', !hasCaption && 'italic')}>{hasCaption ? raw : 'Message'}</span>
    </>
  );
}

const CHANNEL_LABEL: Record<Exclude<ChannelFilter, ''>, string> = {
  whatsapp: 'WhatsApp',
  messenger: 'Messenger',
  instagram: 'Instagram',
};

/** Small round channel badge (list rows + the channel filter). */
function ChannelDot({ channel }: { channel: string }) {
  const brand = channel === 'messenger' ? 'messenger' : channel === 'instagram' ? 'instagram' : 'whatsapp';
  return (
    <BrandMark
      brand={brand}
      size="sm"
      className="!h-[18px] !w-[18px] !rounded-full [&>svg]:!h-2.5 [&>svg]:!w-2.5"
    />
  );
}

/** Delivery ladder for list ticks (a late "delivered" must not undo "read"). */
const TICK_ORDER: Record<string, number> = { sending: 0, sent: 1, delivered: 2, read: 3, played: 4, failed: 5 };
function tickRank(s: string | null | undefined): number {
  return TICK_ORDER[s ?? ''] ?? 0;
}
