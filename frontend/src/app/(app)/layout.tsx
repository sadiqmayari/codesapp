'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { resolveMotion } from '@/lib/motion';
import { CelebrationListener } from '@/components/motion/celebration-listener';
import { useAuth } from '@/context/auth-context';
import { SocketProvider, useSocket } from '@/context/socket-context';
import { SipProvider } from '@/context/sip-context';
import { SoftphoneWidget } from '@/components/softphone/softphone-widget';
import { apiFetch, apiFetchEnvelope } from '@/lib/api';
import { Sidebar } from '@/components/app-shell/sidebar';
import { Navbar } from '@/components/app-shell/navbar';
import { MobileTabBar } from '@/components/app-shell/mobile-tab-bar';
import { NewBottomBar, NewRail } from '@/components/shell-new/frame';
import { AutoCards } from '@/components/shell-new/auto-cards';
import { useDesign } from '@/lib/design';
import { CommandPaletteProvider } from '@/components/app-shell/command-palette';
import { BillingBlocked } from '@/components/billing-blocked';
import { UsageWarningBanner } from '@/components/usage-warning-banner';
import AttendanceAdminToasts from '@/components/attendance-admin-toasts';
import { AssignmentAlerts } from '@/components/inbox/assignment-alerts';
import StockAlertToasts from '@/components/inventory/stock-alert-toasts';
import GrowthRuleAlerts from '@/components/growth/rule-alerts';
import PlanActionAlerts from '@/components/marketing-plan/action-alerts';
import CompetitorAlerts from '@/components/competitors/competitor-alerts';
import AppLockWarning from '@/components/app-lock-warning';
import { InstallAppBanner } from '@/components/install-app-banner';
import { NotificationGate } from '@/components/notification-gate';
import { ModuleNotEnabled } from '@/components/module-not-enabled';
import { blockedModuleFor, hasInbox, hasToday, isOwnerOnlyPath, lockedAccessFor, navAllowed } from '@/components/app-shell/nav-config';
import { playNotification } from '@/lib/notification-sound';
import {
  clearConversationNotification,
  showMessageNotification,
  showDmNotification,
  clearDmNotification,
} from '@/lib/notify';
import { getTeamUnread } from '@/lib/team-chat';
import {
  TeamMessageDrawer,
  type TeamDrawerMessage,
} from '@/components/team-chat/message-drawer';
import { runsGrowth } from '@/lib/roles';
import type { AccountStatus } from '@/lib/crm-types';

function FullScreenSpinner({ label }: { label?: string }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 gap-3">
      <div className="w-10 h-10 border-4 border-green-500 border-t-transparent rounded-full animate-spin" />
      {label && <p className="text-gray-500 text-sm">{label}</p>}
    </div>
  );
}

function dmPreview(m?: { type?: string; content?: string | null }): string {
  if (!m) return 'New message';
  if (m.type === 'audio') return '🎤 Voice message';
  if (m.type === 'image') return '📷 Photo';
  if (m.type === 'file') return '📎 File';
  return m.content?.slice(0, 120) || 'New message';
}

interface OnboardingStatus {
  step: number;
  completed: boolean;
}

