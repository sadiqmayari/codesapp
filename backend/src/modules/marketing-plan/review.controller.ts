import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsBoolean, IsInt, IsOptional, IsString, MaxLength } from 'class-validator';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ModuleGuard } from '../../common/guards/module.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Can } from '../../common/decorators/can.decorator';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { GROWTH_ROLES, MARKETING_PLAN_ROLES } from '../../common/auth/roles';
import { ReviewService } from './review.service';

type U = { companyId: number; userId: number; role?: string };

class ActionDto {
  @IsString() @MaxLength(500) text!: string;
  @IsOptional() @IsInt() userId?: number | null;
  @IsOptional() @IsString() @MaxLength(10) dueOn?: string | null;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
  @IsOptional() @IsString() @MaxLength(200) sourceKey?: string;
}
class EditActionDto {
  @IsOptional() @IsString() @MaxLength(500) text?: string;
  @IsOptional() @IsInt() userId?: number | null;
  @IsOptional() @IsString() @MaxLength(10) dueOn?: string | null;
  @IsOptional() @IsBoolean() done?: boolean;
}

/** The weekly review and its actions. The service takes amounts out for content, design and PR roles. */
@Controller('marketing-plan')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...MARKETING_PLAN_ROLES)
@RequireModule('marketing_plan')
export class ReviewController {
  constructor(private readonly reviews: ReviewService) {}

  @Get('review')
  review(@CurrentUser() u: U, @Query('week') week?: string) {
    return this.reviews.review(u.companyId, u, week || undefined);
  }

  @Get('actions')
  actions(@CurrentUser() u: U) {
    return this.reviews.actions(u.companyId, u);
  }

  @Post('actions')
  @Roles(...GROWTH_ROLES)
  @Can('growth.manage')
  add(@CurrentUser() u: U, @Body() dto: ActionDto) {
    return this.reviews.addAction(u.companyId, u, dto);
  }

  /** Anyone may tick off their own action; the service checks. */
  @Patch('actions/:id')
  edit(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number, @Body() dto: EditActionDto) {
    return this.reviews.editAction(u.companyId, u, id, dto);
  }

  @Delete('actions/:id')
  @Roles(...GROWTH_ROLES)
  @Can('growth.manage')
  remove(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.reviews.removeAction(u.companyId, id);
  }
}
