import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TeamService } from './team.service';
import { TeamAccessService, SetAccessInput } from './team-access.service';
import { CreateTeamMemberDto } from './dto/create-team-member.dto';
import { UpdateTeamMemberDto } from './dto/update-team-member.dto';
import { HR_ADMIN } from '../../common/auth/roles';

type Actor = { userId: number; companyId: number; role: string };

@Controller('team')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard)
// HR managers manage non-privileged staff (TeamService.assertCanManage).
@Roles(...HR_ADMIN)
export class TeamController {
  constructor(
    private readonly teamService: TeamService,
    private readonly teamAccess: TeamAccessService,
  ) {}

  // ---- Roles & access v2 (static routes before ':id') ----
  @Get('access/catalog')
  accessCatalog(@CurrentUser() user: Actor) {
    return this.teamAccess.catalog(user.companyId);
  }

  @Get('access/members')
  accessMembers(@CurrentUser() user: Actor) {
    return this.teamAccess.members(user.companyId);
  }

  @Get('access/suggestions')
  @Roles('owner', 'admin')
  accessSuggestions(@CurrentUser() user: Actor) {
    return this.teamAccess.suggestions(user.companyId);
  }

  @Post('roles')
  @Roles('owner', 'admin')
  createRole(@CurrentUser() user: Actor, @Body() body: { name: string; baseTemplate: string; permissions?: string[]; settings?: Record<string, unknown> }) {
    return this.teamAccess.createRole(user, body as never);
  }

  @Patch('roles/:roleId')
  @Roles('owner', 'admin')
  updateRole(@CurrentUser() user: Actor, @Param('roleId', ParseIntPipe) roleId: number, @Body() body: { name?: string; permissions?: string[]; settings?: Record<string, unknown> }) {
    return this.teamAccess.updateRole(user, roleId, body as never);
  }

  @Delete('roles/:roleId')
  @Roles('owner', 'admin')
  deleteRole(@CurrentUser() user: Actor, @Param('roleId', ParseIntPipe) roleId: number) {
    return this.teamAccess.deleteRole(user, roleId);
  }

  @Get(':id/access/history')
  accessHistory(@CurrentUser() user: Actor, @Param('id', ParseIntPipe) id: number) {
    return this.teamAccess.history(user.companyId, id);
  }

  @Patch(':id/access')
  setAccess(@CurrentUser() user: Actor, @Param('id', ParseIntPipe) id: number, @Body() body: SetAccessInput) {
    return this.teamAccess.setAccess(user, id, body ?? {});
  }

  @Get()
  list(@CurrentUser() user: Actor) {
    return this.teamService.list(user.companyId);
  }

  @Post()
  create(@CurrentUser() user: Actor, @Body() dto: CreateTeamMemberDto) {
    return this.teamService.create(user.companyId, user.role, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: Actor,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTeamMemberDto,
  ) {
    return this.teamService.update(
      user.companyId,
      user.userId,
      user.role,
      id,
      dto,
    );
  }

  @Delete(':id')
  suspend(
    @CurrentUser() user: Actor,
    @Param('id', ParseIntPipe) id: number,
    @Body() body?: { reassignToUserId?: number | null },
  ) {
    const to = normalizeTarget(body?.reassignToUserId);
    return this.teamService.suspend(user.companyId, user.userId, user.role, id, to);
  }

  /** Permanently delete a member (irreversible — suspend is the reversible path).
   *  Chats are reassigned/released first, exactly like suspend. */
  @Delete(':id/permanent')
  remove(
    @CurrentUser() user: Actor,
    @Param('id', ParseIntPipe) id: number,
    @Body() body?: { reassignToUserId?: number | null },
  ) {
    const to = normalizeTarget(body?.reassignToUserId);
    return this.teamService.remove(user.companyId, user.userId, user.role, id, to);
  }

  /** Bulk-reassign a member's conversations to another agent (or release them to
   *  the unassigned pool when `toUserId` is null). Works for active or suspended
   *  members — the common case is a departed agent whose chats need a new owner. */
  @Post(':id/reassign-chats')
  reassignChats(
    @CurrentUser() user: Actor,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { toUserId?: number | null },
  ) {
    return this.teamService.reassignChats(
      user.companyId,
      user.role,
      id,
      normalizeTarget(body?.toUserId),
    );
  }
}

/** Coerce an optional reassignment target: a finite positive number → that id;
 *  anything else (null/undefined/empty/invalid) → null (unassign). */
function normalizeTarget(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}
