'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Send,
  Smile,
  Paperclip,
  Megaphone,
  Search,
  ArrowLeft,
  Users,
  X,
  Loader2,
  Check,
  CheckCheck,
  Clock,
  Image as ImageIcon,
  Package,
  MessageSquare,
  Reply,
} from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { isTracked, seesAttendance } from '@/lib/roles';
import { hasInbox } from '@/components/app-shell/nav-config';
import { useSocket } from '@/context/socket-context';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { cn, mediaUrl, fmtListTime, fmtTime, dayKey, dayLabel } from '@/lib/utils';
import { humanizeStatus } from '@/lib/contact-orders';
import VoiceRecorder from '@/components/inbox/voice-recorder';
import EmojiPicker from '@/components/inbox/emoji-picker';
import AudioMessage from '@/components/inbox/audio-message';
import OrderPicker from '@/components/team-chat/order-picker';
import AttendancePanel from '@/components/team/attendance/panel';
import {
  type ThreadItem,
  type RosterUser,
  type ChatMessage,
  type ChatMessageType,
  type OrderShare,
  type ChatShare,
  type ReplyPreview,
  replyLabel,
  getRoster,
  getThreads,
  openDm,
  getThreadMessages,
  sendTeamText,
  sendTeamMedia,
  sendTeamOrder,
  sendTeamChat,
  markThreadRead,
  markThreadDelivered,
  parseOrderCard,
  parseChatCard,
  parseShoutoutCard,
} from '@/lib/team-chat';
import ChatPicker from '@/components/team-chat/chat-picker';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { ActiveMarker } from '@/components/motion/active-marker';

const uid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;

/** Team: chat + attendance. The attendance-only employee gets just the attendance side. */
export default function TeamPage() {
  const { user } = useAuth();
  if (user?.role !== 'employee') return <TeamChatPage />;
  const mods = user.company?.modules;
  if (mods && mods.attendance !== true)
    return <EmptyState icon={Clock} title="Attendance is not switched on" description="Ask your manager to switch it on for this workspace." />;
  if (!isTracked(user))
    return <EmptyState icon={Clock} title="Attendance is switched off for you" description="Ask your manager if you should be checking in." />;
  return <AttendancePanel />;
}

