/**
 * Roles & access v2 — the ONE place that says what a person can do.
 * Pure + unit-tested (access.spec.ts). Frontend twin: frontend/src/lib/access.ts.
 *
 * A person = one ROLE TEMPLATE (built-in below, or a tenant's custom role
 * copied from one) + per-person EXTRA rights + REMOVED rights.
 * `baseRole` keeps every existing `@Roles(...)` guard working: a template
 * acts as that legacy role on routes that don't check a permission yet.
 * Routes that DO differ inside one base role use `@Can('perm')`.
 */

export type Perm =
  // chats & customers
  | 'chats.pool' // the inbox list: shared pool + assigned to me
  | 'chats.all' // everyone's chats
  | 'contacts.manage' // export / merge / import / delete
  | 'broadcasts.send'
  // orders
  | 'orders.create'
  | 'orders.confirm' // confirm, call, fix address, cancel, no response
  | 'orders.book' // book with a courier, cancel a booking, labels
  | 'orders.dispatch' // loadsheets, dispatch lists
  | 'orders.returns' // receive returns at the warehouse
  | 'orders.pack'
  | 'orders.mark_paid'
  // money
  | 'money.view' // company sales / COD / revenue totals
  | 'finance.statements' // courier + PayFast statements, settle COD
  | 'pnl.view'
  // stock
  | 'stock.count'
  | 'stock.manage'
  // team
  | 'team.manage'
  | 'attendance.manage'
  | 'payroll.manage'
  | 'performance.view' // own numbers + leaderboard
  | 'performance.team' // everyone's numbers, coach, heatmap
  | 'performance.manage' // contests, targets
  // marketing & setup
  | 'growth.view'
  | 'growth.manage'
  | 'growth.profit' // product cost + profit inside Growth
  | 'content.work' // assigned content tasks
  | 'content.manage'
  | 'pr.manage'
  | 'tickets.work'
  | 'settings.manage'
  | 'couriers.routing' // city → courier defaults + courier on/off (no credentials)
  | 'billing.manage';

export interface PermDef {
  key: Perm;
  group: 'Chats & customers' | 'Orders' | 'Money' | 'Stock' | 'Team' | 'Marketing & setup';
  label: string;
  hint: string;
}

export const PERMISSIONS: PermDef[] = [
  { key: 'chats.pool', group: 'Chats & customers', label: 'Inbox (shared pool)', hint: 'Unassigned chats + chats assigned to them' },
  { key: 'chats.all', group: 'Chats & customers', label: 'Everyone’s chats', hint: 'See and reassign every chat' },
  { key: 'contacts.manage', group: 'Chats & customers', label: 'Manage contacts', hint: 'Export, merge, import, delete' },
  { key: 'broadcasts.send', group: 'Chats & customers', label: 'Send broadcasts', hint: 'Bulk template messages' },
  { key: 'tickets.work', group: 'Chats & customers', label: 'Support tickets', hint: 'Open and work tickets' },
  { key: 'orders.create', group: 'Orders', label: 'Create orders', hint: 'From chats or the order form' },
  { key: 'orders.confirm', group: 'Orders', label: 'Confirm orders', hint: 'Confirm, call, fix address, cancel' },
  { key: 'orders.book', group: 'Orders', label: 'Book parcels', hint: 'Book with a courier, cancel a booking, labels' },
  { key: 'orders.dispatch', group: 'Orders', label: 'Dispatch', hint: 'Loadsheets and dispatch lists' },
  { key: 'orders.returns', group: 'Orders', label: 'Receive returns', hint: 'Scan returns back in' },
  { key: 'orders.pack', group: 'Orders', label: 'Pack parcels', hint: 'Pack station' },
  { key: 'couriers.routing', group: 'Orders', label: 'Courier routing', hint: 'Pick the courier per city and turn couriers on/off. No courier logins or keys.' },
  { key: 'orders.mark_paid', group: 'Orders', label: 'Mark orders paid', hint: 'Record a payment on an order' },
  { key: 'money.view', group: 'Money', label: 'See company money', hint: 'Sales totals, COD, revenue. Own sales are always visible.' },
  { key: 'finance.statements', group: 'Money', label: 'Statements & payments', hint: 'Courier + PayFast statements, settle COD' },
  { key: 'pnl.view', group: 'Money', label: 'Profit & loss', hint: 'P&L and expenses' },
  { key: 'stock.count', group: 'Stock', label: 'Stock counts', hint: 'Counts, transfers, receiving' },
  { key: 'stock.manage', group: 'Stock', label: 'Manage inventory', hint: 'Products, costs, purchase orders' },
  { key: 'team.manage', group: 'Team', label: 'Manage team', hint: 'Add people, roles, access' },
  { key: 'attendance.manage', group: 'Team', label: 'Attendance', hint: 'Approve leave, edit days, shifts' },
  { key: 'payroll.manage', group: 'Team', label: 'Payroll & commission', hint: 'Salaries, payroll, commission plans' },
  { key: 'performance.view', group: 'Team', label: 'My performance', hint: 'Own numbers + leaderboard' },
  { key: 'performance.team', group: 'Team', label: 'Team performance', hint: 'Everyone’s numbers, coaching' },
  { key: 'performance.manage', group: 'Team', label: 'Contests & targets', hint: 'Create contests, set targets' },
  { key: 'growth.view', group: 'Marketing & setup', label: 'Growth reports', hint: 'Ads, campaigns, attribution' },
  { key: 'growth.manage', group: 'Marketing & setup', label: 'Manage ads', hint: 'Edit budgets, create ads' },
  { key: 'growth.profit', group: 'Marketing & setup', label: 'Profit in Growth', hint: 'For the performance marketer: show product cost and profit too. Owner and admins always see it.' },
  { key: 'content.work', group: 'Marketing & setup', label: 'Content tasks', hint: 'Assigned content uploads' },
  { key: 'content.manage', group: 'Marketing & setup', label: 'Content & posts', hint: 'Plan content, publish posts' },
  { key: 'pr.manage', group: 'Marketing & setup', label: 'PR', hint: 'Influencers and PR packages' },
  { key: 'settings.manage', group: 'Marketing & setup', label: 'Settings', hint: 'Stores, couriers, WhatsApp, AI' },
  { key: 'billing.manage', group: 'Marketing & setup', label: 'Billing', hint: 'Plan and invoices' },
];

