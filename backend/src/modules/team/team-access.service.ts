import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AccessService } from '../../common/services/access.service';
import { WorkHoursLockService } from '../../common/services/work-hours-lock.service';
import { InboxGateway } from '../inbox/inbox.gateway';
import { InboxService } from '../inbox/inbox.service';
import { INBOX_ROLES, teamManageError } from '../../common/auth/roles';
import {
  ALL_PERMS, CustomRoleRow, PERMISSIONS, Perm, TEMPLATES, TemplateSettings, baseRoleFor, defaultTemplateKey,
  isPerm, parseOverrides, resolveAccess, templateByKey,
} from '../../common/auth/access';

type Actor = { userId: number; companyId: number; role: string };

export interface SetAccessInput {
  /** Built-in template key or `custom:<id>`. Omitted = keep. */
  template?: string;
  add?: string[];
  remove?: string[];
  settings?: { board?: 'sales' | 'ops' | 'none'; discountMax?: number | null; tracked?: boolean; lockAfterShift?: boolean };
}

const SUGGEST_DAYS = 60;

/**
 * Roles & access v2 — Settings → Team → Roles. Assign a template (sets the
 * legacy users.role to the template's base so every @Roles guard agrees),
 * per-person extra / removed rights, tenant custom roles, and suggestions
 * built from what each person actually did.
 */