function TeamChatPage() {
  const { user } = useAuth();
  const { on, emit } = useSocket();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const meId = user?.id ?? 0;

  // `?view=attendance` deep-links straight to the Attendance tab (used by
  // Settings → Attendance & payroll).
  // `?view=attendance` deep-links straight to the Attendance tab. Derived from
  // the URL (not copied once into state) so a client-side link to it works
  // while already on /team-chat.
  // Attendance: only people it is kept for, and those who run it. Team chat is always on.
  const attendanceOn = seesAttendance(user);
  // Sharing a chat or an order needs access to them (the server refuses the search otherwise).
  const canShareChat = hasInbox(user);
  const canShareOrder = canShareChat || user?.role === 'fulfillment' || user?.role === 'finance';
  const view: 'chat' | 'attendance' =
    attendanceOn && params.get('view') === 'attendance' ? 'attendance' : 'chat';
  const setView = (v: 'chat' | 'attendance') =>
    router.replace(v === 'attendance' ? '/team-chat?view=attendance' : '/team-chat', { scroll: false });
  const [threads, setThreads] = useState<ThreadItem[]>([]);
  const [roster, setRoster] = useState<RosterUser[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [text, setText] = useState('');
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const stickBottomRef = useRef(true);
  const typingTimer = useRef<number | null>(null);
  const lastTypingEmit = useRef(0);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [typingFrom, setTypingFrom] = useState<number | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [orderPickerOpen, setOrderPickerOpen] = useState(false);
  const [chatPickerOpen, setChatPickerOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  // Reply-to (quote) for the next message sent from the composer.
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  // Broadcast "seen by N": userId → last_read_at ISO (OTHER members only).
  const [memberReads, setMemberReads] = useState<Record<number, string>>({});
  // DM read/delivered watermarks of the OTHER member (for the sender's ticks).
  const [otherReadAt, setOtherReadAt] = useState<string | null>(null);
  const [otherDeliveredAt, setOtherDeliveredAt] = useState<string | null>(null);

  const composerRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const attachRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeIdRef = useRef<number | null>(null);
  activeIdRef.current = activeId;
  const dragDepthRef = useRef(0);

  // A reply belongs to one thread — drop it when switching chats.
  useEffect(() => {
    setReplyTo(null);
  }, [activeId]);

  const active = useMemo(
    () => threads.find((t) => t.id === activeId) ?? null,
    [threads, activeId],
  );
  // Everyone can post — DMs and the team broadcast (agents included).
  const canPost = !!active;

  // ── initial load ──
  const loadThreads = useCallback(async () => {
    try {
      setThreads(await getThreads());
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to load chats');
    }
  }, [toast]);

  // One coalesced list reload: every message / read receipt used to call
  // loadThreads() directly, so a busy broadcast fired a request storm.
  const reloadTimer = useRef<number | null>(null);
  const scheduleLoadThreads = useCallback(() => {
    if (reloadTimer.current) window.clearTimeout(reloadTimer.current);
    reloadTimer.current = window.setTimeout(() => {
      reloadTimer.current = null;
      void loadThreads();
    }, 400);
  }, [loadThreads]);

  useEffect(() => {
    loadThreads();
    getRoster()
      .then(setRoster)
      .catch(() => undefined);
  }, [loadThreads]);

  // open thread from ?t= (deep link from notifications)
  useEffect(() => {
    const t = Number(params.get('t'));
    if (Number.isFinite(t) && t > 0) setActiveId(t);
  }, [params]);

  // ── load messages when active thread changes ──
  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    let alive = true;
    setLoadingMsgs(true);
    setTypingFrom(null);
    setOtherReadAt(null);
    setOtherDeliveredAt(null);
    setMemberReads({});
    getThreadMessages(activeId)
      .then((r) => {
        if (alive) {
          setMessages(r.messages);
          setNextCursor(r.nextCursor);
          stickBottomRef.current = true;
          setOtherReadAt(r.otherReadAt);
          setOtherDeliveredAt(r.otherDeliveredAt);
          if (r.broadcastMembers) {
            const map: Record<number, string> = {};
            for (const m of r.broadcastMembers) {
              if (m.lastReadAt) map[m.userId] = m.lastReadAt;
            }
            setMemberReads(map);
          }
        }
      })
      .catch(() => {
        if (alive) setMessages([]);
      })
      .finally(() => {
        if (alive) setLoadingMsgs(false);
      });
    // mark read + zero the local unread badge (only when actually looking)
    if (document.visibilityState === 'visible') markThreadRead(activeId).catch(() => undefined);
    setThreads((prev) =>
      prev.map((t) => (t.id === activeId ? { ...t, unreadCount: 0 } : t)),
    );
    return () => {
      alive = false;
    };
  }, [activeId]);

  // Keep scrolled to the bottom on new messages — unless the user scrolled up
  // to read older ones (it used to yank them back down on every message).
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, loadingMsgs]);

  // Read receipts only count when the thread is really on screen: mark the
  // open thread read when the tab becomes visible / focused again.
  useEffect(() => {
    const onVisible = () => {
      const id = activeIdRef.current;
      if (id && document.visibilityState === 'visible' && document.hasFocus()) {
        markThreadRead(id).catch(() => undefined);
        setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, unreadCount: 0 } : t)));
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  const loadOlder = async () => {
    if (!activeId || !nextCursor || loadingOlder) return;
    const el = scrollRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    setLoadingOlder(true);
    stickBottomRef.current = false;
    try {
      const r = await getThreadMessages(activeId, nextCursor);
      setMessages((prev) => {
        const have = new Set(prev.map((m) => m.id));
        return [...r.messages.filter((m) => !have.has(m.id)), ...prev];
      });
      setNextCursor(r.nextCursor);
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - prevHeight;
      });
    } catch {
      toast.error('Could not load older messages');
    } finally {
      setLoadingOlder(false);
    }
  };

  // ── realtime ──
  useEffect(() => {
    const offs = [
      on('dm.message', (p: { threadId: number; message: ChatMessage }) => {
        const { threadId, message } = p;
        if (threadId === activeIdRef.current) {
          setMessages((prev) => {
            // reconcile optimistic temp by client_id
            if (message.clientId && prev.some((m) => m.clientId === message.clientId)) {
              return prev.map((m) => (m.clientId === message.clientId ? message : m));
            }
            if (prev.some((m) => m.id === message.id)) return prev;
            return [...prev, message];
          });
          stickBottomRef.current = true;
          if (message.senderId !== meId && document.visibilityState === 'visible' && document.hasFocus()) {
            markThreadRead(threadId).catch(() => undefined);
          }
        }
        // Delivery ack for ANY thread (so the sender's ticks go grey ✓✓ even
        // when we don't have this chat open). Read, on open, supersedes it.
        if (message.senderId !== meId) {
          markThreadDelivered(threadId).catch(() => undefined);
        }
        // refresh the thread list ordering + previews + unread
        scheduleLoadThreads();
      }),
      on(
        'dm.read',
        (p: { threadId: number; readerId?: number; at?: string }) => {
          if (
            p.threadId === activeIdRef.current &&
            p.readerId != null &&
            p.readerId !== meId &&
            p.at
          ) {
            // DM: the other member's read watermark (turns ticks blue).
            setOtherReadAt((prev) => (!prev || p.at! > prev ? p.at! : prev));
            // Broadcast: bump this reader's watermark for "seen by N".
            setMemberReads((prev) => {
              const cur = prev[p.readerId!];
              return !cur || p.at! > cur ? { ...prev, [p.readerId!]: p.at! } : prev;
            });
          }
          // Another member's read only changes OUR ticks, never our list —
          // only our own read (no readerId: tab sync) needs a list refresh.
          if (p.readerId == null || p.readerId === meId) scheduleLoadThreads();
        },
      ),
      on(
        'dm.delivered',
        (p: { threadId: number; userId?: number; at?: string }) => {
          if (
            p.threadId === activeIdRef.current &&
            p.userId != null &&
            p.userId !== meId &&
            p.at
          ) {
            setOtherDeliveredAt((prev) => (!prev || p.at! > prev ? p.at! : prev));
          }
        },
      ),
      on('dm.typing', (p: { threadId: number; userId: number }) => {
        if (p.threadId === activeIdRef.current && p.userId !== meId) {
          setTypingFrom(p.userId);
          if (typingTimer.current) window.clearTimeout(typingTimer.current);
          typingTimer.current = window.setTimeout(() => setTypingFrom(null), 3000);
        }
      }),
      on('presence.update', (p: { userId: number; online: boolean }) => {
        setRoster((prev) =>
          prev.map((u) => (u.id === p.userId ? { ...u, online: p.online } : u)),
        );
        setThreads((prev) =>
          prev.map((t) =>
            t.otherUserId === p.userId ? { ...t, online: p.online } : t,
          ),
        );
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [on, meId, scheduleLoadThreads]);

  // ── select / start ──
  const selectThread = (id: number) => {
    setActiveId(id);
    router.replace(`/team-chat?t=${id}`);
  };

  const startDm = async (u: RosterUser) => {
    setPickerOpen(false);
    try {
      const t = await openDm(u.id);
      setThreads((prev) => (prev.some((x) => x.id === t.id) ? prev : [t, ...prev]));
      selectThread(t.id);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not start chat');
    }
  };

  // ── send ──
  const pushOptimistic = (msg: ChatMessage) => {
    stickBottomRef.current = true;
    setMessages((p) => [...p, msg]);
  };
  // The HTTP response is the source of truth — the socket echo is a bonus.
  // (A bubble used to stay on the clock icon forever when the socket was down.)
  const reconcile = (clientId: string, saved: ChatMessage | null | undefined) => {
    if (!saved?.id) return;
    setMessages((p) => {
      if (p.some((m) => m.id === saved.id)) return p.filter((m) => m.clientId !== clientId || m.id === saved.id);
      return p.map((m) => (m.clientId === clientId ? { ...saved, clientId } : m));
    });
  };

  const nameOf = (id: number) =>
    id === meId ? user?.name ?? 'You' : roster.find((u) => u.id === id)?.name ?? 'Teammate';
  /** Take the pending reply (clears the strip) as the optimistic preview + id. */
  const takeReply = (): { replyToId: number | null; replyTo: ReplyPreview | null } => {
    const r = replyTo;
    if (!r || r.id < 0) return { replyToId: null, replyTo: null };
    setReplyTo(null);
    return {
      replyToId: r.id,
      replyTo: {
        id: r.id,
        senderId: r.senderId,
        senderName: nameOf(r.senderId),
        type: r.type,
        content: r.content,
        mediaName: r.mediaName,
        mediaUrl: r.type === 'image' ? r.mediaUrl : null,
      },
    };
  };
  const startReply = (m: ChatMessage) => {
    if (m.id < 0 || m.type === 'shoutout') return;
    setReplyTo(m);
    requestAnimationFrame(() => composerRef.current?.focus());
  };
  /** Scroll to a quoted message and flash it (if it is loaded). */
  const jumpTo = (id: number) => {
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-mid="${id}"]`);
    if (!el) {
      toast.info('That message is further up — tap "Load older messages"');
      return;
    }
    stickBottomRef.current = false;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('animate-row-flash');
    void el.offsetWidth;
    el.classList.add('animate-row-flash');
  };

  const sendText = async () => {
    const body = text.trim();
    if (!body || !activeId) return;
    const clientId = uid();
    const rep = takeReply();
    setText('');
    pushOptimistic({
      id: -Date.now(),
      threadId: activeId,
      senderId: meId,
      type: 'text',
      content: body,
      mediaUrl: null,
      mediaMime: null,
      mediaName: null,
      clientId,
      ...rep,
      createdAt: new Date().toISOString(),
    });
    try {
      reconcile(clientId, await sendTeamText(activeId, body, clientId, rep.replyToId));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to send');
      setMessages((p) => p.filter((m) => m.clientId !== clientId));
    }
  };

  const sendFile = async (file: File, kind: ChatMessageType) => {
    if (!activeId) return;
    const clientId = uid();
    const rep = takeReply();
    const previewUrl = URL.createObjectURL(file);
    pushOptimistic({
      id: -Date.now(),
      threadId: activeId,
      senderId: meId,
      type: kind,
      content: null,
      mediaUrl: previewUrl,
      mediaMime: file.type,
      mediaName: file.name,
      clientId,
      ...rep,
      createdAt: new Date().toISOString(),
    });
    try {
      reconcile(clientId, await sendTeamMedia(activeId, file, kind, clientId, rep.replyToId));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to send file');
      setMessages((p) => p.filter((m) => m.clientId !== clientId));
    } finally {
      setTimeout(() => URL.revokeObjectURL(previewUrl), 60_000);
    }
  };

  const onPickFile = (f: File | null) => {
    if (!f) return;
    const kind: ChatMessageType = f.type.startsWith('image/') ? 'image' : 'file';
    sendFile(f, kind);
  };

  const sendOrderCard = async (order: OrderShare) => {
    if (!activeId) return;
    setOrderPickerOpen(false);
    const clientId = uid();
    const rep = takeReply();
    pushOptimistic({
      id: -Date.now(),
      threadId: activeId,
      senderId: meId,
      type: 'order',
      content: JSON.stringify(order),
      mediaUrl: null,
      mediaMime: null,
      mediaName: null,
      clientId,
      ...rep,
      createdAt: new Date().toISOString(),
    });
    try {
      reconcile(clientId, await sendTeamOrder(activeId, order, clientId, rep.replyToId));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to share order');
      setMessages((p) => p.filter((m) => m.clientId !== clientId));
    }
  };

  const sendChatCard = async (chat: ChatShare) => {
    if (!activeId) return;
    setChatPickerOpen(false);
    const clientId = uid();
    const rep = takeReply();
    pushOptimistic({
      id: -Date.now(),
      threadId: activeId,
      senderId: meId,
      type: 'chat',
      content: JSON.stringify(chat),
      mediaUrl: null,
      mediaMime: null,
      mediaName: null,
      clientId,
      ...rep,
      createdAt: new Date().toISOString(),
    });
    try {
      reconcile(clientId, await sendTeamChat(activeId, chat, clientId, rep.replyToId));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to share chat');
      setMessages((p) => p.filter((m) => m.clientId !== clientId));
    }
  };

  // Paste an image/file directly into the composer, or drop one on the thread.
  const sendDataTransferFile = (file: File | null) => {
    if (!file || !activeId) return;
    const kind: ChatMessageType = file.type.startsWith('image/') ? 'image' : 'file';
    sendFile(file, kind);
  };
  const onComposerPaste = (e: React.ClipboardEvent) => {
    const file = Array.from(e.clipboardData?.files ?? [])[0];
    if (file) {
      e.preventDefault();
      sendDataTransferFile(file);
    }
  };
  const onThreadDragEnter = (e: React.DragEvent) => {
    if (!canPost) return;
    if (Array.from(e.dataTransfer?.types ?? []).includes('Files')) {
      dragDepthRef.current += 1;
      setDragOver(true);
    }
  };
  const onThreadDragOver = (e: React.DragEvent) => {
    if (canPost && Array.from(e.dataTransfer?.types ?? []).includes('Files')) {
      e.preventDefault();
    }
  };
  const onThreadDragLeave = () => {
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOver(false);
  };
  const onThreadDrop = (e: React.DragEvent) => {
    if (!canPost) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragOver(false);
    sendDataTransferFile(Array.from(e.dataTransfer?.files ?? [])[0] ?? null);
  };

  // Close the attach menu on an outside click.
  useEffect(() => {
    if (!attachOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (attachRef.current && !attachRef.current.contains(e.target as Node)) {
        setAttachOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [attachOpen]);

  const onType = () => {
    if (active?.kind === 'dm' && active.otherUserId) {
      const now = Date.now();
      if (now - lastTypingEmit.current < 2000) return; // throttle: was every keystroke
      lastTypingEmit.current = now;
      emit('dm.typing', { threadId: active.id, toUserId: active.otherUserId });
    }
  };

  // group messages by day
  const grouped = useMemo(() => {
    const out: Array<{ day: string; items: ChatMessage[] }> = [];
    for (const m of messages) {
      const k = dayKey(m.createdAt);
      const last = out[out.length - 1];
      if (last && last.day === k) last.items.push(m);
      else out.push({ day: k, items: [m] });
    }
    return out;
  }, [messages]);

  // Broadcast "seen by N": the read watermarks of every OTHER member.
  const broadcastReadAts = useMemo(() => Object.values(memberReads), [memberReads]);

  return (
    <div className="h-full flex flex-col bg-gray-50">
      {/* ── Chat / Attendance view toggle ── */}
      {attendanceOn && (
      <div className="shrink-0 border-b border-gray-200 bg-white px-3 flex gap-1">
        {(['chat', 'attendance'] as const).map((v) => (
          <button
            key={v}
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={cn(
              'relative px-4 py-2.5 text-sm rounded-t-lg -mb-px border-b-2 border-transparent',
              view === v
                ? 'font-semibold text-green-700'
                : 'font-medium text-gray-500 hover:text-gray-700',
            )}
          >
            {v === 'chat' ? 'Chat' : 'Attendance'}
            {view === v && <ActiveMarker id="teamchat-tab" className="-bottom-0.5" />}
          </button>
        ))}
      </div>
      )}

      {view === 'attendance' ? (
        <AttendancePanel />
      ) : (
      <div className="flex-1 min-h-0 flex">
      {/* ── Left: thread list ── */}
      <div
        className={cn(
          'w-full md:w-80 lg:w-96 border-r border-gray-200 bg-white flex flex-col',
          activeId && 'hidden md:flex',
        )}
      >
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
          <h1 className="font-semibold text-gray-900">Team chat</h1>
          <button
            onClick={() => setPickerOpen(true)}
            title="New direct message"
            className="inline-flex items-center gap-1 text-xs font-medium text-green-700 hover:bg-green-50 rounded-lg px-2 py-1"
          >
            <Users size={15} /> New chat
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {threads.length === 0 ? (
            <p className="p-6 text-center text-sm text-gray-400">
              No chats yet. Start one with “New chat”.
            </p>
          ) : (
            threads.map((t) => (
              <button
                key={t.id}
                onClick={() => selectThread(t.id)}
                className={cn(
                  'w-full text-left px-4 py-3 border-b border-gray-50 hover:bg-gray-50 flex items-center gap-3',
                  activeId === t.id && 'bg-green-50',
                )}
              >
                <span
                  className={cn(
                    'relative w-10 h-10 rounded-full flex items-center justify-center font-semibold shrink-0',
                    t.kind === 'broadcast'
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-green-600 text-white',
                  )}
                >
                  {t.kind === 'broadcast' ? (
                    <Megaphone size={18} />
                  ) : (
                    (t.title[0] ?? '?').toUpperCase()
                  )}
                  {t.kind === 'dm' && t.online && (
                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-green-500 ring-2 ring-white" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-medium text-gray-900 truncate">{t.title}</span>
                    <span className="text-xs text-gray-400 shrink-0">
                      {t.lastMessageAt ? fmtListTime(t.lastMessageAt) : ''}
                    </span>
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-xs text-gray-500 truncate">
                      {t.lastMessage || (t.kind === 'broadcast' ? 'Company-wide channel' : 'No messages yet')}
                    </span>
                    {t.unreadCount > 0 && (
                      <span className="bg-green-600 text-white text-[10px] rounded-full px-1.5 min-w-[18px] text-center shrink-0">
                        {t.unreadCount > 99 ? '99+' : t.unreadCount}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      {/* ── Right: active thread ── */}
      <div
        className={cn('relative flex-1 flex-col min-w-0', activeId ? 'flex' : 'hidden md:flex')}
        onDragEnter={onThreadDragEnter}
        onDragOver={onThreadDragOver}
        onDragLeave={onThreadDragLeave}
        onDrop={onThreadDrop}
      >
        {dragOver && active && (
          <div className="pointer-events-none absolute inset-0 z-30 m-3 flex items-center justify-center rounded-2xl border-2 border-dashed border-green-500 bg-green-50/80 text-sm font-semibold text-green-700">
            Drop to send
          </div>
        )}
        {!active ? (
          <div className="flex-1 flex items-center justify-center text-gray-400 text-sm">
            Select a chat to start messaging
          </div>
        ) : (
          <>
            {/* header */}
            <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3">
              <button
                className="md:hidden text-gray-500"
                onClick={() => {
                  setActiveId(null);
                  router.replace('/team-chat');
                }}
                aria-label="Back"
              >
                <ArrowLeft size={20} />
              </button>
              <span
                className={cn(
                  'w-9 h-9 rounded-full flex items-center justify-center font-semibold shrink-0',
                  active.kind === 'broadcast'
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-green-600 text-white',
                )}
              >
                {active.kind === 'broadcast' ? (
                  <Megaphone size={16} />
                ) : (
                  (active.title[0] ?? '?').toUpperCase()
                )}
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-gray-900 truncate">{active.title}</p>
                <p className="text-xs text-gray-500 truncate">
                  {typingFrom
                    ? 'typing…'
                    : active.kind === 'broadcast'
                      ? 'Everyone in your team'
                      : active.online
                        ? 'Online'
                        : active.lastSeen
                          ? `Last seen ${fmtListTime(active.lastSeen)}`
                          : 'Offline'}
                </p>
              </div>
            </div>

            {/* messages */}
            <div
              ref={scrollRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                stickBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              }}
              className="flex-1 overflow-y-auto p-4 space-y-1"
            >
              {!loadingMsgs && nextCursor && (
                <div className="flex justify-center py-2">
                  <button
                    type="button"
                    onClick={loadOlder}
                    disabled={loadingOlder}
                    className="text-xs font-semibold text-brand-700 hover:underline disabled:text-gray-400"
                  >
                    {loadingOlder ? 'Loading…' : 'Load older messages'}
                  </button>
                </div>
              )}
              {loadingMsgs ? (
                <div className="flex flex-col gap-3 py-2" role="status" aria-label="Loading">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Skeleton
                      key={i}
                      className={`h-9 rounded-2xl ${i % 2 ? 'w-1/2 self-end' : 'w-2/3'}`}
                    />
                  ))}
                </div>
              ) : messages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-gray-400 text-sm">
                  No messages yet — say hello 👋
                </div>
              ) : (
                grouped.map((g) => (
                  <div key={g.day}>
                    <div className="flex justify-center my-3">
                      <span className="text-xs bg-gray-200 text-gray-600 rounded-full px-2 py-0.5">
                        {dayLabel(g.day)}
                      </span>
                    </div>
                    {g.items.map((m, i) => (
                      <Bubble
                        key={m.id}
                        m={m}
                        mine={m.senderId === meId}
                        showSender={active.kind === 'broadcast' && m.senderId !== meId}
                        senderName={roster.find((u) => u.id === m.senderId)?.name}
                        nextAudioId={
                          g.items[i + 1]?.type === 'audio' ? g.items[i + 1].id : null
                        }
                        dm={active.kind === 'dm'}
                        otherReadAt={otherReadAt}
                        otherDeliveredAt={otherDeliveredAt}
                        broadcast={active.kind === 'broadcast'}
                        broadcastReadAts={broadcastReadAts}
                        meId={meId}
                        canReply={canPost}
                        onReply={startReply}
                        onJump={jumpTo}
                      />
                    ))}
                  </div>
                ))
              )}
            </div>

            {/* composer */}
            {canPost ? (
              <div className="bg-white border-t border-gray-200 p-3">
                {replyTo && (
                  <div className="mb-2 flex items-center gap-2 rounded-xl border-l-4 border-green-600 bg-gray-50 px-3 py-1.5 animate-fade-up">
                    <Reply size={15} className="shrink-0 text-green-700" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-green-700">
                        Replying to {replyTo.senderId === meId ? 'yourself' : nameOf(replyTo.senderId)}
                      </div>
                      <div className="truncate text-xs text-gray-600">{replyLabel(replyTo)}</div>
                    </div>
                    {replyTo.type === 'image' && replyTo.mediaUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={mediaUrl(replyTo.mediaUrl) ?? replyTo.mediaUrl}
                        alt=""
                        className="h-9 w-9 shrink-0 rounded object-cover"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      className="shrink-0 rounded-full p-1 text-gray-500 hover:bg-gray-200"
                      aria-label="Cancel reply"
                    >
                      <X size={15} />
                    </button>
                  </div>
                )}
                <div className="relative flex items-end gap-2 bg-gray-100 rounded-2xl px-2 py-1.5">
                  <div className="relative">
                    <button
                      onClick={() => setEmojiOpen((o) => !o)}
                      className="text-gray-500 hover:text-gray-700 p-1"
                      aria-label="Emoji"
                    >
                      <Smile size={20} />
                    </button>
                    {emojiOpen && (
                      <EmojiPicker
                        onPick={(e) => {
                          setText((t) => t + e);
                          composerRef.current?.focus();
                        }}
                        onClose={() => setEmojiOpen(false)}
                      />
                    )}
                  </div>
                  <textarea
                    ref={composerRef}
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      onType();
                      const el = e.target;
                      el.style.height = 'auto';
                      el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && replyTo) {
                        e.preventDefault();
                        setReplyTo(null);
                        return;
                      }
                      // Phones: Enter = new line (the send button sends).
                      // Keyboards: Enter sends, Shift+Enter = new line.
                      const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
                      if (e.key === 'Enter' && !e.shiftKey && !touch && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        sendText();
                        e.currentTarget.style.height = 'auto';
                      }
                    }}
                    onPaste={onComposerPaste}
                    rows={1}
                    placeholder="Message…"
                    className="flex-1 bg-transparent resize-none outline-none text-sm py-1.5 max-h-32"
                  />
                  <div className="relative" ref={attachRef}>
                    <button
                      onClick={() => setAttachOpen((o) => !o)}
                      className="text-gray-500 hover:text-gray-700 p-1"
                      aria-label="Attach"
                    >
                      <Paperclip size={20} />
                    </button>
                    {attachOpen && (
                      <div className="absolute bottom-full right-0 mb-2 w-44 overflow-hidden rounded-xl border border-gray-200 bg-white py-1 shadow-lg origin-bottom-right animate-pop-up">
                        <button
                          onClick={() => {
                            setAttachOpen(false);
                            imageRef.current?.click();
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                        >
                          <ImageIcon size={16} className="text-green-600" /> Photo
                        </button>
                        <button
                          onClick={() => {
                            setAttachOpen(false);
                            fileRef.current?.click();
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                        >
                          <Paperclip size={16} className="text-gray-500" /> File
                        </button>
                        {canShareChat && (
                          <button
                            onClick={() => {
                              setAttachOpen(false);
                              setChatPickerOpen(true);
                            }}
                            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                          >
                            <MessageSquare size={16} className="text-green-600" /> Chat
                          </button>
                        )}
                        {canShareOrder && (
                          <button
                            onClick={() => {
                              setAttachOpen(false);
                              setOrderPickerOpen(true);
                            }}
                            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                          >
                            <Package size={16} className="text-green-700" /> Order
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <input
                    ref={imageRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      onPickFile(e.target.files?.[0] ?? null);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={fileRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      onPickFile(e.target.files?.[0] ?? null);
                      e.target.value = '';
                    }}
                  />
                  {text.trim() ? (
                    <button
                      onClick={sendText}
                      className="bg-green-600 text-white rounded-full w-9 h-9 flex items-center justify-center hover:bg-green-700 shrink-0"
                      aria-label="Send"
                    >
                      <Send size={17} />
                    </button>
                  ) : (
                    <VoiceRecorder
                      hidden={!!text.trim()}
                      onComplete={(file) => sendFile(file, 'audio')}
                    />
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white border-t border-gray-200 p-3 text-center text-xs text-gray-500">
                Only owners and admins can post to the broadcast channel.
              </div>
            )}
          </>
        )}
      </div>

      {/* ── New-chat roster picker ── */}
      {pickerOpen && (
        <RosterPicker
          roster={roster}
          onPick={startDm}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {/* ── Share-an-order picker ── */}
      {orderPickerOpen && (
        <OrderPicker
          onPick={sendOrderCard}
          onClose={() => setOrderPickerOpen(false)}
        />
      )}

      {/* ── Share-a-chat picker ── */}
      {chatPickerOpen && (
        <ChatPicker
          onPick={sendChatCard}
          onClose={() => setChatPickerOpen(false)}
        />
      )}
      </div>
      )}
    </div>
  );
}

function TeamTicks({
  m,
  mine,
  dm,
  readAt,
  deliveredAt,
  broadcast,
  broadcastReadAts,
}: {
  m: ChatMessage;
  mine: boolean;
  dm: boolean;
  readAt: string | null;
  deliveredAt: string | null;
  broadcast?: boolean;
  broadcastReadAts?: string[];
}) {
  if (!mine) return null;
  // Broadcast: show how many teammates have seen this message (optimistic sends
  // show the clock until the server confirms).
  if (broadcast) {
    if (m.id < 0) return <Clock size={12} className="text-green-200" />;
    const seen = (broadcastReadAts ?? []).filter((at) => m.createdAt <= at).length;
    if (seen > 0) {
      return (
        <span className="inline-flex items-center gap-0.5 text-sky-300">
          <CheckCheck size={14} />
          <span className="text-xs font-medium">{seen}</span>
        </span>
      );
    }
    return <Check size={14} className="text-green-200" />;
  }
  if (!dm) return null;
  if (m.id < 0) return <Clock size={12} className="text-green-200" />;
  if (readAt && m.createdAt <= readAt)
    return <CheckCheck size={14} className="text-sky-300" />;
  if (deliveredAt && m.createdAt <= deliveredAt)
    return <CheckCheck size={14} className="text-green-200" />;
  return <Check size={14} className="text-green-200" />;
}

function Bubble({
  m,
  mine,
  showSender,
  senderName,
  nextAudioId,
  dm,
  otherReadAt,
  otherDeliveredAt,
  broadcast,
  broadcastReadAts,
  meId,
  canReply,
  onReply,
  onJump,
}: {
  m: ChatMessage;
  mine: boolean;
  showSender: boolean;
  senderName?: string;
  nextAudioId: number | null;
  dm: boolean;
  otherReadAt: string | null;
  otherDeliveredAt: string | null;
  broadcast?: boolean;
  broadcastReadAts?: string[];
  meId: number;
  canReply: boolean;
  onReply: (m: ChatMessage) => void;
  onJump: (id: number) => void;
}) {
  // Touch swipe-right to reply (horizontal-dominant, ≥56px). Desktop uses the
  // hover button, so mouse users are unaffected.
  const [dx, setDx] = useState(0);
  const touch = useRef<{ x: number; y: number; horiz: boolean | null } | null>(null);
  const replyable = canReply && m.id > 0;
  // Daily shout-out from the performance worker: a centred card, not a
  // message "from" the person it celebrates.
  const shout = m.type === 'shoutout' ? parseShoutoutCard(m.content) : null;
  if (shout) {
    const [y, mo, d] = shout.day.split('-').map(Number);
    const when = new Date(Date.UTC(y, mo - 1, d, 12)).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
    return (
      <div className="my-2 flex justify-center">
        <Link
          href="/performance"
          className="max-w-[90%] rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm text-gray-900 hover:bg-amber-100"
        >
          <div className="text-xs font-bold uppercase tracking-wide text-amber-800">🏆 Stars of {when}</div>
          {shout.sales && (
            <div className="mt-1">
              <b>{shout.sales.name}</b> — top seller · {shout.sales.orders} orders
              {shout.sales.net != null ? ` · ${shout.currency ?? 'Rs'} ${shout.sales.net.toLocaleString()}` : ''}
            </div>
          )}
          {shout.ops && (
            <div className="mt-0.5">
              <b>{shout.ops.name}</b> — top packer · {shout.ops.packed} parcels
            </div>
          )}
          <div className="mt-1 text-xs text-gray-500">{fmtTime(m.createdAt)} · well done! 👏</div>
        </Link>
      </div>
    );
  }
  const bubble = cn(
    'max-w-[80%] sm:max-w-[75%] rounded-2xl px-3 py-2 text-sm break-words whitespace-pre-wrap',
    mine
      ? 'bg-green-600 text-white rounded-br-sm'
      : 'bg-white border border-gray-200 text-gray-900 rounded-bl-sm',
  );
  const meta = (
    <span
      className={cn(
        'ml-2 inline-flex items-center gap-1 align-bottom text-xs',
        mine ? 'text-green-100' : 'text-gray-400',
      )}
    >
      {fmtTime(m.createdAt)}
      <TeamTicks
        m={m}
        mine={mine}
        dm={dm}
        readAt={otherReadAt}
        deliveredAt={otherDeliveredAt}
        broadcast={broadcast}
        broadcastReadAts={broadcastReadAts}
      />
    </span>
  );
  const order = m.type === 'order' ? parseOrderCard(m.content) : null;
  const chat = m.type === 'chat' ? parseChatCard(m.content) : null;
  const q = m.replyTo;
  const replyBtn = replyable ? (
    <button
      type="button"
      onClick={() => onReply(m)}
      className="hidden shrink-0 self-center rounded-full p-1.5 text-gray-400 opacity-0 transition-opacity hover:bg-gray-200 hover:text-gray-700 focus:opacity-100 group-hover:opacity-100 md:block"
      aria-label="Reply"
      title="Reply"
    >
      <Reply size={15} />
    </button>
  ) : null;
  return (
    <div
      data-mid={m.id}
      className={cn('group relative flex items-center gap-1 my-0.5 rounded-xl', mine ? 'justify-end' : 'justify-start')}
      onTouchStart={(e) => {
        if (!replyable) return;
        const t = e.touches[0];
        touch.current = { x: t.clientX, y: t.clientY, horiz: null };
      }}
      onTouchMove={(e) => {
        const s = touch.current;
        if (!s) return;
        const t = e.touches[0];
        const mx = t.clientX - s.x;
        const my = t.clientY - s.y;
        if (s.horiz === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) s.horiz = Math.abs(mx) > Math.abs(my);
        if (s.horiz) setDx(Math.max(0, Math.min(80, mx)));
      }}
      onTouchEnd={() => {
        if (dx >= 56) onReply(m);
        touch.current = null;
        setDx(0);
      }}
    >
      {dx > 0 && (
        <Reply
          size={18}
          className={cn('absolute left-1 text-green-600 transition-opacity', dx >= 56 ? 'opacity-100' : 'opacity-40')}
        />
      )}
      {mine && replyBtn}
      <div className={bubble} style={dx ? { transform: `translateX(${dx}px)` } : undefined}>
        {showSender && senderName && (
          <div className="text-xs font-semibold text-emerald-600 mb-0.5">{senderName}</div>
        )}
        {q && (
          <button
            type="button"
            onClick={() => onJump(q.id)}
            className={cn(
              'mb-1 flex w-full items-center gap-2 rounded-lg border-l-4 px-2 py-1 text-left',
              mine ? 'border-white/70 bg-white/15 hover:bg-white/25' : 'border-green-600 bg-gray-100 hover:bg-gray-200',
            )}
          >
            <span className="min-w-0 flex-1">
              <span className={cn('block text-xs font-semibold', mine ? 'text-white' : 'text-green-700')}>
                {q.senderId === meId ? 'You' : q.senderName}
              </span>
              <span className={cn('block truncate text-xs', mine ? 'text-green-50/90' : 'text-gray-600')}>
                {replyLabel(q)}
              </span>
            </span>
            {q.type === 'image' && q.mediaUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mediaUrl(q.mediaUrl) ?? q.mediaUrl} alt="" className="h-9 w-9 shrink-0 rounded object-cover" />
            )}
          </button>
        )}
        {m.type === 'audio' && m.mediaUrl ? (
          <AudioMessage
            src={mediaUrl(m.mediaUrl) ?? m.mediaUrl}
            out={mine}
            messageId={m.id}
            nextAudioId={nextAudioId}
            trailing={meta}
          />
        ) : m.type === 'image' && m.mediaUrl ? (
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={mediaUrl(m.mediaUrl) ?? m.mediaUrl}
              alt={m.mediaName ?? 'image'}
              className="rounded-lg max-w-full max-h-80 object-cover"
            />
            <div className="text-right">{meta}</div>
          </div>
        ) : m.type === 'file' && m.mediaUrl ? (
          <a
            href={mediaUrl(m.mediaUrl) ?? m.mediaUrl}
            target="_blank"
            download={m.mediaName ?? undefined}
            rel="noopener noreferrer"
            className={cn('inline-flex items-center gap-2 underline', mine ? 'text-white' : 'text-blue-700')}
          >
            <Paperclip size={14} /> {m.mediaName ?? 'File'}
            {meta}
          </a>
        ) : order ? (
          <div>
            <Link
              href={`/orders/${String(order.number).replace(/[^0-9]/g, '')}`}
              className={cn(
                'flex items-center gap-2.5 rounded-xl border p-2.5',
                mine
                  ? 'border-white/30 bg-white/10 hover:bg-white/20'
                  : 'border-gray-200 bg-gray-50 hover:bg-gray-100',
              )}
            >
              <span
                className={cn(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                  mine ? 'bg-white/20 text-white' : 'bg-green-100 text-green-700',
                )}
              >
                <Package size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold leading-tight">
                  #{String(order.number).replace(/[^0-9]/g, '')}
                  {order.customerName ? ` · ${order.customerName}` : ''}
                </span>
                <span
                  className={cn(
                    'block text-xs leading-tight',
                    mine ? 'text-green-50/90' : 'text-gray-500',
                  )}
                >
                  {[
                    humanizeStatus(order.status),
                    order.total != null
                      ? `${order.currency ? order.currency + ' ' : ''}${Number(order.total).toLocaleString()}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Order'}
                </span>
              </span>
            </Link>
            <div className="text-right">{meta}</div>
          </div>
        ) : chat ? (
          <div>
            <Link
              href={`/inbox/${chat.conversationId}`}
              className={cn(
                'flex items-center gap-2.5 rounded-xl border p-2.5',
                mine
                  ? 'border-white/30 bg-white/10 hover:bg-white/20'
                  : 'border-gray-200 bg-gray-50 hover:bg-gray-100',
              )}
            >
              <span
                className={cn(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                  mine ? 'bg-white/20 text-white' : 'bg-green-100 text-green-700',
                )}
              >
                <MessageSquare size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold leading-tight truncate">
                  {chat.contactName || chat.phone || 'Chat'}
                </span>
                <span
                  className={cn(
                    'block text-xs leading-tight truncate',
                    mine ? 'text-green-50/90' : 'text-gray-500',
                  )}
                >
                  {chat.preview || chat.phone || 'Open conversation'}
                </span>
              </span>
            </Link>
            <div className="text-right">{meta}</div>
          </div>
        ) : (
          <span>
            {m.content}
            {meta}
          </span>
        )}
      </div>
      {!mine && replyBtn}
    </div>
  );
}

