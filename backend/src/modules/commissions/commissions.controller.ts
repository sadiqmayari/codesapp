import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CommissionsService } from './commissions.service';
import { CommissionPlanDto, PreviewPlanDto } from './dto/commission-plan.dto';
import { ModuleGuard } from '../../common/guards/module.guard';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { HR_ADMIN } from '../../common/auth/roles';

type JwtUser = { userId: number; companyId: number; role: string };

@Controller('commissions')
@UseGuards(AuthGuard('jwt'), TenantGuard, ModuleGuard)
@RequireModule('commissions')
export class CommissionsController {
  constructor(private readonly commissions: CommissionsService) {}

  /** Every member: my earnings this month. */
  @Get('me')
  me(@CurrentUser() user: JwtUser, @Query('month') month?: string) {
    return this.commissions.mine(user.companyId, user, month);
  }

  @Get('plans')
  @UseGuards(RolesGuard)
  @Roles(...HR_ADMIN)
  plans(@CurrentUser() user: JwtUser) {
    return this.commissions.listPlans(user.companyId);
  }

  @Post('plans')
  @UseGuards(RolesGuard)
  @Roles(...HR_ADMIN)
  create(@CurrentUser() user: JwtUser, @Body() dto: CommissionPlanDto) {
    return this.commissions.createPlan(user.companyId, user.userId, dto);
  }

  @Patch('plans/:id')
  @UseGuards(RolesGuard)
  @Roles(...HR_ADMIN)
  update(@CurrentUser() user: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: CommissionPlanDto) {
    return this.commissions.updatePlan(user.companyId, id, dto);
  }

  @Delete('plans/:id')
  @UseGuards(RolesGuard)
  @Roles(...HR_ADMIN)
  remove(@CurrentUser() user: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.commissions.deletePlan(user.companyId, id);
  }

  @Post('preview')
  @UseGuards(RolesGuard)
  @Roles(...HR_ADMIN)
  preview(@CurrentUser() user: JwtUser, @Body() dto: PreviewPlanDto) {
    return this.commissions.preview(user.companyId, dto, { userId: user.userId, role: user.role });
  }

  @Get('statement')
  @UseGuards(RolesGuard)
  @Roles(...HR_ADMIN)
  statement(@CurrentUser() user: JwtUser, @Query('month') month: string) {
    return this.commissions.statement(user.companyId, month, { userId: user.userId, role: user.role });
  }

  @Post('backfill')
  @UseGuards(RolesGuard)
  @Roles(...HR_ADMIN)
  backfill(@CurrentUser() user: JwtUser) {
    return this.commissions.backfill(user.companyId);
  }
}