/** Short preview line for an OS notification body. */
function messagePreview(msg?: {
  content?: string | null;
  message_type?: string;
}): string {
  switch (msg?.message_type) {
    case 'image':
      return '🖼 Photo';
    case 'video':
      return '🎥 Video';
    case 'audio':
      return '🎤 Voice message';
    case 'document':
      return '📄 Document';
    case 'sticker':
      return 'Sticker';
    default:
      return (msg?.content ?? '').slice(0, 140) || 'New message';
  }
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { on } = useSocket();
  const { user, refreshCompany } = useAuth();
  const meId = user?.id ?? 0;
  // Unread-chat polling + chimes: only roles with the inbox list. Fulfillment
  // opens chats from orders but GET /inbox/conversations 403s for it.
  const inboxRole = hasInbox(user);
  const alertsRole = inboxRole || user?.role === 'fulfillment';
  const blocked = blockedModuleFor(pathname, user?.company?.modules);
  const myRole = user?.role;
  const isAgent = myRole !== 'owner' && myRole !== 'admin';
  // The attendance-only employee is not in the team chat (the API refuses it).
  const noTeamChat = myRole === 'employee';
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Design the super-admin assigned to this workspace (lib/design.ts).
  const newDesign = useDesign() === 'new';
  const [unread, setUnread] = useState(0);
  const [teamUnread, setTeamUnread] = useState(0);
  // In-app bottom-right drawer: shows agents an owner/admin's team-chat message.
  const [teamDrawer, setTeamDrawer] = useState<TeamDrawerMessage[]>([]);
  const dismissDrawer = useCallback(
    (key: string) => setTeamDrawer((cur) => cur.filter((m) => m.key !== key)),
    [],
  );
  // Phase 4.5: highest active usage-warning severity for the navbar pulse chip.
  const [usageSeverity, setUsageSeverity] = useState<
    'warn' | 'critical' | null
  >(null);

  // Default the sidebar open on desktop, closed on mobile. (Effect, not lazy
  // init, to avoid an SSR/client hydration mismatch.)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      setSidebarOpen(window.matchMedia('(min-width: 768px)').matches);
    }
  }, []);

  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  // Authoritative unread-conversation count for the bell + Inbox badge. A single
  // coalesced number (no per-message toast spam). We bump it optimistically for
  // snappiness, then reconcile against the server (debounced) on every relevant
  // event so it never drifts.
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshUnread = useCallback(() => {
    if (!inboxRole) return; // locked roles have no inbox (API would 403)
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      apiFetchEnvelope<unknown[]>('/inbox/conversations', {
        params: { status: 'unread', limit: 1 },
        noOnboardingRedirect: true,
      })
        .then((env) => {
          const total =
            typeof env.meta?.total === 'number'
              ? (env.meta.total as number)
              : Array.isArray(env.data)
                ? env.data.length
                : 0;
          setUnread(total);
        })
        .catch(() => undefined);
    }, 600);
  }, [inboxRole]);

  // Super-admin changed this workspace's module grants → refresh nav live.
  useEffect(() => on('company.modules.updated', () => void refreshCompany()), [on, refreshCompany]);
  // Owner/admin changed a workspace setting (e.g. Animations) → reload company.
  useEffect(() => on('company.updated', () => void refreshCompany()), [on, refreshCompany]);
  // An admin changed MY access (Team → Roles) → reload it live.
  useEffect(
    () =>
      on('access.changed', (p: { userId?: number }) => {
        if (p?.userId === user?.id) void refreshCompany();
      }),
    [on, refreshCompany, user?.id],
  );

  useEffect(() => {
    refreshUnread(); // initial authoritative count
    return () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, [refreshUnread]);

  useEffect(() => {
    const offRecv = on(
      'message.received',
      (p: {
        conversationId?: number;
        contactName?: string;
        message?: { content?: string | null; message_type?: string };
      }) => {
        if (!inboxRole) return;
        // Notify unless the user is LOOKING at that thread (the thread open in
        // a background tab still needs the sound + notification).
        const onThisThread =
          p?.conversationId != null &&
          pathRef.current === `/inbox/${p.conversationId}` &&
          typeof document !== 'undefined' &&
          document.visibilityState === 'visible' &&
          document.hasFocus();
        if (!onThisThread) {
          setUnread((u) => u + 1); // optimistic bump; reconciled below
          // Sound + (when unfocused) a coalesced OS notification. NO in-app
          // toast — the bell count is the single in-app indicator now.
          // One chime per ~2 s across ALL open tabs (a burst with two tabs
          // open used to play ten overlapping sounds).
          try {
            const last = Number(localStorage.getItem('ca_last_chime') || 0);
            if (Date.now() - last > 2000) {
              localStorage.setItem('ca_last_chime', String(Date.now()));
              playNotification();
            }
          } catch {
            playNotification();
          }
          if (
            p?.conversationId != null &&
            typeof document !== 'undefined' &&
            !document.hasFocus()
          ) {
            showMessageNotification({
              conversationId: p.conversationId,
              title: p.contactName || 'New WhatsApp message',
              body: messagePreview(p.message),
            });
          }
        }
        refreshUnread();
      },
    );
    const offRead = on(
      'message.read.bulk',
      (p: { conversationId?: number }) => {
        if (p?.conversationId != null)
          clearConversationNotification(p.conversationId);
        refreshUnread();
      },
    );
    const offUpdated = on('conversation.updated', () => refreshUnread());
    return () => {
      offRecv();
      offRead();
      offUpdated();
    };
  }, [on, refreshUnread, inboxRole]);

  // Unread chats in the tab title and the installed-app badge, so a
  // background tab still says "(3)".
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const apply = () => {
      const base = document.title.replace(/^\(\d+\+?\)\s*/, '');
      document.title = unread > 0 ? `(${unread > 99 ? '99+' : unread}) ${base}` : base;
    };
    apply();
    // Next sets the page title after navigation — re-apply once it has.
    const t = setTimeout(apply, 300);
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (unread > 0) void nav.setAppBadge?.(unread).catch(() => undefined);
    else void nav.clearAppBadge?.().catch(() => undefined);
    return () => clearTimeout(t);
  }, [unread, pathname]);

  // Opening a thread clears its OS notification + running count.
  useEffect(() => {
    const m = pathname.match(/^\/inbox\/(\d+)/);
    if (m) clearConversationNotification(Number(m[1]));
  }, [pathname]);

  // ── Internal team-chat: unread badge + notifications ──
  const refreshTeamUnread = useCallback(() => {
    if (noTeamChat) return;
    getTeamUnread()
      .then((r) => setTeamUnread(r.unread ?? 0))
      .catch(() => undefined);
  }, [noTeamChat]);

  useEffect(() => {
    refreshTeamUnread();
  }, [refreshTeamUnread]);

  useEffect(() => {
    if (noTeamChat) return;
    const offMsg = on(
      'dm.message',
      (p: {
        threadId?: number;
        threadKind?: 'dm' | 'broadcast';
        senderName?: string | null;
        senderRole?: string | null;
        message?: {
          id?: number;
          senderId?: number;
          type?: string;
          content?: string | null;
        };
      }) => {
        if (p?.message && p.message.senderId !== meId) {
          const activeThread =
            typeof window !== 'undefined'
              ? new URLSearchParams(window.location.search).get('t')
              : null;
          const onThisThread =
            p.threadId != null &&
            pathRef.current.startsWith('/team-chat') &&
            activeThread === String(p.threadId);
          if (!onThisThread) {
            playNotification();
            if (
              p.threadId != null &&
              typeof document !== 'undefined' &&
              !document.hasFocus()
            ) {
              showDmNotification({
                threadId: p.threadId,
                title: 'New team message',
                body: dmPreview(p.message),
              });
            }
            // Agents get an in-app bottom-right drawer for owner/admin messages
            // (broadcast announcements or direct pings) so they never miss one.
            const fromPrivileged =
              p.senderRole === 'owner' || p.senderRole === 'admin';
            if (isAgent && fromPrivileged && p.threadId != null) {
              const key = String(
                p.message.id ?? `${p.threadId}-${Date.now()}`,
              );
              setTeamDrawer((cur) => {
                if (cur.some((m) => m.key === key)) return cur;
                const card: TeamDrawerMessage = {
                  key,
                  threadId: p.threadId!,
                  threadKind: p.threadKind === 'broadcast' ? 'broadcast' : 'dm',
                  senderName: p.senderName ?? null,
                  senderRole: p.senderRole ?? null,
                  preview: dmPreview(p.message),
                };
                // Keep at most 3 stacked cards (newest on top).
                return [card, ...cur].slice(0, 3);
              });
            }
          }
        }
        refreshTeamUnread();
      },
    );
    const offRead = on('dm.read', () => refreshTeamUnread());
    return () => {
      offMsg();
      offRead();
    };
  }, [on, meId, isAgent, noTeamChat, refreshTeamUnread]);

  // Opening a team chat clears its OS notification.
  useEffect(() => {
    if (pathname.startsWith('/team-chat') && typeof window !== 'undefined') {
      const t = new URLSearchParams(window.location.search).get('t');
      if (t) clearDmNotification(Number(t));
    }
  }, [pathname]);

  return (
    // 100dvh (dynamic viewport) not h-screen/100vh: on mobile, 100vh includes
    // the area behind the browser's address bar, which pushed the chat
    // composer below the visible screen. dvh tracks the *visible* viewport so
    // the composer stays pinned on-screen and only the message list scrolls.
    <CommandPaletteProvider>
    <div className={`h-[100dvh] overflow-hidden flex bg-gray-50 ${newDesign ? 'nf-shell' : ''}`}>
      {newDesign ? (
        <NewRail unread={unread} teamUnread={teamUnread} />
      ) : (
        <Sidebar
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          unread={unread}
          teamUnread={teamUnread}
        />
      )}
      <div className="flex-1 flex flex-col min-w-0">
        <NotificationGate />
        <InstallAppBanner />
        {inboxRole && <UsageWarningBanner onTopSeverityChange={setUsageSeverity} />}
        {user?.agencySession && (
          <div className="bg-violet-600 px-4 py-1.5 text-center text-xs font-semibold text-white">
            Agency session · {user.agencySession.agencyName ?? 'Your agency'} — billing, the team and saved credentials can’t be changed here.
          </div>
        )}
        {user?.access?.settings.viewOnly && (
          <div className="bg-violet-50 px-4 py-1.5 text-center text-xs font-semibold text-violet-800 dark:bg-violet-950/40 dark:text-violet-200">
            View only — you can see everything but your role can’t change, send or delete.
          </div>
        )}
        <AttendanceAdminToasts />
        {alertsRole && <AssignmentAlerts />}
        {(user?.role === 'owner' || user?.role === 'admin') && user?.company?.modules?.inventory && <StockAlertToasts />}
        {runsGrowth(user?.role) && user?.company?.modules?.growth && <GrowthRuleAlerts />}
        {user?.company?.modules?.marketing_plan && <PlanActionAlerts />}
        {runsGrowth(user?.role) && user?.company?.modules?.competitor_intel && <CompetitorAlerts />}
        <AppLockWarning />
        {/* New design, phone, inside a chat: the chat owns the whole screen
            (its own header has Back); the top bar returns on every other page. */}
        <div className={newDesign && /^\/inbox\/[^/]+/.test(pathname) ? 'hidden md:block' : undefined}>
          <Navbar
            onToggleSidebar={() => setSidebarOpen((o) => !o)}
            unread={unread}
            usageSeverity={usageSeverity}
            newFrame={newDesign}
          />
        </div>
        {/* overflow-x-hidden: mobile safety net so no page can push content off
            the side ("navbars/tabs out of page"). Every real horizontal scroll
            surface (tables, tab bars) uses its own inner overflow-x-auto. */}
        <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
          <PageEnter pathname={pathname}>
            {blocked ? <ModuleNotEnabled label={blocked.label} /> : children}
          </PageEnter>
        </main>
        {newDesign ? (
          <><AutoCards /><NewBottomBar unread={unread} teamUnread={teamUnread} /></>
        ) : (
          <MobileTabBar
            onMore={() => setSidebarOpen(true)}
            unread={unread}
            teamUnread={teamUnread}
          />
        )}
      </div>
      <TeamMessageDrawer messages={teamDrawer} onDismiss={dismissDrawer} />
      <CelebrationListener />
      <SoftphoneWidget />
    </div>
    </CommandPaletteProvider>
  );
}