@Injectable()
export class TeamAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly gateway: InboxGateway,
    private readonly inbox: InboxService,
    private readonly workLock: WorkHoursLockService,
  ) {}

  private async customRoles(companyId: number): Promise<CustomRoleRow[]> {
    const rows = await this.prisma.customRole.findMany({ where: { company_id: companyId }, orderBy: { name: 'asc' } });
    return rows.map((r) => ({ id: r.id, name: r.name, base_template: r.base_template, permissions: r.permissions, settings: r.settings }));
  }

  async catalog(companyId: number) {
    const custom = await this.customRoles(companyId);
    const counts = await this.prisma.user.groupBy({
      by: ['role', 'role_template', 'custom_role_id'],
      where: { company_id: companyId, status: { not: 'suspended' }, role: { not: 'super_admin' as never } },
      _count: { _all: true },
    });
    const peopleIn = (key: string) =>
      counts
        .filter((c) => (key.startsWith('custom:') ? c.custom_role_id === Number(key.slice(7)) : !c.custom_role_id && (c.role_template ?? defaultTemplateKey(c.role)) === key && c.role !== 'owner') || (key === 'owner' && c.role === 'owner'))
        .reduce((a, c) => a + c._count._all, 0);
    return {
      permissions: PERMISSIONS,
      templates: TEMPLATES.map((t) => ({ ...t, custom: false, people: peopleIn(t.key) })),
      customRoles: custom.map((c) => {
        const a = resolveAccess({ role: baseRoleFor('', c) ?? 'agent', custom: c });
        return {
          key: `custom:${c.id}`, id: c.id, name: c.name, baseTemplate: c.base_template, baseRole: a.baseRole,
          description: templateByKey(c.base_template)?.description ?? '', permissions: a.permissions, settings: a.settings,
          custom: true, people: peopleIn(`custom:${c.id}`),
        };
      }),
    };
  }

  /** Every member with their effective access (Team list + Roles screen). */
  async members(companyId: number) {
    const [users, custom] = await Promise.all([
      this.prisma.user.findMany({
        where: { company_id: companyId, role: { not: 'super_admin' as never } },
        select: { id: true, name: true, email: true, role: true, status: true, last_seen_at: true, role_template: true, custom_role_id: true, permission_overrides: true, attendance_tracked: true, created_at: true, totp_secret: true },
        orderBy: { created_at: 'asc' },
      }),
      this.customRoles(companyId),
    ]);
    const byId = new Map(custom.map((c) => [c.id, c]));
    return users.map((u) => {
      const a = resolveAccess({ role: u.role, roleTemplate: u.role_template, overrides: u.permission_overrides, custom: u.custom_role_id ? byId.get(u.custom_role_id) ?? null : null });
      const { permission_overrides: _o, totp_secret, ...rest } = u;
      return { ...rest, twoFactor: !!totp_secret, access: a, overrides: parseOverrides(u.permission_overrides) };
    });
  }

  async setAccess(actor: Actor, targetId: number, input: SetAccessInput) {
    const target = await this.prisma.user.findFirst({
      where: { id: targetId, company_id: actor.companyId, role: { not: 'super_admin' as never } },
      select: { id: true, name: true, role: true, status: true, role_template: true, custom_role_id: true, permission_overrides: true },
    });
    if (!target) throw new NotFoundException('Member not found');
    if (target.id === actor.userId) throw new BadRequestException('You can’t change your own access');
    if (target.role === 'owner') throw new ForbiddenException('The owner always has full access');

    // Which template / base role.
    let custom: CustomRoleRow | null = null;
    let templateKey: string | null = target.role_template;
    let customId: number | null = target.custom_role_id;
    if (input.template) {
      if (input.template.startsWith('custom:')) {
        const id = Number(input.template.slice(7));
        const row = await this.prisma.customRole.findFirst({ where: { id, company_id: actor.companyId } });
        if (!row) throw new BadRequestException('Unknown role');
        custom = { id: row.id, name: row.name, base_template: row.base_template, permissions: row.permissions, settings: row.settings };
        customId = row.id;
        templateKey = row.base_template;
      } else {
        if (!templateByKey(input.template) || input.template === 'owner') throw new BadRequestException('Unknown role');
        templateKey = input.template;
        customId = null;
      }
    } else if (customId) {
      const row = await this.prisma.customRole.findFirst({ where: { id: customId, company_id: actor.companyId } });
      if (row) custom = { id: row.id, name: row.name, base_template: row.base_template, permissions: row.permissions, settings: row.settings };
    }
    const newRole = (custom ? baseRoleFor('', custom) : baseRoleFor(templateKey ?? defaultTemplateKey(target.role))) ?? target.role;
    const err = teamManageError(actor.role, target.role, newRole);
    if (err) throw new ForbiddenException(err);
    // Only the owner can hand out company money / team management / settings as extras.
    const sensitive: Perm[] = ['team.manage', 'settings.manage', 'payroll.manage', 'pnl.view', 'money.view', 'finance.statements', 'growth.manage', 'growth.profit'];
    const prev = parseOverrides(target.permission_overrides);
    const newlySensitive = (input.add ?? []).filter((p) => sensitive.includes(p as Perm) && !(prev.add ?? []).includes(p));
    if (newlySensitive.length && actor.role !== 'owner' && actor.role !== 'admin') {
      throw new ForbiddenException('Only the owner or an admin can add money, ads, team or settings rights');
    }
    const overrides = {
      add: input.add !== undefined ? (input.add.filter(isPerm).filter((p) => p !== 'billing.manage')) : (prev.add ?? []),
      remove: input.remove !== undefined ? input.remove.filter(isPerm) : (prev.remove ?? []),
      settings: { ...(prev.settings ?? {}), ...cleanSettings(input.settings) },
    };
    const before = resolveAccess({ role: target.role, roleTemplate: target.role_template, overrides: target.permission_overrides, custom: null });
    const after = resolveAccess({ role: newRole, roleTemplate: templateKey, overrides, custom });

    const roleChanged = newRole !== target.role;
    if (roleChanged && !(INBOX_ROLES as readonly string[]).includes(newRole)) {
      await this.inbox.reassignConversations(actor.companyId, targetId, null);
    }
    await this.prisma.user.update({
      where: { id: targetId },
      data: {
        role: newRole as never,
        role_template: custom ? null : templateKey,
        custom_role_id: customId,
        permission_overrides: overrides as unknown as Prisma.InputJsonValue,
        // Attendance (4b) lives on the existing per-person columns.
        ...(typeof input.settings?.tracked === 'boolean' ? { attendance_tracked: input.settings.tracked } : {}),
        ...(typeof input.settings?.lockAfterShift === 'boolean' ? { attendance_lock_after_shift: input.settings.lockAfterShift } : {}),
        ...(roleChanged ? { token_version: { increment: 1 } } : {}),
      },
    });
    this.access.invalidateUser(targetId);
    this.workLock.invalidate(actor.companyId);
    await this.prisma.auditLog.create({
      data: {
        company_id: actor.companyId, user_id: actor.userId, action: 'team.access_changed', entity: 'team_access', entity_id: targetId,
        metadata: {
          name: target.name,
          from: before.templateName, to: after.templateName,
          added: after.permissions.filter((p) => !before.permissions.includes(p)),
          removed: before.permissions.filter((p) => !after.permissions.includes(p)),
          roleChanged,
        } as Prisma.InputJsonValue,
      },
    }).catch(() => undefined);
    // Role change = new session; otherwise tell their app to reload access.
    if (roleChanged) await this.gateway.disconnectUser(targetId);
    else this.emitAccessChanged(actor.companyId, targetId);
    return { ok: true, access: after, roleChanged };
  }

  /**
   * Access columns for a NEW member (Team → Add member, one form). Same rules
   * as setAccess: template / custom role → base role, teamManageError on that
   * role, only owner/admin hand out money/team/settings rights, billing never.
   * Returns the `users` columns to write in the create; never writes itself.
   */
  async planForNew(actor: Actor, input: SetAccessInput & { template: string }) {
    let custom: CustomRoleRow | null = null;
    let templateKey: string;
    let customId: number | null = null;
    if (input.template.startsWith('custom:')) {
      const id = Number(input.template.slice(7));
      const row = await this.prisma.customRole.findFirst({ where: { id, company_id: actor.companyId } });
      if (!row) throw new BadRequestException('Unknown role');
      custom = { id: row.id, name: row.name, base_template: row.base_template, permissions: row.permissions, settings: row.settings };
      customId = row.id;
      templateKey = row.base_template;
    } else {
      if (!templateByKey(input.template) || input.template === 'owner') throw new BadRequestException('Unknown role');
      templateKey = input.template;
    }
    const role = custom ? baseRoleFor('', custom) : baseRoleFor(templateKey);
    if (!role) throw new BadRequestException('Unknown role');
    const err = teamManageError(actor.role, null, role);
    if (err) throw new ForbiddenException(err);
    const sensitive: Perm[] = ['team.manage', 'settings.manage', 'payroll.manage', 'pnl.view', 'money.view', 'finance.statements', 'growth.manage', 'growth.profit'];
    if ((input.add ?? []).some((p) => sensitive.includes(p as Perm)) && actor.role !== 'owner' && actor.role !== 'admin') {
      throw new ForbiddenException('Only the owner or an admin can add money, ads, team or settings rights');
    }
    const overrides = {
      add: (input.add ?? []).filter(isPerm).filter((p) => p !== 'billing.manage'),
      remove: (input.remove ?? []).filter(isPerm),
      settings: cleanSettings(input.settings),
    };
    return {
      role,
      data: {
        role: role as never,
        role_template: custom ? null : templateKey,
        custom_role_id: customId,
        permission_overrides: overrides as unknown as Prisma.InputJsonValue,
        ...(typeof input.settings?.tracked === 'boolean' ? { attendance_tracked: input.settings.tracked } : {}),
        ...(typeof input.settings?.lockAfterShift === 'boolean' ? { attendance_lock_after_shift: input.settings.lockAfterShift } : {}),
      },
    };
  }

  private emitAccessChanged(companyId: number, userId: number) {
    try {
      this.gateway.emitToCompany(companyId, 'access.changed', { userId });
    } catch {
      /* best-effort */
    }
  }

  async history(companyId: number, targetId: number) {
    const rows = await this.prisma.auditLog.findMany({
      where: { company_id: companyId, entity: 'team_access', entity_id: targetId },
      orderBy: { created_at: 'desc' },
      take: 30,
      include: { user: { select: { name: true } } },
    });
    return rows.map((r) => ({ id: r.id, at: r.created_at, by: r.user?.name ?? null, ...(r.metadata as object) }));
  }

  // ---------------------------------------------------------------- custom roles
  async createRole(actor: Actor, body: { name: string; baseTemplate: string; permissions?: string[]; settings?: Partial<TemplateSettings> }) {
    this.assertRoleAdmin(actor);
    const base = templateByKey(body.baseTemplate);
    if (!base || base.key === 'owner') throw new BadRequestException('Pick a role to start from');
    const name = String(body.name ?? '').trim().slice(0, 60);
    if (name.length < 2) throw new BadRequestException('Give the role a name');
    if (TEMPLATES.some((t) => t.name.toLowerCase() === name.toLowerCase())) throw new ConflictException('A built-in role already has this name');
    try {
      const row = await this.prisma.customRole.create({
        data: {
          company_id: actor.companyId, name, base_template: base.key,
          permissions: (body.permissions ?? base.permissions).filter(isPerm).filter((p) => p !== 'billing.manage') as unknown as Prisma.InputJsonValue,
          settings: (body.settings ?? {}) as Prisma.InputJsonValue,
        },
      });
      this.access.invalidateAll();
      return row;
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('A role with this name already exists');
      throw e;
    }
  }

  async updateRole(actor: Actor, id: number, body: { name?: string; permissions?: string[]; settings?: Partial<TemplateSettings> }) {
    this.assertRoleAdmin(actor);
    const row = await this.prisma.customRole.findFirst({ where: { id, company_id: actor.companyId } });
    if (!row) throw new NotFoundException('Role not found');
    const data: Prisma.CustomRoleUpdateInput = {};
    if (body.name !== undefined) {
      const name = String(body.name).trim().slice(0, 60);
      if (name.length < 2) throw new BadRequestException('Give the role a name');
      data.name = name;
    }
    if (body.permissions) data.permissions = body.permissions.filter(isPerm).filter((p) => p !== 'billing.manage') as unknown as Prisma.InputJsonValue;
    if (body.settings) data.settings = body.settings as Prisma.InputJsonValue;
    try {
      const out = await this.prisma.customRole.update({ where: { id }, data });
      this.access.invalidateAll();
      await this.prisma.auditLog.create({
        data: { company_id: actor.companyId, user_id: actor.userId, action: 'team.role_edited', entity: 'custom_role', entity_id: id, metadata: { name: out.name } },
      }).catch(() => undefined);
      return out;
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('A role with this name already exists');
      throw e;
    }
  }

  async deleteRole(actor: Actor, id: number) {
    this.assertRoleAdmin(actor);
    const row = await this.prisma.customRole.findFirst({ where: { id, company_id: actor.companyId } });
    if (!row) throw new NotFoundException('Role not found');
    const inUse = await this.prisma.user.count({ where: { company_id: actor.companyId, custom_role_id: id, status: { not: 'suspended' } } });
    if (inUse) throw new ConflictException(`${inUse} ${inUse === 1 ? 'person uses' : 'people use'} this role — move them first`);
    await this.prisma.user.updateMany({ where: { company_id: actor.companyId, custom_role_id: id }, data: { custom_role_id: null } });
    await this.prisma.customRole.delete({ where: { id } });
    this.access.invalidateAll();
    return { ok: true };
  }

  private assertRoleAdmin(actor: Actor) {
    if (actor.role !== 'owner' && actor.role !== 'admin') throw new ForbiddenException('Only the owner or an admin can edit roles');
  }

  // ---------------------------------------------------------------- suggestions
  /** Suggested role changes from what each person actually did (60 days). */
  async suggestions(companyId: number) {
    const since = new Date(Date.now() - SUGGEST_DAYS * 86_400_000);
    const [members, attrib, replies, activity, audits, statements] = await Promise.all([
      this.members(companyId),
      this.prisma.orderAttribution.groupBy({ by: ['user_id', 'kind'], where: { company_id: companyId, at: { gte: since } }, _count: { _all: true } }),
      this.prisma.message.groupBy({ by: ['user_id'], where: { company_id: companyId, direction: 'outbound' as never, created_at: { gte: since }, user_id: { not: null } }, _count: { _all: true } }),
      this.prisma.agentActivity.groupBy({ by: ['user_id', 'action'], where: { company_id: companyId, created_at: { gte: since } }, _count: { _all: true } }),
      this.prisma.auditLog.groupBy({ by: ['user_id'], where: { company_id: companyId, created_at: { gte: since }, user_id: { not: null } }, _count: { _all: true } }),
      this.prisma.courierInvoice.groupBy({ by: ['created_by_user_id'], where: { company_id: companyId, created_at: { gte: since } }, _count: { _all: true } }).catch(() => [] as { created_by_user_id: number | null; _count: { _all: number } }[]),
    ]);
    const k = (uid: number, kind: string) => attrib.find((a) => a.user_id === uid && a.kind === kind)?._count._all ?? 0;
    const act = (uid: number, a: string) => activity.find((x) => x.user_id === uid && x.action === a)?._count._all ?? 0;
    const actAll = (uid: number) => activity.filter((x) => x.user_id === uid).reduce((s, x) => s + x._count._all, 0);
    const rep = (uid: number) => replies.find((r) => r.user_id === uid)?._count._all ?? 0;
    const aud = (uid: number) => audits.find((r) => r.user_id === uid)?._count._all ?? 0;
    const stmts = (uid: number) => statements.find((r) => r.created_by_user_id === uid)?._count._all ?? 0;
    const n = (v: number) => v.toLocaleString('en-US');

    const out: {
      userId: number; name: string; from: string; to: string; template: string | null; add: Perm[];
      why: string; effect: string; risk: 'high' | 'fit' | 'add' | 'workflow'; stats: { v: string; l: string }[];
    }[] = [];
    for (const m of members) {
      if (m.status === 'suspended' || m.role === 'owner') continue;
      const id = m.id;
      const created = k(id, 'created'), confirmed = k(id, 'confirmed'), booked = k(id, 'booked'), dispatched = k(id, 'dispatched');
      const returns = k(id, 'returned_received'), packed = k(id, 'packed'), msgs = rep(id);
      const total = created + confirmed + booked + dispatched + returns + packed + msgs + actAll(id) + aud(id) + stmts(id);
      const cur = m.access;
      const has = (p: Perm) => cur.permissions.includes(p);

      if (m.role === 'admin' && cur.templateKey === 'admin') {
        if (total === 0) {
          out.push({ userId: id, name: m.name, from: cur.templateName, to: 'Manager (view only)', template: 'manager', add: [], risk: 'high',
            why: `Made no changes in ${SUGGEST_DAYS} days`, effect: 'Still sees every screen, report and money figure. Can no longer change, send, book or delete anything.',
            stats: [{ v: '0', l: 'actions' }, { v: m.last_seen_at ? 'Yes' : 'No', l: 'signs in' }, { v: 'All', l: 'rights today' }, { v: '0', l: 'used' }] });
          continue;
        }
        const ops = booked + dispatched + returns;
        if (ops >= 200 && ops > msgs * 3 && aud(id) < 20 && stmts(id) === 0) {
          out.push({ userId: id, name: m.name, from: cur.templateName, to: 'Dispatch lead', template: 'dispatch_lead', add: [], risk: 'high',
            why: 'Runs dispatch: books, loadsheets, returns', effect: 'Keeps every booking, loadsheet and returns tool. Loses settings, team, billing and company money. Starts counting on the warehouse board.',
            stats: [{ v: n(booked), l: 'booked' }, { v: n(dispatched), l: 'dispatched' }, { v: n(returns), l: 'returns in' }, { v: n(msgs), l: 'chat replies' }] });
        }
        continue;
      }
      if (m.role === 'agent') {
        const calls = act(id, 'contact_logged');
        if (cur.templateKey === 'sales_agent' && msgs < 100 && confirmed + booked >= 200) {
          out.push({ userId: id, name: m.name, from: cur.templateName, to: 'Order desk', template: 'order_desk', add: [], risk: 'fit',
            why: 'Confirms orders by phone and books them — almost no chat', effect: 'Opens on the orders screen; chats only from an order. Booking stays.',
            stats: [{ v: n(confirmed), l: 'confirmed' }, { v: n(calls), l: 'calls logged' }, { v: n(booked), l: 'booked' }, { v: n(msgs), l: 'chat replies' }] });
          continue;
        }
        const addPerms: Perm[] = [];
        if (booked >= 20 && !has('orders.book')) addPerms.push('orders.book');
        if (dispatched >= 20 && !has('orders.dispatch')) addPerms.push('orders.dispatch');
        if (addPerms.length) {
          out.push({ userId: id, name: m.name, from: cur.templateName, to: `${cur.templateName} + ${addPerms.map(permLabel).join(' + ')}`, template: null, add: addPerms, risk: 'add',
            why: 'Sells on chat AND books / dispatches parcels', effect: 'Stays on the sales board with these rights added to their own profile — no new role needed.',
            stats: [{ v: n(msgs), l: 'chat replies' }, { v: n(created), l: 'orders created' }, { v: n(booked), l: 'booked' }, { v: n(dispatched), l: 'dispatched' }] });
        }
        continue;
      }
      if (m.role === 'finance' && stmts(id) === 0) {
        const others = statements.filter((s) => s.created_by_user_id && s.created_by_user_id !== id).reduce((a, s) => a + s._count._all, 0);
        if (others > 0) {
          out.push({ userId: id, name: m.name, from: cur.templateName, to: `${cur.templateName} (hand statements over)`, template: null, add: [], risk: 'workflow',
            why: `Finance role, but ${n(others)} statements were uploaded by someone else`, effect: 'No access change. Hand courier statements over so finance owns them.',
            stats: [{ v: '0', l: 'statements' }, { v: n(others), l: 'done by others' }, { v: n(aud(id)), l: 'actions' }, { v: '—', l: '' }] });
        }
        continue;
      }
      if (m.role === 'member' && packed === 0 && returns === 0) {
        out.push({ userId: id, name: m.name, from: cur.templateName, to: 'Warehouse packer (start using pack station)', template: null, add: [], risk: 'workflow',
          why: 'Packer role, but the pack station was never used', effect: 'No access change. Packing at /orders/pack starts counting on the warehouse board and in commission.',
          stats: [{ v: '0', l: 'packed' }, { v: '0', l: 'returns scanned' }, { v: m.last_seen_at ? 'Yes' : 'No', l: 'signs in' }, { v: '—', l: '' }] });
      }
    }
    return { days: SUGGEST_DAYS, items: out };
  }
}

function cleanSettings(s: SetAccessInput['settings']): Partial<TemplateSettings> {
  const o: Partial<TemplateSettings> = {};
  if (!s) return o;
  if (s.board === 'sales' || s.board === 'ops' || s.board === 'none') o.board = s.board;
  if (s.discountMax === null || (typeof s.discountMax === 'number' && s.discountMax >= 0 && s.discountMax <= 100)) o.discountMax = s.discountMax;
  if (typeof s.tracked === 'boolean') o.tracked = s.tracked;
  if (typeof s.lockAfterShift === 'boolean') o.lockAfterShift = s.lockAfterShift;
  return o;
}

const permLabel = (p: Perm) => PERMISSIONS.find((d) => d.key === p)?.label ?? p;
void ALL_PERMS;
