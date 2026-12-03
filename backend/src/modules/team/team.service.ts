import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InboxService } from '../inbox/inbox.service';
import { CreateTeamMemberDto } from './dto/create-team-member.dto';
import { UpdateTeamMemberDto } from './dto/update-team-member.dto';
import { resolveEffectiveLimits } from '../../common/utils/effective-limits';
import { INBOX_ROLES, teamManageError } from '../../common/auth/roles';
import { InboxGateway } from '../inbox/inbox.gateway';
import { TeamAccessService } from './team-access.service';
import { WorkHoursLockService } from '../../common/services/work-hours-lock.service';
import { memberSettingsData, touchesPay } from '../attendance/member-settings';

const BCRYPT_ROUNDS = 12;

const SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  created_at: true,
} as const;

@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inbox: InboxService,
    private readonly gateway: InboxGateway,
    private readonly teamAccess: TeamAccessService,
    private readonly workLock: WorkHoursLockService,
  ) {}

  /** Throws when the actor may not manage this target / give it this role. */
  private assertCanManage(actorRole: string, targetRole: string | null, newRole?: string | null) {
    const err = teamManageError(actorRole, targetRole, newRole);
    if (err) throw new ForbiddenException(err);
  }

  /** Revoke every session of a user: bump token_version + drop live sockets. */
  private async revokeSessions(userId: number) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { token_version: { increment: 1 } },
    });
    await this.gateway.disconnectUser(userId);
  }

  list(companyId: number) {
    return this.prisma.user.findMany({
      where: { company_id: companyId, role: { not: 'super_admin' } },
      select: SELECT,
      orderBy: { created_at: 'asc' },
    });
  }

  /**
   * Add a member — ONE form, ONE write. Optional `access` (role template +
   * extra/removed rights) and `attendance` (shift, timing, pay) are validated
   * first, then the login, rights and schedule are created in a single
   * `user.create`, so nobody is ever left half set up.
   */
  async create(
    actor: { userId: number; companyId: number; role: string },
    dto: CreateTeamMemberDto,
  ) {
    const companyId = actor.companyId;
    let role: string | undefined = dto.role;
    let accessData: Record<string, unknown> = {};
    if (dto.access?.template) {
      const plan = await this.teamAccess.planForNew(actor, { ...dto.access, template: dto.access.template });
      role = plan.role;
      accessData = plan.data;
    }
    if (!role) throw new BadRequestException('Pick a role');
    if (role === 'owner' || role === 'super_admin') throw new ForbiddenException('That role cannot be given here');
    // Owner creates anyone; admin anyone but admins; HR only non-privileged roles.
    this.assertCanManage(actor.role, null, role);

    // Schedule + pay (same mapping as PATCH /attendance/members/:id).
    const attendanceData = dto.attendance ? memberSettingsData(dto.attendance) : {};
    if (dto.attendance && touchesPay(dto.attendance) && actor.role === 'hr_manager' && (role === 'admin' || role === 'hr_manager')) {
      throw new ForbiddenException("HR managers can't set an admin's or another HR manager's pay. Ask the owner.");
    }

    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('A user with this email already exists');
    }

    await this.assertUnderUserLimit(companyId);

    const password_hash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    let created;
    try {
      created = await this.prisma.user.create({
        data: {
          company_id: companyId,
          name: dto.name.trim(),
          email,
          password_hash,
          role: role as never,
          status: 'active',
          ...accessData,
          ...attendanceData,
        } as Prisma.UserUncheckedCreateInput,
        select: SELECT,
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('A user with this email already exists');
      throw e;
    }
    this.workLock.invalidate(companyId);
    await this.prisma.auditLog
      .create({
        data: {
          company_id: companyId,
          user_id: actor.userId,
          action: 'team.member_added',
          entity: 'team_access',
          entity_id: created.id,
          metadata: { name: created.name, role, template: (accessData.role_template as string | null) ?? null } as Prisma.InputJsonValue,
        },
      })
      .catch(() => undefined);
    return created;
  }

  async update(
    companyId: number,
    actorUserId: number,
    actorRole: string,
    targetId: number,
    dto: UpdateTeamMemberDto,
  ) {
    const target = await this.requireMember(companyId, targetId);
    if (target.id === actorUserId) {
      throw new BadRequestException('You cannot modify your own membership');
    }
    this.assertCanManage(actorRole, target.role, dto.role ?? null);

    // Re-activating from suspended counts against the plan again.
    if (dto.status === 'active' && target.status !== 'active') {
      await this.assertUnderUserLimit(companyId);
    }

    // Suspending here, or moving them to a role that can't open the inbox,
    // releases their chats to the pool (same as suspend()) — else those chats
    // stay assigned to someone who can no longer see them.
    const losesInbox =
      (dto.status === 'suspended' && target.status !== 'suspended') ||
      (!!dto.role && dto.role !== target.role && !(INBOX_ROLES as readonly string[]).includes(dto.role));
    if (losesInbox) {
      await this.inbox.reassignConversations(companyId, targetId, null);
    }
    const updated = await this.prisma.user.update({
      where: { id: targetId },
      data: {
        ...(dto.role && dto.role !== target.role ? { role: dto.role, role_template: null, custom_role_id: null, permission_overrides: Prisma.DbNull } : dto.role ? { role: dto.role } : {}),
        ...(dto.status ? { status: dto.status } : {}),
      },
      select: SELECT,
    });
    // A role change or a suspend revokes live sessions so the new access applies
    // everywhere at once (HTTP already re-reads role per request).
    if ((dto.role && dto.role !== target.role) || (dto.status === 'suspended' && target.status !== 'suspended')) {
      await this.revokeSessions(targetId);
    }
    return updated;
  }

  /**
   * Suspend (deactivate) a member — their JWT stops validating immediately.
   * `reassignToUserId` controls what happens to the chats still assigned to them:
   *   - a user id → move all their conversations to that ACTIVE member;
   *   - null / omitted → release them back into the unassigned pool.
   * Either way the departing agent's chats never stay stranded on a suspended
   * user (invisible to everyone else under the pool model).
   */
  async suspend(
    companyId: number,
    actorUserId: number,
    actorRole: string,
    targetId: number,
    reassignToUserId?: number | null,
  ) {
    const target = await this.requireMember(companyId, targetId);
    if (target.id === actorUserId) {
      throw new BadRequestException('You cannot remove yourself');
    }
    this.assertCanManage(actorRole, target.role);
    // Reassign/unassign BEFORE suspending so the target validation (which
    // requires an active user) is unaffected by this member's new status.
    const { count } = await this.inbox.reassignConversations(
      companyId,
      targetId,
      reassignToUserId ?? null,
    );
    const user = await this.prisma.user.update({
      where: { id: targetId },
      data: { status: 'suspended' },
      select: SELECT,
    });
    // Their pins leave with them (no stale rows in Team pins).
    await this.inbox.deleteUserPins(companyId, targetId);
    await this.revokeSessions(targetId);
    return { ...user, reassignedChats: count };
  }

  /**
   * PERMANENTLY delete a member — the row is gone, not just suspended. Use only
   * when the member is leaving for good; suspend is the reversible option.
   * We first reassign/release their chats (same as suspend), then clear every
   * reference that would otherwise block the delete or orphan a FK:
   *   - attendance_records (required user_id) are deleted;
   *   - messages / call logs / audit logs / tickets they touched are detached
   *     (user_id → null) so the history itself survives, just un-attributed.
   * All in one transaction so a partial delete can never happen.
   */
  async remove(
    companyId: number,
    actorUserId: number,
    actorRole: string,
    targetId: number,
    reassignToUserId?: number | null,
  ) {
    const target = await this.requireMember(companyId, targetId);
    if (target.id === actorUserId) {
      throw new BadRequestException('You cannot delete yourself');
    }
    this.assertCanManage(actorRole, target.role);
    await this.gateway.disconnectUser(targetId);

    // Reassign/release conversations BEFORE deleting (this emits the socket
    // event and validates an active target while the member still exists).
    const { count } = await this.inbox.reassignConversations(
      companyId,
      targetId,
      reassignToUserId ?? null,
    );

    await this.prisma.$transaction([
      // Required FK → must be removed or the delete is rejected.
      this.prisma.attendanceRecord.deleteMany({ where: { user_id: targetId } }),
      // Nullable FKs → detach so the history rows survive un-attributed.
      this.prisma.message.updateMany({
        where: { user_id: targetId },
        data: { user_id: null },
      }),
      this.prisma.callLog.updateMany({
        where: { user_id: targetId },
        data: { user_id: null },
      }),
      this.prisma.auditLog.updateMany({
        where: { user_id: targetId },
        data: { user_id: null },
      }),
      this.prisma.supportTicket.updateMany({
        where: { assigned_user_id: targetId },
        data: { assigned_user_id: null },
      }),
      // Tables without a DB foreign key: clean up so nothing points at a ghost.
      // (Approved payroll lines / commission ledger keep their user_id as
      // history on purpose.)
      this.prisma.attendanceLeaveRequest.deleteMany({ where: { user_id: targetId } }),
      this.prisma.internalThreadMember.deleteMany({ where: { user_id: targetId } }),
      this.prisma.conversationPin.deleteMany({ where: { user_id: targetId } }),
      this.prisma.contentItem.updateMany({ where: { assignee_user_id: targetId }, data: { assignee_user_id: null } }),
      this.prisma.shipment.updateMany({ where: { packed_by_user_id: targetId }, data: { packed_by_user_id: null } }),
      this.prisma.user.delete({ where: { id: targetId } }),
    ]);

    return { id: targetId, deleted: true, reassignedChats: count };
  }

  /**
   * Bulk-reassign a member's chats WITHOUT changing their status — e.g. rebalance
   * an overloaded agent, or move a suspended member's chats after the fact.
   * `toUserId` null = release to the unassigned pool.
   */
  async reassignChats(
    companyId: number,
    actorRole: string,
    fromUserId: number,
    toUserId: number | null,
  ) {
    const from = await this.requireMember(companyId, fromUserId);
    this.assertCanManage(actorRole, from.role);
    return this.inbox.reassignConversations(companyId, fromUserId, toUserId);
  }

  private async requireMember(companyId: number, id: number) {
    const user = await this.prisma.user.findFirst({
      where: { id, company_id: companyId },
    });
    if (!user) throw new NotFoundException('Team member not found');
    return user;
  }

  private async assertUnderUserLimit(companyId: number) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: { subscription: true },
    });
    if (!company?.subscription) return; // no plan → don't block
    // Honor the super-admin per-company override (user_limit_override) — the
    // single source of truth is resolveEffectiveLimits, never an inline ternary.
    const { user_limit: limit } = resolveEffectiveLimits(
      company.subscription as any,
      company as any,
    );
    if (limit <= 0) return; // no plan limit configured → don't block
    const active = await this.prisma.user.count({
      where: { company_id: companyId, status: { not: 'suspended' } },
    });
    if (active >= limit) {
      throw new ForbiddenException(
        `Plan user limit reached (${active}/${limit}). Upgrade your plan or suspend a member.`,
      );
    }
  }
}
