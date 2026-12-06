'use client';

import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { ApiError, setWorkLockNote } from '@/lib/api';
import { checkOut, fmtClock, getMyToday } from '@/lib/attendance';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useMyToday } from '@/components/team/attendance/use-my-today';

const WARN_S = 10 * 60; // banner appears
const URGENT_S = 5 * 60; // turns red, can't be hidden
const FINAL_S = 60; // centre box

const hideKey = (locksAt: string) => `ca_lock_warn_hidden:${locksAt}`;
const mmss = (s: number) => {
  const v = Math.max(0, s);
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
};

/**
 * "Lock app after shift end" countdown. Members whose app lock is on get an
 * amber banner 10 min before the lock (hideable), red from 5 min, and a centre
 * box in the last minute. At 0 it pings the API so the server's 403
 * WORK_HOURS_LOCKED ends the session through the normal path (login page then
 * says when sign-in opens again). Mounted above the navbar in (app)/layout.
 */
export default function AppLockWarning() {
  const a = useMyToday();
  const { logout } = useAuth();
  const toast = useToast();
  const locksAt = a.today?.appLocksAt ?? null;
  const reopens = a.today?.appReopensLabel ?? 'your next shift';
  const [now, setNow] = useState(() => Date.now());
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);

  const lockMs = locksAt ? new Date(locksAt).getTime() : null;
  const left = lockMs == null ? null : Math.ceil((lockMs - now) / 1000);
  const near = left != null && left <= WARN_S + 30;

  // Tick every second only near the lock; otherwise follow the hook's 30 s tick.
  useEffect(() => {
    if (!near) {
      setNow(a.now);
      return;
    }
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [near, a.now]);

  useEffect(() => {
    if (!locksAt) return;
    try {
      setHidden(sessionStorage.getItem(hideKey(locksAt)) === '1');
    } catch {
      setHidden(false);
    }
  }, [locksAt]);

  // Lock reached: let the server end the session (retry until it does).
  const reached = left != null && left <= 0;
  useEffect(() => {
    if (!reached) return;
    const ping = () => void getMyToday().catch(() => undefined);
    const t = setTimeout(ping, 1500);
    const iv = setInterval(ping, 5000);
    return () => {
      clearTimeout(t);
      clearInterval(iv);
    };
  }, [reached]);

  if (!a.tracked || left == null || left > WARN_S || left <= 0) return null;

  const urgent = left <= URGENT_S;
  const final = left <= FINAL_S;
  const open = a.open;
  const lockLabel = fmtClock(locksAt);

  const doCheckOut = async (thenLogout: boolean) => {
    setBusy(true);
    try {
      await checkOut();
      toast.success('Checked out');
      if (thenLogout) await leave();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not check out');
    } finally {
      setBusy(false);
    }
  };
  const leave = async () => {
    setWorkLockNote(`Your shift is over. Sign-in opens at ${reopens}.`);
    await logout();
  };
  const hide = () => {
    setHidden(true);
    try {
      sessionStorage.setItem(hideKey(locksAt!), '1');
    } catch {
      /* private mode */
    }
  };

  return (
    <>
      {(!hidden || urgent) && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            'flex items-center gap-3 border-b px-4 py-2 text-sm font-semibold',
            urgent
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-amber-200 bg-amber-50 text-amber-800',
          )}
        >
          <span className="relative grid h-7 w-7 shrink-0 place-items-center rounded-full bg-current">
            {urgent && (
              <span className="absolute -inset-1 rounded-full border-2 border-current opacity-40 motion-safe:animate-ping" aria-hidden />
            )}
            <Lock className="h-4 w-4 text-white" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 leading-snug">
            The app locks in <b className="tabular-nums">{mmss(left)}</b> (at {lockLabel}) because your shift has ended.
            <span className="block text-xs font-medium opacity-90">
              {open
                ? "You're still checked in. Check out now so today's time is right."
                : `Save anything you're working on. You can sign in again ${reopens}.`}
            </span>
          </span>
          {open && (
            <Button size="sm" onClick={() => void doCheckOut(false)} loading={busy}>
              Check out now
            </Button>
          )}
          {!urgent && (
            <Button size="sm" variant="ghost" onClick={hide}>
              Hide
            </Button>
          )}
        </div>
      )}

      {final && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/45 p-4 animate-fade-in" role="alertdialog" aria-modal="true" aria-label="Your shift is over">
          <div className="w-full max-w-sm rounded-2xl bg-surface p-6 text-center shadow-xl animate-scale-in">
            <div className="text-base font-extrabold text-ink">Your shift is over</div>
            <div className="my-2 text-4xl font-extrabold tabular-nums text-red-600">{mmss(left)}</div>
            <p className="mb-4 text-sm text-muted">
              The app will log you out at {lockLabel}. Finish what you&apos;re typing. You can sign in again{' '}
              <b>{reopens}</b>.
            </p>
            <div className="flex justify-center gap-2">
              {open && (
                <Button onClick={() => void doCheckOut(true)} loading={busy}>
                  Check out &amp; log out
                </Button>
              )}
              <Button variant="secondary" onClick={() => void leave()} disabled={busy}>
                Log out now
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