export const ALL_PERMS = PERMISSIONS.map((p) => p.key);
export const isPerm = (k: unknown): k is Perm => typeof k === 'string' && (ALL_PERMS as string[]).includes(k);

/** Legacy roles (users.role) — the base every template acts as. */
export type BaseRole =
  | 'owner' | 'admin' | 'agent' | 'fulfillment' | 'finance' | 'hr_manager' | 'member'
  | 'content_manager' | 'pr_manager' | 'creative_executive' | 'social_media_executive'
  | 'videographer' | 'graphic_designer' | 'employee' | 'marketer';

export interface TemplateSettings {
  /** Performance board the person competes on. */
  board: 'sales' | 'ops' | 'none';
  /** Shown on leaderboards (owner/admin/manager run the team, not compete). */
  ranked: boolean;
  /** Read everything, change nothing (server blocks every write). */
  viewOnly: boolean;
  /** Where the app opens after login. */
  home: string;
  /** Highest manual discount % on an order (null = no limit — the default; set per role/person). */
  discountMax: number | null;
  /** Two-step sign-in code required. */
  require2fa: boolean;
  /** Attendance defaults (each person can override). */
  tracked: boolean;
  lockAfterShift: boolean;
}

export interface RoleTemplate {
  key: string;
  name: string;
  description: string;
  baseRole: BaseRole;
  permissions: Perm[];
  settings: TemplateSettings;
}

const S = (o: Partial<TemplateSettings>): TemplateSettings => ({
  board: 'none', ranked: false, viewOnly: false, home: '/dashboard', discountMax: null,
  require2fa: false, tracked: true, lockAfterShift: true, ...o,
});
// Admin keeps billing (same as before v2); only extras/custom roles can't grant it.
const EVERYTHING = [...ALL_PERMS];