function RosterPicker({
  roster,
  onPick,
  onClose,
}: {
  roster: RosterUser[];
  onPick: (u: RosterUser) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const filtered = roster.filter((u) =>
    u.name.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <div className="fixed inset-0 z-50 flex items-stretch sm:items-center sm:justify-center">
      <div className="absolute inset-0 bg-black/40 animate-fade-in" onClick={onClose} aria-hidden />
      <div className="relative bg-white w-full sm:max-w-sm sm:rounded-2xl shadow-xl flex flex-col animate-scale-in max-h-full sm:max-h-[80vh]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
          <h2 className="font-semibold text-gray-900">New message</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="p-3 border-b border-gray-100">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search teammates…"
              className="w-full rounded-lg border border-gray-300 py-2 pl-8 pr-3 text-sm"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-sm text-gray-400">No teammates found.</p>
          ) : (
            filtered.map((u) => (
              <button
                key={u.id}
                onClick={() => onPick(u)}
                className="w-full text-left px-4 py-3 border-b border-gray-50 hover:bg-gray-50 flex items-center gap-3"
              >
                <span className="relative w-9 h-9 rounded-full bg-green-600 text-white flex items-center justify-center font-semibold">
                  {(u.name[0] ?? '?').toUpperCase()}
                  {u.online && (
                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-green-500 ring-2 ring-white" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block font-medium text-gray-900 truncate">{u.name}</span>
                  <span className="block text-xs text-gray-500 capitalize">
                    {u.role} · {u.online ? 'online' : 'offline'}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
