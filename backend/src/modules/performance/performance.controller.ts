import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ModuleGuard } from '../../common/guards/module.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { INBOX_ROLES, PRIVILEGED } from '../../common/auth/roles';
import { PerformanceService, Viewer } from './performance.service';
import { PerformanceCoachService } from './performance-coach.service';

/**
 * Performance hub API (/api/performance). One engine for every number
 * (AgentPerformanceService). Role shaping lives in PerformanceService: agents
 * never get a colleague's money, HR gets ops + counts, ops roles get the ops
 * board. Module grant `leaderboard`.
 */
@Controller('performance')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...INBOX_ROLES, 'hr_manager', 'fulfillment', 'member')
@RequireModule('leaderboard')
export class PerformanceController {
  constructor(
    private readonly hub: PerformanceService,
    private readonly coach: PerformanceCoachService,
  ) {}

  @Get('team')
  team(
    @CurrentUser() user: Viewer,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('board') board?: string,
    @Query('storeId') storeId?: string,
  ) {
    const sid = Number(storeId) > 0 ? Math.trunc(Number(storeId)) : undefined;
    return this.hub.team(user, { from, to, board, storeId: sid });
  }

  @Get('me')
  me(@CurrentUser() user: Viewer, @Query('from') from?: string, @Query('to') to?: string) {
    return this.hub.me(user, { from, to });
  }

  @Get('trend')
  trend(
    @CurrentUser() user: Viewer,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('metric') metric?: string,
    @Query('board') board?: string,
  ) {
    return this.hub.trend(user, { from, to, metric, board });
  }

  @Get('heatmap')
  @Roles(...PRIVILEGED)
  heatmap(@CurrentUser() user: Viewer, @Query('from') from?: string, @Query('to') to?: string) {
    return this.hub.heatmap(user, { from, to });
  }

  @Get('feed')
  feed(@CurrentUser() user: Viewer) {
    return this.hub.feed(user);
  }

  @Get('coach')
  getCoach(@CurrentUser() user: Viewer, @Query('userId') userId?: string) {
    const uid = Number(userId) > 0 ? Math.trunc(Number(userId)) : undefined;
    return this.coach.get(user, { forUserId: uid });
  }

  @Post('coach/refresh')
  @Roles(...PRIVILEGED)
  refreshCoach(@CurrentUser() user: Viewer, @Body() body: { userId?: number }) {
    return this.coach.refresh(user, Number(body?.userId) > 0 ? Math.trunc(Number(body.userId)) : 0);
  }

  @Get('agent/:id')
  agent(
    @CurrentUser() user: Viewer,
    @Param('id', ParseIntPipe) id: number,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.hub.agent(user, id, { from, to });
  }

  /** Yesterday's top seller / top packer (hub banner). */
  @Get('shoutout')
  shoutout(@CurrentUser() user: Viewer) {
    return this.hub.shoutout(user);
  }

  @Post('agent/:id/notes')
  @Roles(...PRIVILEGED)
  addNote(@CurrentUser() user: Viewer, @Param('id', ParseIntPipe) id: number, @Body() body: { body?: string }) {
    return this.hub.addNote(user, id, body?.body ?? '');
  }

  @Delete('notes/:id')
  @Roles(...PRIVILEGED)
  deleteNote(@CurrentUser() user: Viewer, @Param('id', ParseIntPipe) id: number) {
    return this.hub.deleteNote(user, id);
  }
}