/**
 * Motion system: a short fade-up when moving to another SECTION (inbox →
 * orders…). Played with the Web Animations API on a stable wrapper — never a
 * `key` — so the page tree (inbox list, socket, drafts) is never remounted,
 * and switching chats / orders inside a section doesn't animate.
 */
// Sections whose sub-routes are a "switch the open item" (chat threads),
// not a new page — moving between them must never animate the content.
const NO_SUB_ANIM = new Set(['inbox', 'team-chat']);

/**
 * The page's content blocks (header, tiles row, cards, table…) found by
 * walking down single-child wrappers until a level has 2+ children. Only
 * blocks near the top of the screen are returned (the rest are off-screen).
 */
function pageBlocks(root: HTMLElement): HTMLElement[] {
  let el: Element = root;
  for (let depth = 0; depth < 6; depth++) {
    const kids = Array.from(el.children).filter(
      (c): c is HTMLElement => c instanceof HTMLElement && c.offsetParent !== null,
    );
    if (kids.length >= 2) {
      const limit = window.innerHeight + 80;
      return kids.filter((k) => k.getBoundingClientRect().top < limit).slice(0, 8);
    }
    if (kids.length !== 1) return [];
    el = kids[0];
  }
  return [];
}

function PageEnter({ pathname, children }: { pathname: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef<string | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = pathname;
    if (before === pathname) return;
    const section = pathname.split('/')[1] ?? '';
    const sameSection = before !== null && (before.split('/')[1] ?? '') === section;
    if (sameSection && NO_SUB_ANIM.has(section)) return;
    // Inbox / team chat keep their perf-tuned shells still on first load too.
    if (before === null && NO_SUB_ANIM.has(section)) return;
    const el = ref.current;
    const level = resolveMotion();
    if (!el || level === 'off' || typeof el.animate !== 'function') return;
    const easing = 'cubic-bezier(.2,.8,.2,1)';
    // Content blocks rise in one after another (new page or first load);
    // the wrapper itself only fades, so a section's header + sliding tab
    // marker don't jump when moving between its pages.
    const raf = requestAnimationFrame(() => {
      let blocks = pageBlocks(el);
      // Same section: keep its header + tab bar still (the tab marker is
      // already sliding) — only the page content below them moves.
      if (sameSection) {
        blocks = blocks.filter(
          (b) => !b.matches('nav,header') && !b.querySelector('nav,[role="tablist"],[aria-current="page"]'),
        );
      }
      if (level === 'full' && blocks.length >= 1) {
        blocks.forEach((b, i) =>
          b.animate(
            [
              { opacity: 0, transform: 'translateY(10px)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 260, delay: i * 45, easing, fill: 'backwards' },
          ),
        );
      } else {
        el.animate([{ opacity: sameSection ? 0.35 : 0 }, { opacity: 1 }], {
          duration: sameSection ? 180 : 220,
          easing,
        });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [pathname]);
  return (
    <div ref={ref} className="h-full">
      {children}
    </div>
  );
}

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [gateState, setGateState] = useState<
    'checking' | 'ok' | 'redirecting'
  >('checking');
  const [billing, setBilling] = useState<
    'checking' | 'ok' | AccountStatus
  >('checking');

  // Auth gate: AuthProvider attempts a silent refresh on mount.
  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  // Billing gate: /billing/account-status is JWT-only (not TenantGuard'd)
  // so it still answers for a company suspended for non-payment. Takes
  // precedence over the onboarding gate. Fail-open on error.
  useEffect(() => {
    if (loading || !user) return;
    let cancelled = false;
    setBilling('checking');
    apiFetch<AccountStatus>('/billing/account-status', {
      noOnboardingRedirect: true,
    })
      .then((s) => {
        if (cancelled) return;
        setBilling(s.suspendedForBilling ? s : 'ok');
      })
      .catch(() => {
        if (!cancelled) setBilling('ok'); // fail-open: never trap the user
      });
    return () => {
      cancelled = true;
    };
  }, [loading, user]);

  // Onboarding gate. Runs ONCE after auth + the billing gate clear — NOT on
  // every navigation. The old version listed `pathname` in its deps and reset
  // gateState to 'checking' on every URL change, which made AppLayout return a
  // full-screen spinner and UNMOUNT the whole shell — including the live socket
  // and the conversation list — on every chat open. That caused the per-chat
  // "Reconnecting" flash, the flicker, and the Unread filter snapping back to
  // "All". `pathnameRef` lets the single check read the current path without
  // re-triggering; `onboardingCheckedRef` ensures it gates only once per
  // session so navigating between chats never tears the shell down.
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const onboardingCheckedRef = useRef(false);

  // Locked roles (finance, fulfillment, content/PR/creative, uploaders, member,
  // hr_manager) never onboard and are kept on their allow-list. ONE rule from
  // nav-config `lockedAccessFor` — sidebar, palette and tab bar use the same file.
  const locked = lockedAccessFor(user?.role);
  const isLockedRole = !!locked;
  // New design only: every person has a Today screen at /dashboard (legacy keeps
  // these roles on their own module, exactly as before).
  const todayForAll = useDesign() === 'new';
  useEffect(() => {
    if (loading || !user || !locked) return;
    onboardingCheckedRef.current = true;
    setGateState('ok');
    const p = pathnameRef.current;
    if (!locked.allowed(p) && !(todayForAll && p === '/dashboard' && hasToday(user.role))) router.replace(locked.home);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user, isLockedRole, pathname, todayForAll]);

  // Agents (full-nav, not locked) are still kept off owner/admin-only screens.
  useEffect(() => {
    if (loading || !user || user.role !== 'agent') return;
    if (isOwnerOnlyPath(pathnameRef.current)) router.replace('/dashboard');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user, pathname]);

  // Roles & access v2: a full-nav person whose role lacks a section's right is
  // sent to their home (e.g. Order desk → orders; Manager off Billing). A chat
  // opened from an order (/inbox/<id>) stays reachable.
  useEffect(() => {
    if (loading || !user || locked || !user.access) return;
    const p = pathnameRef.current;
    const home = user.access.settings.home || '/dashboard';
    if (p === '/dashboard' && user.access.templateKey === 'order_desk') {
      if (!todayForAll) router.replace(home);
      return;
    }
    const top = '/' + (p.split('/')[1] ?? '');
    if (top === '/inbox' && p !== '/inbox') return;
    if (!navAllowed(user, top)) router.replace(home === p ? '/dashboard' : home);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user, pathname, todayForAll]);

  useEffect(() => {
    if (loading || !user || billing !== 'ok') return;
    if (isLockedRole) {
      onboardingCheckedRef.current = true;
      setGateState('ok');
      return;
    }
    if (onboardingCheckedRef.current) return; // gate only once per session
    let cancelled = false;
    setGateState('checking');
    apiFetch<OnboardingStatus>('/onboarding/status', {
      noOnboardingRedirect: true,
    })
      .then((s) => {
        if (cancelled) return;
        onboardingCheckedRef.current = true;
        // Incomplete → queue the redirect, but still flip to 'ok' so the
        // /onboarding page (also under this layout) can render instead of
        // staying stuck on the spinner.
        if (!s.completed && pathnameRef.current !== '/onboarding') {
          router.replace('/onboarding');
        }
        setGateState('ok');
      })
      .catch(() => {
        if (cancelled) return;
        onboardingCheckedRef.current = true;
        setGateState('ok'); // fail-open: don't trap the user
      });
    return () => {
      cancelled = true;
    };
  }, [loading, user, billing, router]);

  if (loading) return <FullScreenSpinner label="Loading…" />;
  if (!user) return <FullScreenSpinner label="Redirecting to sign in…" />;
  if (billing === 'checking')
    return <FullScreenSpinner label="Checking account…" />;
  if (billing !== 'ok') return <BillingBlocked status={billing} />;
  if (gateState !== 'ok')
    return <FullScreenSpinner label="Checking workspace…" />;

  return (
    <SocketProvider>
      <SipProvider>
        <Shell>{children}</Shell>
      </SipProvider>
    </SocketProvider>
  );
}
