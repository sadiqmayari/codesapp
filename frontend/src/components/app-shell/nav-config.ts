'use client';

import {
  Send,
  Calculator,
  CalendarCheck,
  LayoutDashboard,
  MessagesSquare,
  MessageCircle,
  MessageSquareText,
  Users,
  FileText,
  Megaphone,
  Bot,
  ShoppingBag,
  Webhook,
  BarChart3,
  TrendingUp,
  FlaskConical,
  Radar,
  Target,
  Trophy,
  CreditCard,
  LifeBuoy,
  Settings,
  Wallet,
  Clapperboard,
  Sparkles,
  Boxes,
  PackageCheck,
} from 'lucide-react';
import type { AuthUser } from '@/context/auth-context';
import { can } from '@/lib/access';

export interface NavItem {
  href: string;
  label: string;
  icon: React.ElementType;
  /** Live count rendered as a badge (inbox unread, team unread). */
  badgeKey?: 'unread' | 'teamUnread';
}

export interface NavSection {
  /** null = no heading (locked roles get one flat list). */
  title: string | null;
  items: NavItem[];
}

const TEAM: NavItem = {
  href: '/team-chat',
  label: 'Team',
  icon: MessageCircle,
  badgeKey: 'teamUnread',
};
export const SETTINGS_ITEM: NavItem = {
  href: '/settings',
  label: 'Settings',
  icon: Settings,
};

/**
 * SINGLE source of truth for the app navigation (sidebar, command palette,
 * mobile tab bar). Role gating mirrors the route allow-lists in
 * `(app)/layout.tsx` — a locked role only ever sees its home module + Team
 * (+ Settings, appended by consumers). Keep the two in sync.
 */