export const TEMPLATES: RoleTemplate[] = [
  { key: 'owner', name: 'Owner', baseRole: 'owner', description: 'Everything, plus billing and ownership. Never locked out.', permissions: [...ALL_PERMS], settings: S({ discountMax: null, require2fa: true, tracked: false, lockAfterShift: false }) },
  { key: 'admin', name: 'Admin', baseRole: 'admin', description: 'Runs the workspace day to day: everything except changing the owner.', permissions: [...EVERYTHING], settings: S({ discountMax: null, require2fa: true, lockAfterShift: false }) },
  {
    key: 'manager', name: 'Manager (view only)', baseRole: 'admin', description: 'Sees everything, including money and reports. Cannot change, send, book or delete anything.',
    permissions: ['chats.all', 'money.view', 'pnl.view', 'performance.view', 'performance.team', 'growth.view', 'growth.profit'],
    settings: S({ viewOnly: true, require2fa: true, lockAfterShift: false }),
  },
  {
    key: 'sales_agent', name: 'Chat sales agent', baseRole: 'agent', description: 'Sells on WhatsApp: shared chat pool, creates and confirms orders, own sales and commission.',
    permissions: ['chats.pool', 'tickets.work', 'orders.create', 'orders.confirm', 'performance.view'],
    settings: S({ board: 'sales', ranked: true, home: '/inbox' }),
  },
  {
    key: 'order_desk', name: 'Order desk', baseRole: 'agent', description: 'Calls customers to confirm, fixes addresses, cancels and books parcels. Opens a chat only from an order.',
    permissions: ['orders.create', 'orders.confirm', 'orders.book', 'tickets.work', 'performance.view'],
    settings: S({ board: 'sales', ranked: true, home: '/orders/fulfillment' }),
  },
  {
    key: 'dispatch_lead', name: 'Dispatch lead', baseRole: 'fulfillment', description: 'Books, makes loadsheets, receives returns, runs packing, picks the courier per city. No money, team or courier logins.',
    permissions: ['orders.confirm', 'orders.book', 'orders.dispatch', 'orders.returns', 'orders.pack', 'couriers.routing', 'stock.count', 'performance.view'],
    settings: S({ board: 'ops', ranked: true, home: '/orders/fulfillment' }),
  },
  {
    key: 'packer', name: 'Warehouse packer', baseRole: 'member', description: 'Packs at the pack station, scans returns back in, counts stock.',
    permissions: ['orders.pack', 'orders.returns', 'stock.count', 'performance.view'],
    settings: S({ board: 'ops', ranked: true, home: '/orders/pack' }),
  },
  {
    key: 'finance', name: 'Finance', baseRole: 'finance', description: 'Courier + PayFast statements, settles COD, reads P&L. Cannot book or cancel parcels.',
    permissions: ['finance.statements', 'orders.mark_paid', 'money.view', 'pnl.view'],
    settings: S({ home: '/finance', require2fa: true }),
  },
  {
    key: 'hr', name: 'HR', baseRole: 'hr_manager', description: 'Attendance, leave, payroll and commission plans. Never sees admins’ or own pay.',
    permissions: ['attendance.manage', 'payroll.manage', 'performance.view', 'performance.manage'],
    settings: S({ home: '/team-chat?view=attendance', require2fa: true, lockAfterShift: false }),
  },
  {
    key: 'content_lead', name: 'Content lead', baseRole: 'content_manager', description: 'Plans content and assigns uploads, publishes posts.',
    permissions: ['content.work', 'content.manage'],
    settings: S({ home: '/content' }),
  },
  {
    key: 'creative', name: 'Creative (content + PR + posts)', baseRole: 'creative_executive', description: 'Content, PR packages and Facebook/Instagram posts.',
    permissions: ['content.work', 'content.manage', 'pr.manage'],
    settings: S({ home: '/content' }),
  },
  {
    key: 'pr', name: 'PR', baseRole: 'pr_manager', description: 'Influencers and PR packages.',
    permissions: ['pr.manage'],
    settings: S({ home: '/pr' }),
  },
  {
    key: 'uploader', name: 'Uploader', baseRole: 'videographer', description: 'Sees only the content tasks given to them and uploads files.',
    permissions: ['content.work'],
    settings: S({ home: '/content' }),
  },
  {
    key: 'marketer', name: 'Performance marketer', baseRole: 'marketer', description: 'Runs the ads: Growth, Growth Lab and Competitors. Creates ads and changes budgets. No chats, orders, product cost or profit.',
    permissions: ['growth.view', 'growth.manage'],
    settings: S({ home: '/growth', require2fa: true, lockAfterShift: false }),
  },
  {
    key: 'employee', name: 'Employee', baseRole: 'employee', description: 'Attendance only: checks in and out, asks for leave, sees own payslips. No team chat, no business data.',
    permissions: [],
    settings: S({ home: '/team-chat?view=attendance' }),
  },
];

