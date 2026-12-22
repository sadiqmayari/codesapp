'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, MessageCircle, RefreshCw } from 'lucide-react';
import type { useToast } from '@/components/toast';
import { DrawerChatPanel } from '@/components/orders/drawer-chat-panel';
import { useSocket } from '@/context/socket-context';
import { ApiError } from '@/lib/api';
import { cn, fmtDateTime } from '@/lib/utils';
import { PrChat, SUBMISSION_STATUS_META, listPrChats } from '@/lib/pr';
import { useDesign } from '@/lib/design';
import { PrChatsNew } from '@/components/new/marketing/pr-new';

/**
 * WhatsApp chats with creators who confirmed their application with the code.
 * PR staff see the chats assigned to them; owners/admins see every PR chat.
 * Opens the same embedded thread the order drawer uses.
 */
export function PrChats({ toast }: { toast: ReturnType<typeof useToast> }) {
  const { on } = useSocket();
  const [rows, setRows] = useState<PrChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<PrChat | null>(null);
  const isNew = useDesign() === 'new';

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        setRows(await listPrChats());
      } catch (e) {
        if (!silent) toast.error(e instanceof ApiError ? e.userMessage : 'Failed to load chats');
      } finally {
        setLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    load();
  }, [load]);

  // A new creator confirmed, or one of my chats got a message.
  useEffect(() => {
    const offs = [
      on('pr.updated', () => void load(true)),
      on('message.received', () => void load(true)),
      on('conversation.assigned', () => void load(true)),
    ];
    return () => offs.forEach((off) => off?.());
  }, [on, load]);

  if (isNew)
    return (
      <div className="nk-stack">
        <PrChatsNew rows={rows} loading={loading} onOpen={setOpen} onRefresh={() => load()} />
        {open && (
          <ChatSheet
            conversationId={open.conversationId}
            title={open.influencerName}
            onClose={() => {
              setOpen(null);
              void load(true);
            }}
          />
        )}
      </div>
    );

  if (loading) {
    return (
      <div className="flex justify-center py-16 text-gray-400">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center mb-3">
        <p className="text-sm text-gray-500">
          Creators who confirmed with their WhatsApp code. Reply here; the AI stays off on these chats.
        </p>
        <button
          onClick={() => load()}
          className="ml-auto p-2 rounded-lg text-gray-500 hover:bg-gray-100"
          aria-label="Refresh"
        >
          <RefreshCw size={15} />
        </button>
      </div>
      {rows.length === 0 ? (
        <div className="text-center py-16 text-gray-500">
          <MessageCircle className="mx-auto mb-3 text-gray-300" size={40} />
          <p>No creator chats yet.</p>
          <p className="text-xs text-gray-400 mt-1">
            They appear when a creator sends their code on WhatsApp.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white overflow-hidden">
          {rows.map((r) => (
            <button
              key={r.conversationId}
              onClick={() => setOpen(r)}
              className="w-full text-left px-4 py-3 hover:bg-gray-50 flex items-start gap-3"
            >
              <div className="h-9 w-9 rounded-full bg-emerald-100 text-emerald-700 grid place-items-center shrink-0">
                <MessageCircle size={16} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={cn('font-medium', r.unread > 0 && 'font-semibold')}>{r.influencerName}</span>
                  {r.campaign && (
                    <span className="text-xs px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600">
                      {r.campaign.name}
                    </span>
                  )}
                  <span className={cn('text-xs px-1.5 py-0.5 rounded-full', SUBMISSION_STATUS_META[r.status]?.cls)}>
                    {SUBMISSION_STATUS_META[r.status]?.label ?? r.status}
                  </span>
                  {r.unread > 0 && (
                    <span className="text-xs px-1.5 py-0.5 rounded-full bg-emerald-600 text-white">{r.unread}</span>
                  )}
                </div>
                <p className="text-sm text-gray-500 truncate mt-0.5">{r.lastMessage ?? ''}</p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {r.phone ? `+${r.phone}` : ''}
                  {r.assignedTo ? ` · ${r.assignedTo.name}` : ' · Not assigned'}
                  {r.lastMessageAt ? ` · ${fmtDateTime(r.lastMessageAt)}` : ''}
                  {!r.windowOpen ? ' · 24h window closed' : ''}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      {open && (
        <ChatSheet
          conversationId={open.conversationId}
          title={open.influencerName}
          onClose={() => {
            setOpen(null);
            void load(true);
          }}
        />
      )}
    </div>
  );
}

/** The creator's WhatsApp chat in a side panel (PR staff see only their own). */
export function ChatSheet({
  conversationId,
  title,
  onClose,
}: {
  conversationId: number;
  title: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[85] flex justify-end" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/30 animate-fade-in" onClick={onClose} />
      <div className="relative w-full max-w-md h-[100dvh] bg-white shadow-xl animate-slide-in-right flex flex-col">
        <DrawerChatPanel conversationId={conversationId} title={title} onBack={onClose} />
      </div>
    </div>
  );
}