export function buildNav(user: AuthUser | null): NavSection[] {
  const role = user?.role;
  const flat = (items: NavItem[]): NavSection[] => [{ title: null, items }];

  const mods = user?.company?.modules ?? null;
  // A module the super-admin hasn't granted is hidden. `null` (old /auth/me) = show.
  const has = (k: string) => (mods ? mods[k] === true : true);

  // Performance hub (module `leaderboard`): every per-person number in one place.
  const perf: NavItem[] = has('leaderboard') ? [{ href: '/performance', label: 'Performance', icon: Trophy }] : [];
  if (role === 'hr_manager') return flat([TEAM, ...perf]);
  // Attendance only: same page, without the team chat.
  if (role === 'employee') return flat([{ href: '/team-chat', label: 'Attendance', icon: CalendarCheck }]);
  // Scorecard + learnings (module `marketing_plan`): the whole marketing team.
  const mplan: NavItem[] = has('growth') && mods?.marketing_plan === true ? [{ href: '/marketing-plan', label: 'Marketing plan', icon: Target }] : [];
  if (role === 'marketer')
    return flat([
      { href: '/growth', label: 'Growth', icon: TrendingUp },
      ...mplan,
      ...(has('growth_lab') ? [{ href: '/growth-lab', label: 'Growth Lab', icon: FlaskConical }] : []),
      ...(has('competitor_intel') ? [{ href: '/competitors', label: 'Competitors', icon: Radar }] : []),
      TEAM,
    ]);
  // Warehouse floor work (counts, transfers, receiving POs) when the tenant runs inventory.
  const stock: NavItem[] =
    user?.company?.inventoryEnabled && has('inventory') ? [{ href: '/inventory/counts', label: 'Stock', icon: Boxes }] : [];
  if (role === 'member')
    return flat([TEAM, ...(has('pack') ? [{ href: '/orders/pack', label: 'Pack station', icon: PackageCheck }] : []), ...stock, ...perf]);
  if (role === 'finance')
    return flat([{ href: '/finance', label: 'Finance', icon: Wallet }, TEAM]);
  if (role === 'fulfillment')
    return flat([{ href: '/orders', label: 'Orders', icon: ShoppingBag }, ...stock, ...perf, TEAM]);
  const posts: NavItem[] = has('social_publish') ? [{ href: '/content/posts', label: 'Posts', icon: Send }] : [];
  if (role === 'content_manager')
    return flat([
      { href: '/content', label: 'Content', icon: Clapperboard },
      ...posts,
      ...mplan,
      TEAM,
    ]);
  if (role === 'pr_manager')
    return flat([{ href: '/pr', label: 'PR', icon: Sparkles }, ...mplan, TEAM]);
  if (role === 'creative_executive' || role === 'social_media_executive')
    return flat([
      { href: '/content', label: 'Content', icon: Clapperboard },
      ...posts,
      { href: '/pr', label: 'PR', icon: Sparkles },
      ...mplan,
      TEAM,
    ]);
  if (role === 'videographer' || role === 'graphic_designer')
    return flat([
      { href: '/content', label: 'My tasks', icon: Clapperboard },
      ...mplan,
      TEAM,
    ]);

  const isOwnerAdmin = role === 'owner' || role === 'admin';
  // Content/PR/Inventory in the main nav are owner/admin only.
  const contentEnabled = !!user?.company?.contentEnabled && isOwnerAdmin;
  const prEnabled = !!user?.company?.prEnabled && isOwnerAdmin;
  const inventoryEnabled = !!user?.company?.inventoryEnabled && isOwnerAdmin;

  const sections: NavSection[] = [
    {
      title: 'Conversations',
      items: [
        { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
        {
          href: '/inbox',
          label: 'Inbox',
          icon: MessagesSquare,
          badgeKey: 'unread',
        },
        TEAM,
        { href: '/contacts', label: 'Contacts', icon: Users },
        ...(has('social_comments') ? [{ href: '/comments', label: 'Comments', icon: MessageSquareText }] : []),
      ],
    },
    {
      title: 'Commerce',
      items: [
        { href: '/orders', label: 'Orders', icon: ShoppingBag },
        ...(inventoryEnabled
          ? [{ href: '/inventory', label: 'Inventory', icon: Boxes }]
          : []),
        ...(has('tickets') ? [{ href: '/tickets', label: 'Tickets', icon: LifeBuoy }] : []),
      ],
    },
    {
      title: 'Growth',
      items: [
        ...(isOwnerAdmin && has('growth') ? [{ href: '/growth', label: 'Growth', icon: TrendingUp }] : []),
        ...(isOwnerAdmin ? mplan : []),
        ...(isOwnerAdmin && has('growth_lab') ? [{ href: '/growth-lab', label: 'Growth Lab', icon: FlaskConical }] : []),
        ...(isOwnerAdmin && has('competitor_intel') ? [{ href: '/competitors', label: 'Competitors', icon: Radar }] : []),
        { href: '/templates', label: 'Templates', icon: FileText },
        { href: '/broadcasts', label: 'Broadcasts', icon: Megaphone },
        { href: '/bots', label: 'Bots', icon: Bot },
        ...(contentEnabled
          ? [{ href: '/content', label: 'Content', icon: Clapperboard }]
          : []),
        ...(isOwnerAdmin ? posts : []),
        ...(prEnabled ? [{ href: '/pr', label: 'PR', icon: Sparkles }] : []),
      ],
    },
    {
      title: 'Insights',
      items: [
        ...(isOwnerAdmin ? [{ href: '/analytics', label: 'Analytics', icon: BarChart3 }] : []),
        ...(isOwnerAdmin && has('pnl') ? [{ href: '/pnl', label: 'Profit & loss', icon: Calculator }] : []),
        ...perf,
      ],
    },
    {
      title: 'Workspace',
      items: [
        ...(isOwnerAdmin
          ? [
              { href: '/webhooks', label: 'Webhooks', icon: Webhook },
              { href: '/billing', label: 'Billing', icon: CreditCard },
            ]
          : []),
      ],
    },
  ];
  // Roles & access v2: hide what this person's role can't use (server enforces too).
  return sections
    .map((sec) => ({ ...sec, items: sec.items.filter((it) => navAllowed(user, it.href)) }))
    .filter((sec) => sec.items.length > 0);
}

/** Permission(s) a full-nav item needs (any of). Unlisted = open. */
const NAV_PERMS: Record<string, string[]> = {
  '/inbox': ['chats.pool', 'chats.all'],
  '/contacts': ['chats.pool', 'chats.all', 'contacts.manage'],
  '/comments': ['chats.pool', 'chats.all'],
  '/orders': ['orders.create', 'orders.confirm', 'orders.book', 'orders.dispatch', 'money.view'],
  '/tickets': ['tickets.work', 'chats.all'],
  '/broadcasts': ['broadcasts.send', 'chats.all'],
  '/growth': ['growth.view'],
  '/growth-lab': ['growth.view'],
  '/marketing-plan': ['growth.view'],
  '/competitors': ['growth.view'],
  '/analytics': ['money.view'],
  '/pnl': ['pnl.view'],
  '/inventory': ['stock.manage'],
  '/webhooks': ['settings.manage'],
  '/billing': ['billing.manage'],
};
export function navAllowed(user: AuthUser | null, href: string): boolean {
  const need = NAV_PERMS[href];
  return !need || can(user, ...need);
}

/** Flattened nav (+ Settings) — for the palette and the mobile tab bar. */
export function flatNav(user: AuthUser | null): NavItem[] {
  return [...buildNav(user).flatMap((s) => s.items), SETTINGS_ITEM];
}

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Roles that get the WhatsApp inbox (palette chat/contact search). */
export function hasInbox(user: AuthUser | null): boolean {
  const r = user?.role;
  return r === 'owner' || r === 'admin' || r === 'agent';
}

// ── Role → route access (the ONE rule; (app)/layout.tsx enforces it) ────────

/** Paths every role may reach: own account settings + Team (chat, attendance). */
const SELF_SERVICE_PREFIXES = ['/settings', '/team-chat'];
const under = (p: string, b: string) => p === b || p.startsWith(`${b}/`);
export function isSelfServicePath(p: string): boolean {
  return SELF_SERVICE_PREFIXES.some((b) => under(p, b));
}

// Orders subpages the fulfillment role must NOT reach (money aggregates).
const FULFILLMENT_BLOCKED_ORDER_PATHS = [
  '/orders/analytics',
  '/orders/agent',
  '/orders/agents',
  '/orders/attribution',
  '/orders/abandoned',
];

/** The Performance hub — fulfillment, member and HR reach it too (own views). */
const perfPath = (p: string) => under(p, '/performance');

/** Owner/admin-only screens (company money, settings of record). The agent
 *  role is a full-nav role, so it isn't in `lockedAccessFor`; this keeps a
 *  typed URL from landing an agent on a page whose API would only 403. */
const OWNER_ONLY_PATHS = [
  '/analytics',
  '/pnl',
  '/growth',
  '/growth-lab',
  '/marketing-plan',
  '/competitors',
  '/orders/analytics',
  '/orders/agents',
  '/orders/attribution',
  '/billing',
  '/webhooks',
  '/finance',
  '/ad-report',
];
export function isOwnerOnlyPath(p: string): boolean {
  return OWNER_ONLY_PATHS.some((b) => under(p, b));
}

export interface LockedAccess {
  /** Where a blocked path redirects. */
  home: string;
  allowed: (path: string) => boolean;
}

/**
 * Locked roles: their home + allow-list. `null` = a full-nav role (owner,
 * admin, agent) that goes through the normal onboarding gate.
 */
/** Inventory screens the warehouse roles (fulfillment, member) may open. */
export const WAREHOUSE_INVENTORY_PATHS = ['/inventory/counts', '/inventory/transfers', '/inventory/purchase-orders'];

export function lockedAccessFor(role: string | undefined): LockedAccess | null {
  const self = (p: string) => isSelfServicePath(p);
  const warehouse = (p: string) => WAREHOUSE_INVENTORY_PATHS.some((w) => under(p, w)) && !under(p, '/inventory/purchase-orders/new');
  switch (role) {
    case 'finance':
      return { home: '/finance', allowed: (p) => self(p) || under(p, '/finance') };
    case 'fulfillment':
      return {
        home: '/orders',
        allowed: (p) =>
          self(p) ||
          warehouse(p) ||
          perfPath(p) ||
          (under(p, '/orders') && !FULFILLMENT_BLOCKED_ORDER_PATHS.some((b) => under(p, b))),
      };
    case 'content_manager':
    case 'videographer':
    case 'graphic_designer':
      return { home: '/content', allowed: (p) => self(p) || under(p, '/content') || under(p, '/marketing-plan') };
    case 'pr_manager':
      return { home: '/pr', allowed: (p) => self(p) || under(p, '/pr') || under(p, '/marketing-plan') };
    case 'creative_executive':
    case 'social_media_executive':
      return { home: '/content', allowed: (p) => self(p) || under(p, '/content') || under(p, '/pr') || under(p, '/marketing-plan') };
    case 'member':
      // Warehouse packers are often members.
      return { home: '/team-chat', allowed: (p) => self(p) || p === '/orders/pack' || warehouse(p) || perfPath(p) };
    case 'employee':
      return { home: '/team-chat?view=attendance', allowed: self };
    case 'marketer':
      return { home: '/growth', allowed: (p) => self(p) || under(p, '/growth') || under(p, '/marketing-plan') || under(p, '/growth-lab') || under(p, '/competitors') };
    case 'hr_manager':
      return { home: '/team-chat', allowed: (p) => self(p) || perfPath(p) };
    default:
      return null;
  }
}

/** New design: these two open straight on their one job, not on a Today screen. */
export function hasToday(role: string | undefined): boolean {
  return role !== 'employee' && role !== 'marketer';
}

/** Route prefix → the super-admin module grant it needs. */
export const MODULE_ROUTES: { prefix: string; module: string; label: string }[] = [
  { prefix: '/growth-lab', module: 'growth_lab', label: 'Growth Lab' },
  { prefix: '/marketing-plan', module: 'marketing_plan', label: 'Marketing plan' },
  { prefix: '/competitors', module: 'competitor_intel', label: 'Competitor intel' },
  { prefix: '/growth', module: 'growth', label: 'Growth' },
  { prefix: '/inventory', module: 'inventory', label: 'Inventory' },
  { prefix: '/content/posts', module: 'social_publish', label: 'Facebook & Instagram posts' },
  { prefix: '/content', module: 'content', label: 'Content' },
  { prefix: '/pr', module: 'pr', label: 'PR' },
  { prefix: '/leaderboard', module: 'leaderboard', label: 'Performance' },
  { prefix: '/performance', module: 'leaderboard', label: 'Performance' },
  { prefix: '/tickets', module: 'tickets', label: 'Tickets' },
  { prefix: '/comments', module: 'social_comments', label: 'Social comments' },
  { prefix: '/orders/pack', module: 'pack', label: 'Pack station' },
  { prefix: '/pnl', module: 'pnl', label: 'Profit & loss' },
];

/** The module a path needs that this workspace hasn't been granted, if any. */
export function blockedModuleFor(
  path: string,
  modules: Record<string, boolean> | null | undefined,
): { module: string; label: string } | null {
  if (!modules) return null;
  const hit = MODULE_ROUTES.find((r) => under(path, r.prefix));
  if (!hit || modules[hit.module] === true) return null;
  return { module: hit.module, label: hit.label };
}
