'use client';

import { seesAttendance } from '@/lib/roles';
import {
  Banknote,
  Boxes,
  Calculator,
  CalendarCheck,
  ClipboardList,
  FlaskConical,
  Home,
  type LucideIcon,
  Megaphone,
  MessageCircle,
  Package,
  PackageCheck,
  Receipt,
  ScanLine,
  Search,
  Send,
  Settings,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Trophy,
  Truck,
  Undo2,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import type { AuthUser } from '@/context/auth-context';
import { blockedModuleFor, flatNav, hasToday, isOwnerOnlyPath, lockedAccessFor } from '@/components/app-shell/nav-config';
import { can as hasRight } from '@/lib/access';

/**
 * The new design's menu: six places, each with its sections, mapped onto the
 * app's real routes. WHO may open a route is still decided by nav-config
 * (`flatNav`, `lockedAccessFor`, module grants) — this file only groups.
 */
export interface PlaceItem {
  label: string;
  href: string;
  /** Owner/admin only (a board view that hides itself for others). */
  priv?: boolean;
  badge?: 'unread' | 'teamUnread';
}
export interface Place {
  key: string;
  label: string;
  icon: LucideIcon;
  items: PlaceItem[];
}

const BOARD = '/orders/fulfillment';
const PLACES: Place[] = [
  {
    key: 'chats',
    label: 'Chats',
    icon: MessageCircle,
    items: [
      { label: 'Customers', href: '/inbox', badge: 'unread' },
      { label: 'Team chat', href: '/team-chat', badge: 'teamUnread' },
      { label: 'Comments', href: '/comments' },
      { label: 'Contacts', href: '/contacts' },
      { label: 'Chat report', href: '/analytics' },
    ],
  },
  {
    key: 'orders',
    label: 'Orders',
    icon: Package,
    items: [
      { label: 'All orders', href: BOARD },
      { label: 'Dispatch', href: `${BOARD}?view=dispatch` },
      { label: 'Pack', href: '/orders/pack' },
      { label: 'Returns', href: '/orders/returns' },
      { label: 'Tickets', href: '/tickets' },
      { label: 'Stock', href: '/inventory' },
      { label: 'Stock counts', href: '/inventory/counts' },
      { label: 'Carts', href: '/orders/abandoned' },
      { label: 'Replacements', href: `${BOARD}?view=replacements` },
      { label: 'Needs review', href: '/orders/review', priv: true },
    ],
  },
  {
    key: 'money',
    label: 'Money',
    icon: Banknote,
    items: [
      { label: 'Courier cash', href: `${BOARD}?view=payments`, priv: true },
      { label: 'Payouts', href: '/finance' },
      { label: 'Profit and loss', href: '/pnl' },
      { label: 'Expenses', href: '/pnl/expenses' },
      { label: 'Order report', href: '/orders/analytics' },
      { label: 'Your plan', href: '/billing' },
    ],
  },
  {
    key: 'marketing',
    label: 'Marketing',
    icon: Megaphone,
    items: [
      { label: 'Ads', href: '/growth' },
      { label: 'Marketing plan', href: '/marketing-plan' },
      { label: 'Growth Lab', href: '/growth-lab' },
      { label: 'Competitors', href: '/competitors' },
      { label: 'Broadcasts', href: '/broadcasts' },
      { label: 'Templates', href: '/templates' },
      { label: 'Bots', href: '/bots' },
      { label: 'Content', href: '/content' },
      { label: 'Posts', href: '/content/posts' },
      { label: 'PR', href: '/pr' },
    ],
  },
  {
    key: 'team',
    label: 'Team',
    icon: Users,
    items: [
      { label: 'Attendance', href: '/team-chat?view=attendance' },
      { label: 'Performance', href: '/performance' },
      { label: 'People', href: '/settings/team' },
      { label: 'Roles', href: '/settings/roles' },
    ],
  },
  {
    key: 'setup',
    label: 'Settings',
    icon: Settings,
    // One entry: the settings pages carry their own list (webhooks sits under Integrations).
    items: [{ label: 'All settings', href: '/settings' }],
  },
];

const pathOf = (href: string) => href.split('?')[0];
const under = (p: string, b: string) => p === b || p.startsWith(`${b}/`);

/** Can this person open this route? One rule, built on nav-config. */
export function reachFor(user: AuthUser | null): (href: string, priv?: boolean) => boolean {
  const nav = flatNav(user).map((n) => n.href);
  const locked = lockedAccessFor(user?.role);
  const isPriv = user?.role === 'owner' || user?.role === 'admin';
  const mods = user?.company?.modules;
  return (href, priv) => {
    const p = pathOf(href);
    if (priv && !isPriv) return false;
    // Today: every person has one in the new design (this file is new-design only).
    if (p === '/dashboard') return !!user && hasToday(user.role);
    // The attendance-only employee has the page without the chat.
    if (href === '/team-chat' && user?.role === 'employee') return false;
    // Team settings: owner/admin, plus HR for the people list.
    if (p === '/settings/team') return isPriv || user?.role === 'hr_manager';
    if (p === '/settings/roles') return isPriv;
    // Attendance lives on the Team chat page (always open), so who sees it is checked here.
    if (href.includes('view=attendance') && !seesAttendance(user)) return false;
    if (blockedModuleFor(p, mods)) return false;
    if (locked) return locked.allowed(p) && (p.startsWith('/settings') || nav.some((h) => under(p, h) || under(h, p)));
    if (!isPriv && isOwnerOnlyPath(p)) return false;
    return nav.some((h) => under(p, h));
  };
}

export function placesFor(user: AuthUser | null): Place[] {
  const can = reachFor(user);
  return PLACES.map((pl) => ({ ...pl, items: pl.items.filter((it) => can(it.href, it.priv)) })).filter(
    (pl) => pl.items.length > 0,
  );
}

/** The place the current page belongs to (longest matching route wins). */
export function placeOfPath(
  places: Place[],
  pathname: string,
  search?: URLSearchParams | null,
): { place: Place; item: PlaceItem } | null {
  let best: { place: Place; item: PlaceItem; len: number } | null = null;
  for (const place of places)
    for (const item of place.items) {
      const p = pathOf(item.href);
      const q = item.href.split('?')[1];
      if (q) {
        // A view of a page (Courier cash, Dispatch, Attendance): same page AND the same view.
        if (!search || pathname !== p) continue;
        let same = true;
        new URLSearchParams(q).forEach((v, k) => {
          if (search.get(k) !== v) same = false;
        });
        if (same && (!best || p.length + 0.5 > best.len)) best = { place, item, len: p.length + 0.5 };
        continue;
      }
      if (under(pathname, p) && (!best || p.length > best.len)) best = { place, item, len: p.length };
    }
  // Webhooks opens from Settings, Integrations.
  if (!best && under(pathname, '/webhooks')) {
    const place = places.find((x) => x.key === 'setup');
    if (place) return { place, item: { label: 'Webhooks', href: '/webhooks' } };
  }
  // The finance page is the money board for people who reach it without a menu entry of its own.
  if (!best && under(pathname, '/finance')) {
    const place = places.find((x) => x.key === 'money');
    if (place) return { place, item: { label: 'Payouts', href: '/finance' } };
  }
  if (!best && under(pathname, '/orders')) {
    const place = places.find((x) => x.key === 'orders');
    if (place) return { place, item: place.items[0] };
  }
  return best;
}

// ── Bottom bar: who you are decides the five slots ─────────────────────────

export interface BarTab {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: 'unread' | 'teamUnread';
  /** Place this tab stands for (lights up for every page of that place). */
  place?: string;
}
export interface BarSpec {
  /** Up to two tabs left of the middle button, up to one right of it. */
  left: BarTab[];
  right: BarTab[];
  /** Middle button: "+" opens the New sheet, or a scan screen for floor roles. */
  mid: { kind: 'plus' } | { kind: 'scan'; href: string };
}

const T = {
  today: { label: 'Today', href: '/dashboard', icon: Home },
  chats: { label: 'Chats', href: '/inbox', icon: MessageCircle, badge: 'unread', place: 'chats' },
  orders: { label: 'Orders', href: BOARD, icon: Package, place: 'orders' },
  dispatch: { label: 'Orders', href: BOARD, icon: Truck, place: 'orders' },
  loads: { label: 'Dispatch', href: `${BOARD}?view=dispatch`, icon: Truck },
  returns: { label: 'Returns', href: '/orders/returns', icon: Undo2 },
  tickets: { label: 'Tickets', href: '/tickets', icon: ClipboardList },
  pack: { label: 'Pack', href: '/orders/pack', icon: PackageCheck },
  stock: { label: 'Stock', href: '/inventory/counts', icon: Boxes },
  team: { label: 'Team', href: '/team-chat', icon: Users, badge: 'teamUnread' },
  payouts: { label: 'Payouts', href: '/finance', icon: Wallet },
  board: { label: 'Board', href: '/content', icon: ClipboardList },
  pr: { label: 'PR', href: '/pr', icon: Sparkles },
  ads: { label: 'Ads', href: '/growth', icon: TrendingUp },
  lab: { label: 'Growth Lab', href: '/growth-lab', icon: FlaskConical },
  perf: { label: 'Results', href: '/performance', icon: Trophy },
} satisfies Record<string, BarTab>;

export function barFor(user: AuthUser | null): BarSpec {
  const can = reachFor(user);
  const role = user?.role;
  const tpl = user?.access?.templateKey;
  const pick = (list: BarTab[], n: number) => list.filter((t) => can(t.href)).slice(0, n);

  // Attendance only: one page (the bar shows on it too), Menu for their own settings.
  if (role === 'employee')
    return { left: [{ label: 'Attendance', href: '/team-chat', icon: CalendarCheck }], right: [], mid: { kind: 'plus' } };

  let order: BarTab[];
  let mid: BarSpec['mid'] = { kind: 'plus' };
  if (role === 'member') {
    order = [T.pack, T.stock, T.team, T.perf];
    if (can('/orders/pack')) mid = { kind: 'scan', href: '/orders/pack' };
  } else if (role === 'fulfillment') {
    order = [T.today, T.dispatch, T.returns, T.team];
    mid = { kind: 'scan', href: `${BOARD}/receive` };
  } else if (role === 'finance') order = [T.today, T.payouts, T.team];
  else if (role === 'hr_manager') order = [T.today, T.team, T.perf];
  else if (role === 'marketer') order = [T.ads, T.lab, T.team];
  else if (lockedAccessFor(role)) order = [T.today, T.board, T.pr, T.team];
  else if (tpl === 'order_desk')
    order = [T.today, T.orders, hasRight(user, 'orders.dispatch') ? T.loads : T.tickets, T.tickets, T.team];
  else order = [T.today, T.chats, T.orders, T.team, T.perf];

  const tabs = pick(order, 3);
  return { left: tabs.slice(0, 2), right: tabs.slice(2, 3), mid };
}

// ── "+" sheet: quick starts this person can really use ─────────────────────

export interface CreateItem {
  label: string;
  hint: string;
  icon: LucideIcon;
  /** A route, or 'search' to open the search box. */
  to: string;
  priv?: boolean;
}
const CREATE: CreateItem[] = [
  { label: 'Search', hint: 'Order, customer, page', icon: Search, to: 'search' },
  { label: 'Order', hint: 'For any customer', icon: ShoppingBag, to: `${BOARD}?create=1` },
  { label: 'Scan a return', hint: 'Receive a parcel back', icon: ScanLine, to: `${BOARD}/receive` },
  { label: 'Pack', hint: 'Scan and pack', icon: PackageCheck, to: '/orders/pack' },
  { label: 'Broadcast', hint: 'Message many', icon: Send, to: '/broadcasts/new' },
  { label: 'Expense', hint: 'Add a bill', icon: Receipt, to: '/pnl/expenses' },
  { label: 'Person', hint: 'Add to the team', icon: UserPlus, to: '/settings/team' },
  { label: 'Product', hint: 'Add to your stores', icon: Boxes, to: '/inventory/products/new' },
  { label: 'Ad campaign', hint: 'Meta, Google, TikTok', icon: Megaphone, to: '/growth/campaigns/new' },
  { label: 'Profit check', hint: 'This month so far', icon: Calculator, to: '/pnl' },
];
export function createFor(user: AuthUser | null): CreateItem[] {
  const can = reachFor(user);
  return CREATE.filter((c) => c.to === 'search' || can(c.to, c.priv)).slice(0, 8);
}
