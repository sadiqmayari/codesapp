'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';
import { AnimatePresence, m } from 'framer-motion';
import { cn } from '@/lib/utils';
import { fade, scaleIn, slideUp } from '@/lib/motion';

const isSm = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(min-width: 640px)').matches;

/**
 * Generic modal. Full-screen on narrow viewports, centered card on >=sm.
 * Tailwind only, rendered in place (NOT portalled: callers wrap it in <form>s and
 * outside-click containers that rely on DOM ancestry).
 * Motion: backdrop fades, card scales in (slides up full-screen on phones) and
 * animates OUT before unmounting — callers just flip `open`.
 */
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'md' | 'lg' | 'xl';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <m.div
          key="modal"
          initial="hidden"
          animate="shown"
          exit="exit"
          data-ui="modal-wrap"
          className="fixed inset-0 z-[90] flex items-stretch sm:items-center sm:justify-center"
        >
          <m.div
            variants={fade}
            className="absolute inset-0 bg-black/50"
            onClick={onClose}
            aria-hidden
          />
          <m.div
            variants={isSm() ? scaleIn : slideUp}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            data-ui="modal"
            className={cn(
              'relative bg-white w-full flex flex-col shadow-xl',
              'h-full sm:h-auto sm:max-h-[90dvh] sm:rounded-2xl',
              size === 'md' && 'sm:max-w-lg',
              size === 'lg' && 'sm:max-w-2xl',
              size === 'xl' && 'sm:max-w-4xl',
            )}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 shrink-0">
              <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="text-gray-400 hover:text-gray-600"
              >
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer && (
              <div data-ui="modal-foot" className="px-5 py-4 border-t border-gray-200 flex justify-end gap-2 shrink-0">
                {footer}
              </div>
            )}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="press px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={cn(
              'press px-4 py-2 text-sm rounded-lg text-white font-medium disabled:opacity-50',
              danger
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-green-600 hover:bg-green-700',
            )}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm text-gray-600">{message}</p>
    </Modal>
  );
}
