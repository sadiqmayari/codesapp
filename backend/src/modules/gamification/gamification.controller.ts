import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { GamificationService } from './gamification.service';
import { CreateContestDto, UpdateContestDto } from './dtos/contest.dto';
import { SetTargetDto } from './dtos/target.dto';
import { UpdateGameConfigDto } from './dtos/config.dto';
import { ModuleGuard } from '../../common/guards/module.guard';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { INBOX_ROLES } from '../../common/auth/roles';

type Actor = { userId: number; companyId: number; role: string };

const DEFAULT_RANGE_DAYS = 7;
const MAX_RANGE_DAYS = 400;

@Controller('gamification')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
// Contests + targets reach the warehouse team and HR too; the sales
// leaderboard + point weights stay with the inbox roles (method-level).
@Roles(...INBOX_ROLES, 'hr_manager', 'fulfillment', 'member')
@RequireModule('leaderboard')
export class GamificationController {
  constructor(private readonly gamification: GamificationService) {}

  // -------- read (any authenticated tenant user, agents included) --------
  @Get('leaderboard')
  @Roles(...INBOX_ROLES)
  leaderboard(
    @CurrentUser() user: Actor,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const now = new Date();
    const parse = (v: string | undefined, fallback: Date) => {
      const d = v ? new Date(v) : null;
      return d && !Number.isNaN(d.getTime()) ? d : fallback;
    };
    let toDate = parse(to, now);
    let fromDate = parse(
      from,
      new Date(toDate.getTime() - DEFAULT_RANGE_DAYS * 86_400_000),
    );
    if (fromDate > toDate) [fromDate, toDate] = [toDate, fromDate];
    // Cap the window: the reply-time query scans every message of the touched
    // chats, so an open-ended custom range could run for minutes.
    if (toDate.getTime() - fromDate.getTime() > MAX_RANGE_DAYS * 86_400_000)
      fromDate = new Date(toDate.getTime() - MAX_RANGE_DAYS * 86_400_000);
    return this.gamification.leaderboard(user.companyId, fromDate, toDate);
  }

  @Get('contests')
  contests(@CurrentUser() user: Actor) {
    return this.gamification.contests(user);
  }

  @Get('targets')
  targets(@CurrentUser() user: Actor) {
    return this.gamification.targets(user);
  }

  @Get('settings')
  @Roles(...INBOX_ROLES)
  settings(@CurrentUser() user: Actor) {
    return this.gamification.getConfig(user.companyId);
  }

  // -------- admin (owner/admin only) --------
  @Patch('settings')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  updateSettings(@CurrentUser() user: Actor, @Body() dto: UpdateGameConfigDto) {
    return this.gamification.updateConfig(user.companyId, dto);
  }

  @Post('contests/preview')
  @Roles('owner', 'admin', 'hr_manager')
  previewContest(
    @CurrentUser() user: Actor,
    @Body() body: { metric: string; audience?: string; userIds?: number[]; mode?: string; from?: string; to?: string; targetValue?: number },
  ) {
    return this.gamification.previewContest(user, body);
  }

  @Post('contests')
  @Roles('owner', 'admin', 'hr_manager') // HR: warehouse team only (service check)
  createContest(@CurrentUser() user: Actor, @Body() dto: CreateContestDto) {
    return this.gamification.createContest(user, dto);
  }

  @Patch('contests/:id')
  @Roles('owner', 'admin', 'hr_manager') // HR: warehouse team only (service check)
  updateContest(
    @CurrentUser() user: Actor,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateContestDto,
  ) {
    return this.gamification.updateContest(user, id, dto);
  }

  @Delete('contests/:id')
  @Roles('owner', 'admin', 'hr_manager') // HR: warehouse team only (service check)
  deleteContest(
    @CurrentUser() user: Actor,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.gamification.deleteContest(user, id);
  }

  @Post('targets')
  @Roles('owner', 'admin', 'hr_manager') // HR: warehouse team only (service check)
  setTarget(@CurrentUser() user: Actor, @Body() dto: SetTargetDto) {
    return this.gamification.setTarget(user, dto);
  }

  @Delete('targets/:id')
  @Roles('owner', 'admin', 'hr_manager') // HR: warehouse team only (service check)
  deleteTarget(
    @CurrentUser() user: Actor,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.gamification.deleteTarget(user, id);
  }
}