const BY_KEY = new Map(TEMPLATES.map((t) => [t.key, t]));
export const templateByKey = (k: string | null | undefined) => (k ? BY_KEY.get(k) : undefined);

/** The template a legacy role starts on (no role_template set). */
export function defaultTemplateKey(role: string): string {
  switch (role) {
    case 'owner': return 'owner';
    case 'admin': return 'admin';
    case 'agent': return 'sales_agent';
    case 'fulfillment': return 'dispatch_lead';
    case 'member': return 'packer';
    case 'finance': return 'finance';
    case 'hr_manager': return 'hr';
    case 'content_manager': return 'content_lead';
    case 'creative_executive':
    case 'social_media_executive': return 'creative';
    case 'pr_manager': return 'pr';
    case 'videographer':
    case 'graphic_designer': return 'uploader';
    case 'employee': return 'employee';
    case 'marketer': return 'marketer';
    default: return 'sales_agent';
  }
}

export interface PermOverrides {
  add?: string[];
  remove?: string[];
  /** Per-person setting overrides (board, discountMax, tracked, lockAfterShift). */
  settings?: Partial<Pick<TemplateSettings, 'board' | 'discountMax' | 'tracked' | 'lockAfterShift'>>;
}

export interface CustomRoleRow {
  id: number;
  name: string;
  base_template: string;
  permissions: unknown;
  settings: unknown;
}

export interface Access {
  templateKey: string;
  templateName: string;
  baseRole: BaseRole;
  permissions: Perm[];
  settings: TemplateSettings;
  added: Perm[];
  removed: Perm[];
}

const cleanPerms = (v: unknown): Perm[] =>
  Array.isArray(v) ? Array.from(new Set(v.filter(isPerm))) : [];

export function parseOverrides(v: unknown): PermOverrides {
  let o: unknown = v;
  if (typeof v === 'string') {
    try {
      o = JSON.parse(v);
    } catch {
      o = null;
    }
  }
  if (!o || typeof o !== 'object') return {};
  const r = o as Record<string, unknown>;
  const s = (r.settings && typeof r.settings === 'object' ? r.settings : {}) as Record<string, unknown>;
  const settings: PermOverrides['settings'] = {};
  if (s.board === 'sales' || s.board === 'ops' || s.board === 'none') settings.board = s.board;
  if (s.discountMax === null || (typeof s.discountMax === 'number' && s.discountMax >= 0 && s.discountMax <= 100)) settings.discountMax = s.discountMax as number | null;
  if (typeof s.tracked === 'boolean') settings.tracked = s.tracked;
  if (typeof s.lockAfterShift === 'boolean') settings.lockAfterShift = s.lockAfterShift;
  return { add: cleanPerms(r.add), remove: cleanPerms(r.remove), settings };
}

/**
 * Effective access for one person. Owner is always the full owner template
 * (no overrides can take anything from the owner). The legacy role decides
 * the base for safety: a template whose base differs from users.role is
 * ignored (role_template must match the stored role family).
 */
export function resolveAccess(input: {
  role: string;
  roleTemplate?: string | null;
  overrides?: unknown;
  custom?: CustomRoleRow | null;
}): Access {
  if (input.role === 'owner') {
    const t = BY_KEY.get('owner')!;
    return { templateKey: 'owner', templateName: t.name, baseRole: 'owner', permissions: [...t.permissions], settings: { ...t.settings }, added: [], removed: [] };
  }
  let tpl: RoleTemplate | undefined;
  if (input.custom) {
    const base = BY_KEY.get(input.custom.base_template) ?? BY_KEY.get(defaultTemplateKey(input.role))!;
    let cs: Partial<TemplateSettings> = {};
    try {
      cs = (typeof input.custom.settings === 'string' ? JSON.parse(input.custom.settings) : input.custom.settings) as Partial<TemplateSettings> ?? {};
    } catch {
      cs = {};
    }
    let cp: unknown = input.custom.permissions;
    if (typeof cp === 'string') {
      try {
        cp = JSON.parse(cp);
      } catch {
        cp = [];
      }
    }
    tpl = {
      key: `custom:${input.custom.id}`,
      name: input.custom.name,
      description: base.description,
      baseRole: base.baseRole,
      // Custom roles may never grant billing (owner-only).
      permissions: cleanPerms(cp).filter((p) => p !== 'billing.manage'),
      settings: { ...base.settings, ...pickSettings(cs) },
    };
  } else {
    tpl = templateByKey(input.roleTemplate) ?? BY_KEY.get(defaultTemplateKey(input.role))!;
  }
  // A template from another role family can't be applied (users.role is the
  // security base every legacy guard reads).
  if (tpl.baseRole !== input.role && !sameFamily(tpl.baseRole, input.role)) {
    tpl = BY_KEY.get(defaultTemplateKey(input.role))!;
  }
  const o = parseOverrides(input.overrides);
  const add = (o.add ?? []).filter((p) => p !== 'billing.manage') as Perm[];
  const remove = (o.remove ?? []) as Perm[];
  const set = new Set<Perm>(tpl.permissions);
  for (const p of add) set.add(p);
  for (const p of remove) set.delete(p);
  const settings = { ...tpl.settings, ...(o.settings ?? {}) };
  // View-only stays view-only whatever is added.
  return {
    templateKey: tpl.key,
    templateName: tpl.name,
    baseRole: input.role as BaseRole,
    permissions: ALL_PERMS.filter((p) => set.has(p)),
    settings,
    added: add.filter((p) => !tpl!.permissions.includes(p)),
    removed: remove.filter((p) => tpl!.permissions.includes(p)),
  };
}

