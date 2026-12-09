import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AgencyHooksService } from '../../common/services/agency-hooks.service';
import { MailService } from '../../common/services/mail.service';
import { escapeHtml } from '../../common/utils/escape-html';
import { numifyDecimals } from '../../common/utils/decimal';
import { toCsv } from '../inventory/core/csv';
import { AgencyCtx } from './agency-auth.service';
import { cleanPct, normalizeRefCode, slugify, totalsByCurrency, validateApplication } from './agency-math';

const BCRYPT_ROUNDS = 12;
const CLIENT_STATUSES = ['pending', 'active', 'suspended'];

/** A readable one-time password (shown once to the super-admin / agency owner). */
function tempPassword(): string {
  return randomBytes(9).toString('base64').replace(/[+/=]/g, 'x');
}

function randomRefCode(): string {
  return randomBytes(5).toString('hex').toUpperCase();
}

function cleanEmail(v: unknown): string {
  const e = String(v ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 191) throw new BadRequestException('Enter a valid email address.');
  return e;
}

function monthKey(d = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Agency partners. Two faces:
 *  - portal (`*For(ctx, …)`): EVERY query is scoped `agency_id = ctx.agencyId`;
 *    a client of another agency is a 404, never a 403.
 *  - super-admin (`admin*`): manage agencies, their logins, client links, payouts.
 */
@Injectable()
export class AgencyService {
  private readonly logger = new Logger(AgencyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly hooks: AgencyHooksService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
  ) {}

  private appUrl(): string {
    return (this.config.get<string>('APP_URL') || 'https://apps.codentra.pk').replace(/\/+$/, '');
  }

  // ─────────────────────────── Public: apply ───────────────────────────

  /**
   * "Become a partner": creates a PENDING agency + its owner login (their own
   * password). Nobody can sign in until the super-admin approves it.
   */
  async apply(raw: Record<string, unknown>, ip?: string) {
    const v = validateApplication(raw ?? {});
    if (!v.ok) throw new BadRequestException(v.problems.join(' · '));
    const a = v.value;
    if (await this.prisma.agencyUser.findUnique({ where: { email: a.email }, select: { id: true } })) {
      throw new ConflictException('This email already has a partner account or application. Sign in, or contact us.');
    }
    let slug = slugify(a.agencyName);
    if (await this.prisma.agency.findUnique({ where: { slug } })) slug = `${slug.slice(0, 56)}-${randomBytes(3).toString('hex')}`;
    const notes = [
      `Applied ${new Date().toISOString().slice(0, 10)} via /partner/apply`,
      a.website ? `Website: ${a.website}` : null,
      a.city ? `City: ${a.city}` : null,
      a.expectedClients ? `Expected clients: ${a.expectedClients}` : null,
      a.message ? `Message: ${a.message}` : null,
      ip ? `IP: ${ip}` : null,
    ].filter(Boolean).join('\n');
    const hash = await bcrypt.hash(a.password, BCRYPT_ROUNDS);
    let agencyId: number;
    try {
      agencyId = await this.prisma.$transaction(async (tx) => {
        const ag = await tx.agency.create({
          data: {
            name: a.agencyName, slug, ref_code: randomRefCode(), status: 'pending',
            commission_pct: new Prisma.Decimal(0), contact_email: a.email, contact_phone: a.phone, notes,
          },
        });
        await tx.agencyUser.create({
          data: { agency_id: ag.id, name: a.name, email: a.email, role: 'agency_owner', password_hash: hash },
        });
        return ag.id;
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') {
        throw new ConflictException('This email already has a partner account or application. Sign in, or contact us.');
      }
      throw e;
    }
    const admin = this.config.get<string>('SUPER_ADMIN_EMAIL');
    if (admin) {
      void this.mail.send(
        admin,
        `New partner application: ${a.agencyName}`,
        `<p><b>${escapeHtml(a.agencyName)}</b> applied to become a CodesApp partner.</p>
         <p>${escapeHtml(a.name)} · ${escapeHtml(a.email)} · ${escapeHtml(a.phone)}</p>
         <pre style="font-family:inherit;white-space:pre-wrap">${escapeHtml(notes)}</pre>
         <p><a href="${this.appUrl()}/super-admin/agencies/${agencyId}">Review the application</a></p>`,
      );
    }
    void this.mail.send(
      a.email,
      'We got your CodesApp partner application',
      `<p>Hi ${escapeHtml(a.name)},</p>
       <p>Thanks for applying to the CodesApp partner program for <b>${escapeHtml(a.agencyName)}</b>.
       We review every application, usually within one working day, and will email you here when it’s done.</p>
       <p>— The CodesApp team</p>`,
    );
    return { message: 'Thanks! We review every application, usually within one working day. We’ll email you when it’s approved.' };
  }

  // ─────────────────────────── Portal ───────────────────────────

  async me(ctx: AgencyCtx) {
    const a = await this.prisma.agency.findUnique({ where: { id: ctx.agencyId } });
    if (!a) throw new NotFoundException();
    return {
      user: { id: ctx.userId, name: ctx.name, email: ctx.email, role: ctx.role },
      agency: { id: a.id, name: a.name, slug: a.slug, refCode: a.ref_code, commissionPct: Number(a.commission_pct) },
    };
  }

  /** Owned client or 404 (never reveals that another agency's id exists). */
  private async ownedCompany(ctx: AgencyCtx, companyId: number) {
    const c = await this.prisma.company.findFirst({
      where: { id: companyId, agency_id: ctx.agencyId },
      select: { id: true },
    });
    if (!c) throw new NotFoundException('Client not found');
    return c;
  }

  async listClients(ctx: AgencyCtx, q: { search?: string; status?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(q.limit) || 25));
    const where: Prisma.CompanyWhereInput = { agency_id: ctx.agencyId };
    if (q.status && CLIENT_STATUSES.includes(q.status)) where.activation_status = q.status as never;
    const search = String(q.search ?? '').trim().slice(0, 100);
    if (search) {
      where.OR = [
        { company_name: { contains: search } },
        { users: { some: { role: 'owner', email: { contains: search } } } },
      ];
    }
    const [total, rows, statusGroups] = await Promise.all([
      this.prisma.company.count({ where }),
      this.prisma.company.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true, company_name: true, activation_status: true, activated_at: true, created_at: true,
          agency_access_enabled: true, contact_limit_override: true,
          subscription: { select: { plan_name: true, monthly_price: true, currency: true, contact_limit: true } },
          users: { where: { role: 'owner' }, take: 1, select: { name: true, email: true } },
        },
      }),
      this.prisma.company.groupBy({ by: ['activation_status'], where: { agency_id: ctx.agencyId }, _count: { _all: true } }),
    ]);
    const ids = rows.map((r) => r.id);
    const [contacts, unpaid, usage] = ids.length
      ? await Promise.all([
          this.prisma.contact.groupBy({ by: ['company_id'], where: { company_id: { in: ids }, deleted_at: null }, _count: { _all: true } }),
          this.prisma.invoice.groupBy({
            by: ['company_id'],
            where: { company_id: { in: ids }, status: { in: ['pending', 'overdue'] }, amount: { gt: 0 } },
            _count: { _all: true },
            _sum: { amount: true },
          }),
          this.prisma.usageMetering.findMany({
            where: { company_id: { in: ids }, period: monthKey() },
            select: { company_id: true, messages_sent: true, conversations_opened: true },
          }),
        ])
      : [[], [], []];
    const cMap = new Map(contacts.map((c) => [c.company_id, c._count._all]));
    const uMap = new Map(unpaid.map((u) => [u.company_id, { count: u._count._all, amount: Number(u._sum.amount ?? 0) }]));
    const mMap = new Map(usage.map((u) => [u.company_id, u]));
    const statusCounts: Record<string, number> = { pending: 0, active: 0, suspended: 0 };
    for (const g of statusGroups) statusCounts[g.activation_status] = g._count._all;

    return {
      rows: rows.map((r) => ({
        id: r.id,
        name: r.company_name,
        status: r.activation_status,
        activatedAt: r.activated_at,
        createdAt: r.created_at,
        owner: r.users[0] ? { name: r.users[0].name, email: r.users[0].email } : null,
        plan: r.subscription
          ? { name: r.subscription.plan_name, price: Number(r.subscription.monthly_price), currency: r.subscription.currency }
          : null,
        contacts: cMap.get(r.id) ?? 0,
        contactLimit: r.contact_limit_override ?? r.subscription?.contact_limit ?? 0,
        messagesThisMonth: mMap.get(r.id)?.messages_sent ?? 0,
        unpaid: uMap.get(r.id) ?? { count: 0, amount: 0 },
        canOpen: r.activation_status === 'active' && r.agency_access_enabled,
        accessEnabled: r.agency_access_enabled,
      })),
      total,
      page,
      limit,
      statusCounts,
    };
  }

  async clientDetail(ctx: AgencyCtx, companyId: number) {
    await this.ownedCompany(ctx, companyId);
    const since30 = new Date(Date.now() - 30 * 86_400_000);
    const [c, invoices, contacts, users, templates, messages30, lastSeen, usage] = await Promise.all([
      this.prisma.company.findUnique({
        where: { id: companyId },
        select: {
          id: true, company_name: true, activation_status: true, activated_at: true, created_at: true,
          agency_access_enabled: true, agency_linked_at: true,
          contact_limit_override: true, template_limit_override: true, user_limit_override: true,
          subscription: { select: { plan_name: true, monthly_price: true, currency: true, billing_period: true, contact_limit: true, template_limit: true, user_limit: true } },
          users: { where: { role: 'owner' }, take: 1, select: { name: true, email: true } },
        },
      }),
      this.prisma.invoice.findMany({
        where: { company_id: companyId },
        orderBy: { created_at: 'desc' },
        take: 24,
        select: { id: true, invoice_number: true, amount: true, status: true, due_date: true, paid_at: true, created_at: true, plan_snapshot: true },
      }),
      this.prisma.contact.count({ where: { company_id: companyId, deleted_at: null } }),
      this.prisma.user.count({ where: { company_id: companyId, status: { not: 'suspended' } } }),
      this.prisma.template.count({ where: { company_id: companyId } }),
      this.prisma.message.count({ where: { company_id: companyId, timestamp: { gte: since30 } } }),
      this.prisma.user.aggregate({ where: { company_id: companyId }, _max: { last_seen_at: true } }),
      this.prisma.usageMetering.findFirst({ where: { company_id: companyId, period: monthKey() } }),
    ]);
    if (!c) throw new NotFoundException('Client not found');
    const sub = c.subscription;
    const commissions = await this.prisma.agencyCommission.findMany({
      where: { agency_id: ctx.agencyId, company_id: companyId },
      select: { invoice_id: true, amount: true, status: true },
    });
    const commByInvoice = new Map(commissions.map((x) => [x.invoice_id, x]));
    return {
      id: c.id,
      name: c.company_name,
      status: c.activation_status,
      activatedAt: c.activated_at,
      createdAt: c.created_at,
      linkedAt: c.agency_linked_at,
      accessEnabled: c.agency_access_enabled,
      canOpen: c.activation_status === 'active' && c.agency_access_enabled,
      owner: c.users[0] ?? null,
      plan: sub ? { name: sub.plan_name, price: Number(sub.monthly_price), currency: sub.currency, period: sub.billing_period } : null,
      usage: {
        contacts: { used: contacts, limit: c.contact_limit_override ?? sub?.contact_limit ?? 0 },
        templates: { used: templates, limit: c.template_limit_override ?? sub?.template_limit ?? 0 },
        users: { used: users, limit: c.user_limit_override ?? sub?.user_limit ?? 0 },
        messagesThisMonth: usage?.messages_sent ?? 0,
        aiRequestsThisMonth: usage?.ai_requests ?? 0,
      },
      activity: { messages30d: messages30, lastSeenAt: lastSeen._max.last_seen_at },
      invoices: invoices.map((i) => {
        const snap = (i.plan_snapshot ?? {}) as { currency?: string };
        const comm = commByInvoice.get(i.id);
        return {
          id: i.id,
          number: i.invoice_number,
          amount: Number(i.amount),
          currency: snap.currency || sub?.currency || 'PKR',
          status: i.status,
          dueDate: i.due_date,
          paidAt: i.paid_at,
          createdAt: i.created_at,
          commission: comm ? { amount: Number(comm.amount), status: comm.status } : null,
        };
      }),
    };
  }

  /**
   * "Open workspace": a 1-hour token for the client's owner account, marked
   * as an agency session (JwtStrategy re-checks it on every request, caps
   * permissions and refuses billing / team / credential writes).
   */
  async openWorkspace(ctx: AgencyCtx, companyId: number, ip?: string) {
    await this.ownedCompany(ctx, companyId);
    const c = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: {
        activation_status: true,
        agency_access_enabled: true,
        users: { where: { role: 'owner', status: 'active' }, take: 1, select: { id: true, role: true, email: true, token_version: true } },
      },
    });
    if (!c) throw new NotFoundException('Client not found');
    if (c.activation_status !== 'active') throw new BadRequestException('This workspace is not active yet.');
    if (!c.agency_access_enabled) throw new ForbiddenException('The client has turned off agency access to their workspace.');
    const owner = c.users[0];
    if (!owner) throw new BadRequestException('This workspace has no active owner to open it as.');

    this.hooks.invalidate();
    const token = this.jwt.sign(
      {
        sub: owner.id,
        companyId,
        role: owner.role,
        email: owner.email,
        tv: owner.token_version,
        impersonated: true,
        agencyId: ctx.agencyId,
        agencyUserId: ctx.userId,
      },
      { secret: this.config.get('JWT_SECRET'), expiresIn: '1h' },
    );
    await this.prisma.auditLog
      .create({
        data: {
          company_id: companyId,
          user_id: null,
          action: 'agency.open_workspace',
          entity: 'company',
          entity_id: companyId,
          ip_address: ip?.slice(0, 64),
          metadata: { agencyId: ctx.agencyId, agencyUserId: ctx.userId, agencyUserEmail: ctx.email },
        },
      })
      .catch((e: Error) => this.logger.warn(`agency open audit failed: ${e.message}`));
    return { impersonationToken: token };
  }

  async commissions(ctx: AgencyCtx, q: { status?: string; page?: number; limit?: number }) {
    return this.commissionList(ctx.agencyId, q);
  }

  private async commissionList(agencyId: number, q: { status?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(q.limit) || 50));
    const where: Prisma.AgencyCommissionWhereInput = { agency_id: agencyId };
    if (q.status && ['earned', 'paid', 'void'].includes(q.status)) where.status = q.status;
    const [total, rows, all] = await Promise.all([
      this.prisma.agencyCommission.count({ where }),
      this.prisma.agencyCommission.findMany({ where, orderBy: { id: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.agencyCommission.findMany({ where: { agency_id: agencyId }, select: { currency: true, amount: true, status: true } }),
    ]);
    const names = await this.companyNames(rows.map((r) => r.company_id));
    return {
      rows: rows.map((r) => ({
        id: r.id,
        clientId: r.company_id,
        clientName: names.get(r.company_id) ?? `#${r.company_id}`,
        invoiceNumber: r.invoice_number,
        invoiceAmount: Number(r.invoice_amount),
        currency: r.currency,
        pct: Number(r.pct),
        amount: Number(r.amount),
        status: r.status,
        paidAt: r.paid_at,
        payoutRef: r.payout_ref,
        createdAt: r.created_at,
      })),
      total,
      page,
      limit,
      totals: totalsByCurrency(all.map((a) => ({ currency: a.currency, amount: Number(a.amount), status: a.status }))),
    };
  }

  async commissionsCsv(agencyId: number): Promise<string> {
    const rows = await this.prisma.agencyCommission.findMany({ where: { agency_id: agencyId }, orderBy: { id: 'desc' }, take: 50_000 });
    const names = await this.companyNames(rows.map((r) => r.company_id));
    return toCsv(
      ['Date', 'Client', 'Invoice', 'Invoice amount', 'Currency', 'Commission %', 'Commission', 'Status', 'Paid on', 'Payout ref'],
      rows.map((r) => [
        r.created_at.toISOString().slice(0, 10),
        names.get(r.company_id) ?? `#${r.company_id}`,
        r.invoice_number ?? '',
        Number(r.invoice_amount),
        r.currency,
        Number(r.pct),
        Number(r.amount),
        r.status,
        r.paid_at ? r.paid_at.toISOString().slice(0, 10) : '',
        r.payout_ref ?? '',
      ]),
    );
  }

  private async companyNames(ids: number[]) {
    const uniq = [...new Set(ids)];
    if (!uniq.length) return new Map<number, string>();
    const cs = await this.prisma.company.findMany({ where: { id: { in: uniq } }, select: { id: true, company_name: true } });
    return new Map(cs.map((c) => [c.id, c.company_name]));
  }

  // Agency team (owner manages members)
  async team(ctx: AgencyCtx) {
    const rows = await this.prisma.agencyUser.findMany({
      where: { agency_id: ctx.agencyId },
      orderBy: { id: 'asc' },
      select: { id: true, name: true, email: true, role: true, status: true, last_login_at: true, created_at: true },
    });
    return rows;
  }

  async addTeamMember(ctx: AgencyCtx, dto: { name?: string; email?: string }) {
    return this.createAgencyUser(ctx.agencyId, dto.name, dto.email, 'agency_member');
  }

  async removeTeamMember(ctx: AgencyCtx, userId: number) {
    if (userId === ctx.userId) throw new BadRequestException('You can’t remove yourself.');
    const u = await this.prisma.agencyUser.findFirst({ where: { id: userId, agency_id: ctx.agencyId } });
    if (!u) throw new NotFoundException('Member not found');
    if (u.role === 'agency_owner') throw new ForbiddenException('Ask CodesApp to change the agency owner.');
    await this.prisma.agencyUser.delete({ where: { id: u.id } });
    return { ok: true };
  }

  private async createAgencyUser(agencyId: number, nameRaw: unknown, emailRaw: unknown, role: 'agency_owner' | 'agency_member') {
    const name = String(nameRaw ?? '').trim().slice(0, 191);
    if (!name) throw new BadRequestException('Enter a name.');
    const email = cleanEmail(emailRaw);
    const password = tempPassword();
    try {
      const u = await this.prisma.agencyUser.create({
        data: { agency_id: agencyId, name, email, role, password_hash: await bcrypt.hash(password, BCRYPT_ROUNDS) },
        select: { id: true, name: true, email: true, role: true, status: true },
      });
      return { ...u, tempPassword: password };
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('That email already has an agency login.');
      throw e;
    }
  }

  async changePassword(ctx: AgencyCtx, current: string, next: string) {
    if (!next || next.length < 8 || next.length > 128) throw new BadRequestException('Use 8–128 characters.');
    const u = await this.prisma.agencyUser.findUnique({ where: { id: ctx.userId } });
    if (!u || !(await bcrypt.compare(current || '', u.password_hash))) throw new BadRequestException('Current password is wrong.');
    await this.prisma.agencyUser.update({
      where: { id: u.id },
      data: { password_hash: await bcrypt.hash(next, BCRYPT_ROUNDS), token_version: { increment: 1 } },
    });
    return { ok: true };
  }

  // ─────────────────────────── Super-admin ───────────────────────────

  async adminList() {
    const RANK: Record<string, number> = { pending: 0, active: 1, suspended: 2, rejected: 3 };
    const agencies = (
      await this.prisma.agency.findMany({
        orderBy: [{ name: 'asc' }],
        include: { _count: { select: { users: true } } },
      })
    ).sort((x, y) => (RANK[x.status] ?? 9) - (RANK[y.status] ?? 9));
    const ids = agencies.map((a) => a.id);
    const [byStatus, comm, mrrRows] = ids.length
      ? await Promise.all([
          this.prisma.company.groupBy({ by: ['agency_id', 'activation_status'], where: { agency_id: { in: ids } }, _count: { _all: true } }),
          this.prisma.agencyCommission.findMany({ where: { agency_id: { in: ids } }, select: { agency_id: true, currency: true, amount: true, status: true } }),
          this.prisma.company.findMany({
            where: { agency_id: { in: ids }, activation_status: 'active' },
            select: { agency_id: true, subscription: { select: { monthly_price: true, currency: true } } },
          }),
        ])
      : [[], [], []];
    return agencies.map((a) => {
      const counts = { total: 0, active: 0, pending: 0, suspended: 0 } as Record<string, number>;
      for (const g of byStatus.filter((x) => x.agency_id === a.id)) {
        counts[g.activation_status] = g._count._all;
        counts.total += g._count._all;
      }
      const mrr: Record<string, number> = {};
      for (const c of mrrRows.filter((x) => x.agency_id === a.id)) {
        const cur = c.subscription?.currency ?? 'PKR';
        mrr[cur] = (mrr[cur] ?? 0) + Number(c.subscription?.monthly_price ?? 0);
      }
      return {
        id: a.id,
        name: a.name,
        slug: a.slug,
        refCode: a.ref_code,
        commissionPct: Number(a.commission_pct),
        status: a.status,
        contactEmail: a.contact_email,
        contactPhone: a.contact_phone,
        notes: a.notes,
        createdAt: a.created_at,
        logins: a._count.users,
        clients: counts,
        mrrByCurrency: mrr,
        commission: totalsByCurrency(comm.filter((x) => x.agency_id === a.id).map((x) => ({ currency: x.currency, amount: Number(x.amount), status: x.status }))),
      };
    });
  }

  async adminGet(id: number) {
    const a = await this.prisma.agency.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Agency not found');
    const [users, clients] = await Promise.all([
      this.prisma.agencyUser.findMany({
        where: { agency_id: id },
        orderBy: { id: 'asc' },
        select: { id: true, name: true, email: true, role: true, status: true, last_login_at: true, created_at: true },
      }),
      this.prisma.company.findMany({
        where: { agency_id: id },
        orderBy: { created_at: 'desc' },
        select: { id: true, company_name: true, activation_status: true, agency_linked_at: true, subscription: { select: { plan_name: true } } },
      }),
    ]);
    return {
      ...numifyDecimals(a),
      commission_pct: Number(a.commission_pct),
      users,
      clients: clients.map((c) => ({ id: c.id, name: c.company_name, status: c.activation_status, linkedAt: c.agency_linked_at, plan: c.subscription?.plan_name ?? null })),
    };
  }

  async adminCreate(dto: {
    name?: string; commissionPct?: number | string; contactEmail?: string; contactPhone?: string; notes?: string;
    refCode?: string; ownerName?: string; ownerEmail?: string;
  }, actorId: number) {
    const name = String(dto.name ?? '').trim().slice(0, 191);
    if (!name) throw new BadRequestException('Enter the agency name.');
    const pct = cleanPct(dto.commissionPct ?? 0) ?? 0;
    const refCode = dto.refCode ? normalizeRefCode(dto.refCode) : randomRefCode();
    if (!refCode) throw new BadRequestException('Referral code: 4–32 letters or numbers.');
    const ownerEmail = cleanEmail(dto.ownerEmail);
    const ownerName = String(dto.ownerName ?? '').trim() || name;

    let slug = slugify(name);
    if (await this.prisma.agency.findUnique({ where: { slug } })) slug = `${slug.slice(0, 56)}-${randomBytes(3).toString('hex')}`;

    const password = tempPassword();
    try {
      const agency = await this.prisma.$transaction(async (tx) => {
        const a = await tx.agency.create({
          data: {
            name, slug, ref_code: refCode, commission_pct: new Prisma.Decimal(pct),
            contact_email: dto.contactEmail ? cleanEmail(dto.contactEmail) : ownerEmail,
            contact_phone: dto.contactPhone ? String(dto.contactPhone).trim().slice(0, 32) : null,
            notes: dto.notes ? String(dto.notes).slice(0, 5000) : null,
          },
        });
        await tx.agencyUser.create({
          data: { agency_id: a.id, name: ownerName.slice(0, 191), email: ownerEmail, role: 'agency_owner', password_hash: await bcrypt.hash(password, BCRYPT_ROUNDS) },
        });
        return a;
      });
      await this.audit(actorId, 'super_admin.agency_created', agency.id, { name, pct });
      return { id: agency.id, refCode, owner: { email: ownerEmail, tempPassword: password } };
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('That referral code or owner email is already used.');
      throw e;
    }
  }

  async adminUpdate(id: number, dto: { name?: string; commissionPct?: number | string; status?: string; contactEmail?: string | null; contactPhone?: string | null; notes?: string | null; refCode?: string }, actorId: number) {
    const a = await this.prisma.agency.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Agency not found');
    const data: Prisma.AgencyUpdateInput = {};
    if (dto.name !== undefined) {
      const n = String(dto.name).trim().slice(0, 191);
      if (!n) throw new BadRequestException('Enter the agency name.');
      data.name = n;
    }
    if (dto.commissionPct !== undefined) {
      const p = cleanPct(dto.commissionPct);
      if (p === null) throw new BadRequestException('Commission % must be 0–100.');
      data.commission_pct = new Prisma.Decimal(p);
    }
    if (dto.status !== undefined) {
      if (!['active', 'suspended'].includes(dto.status)) throw new BadRequestException('Status must be active or suspended.');
      if (a.status === 'pending' || a.status === 'rejected') throw new BadRequestException('Use Approve or Reject for an application.');
      data.status = dto.status;
    }
    if (dto.contactEmail !== undefined) data.contact_email = dto.contactEmail ? cleanEmail(dto.contactEmail) : null;
    if (dto.contactPhone !== undefined) data.contact_phone = dto.contactPhone ? String(dto.contactPhone).trim().slice(0, 32) : null;
    if (dto.notes !== undefined) data.notes = dto.notes ? String(dto.notes).slice(0, 5000) : null;
    if (dto.refCode !== undefined) {
      const r = normalizeRefCode(dto.refCode);
      if (!r) throw new BadRequestException('Referral code: 4–32 letters or numbers.');
      data.ref_code = r;
    }
    try {
      await this.prisma.agency.update({ where: { id }, data });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('That referral code is already used.');
      throw e;
    }
    if (dto.status === 'suspended' && a.status !== 'suspended') {
      // End every portal session at once.
      await this.prisma.agencyUser.updateMany({ where: { agency_id: id }, data: { token_version: { increment: 1 } } });
    }
    this.hooks.invalidate();
    await this.audit(actorId, 'super_admin.agency_updated', id, { fields: Object.keys(data) });
    return this.adminGet(id);
  }

  /** Approve a pending application: set the commission % and switch it on. */
  async adminApprove(id: number, dto: { commissionPct?: number | string }, actorId: number) {
    const a = await this.prisma.agency.findUnique({ where: { id }, include: { users: { where: { role: 'agency_owner' }, take: 1 } } });
    if (!a) throw new NotFoundException('Agency not found');
    if (a.status !== 'pending' && a.status !== 'rejected') throw new BadRequestException('Only a pending or rejected application can be approved.');
    const pct = cleanPct(dto.commissionPct);
    if (pct === null) throw new BadRequestException('Set the commission % (0–100).');
    await this.prisma.agency.update({ where: { id }, data: { status: 'active', commission_pct: new Prisma.Decimal(pct) } });
    this.hooks.invalidate();
    await this.audit(actorId, 'super_admin.agency_approved', id, { pct });
    const owner = a.users[0];
    if (owner) {
      const url = this.appUrl();
      void this.mail.send(
        owner.email,
        'You’re a CodesApp partner',
        `<p>Hi ${escapeHtml(owner.name)},</p>
         <p>Your partner application for <b>${escapeHtml(a.name)}</b> is approved. You earn <b>${pct}%</b> of every invoice your clients pay.</p>
         <p><a href="${url}/partner/login">Sign in to your partner portal</a> with the email and password you chose.</p>
         <p>Your client signup link: <a href="${url}/register?agency=${encodeURIComponent(a.ref_code)}">${url}/register?agency=${escapeHtml(a.ref_code)}</a></p>
         <p>— The CodesApp team</p>`,
      );
    }
    return this.adminGet(id);
  }

  /** Reject a pending application (optional reason, emailed). */
  async adminReject(id: number, dto: { reason?: string }, actorId: number) {
    const a = await this.prisma.agency.findUnique({ where: { id }, include: { users: { where: { role: 'agency_owner' }, take: 1 } } });
    if (!a) throw new NotFoundException('Agency not found');
    if (a.status !== 'pending') throw new BadRequestException('Only a pending application can be rejected.');
    const reason = String(dto.reason ?? '').trim().slice(0, 1000);
    await this.prisma.agency.update({ where: { id }, data: { status: 'rejected' } });
    await this.audit(actorId, 'super_admin.agency_rejected', id, { reason: reason || null });
    const owner = a.users[0];
    if (owner) {
      void this.mail.send(
        owner.email,
        'Your CodesApp partner application',
        `<p>Hi ${escapeHtml(owner.name)},</p>
         <p>Thanks for applying to the CodesApp partner program for <b>${escapeHtml(a.name)}</b>. We can’t approve it right now.</p>
         ${reason ? `<p>${escapeHtml(reason)}</p>` : ''}
         <p>Reply to this email if you’d like to talk about it.</p>
         <p>— The CodesApp team</p>`,
      );
    }
    return this.adminGet(id);
  }

  async adminAddUser(agencyId: number, dto: { name?: string; email?: string; role?: string }, actorId: number) {
    if (!(await this.prisma.agency.findUnique({ where: { id: agencyId }, select: { id: true } }))) throw new NotFoundException('Agency not found');
    const role = dto.role === 'agency_owner' ? 'agency_owner' : 'agency_member';
    const u = await this.createAgencyUser(agencyId, dto.name, dto.email, role);
    await this.audit(actorId, 'super_admin.agency_user_added', agencyId, { email: u.email, role });
    return u;
  }

  async adminUserAction(agencyId: number, userId: number, action: string, actorId: number) {
    const u = await this.prisma.agencyUser.findFirst({ where: { id: userId, agency_id: agencyId } });
    if (!u) throw new NotFoundException('Login not found');
    if (action === 'reset_password') {
      const password = tempPassword();
      await this.prisma.agencyUser.update({
        where: { id: u.id },
        data: { password_hash: await bcrypt.hash(password, BCRYPT_ROUNDS), token_version: { increment: 1 } },
      });
      await this.audit(actorId, 'super_admin.agency_user_password_reset', agencyId, { email: u.email });
      return { ok: true, tempPassword: password };
    }
    if (action === 'suspend' || action === 'activate') {
      await this.prisma.agencyUser.update({
        where: { id: u.id },
        data: { status: action === 'suspend' ? 'suspended' : 'active', token_version: { increment: 1 } },
      });
      await this.audit(actorId, `super_admin.agency_user_${action}`, agencyId, { email: u.email });
      return { ok: true };
    }
    if (action === 'delete') {
      await this.prisma.agencyUser.delete({ where: { id: u.id } });
      await this.audit(actorId, 'super_admin.agency_user_deleted', agencyId, { email: u.email });
      return { ok: true };
    }
    throw new BadRequestException('Unknown action');
  }

  /** Link / unlink a client. agencyId null = direct client. */
  async adminLinkClient(companyId: number, agencyId: number | null, actorId: number) {
    const c = await this.prisma.company.findUnique({ where: { id: companyId }, select: { id: true, agency_id: true } });
    if (!c) throw new NotFoundException('Client not found');
    if (agencyId !== null) {
      const a = await this.prisma.agency.findUnique({ where: { id: agencyId }, select: { id: true } });
      if (!a) throw new NotFoundException('Agency not found');
    }
    if (c.agency_id === agencyId) return { ok: true, agencyId };
    await this.prisma.company.update({
      where: { id: companyId },
      data: { agency_id: agencyId, agency_linked_at: agencyId ? new Date() : null },
    });
    this.hooks.invalidate();
    await this.audit(actorId, 'super_admin.agency_link', companyId, { from: c.agency_id, to: agencyId }, companyId);
    return { ok: true, agencyId };
  }

  async adminCommissions(agencyId: number, q: { status?: string; page?: number; limit?: number }) {
    return this.commissionList(agencyId, q);
  }

  async adminPayout(agencyId: number, dto: { commissionIds?: number[]; ref?: string }, actorId: number) {
    const ids = (dto.commissionIds ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 5000);
    if (!ids.length) throw new BadRequestException('Pick the commissions to mark paid.');
    const res = await this.prisma.agencyCommission.updateMany({
      where: { id: { in: ids }, agency_id: agencyId, status: 'earned' },
      data: { status: 'paid', paid_at: new Date(), payout_ref: dto.ref ? String(dto.ref).slice(0, 191) : null },
    });
    await this.audit(actorId, 'super_admin.agency_payout', agencyId, { count: res.count, ref: dto.ref ?? null });
    return { paid: res.count };
  }

  /** All agencies (id + name) for pickers. */
  async adminOptions() {
    return this.prisma.agency.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, status: true } });
  }

  // ─────────────────────────── Tenant side ───────────────────────────

  async tenantAgencyInfo(companyId: number) {
    const c = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { agency_access_enabled: true, agency: { select: { name: true, contact_email: true, contact_phone: true } } },
    });
    return {
      agency: c?.agency ? { name: c.agency.name, email: c.agency.contact_email, phone: c.agency.contact_phone } : null,
      accessEnabled: c?.agency_access_enabled ?? true,
    };
  }

  async tenantSetAccess(companyId: number, enabled: boolean, userId: number) {
    await this.prisma.company.update({ where: { id: companyId }, data: { agency_access_enabled: !!enabled } });
    this.hooks.invalidate();
    await this.prisma.auditLog
      .create({ data: { company_id: companyId, user_id: userId, action: 'settings.agency_access', entity: 'company', entity_id: companyId, metadata: { enabled: !!enabled } } })
      .catch(() => undefined);
    return this.tenantAgencyInfo(companyId);
  }

  /** Signup with ?agency=<ref> — resolve an ACTIVE agency id (null otherwise). */
  async resolveRef(ref: unknown): Promise<number | null> {
    const code = normalizeRefCode(ref);
    if (!code) return null;
    const a = await this.prisma.agency.findUnique({ where: { ref_code: code }, select: { id: true, status: true } });
    return a && a.status === 'active' ? a.id : null;
  }

  private async audit(actorId: number, action: string, entityId: number, metadata: Record<string, unknown>, companyId: number | null = null) {
    await this.prisma.auditLog
      .create({ data: { user_id: actorId, company_id: companyId, action, entity: companyId ? 'company' : 'agency', entity_id: entityId, metadata: metadata as Prisma.InputJsonValue } })
      .catch((e: Error) => this.logger.warn(`agency audit failed: ${e.message}`));
  }
}
