import type { Access as Access2 } from '@/lib/access';
import type { LucideIcon } from 'lucide-react';
import {
  Boxes,
  KeyRound,
  User,
  Lock,
  Bell,
  Building2,
  Users,
  MapPin,
  Trophy,
  Clock,
  CreditCard,
  MessageCircle,
  MessagesSquare,
  ShoppingBag,
  BadgeCheck,
  ShoppingCart,
  Send,
  Truck,
  Sparkles,
  BookOpen,
  Plug,
  UserRound,
  Wand2,
  Headphones,
  Bot,
  BarChart3,
  LifeBuoy,
  ShieldCheck,
} from 'lucide-react';

/**
 * Settings information architecture — the ONE source of truth for the
 * Settings sub-nav, the `/settings/[section]` route allow-list, settings
 * search and the role gating. Every setting lives in exactly one section.
 *
 * `roles`:
 *   'all'      → every signed-in member (own account only)
 *   'manage'   → owner/admin
 *   'kb'       → owner/admin + agent (knowledge base)
 *   'hr'       → owner/admin + hr_manager (team members, attendance)
 *   'routing'  → owner/admin + anyone with the `couriers.routing` right
 *                (Dispatch lead: courier on/off + city → courier, no logins)
 * `href` (instead of a section) = a shortcut to a setting that lives on
 * another page; rendered with a ↗ marker.
 */
export type SettingsSectionId =
  | 'profile'
  | 'security'
  | 'notifications'
  | 'general'
  | 'team'
  | 'roles'
  | 'tracking'
  | 'competition'
  | 'whatsapp'
  | 'facebook-instagram'
  | 'stores'
  | 'confirmation'
  | 'abandoned'
  | 'delivery'
  | 'couriers'
  | 'ai'
  | 'ai-profile'
  | 'ai-skills'
  | 'ai-handoff'
  | 'ai-playground'
  | 'ai-performance'
  | 'knowledge'
  | 'inventory'
  | 'tickets'
  | 'integrations'
  | 'sending-api';

type Access = 'all' | 'manage' | 'kb' | 'hr' | 'routing';

export interface SettingsNavItem {
  id: SettingsSectionId | string;
  label: string;
  icon: LucideIcon;
  access: Access;
  /** Hidden unless the workspace has this module. */
  module?: string;
  /** Extra words for settings search. */
  keywords: string;
  /** External shortcut — navigates away from Settings. */
  href?: string;
}

export interface SettingsNavGroup {
  label: string;
  items: SettingsNavItem[];
}