function pickSettings(s: Partial<TemplateSettings>): Partial<TemplateSettings> {
  const o: Partial<TemplateSettings> = {};
  if (s.board === 'sales' || s.board === 'ops' || s.board === 'none') o.board = s.board;
  if (typeof s.ranked === 'boolean') o.ranked = s.ranked;
  if (typeof s.home === 'string' && s.home.startsWith('/')) o.home = s.home.slice(0, 120);
  if (s.discountMax === null || (typeof s.discountMax === 'number' && s.discountMax >= 0 && s.discountMax <= 100)) o.discountMax = s.discountMax;
  if (typeof s.require2fa === 'boolean') o.require2fa = s.require2fa;
  if (typeof s.tracked === 'boolean') o.tracked = s.tracked;
  if (typeof s.lockAfterShift === 'boolean') o.lockAfterShift = s.lockAfterShift;
  return o;
}

/** Legacy roles that behave identically (old duplicates). */
function sameFamily(a: string, b: string): boolean {
  const fam = (r: string) =>
    r === 'social_media_executive' ? 'creative_executive' : r === 'graphic_designer' ? 'videographer' : r;
  return fam(a) === fam(b);
}

/** The legacy role a template needs (to store in users.role when assigned). */
export function baseRoleFor(templateKey: string, custom?: CustomRoleRow | null): BaseRole | null {
  if (custom) return (BY_KEY.get(custom.base_template)?.baseRole ?? null) as BaseRole | null;
  return (BY_KEY.get(templateKey)?.baseRole ?? null) as BaseRole | null;
}

export const can = (a: Pick<Access, 'permissions'>, p: Perm) => a.permissions.includes(p);

/**
 * Writes a view-only person may still make: their own sign-in, profile,
 * attendance and team chat (not business data).
 */
export const VIEW_ONLY_WRITE_ALLOW = [
  '/api/auth/',
  '/api/attendance/check-in',
  '/api/attendance/check-out',
  '/api/attendance/me',
  '/api/attendance/leave',
  '/api/attendance/corrections',
  '/api/team-chat/',
  '/api/settings/notifications',
];

/** A roster row (users select incl. role_template + permission_overrides). */
export interface RosterUser {
  role: string;
  role_template?: string | null;
  permission_overrides?: unknown;
}

/**
 * Performance board a person competes on (template `board`, per-person
 * override). 'none' falls back to the legacy role split so callers that need
 * a board always get one — use `rankedUser` to decide who competes.
 */
export function boardOfUser(u: RosterUser): 'sales' | 'ops' {
  const b = resolveAccess({ role: u.role, roleTemplate: u.role_template, overrides: u.permission_overrides }).settings.board;
  if (b === 'sales' || b === 'ops') return b;
  return u.role === 'fulfillment' || u.role === 'member' ? 'ops' : 'sales';
}

/** Shown on leaderboards / gets targets (owner, admin, manager run the team). */
export function rankedUser(u: RosterUser): boolean {
  if (u.role === 'owner' || u.role === 'super_admin') return false;
  const s = resolveAccess({ role: u.role, roleTemplate: u.role_template, overrides: u.permission_overrides }).settings;
  return s.ranked && s.board !== 'none';
}
