'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { cn } from '@/lib/utils';
import { EASE } from '@/lib/motion';

type ToastKind = 'success' | 'error' | 'info';
/** Optional inline action (e.g. Undo). Clicking it runs `onClick` and closes the toast. */
export interface ToastAction {
  label: string;
  onClick: () => void;
}
export interface ToastOptions {
  action?: ToastAction;
}
interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  action?: ToastAction;
}

interface ToastApi {
  success: (m: string, opts?: ToastOptions) => void;
  error: (m: string, opts?: ToastOptions) => void;
  info: (m: string, opts?: ToastOptions) => void;
}

const ToastCtx = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const push = useCallback((kind: ToastKind, message: string, opts?: ToastOptions) => {
    const id = ++seq.current;
    setItems((cur) => [...cur, { id, kind, message, action: opts?.action }]);
    setTimeout(() => {
      setItems((cur) => cur.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  // MUST be stable: an unstable context value re-creates every consumer's
  // useCallback/useEffect deps and causes infinite fetch/render loops
  // (e.g. dashboard analytics). `push` is already stable.
  const api: ToastApi = useMemo(
    () => ({
      success: (m: string, o?: ToastOptions) => push('success', m, o),
      error: (m: string, o?: ToastOptions) => push('error', m, o),
      info: (m: string, o?: ToastOptions) => push('info', m, o),
    }),
    [push],
  );

  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] sm:w-auto">
        <AnimatePresence initial={false}>
        {items.map((t) => (
          <m.div
            key={t.id}
            layout
            initial={{ opacity: 0, x: 28, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1, transition: { duration: 0.24, ease: EASE.springy } }}
            exit={{ opacity: 0, x: 16, transition: { duration: 0.16, ease: EASE.in } }}
            role="status"
            className={cn(
              'flex items-center gap-3 rounded-lg px-4 py-3 text-sm shadow-lg border',
              t.kind === 'success' &&
                'bg-green-50 border-green-200 text-green-800',
              t.kind === 'error' && 'bg-red-50 border-red-200 text-red-800',
              t.kind === 'info' && 'bg-gray-900 border-gray-700 text-white',
            )}
          >
            <span className="min-w-0 flex-1">{t.message}</span>
            {t.action && (
              <button
                type="button"
                onClick={() => {
                  t.action?.onClick();
                  setItems((cur) => cur.filter((x) => x.id !== t.id));
                }}
                className="-my-1 shrink-0 rounded-md px-2.5 py-1.5 text-sm font-bold underline-offset-2 hover:underline focus-visible:underline"
              >
                {t.action.label}
              </button>
            )}
          </m.div>
        ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