export const SETTINGS_NAV: SettingsNavGroup[] = [
  {
    label: 'Your account',
    items: [
      { id: 'profile', label: 'Profile', icon: User, access: 'all', keywords: 'name email role' },
      { id: 'security', label: 'Security', icon: Lock, access: 'all', keywords: 'password two-factor 2fa authenticator totp' },
      { id: 'notifications', label: 'Notifications', icon: Bell, access: 'all', keywords: 'sound tone desktop alerts' },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { id: 'general', label: 'General', icon: Building2, access: 'manage', keywords: 'branding logo company timezone clock' },
      { id: 'team', label: 'Team', icon: Users, access: 'hr', keywords: 'members people add member invite role rights suspend reassign delete agents shift salary pay allowances timing person' },
      { id: 'roles', label: 'Roles & access', icon: ShieldCheck, access: 'manage', keywords: 'roles library permissions view only manager order desk dispatch suggestions custom role see app as' },
      { id: 'attendance', label: 'Attendance & payroll', icon: Clock, access: 'hr', keywords: 'attendance payroll company shift policy leave holidays check-in commission auto-checkout office wifi', href: '/team-chat?view=attendance&tab=settings' },
      { id: 'tracking', label: 'Tracking page', icon: MapPin, access: 'manage', keywords: 'public tracking link handle' },
      { id: 'competition', label: 'Competition', icon: Trophy, access: 'manage', keywords: 'leaderboard points badges speed bonus gamification' },
      { id: 'billing', label: 'Billing & plan', icon: CreditCard, access: 'manage', keywords: 'billing invoices plan subscription usage', href: '/billing' },
    ],
  },
  {
    label: 'Channels',
    items: [
      { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle, access: 'manage', keywords: 'numbers meta webhook verify token waba calling sip phone' },
      { id: 'facebook-instagram', label: 'Facebook & Instagram', icon: MessagesSquare, access: 'manage', keywords: 'messenger instagram dm direct messages page comments meta facebook' },
      { id: 'tickets', label: 'Tickets', icon: LifeBuoy, access: 'manage', keywords: 'support tickets complaints sla overdue auto close acknowledgement replacement re-ship message' },
    ],
  },
  {
    label: 'Commerce',
    items: [
      { id: 'stores', label: 'Stores', icon: ShoppingBag, access: 'manage', keywords: 'shopify woocommerce connected store token api version cancelled voided' },
      { id: 'confirmation', label: 'Order confirmation', icon: BadgeCheck, access: 'manage', keywords: 'confirm cancel template tags pending decision window' },
      { id: 'abandoned', label: 'Abandoned carts', icon: ShoppingCart, access: 'manage', keywords: 'abandoned cart recovery checkout webhooks sequence' },
      { id: 'delivery', label: 'Delivery updates', icon: Send, access: 'manage', keywords: 'delivery notifications shipped out for delivery delivered attempted failed cancelled' },
      { id: 'couriers', label: 'Couriers', icon: Truck, access: 'routing', keywords: 'courier trax leopards postex rocket mnp rapidxpk tcs dex daraz city mapping sync shipper advice' },
      { id: 'inventory', label: 'Inventory', icon: Boxes, access: 'manage', keywords: 'inventory stock locations warehouse backorder low stock reorder returns restock shared pool' },
    ],
  },
  {
    label: 'AI',
    items: [
      { id: 'ai', label: 'AI assistant', icon: Sparkles, access: 'manage', keywords: 'copilot auto reply auto order quality photos voice notes cap usage' },
      { id: 'ai-profile', label: 'Profile & persona', icon: UserRound, access: 'manage', keywords: 'industry pack persona name tone language currency country payment bank brand store' },
      { id: 'ai-skills', label: 'Skills', icon: Wand2, access: 'manage', keywords: 'skills orders bookings appointments reservations leads capture tools' },
      { id: 'ai-handoff', label: 'Handoff & hours', icon: Headphones, access: 'manage', keywords: 'handoff human agent business hours away message off hours resume' },
      { id: 'knowledge', label: 'Knowledge base', icon: BookOpen, access: 'kb', keywords: 'faq policies products sync knowledge website pdf import' },
      { id: 'ai-playground', label: 'Playground', icon: Bot, access: 'manage', keywords: 'test try chat simulate playground' },
      { id: 'ai-performance', label: 'Performance', icon: BarChart3, access: 'manage', keywords: 'performance metrics handoffs feedback cost results' },
    ],
  },
  {
    label: 'Connect',
    items: [
      { id: 'integrations', label: 'Integrations', icon: Plug, access: 'manage', keywords: 'meta ads google drive outbound webhooks growth' },
      { id: 'sending-api', label: 'Sending API', icon: KeyRound, access: 'manage', module: 'send_api', keywords: 'api key secret developer otp one-time code website app send template endpoint' },
    ],
  },
];

/** Roles with the full Settings (everything). */
export function canManageSettings(role: string | undefined): boolean {
  return role === 'owner' || role === 'admin';
}

/** Who is looking (role + resolved access + module grants from /auth/me). */
export interface SettingsViewer {
  role?: string;
  access?: Access2 | null;
  company?: { modules?: Record<string, boolean> | null } | null;
}

export function canAccess(item: Pick<SettingsNavItem, 'access' | 'module'>, viewer: SettingsViewer | null | undefined): boolean {
  if (item.module && viewer?.company?.modules?.[item.module] !== true) return false;
  const role = viewer?.role;
  if (item.access === 'all') return true;
  if (canManageSettings(role)) return true;
  if (item.access === 'kb') return role === 'agent';
  if (item.access === 'hr') return role === 'hr_manager';
  if (item.access === 'routing') {
    const mods = viewer?.company?.modules;
    if (mods && mods.couriers !== true) return false;
    return !!viewer?.access?.permissions.includes('couriers.routing');
  }
  return false;
}

/** Nav groups filtered to what the viewer may open (empty groups dropped). */
export function settingsNavFor(viewer: SettingsViewer | null | undefined): SettingsNavGroup[] {
  return SETTINGS_NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => canAccess(i, viewer)),
  })).filter((g) => g.items.length > 0);
}

export function findSection(id: string): SettingsNavItem | undefined {
  for (const g of SETTINGS_NAV) {
    const hit = g.items.find((i) => i.id === id && !i.href);
    if (hit) return hit;
  }
  return undefined;
}

export function defaultSectionFor(role: string | undefined): SettingsSectionId {
  return canManageSettings(role) ? 'general' : 'profile';
}

/** Old `/settings?tab=` values → new sections (keeps existing deep links working). */
export const LEGACY_TAB_MAP: Record<string, SettingsSectionId> = {
  whatsapp: 'whatsapp',
  team: 'team',
  shopify: 'stores',
  courier: 'couriers',
  ai: 'ai',
  'meta-ads': 'integrations',
  competition: 'competition',
  security: 'security',
  profile: 'profile',
};
