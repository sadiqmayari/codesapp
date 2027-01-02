import { BadRequestException, Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ModuleGuard } from '../../common/guards/module.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { MARKETING_PLAN_ROLES, PRIVILEGED } from '../../common/auth/roles';
import { MarketingPlanService } from './marketing-plan.service';
import { REACH_SOURCES } from './reach-math';
import { ReachService } from './reach.service';
import { Line, LINES } from './scorecard-math';

type U = { companyId: number; userId: number; role?: string };

class SettingsDto {
  @IsOptional() @IsIn(['gross', 'net', 'ship']) basis?: string;
  @IsOptional() @IsObject() weights?: Record<string, number>;
  @IsOptional() @IsObject() tolerance?: Record<string, number>;
  @IsOptional() @IsNumber() close?: number;
  @IsOptional() @IsNumber() prRatio?: number;
  @IsOptional() @IsNumber() creativeRatio?: number;
  @IsOptional() @IsInt() prCategoryId?: number | null;
  @IsOptional() @IsInt() creativeCategoryId?: number | null;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsInt({ each: true }) learners?: number[];
  @IsOptional() @IsInt() perLearner?: number;
  @IsOptional() @IsObject() owners?: Record<string, number | null>;
  @IsOptional() @IsBoolean() weekly?: boolean;
  @IsOptional() @IsIn([...REACH_SOURCES]) reachSource?: string;
  @IsOptional() @IsObject() reachBrands?: Record<string, number>;
}
class ResultDto {
  @IsString() @MaxLength(7) month!: string;
  @IsInt() @Min(0) brandId!: number;
  @IsIn([...LINES]) line!: Line;
  @IsOptional() @IsNumber() @Min(0) @Max(1e13) value!: number | null;
  @IsOptional() @IsString() @MaxLength(255) note?: string | null;
}
class LearningDto {
  @IsString() @MaxLength(7) month!: string;
  @IsString() @MaxLength(2000) learned!: string;
  @IsString() @MaxLength(2000) applied!: string;
}
class EditLearningDto {
  @IsString() @MaxLength(2000) learned!: string;
  @IsString() @MaxLength(2000) applied!: string;
}

/**
 * Marketing plan: scorecard + learnings. Read by the whole marketing team; the
 * service takes rupee amounts out for content, design and PR roles.
 */
@Controller('marketing-plan')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...MARKETING_PLAN_ROLES)
@RequireModule('marketing_plan')
export class MarketingPlanController {
  constructor(
    private readonly plan: MarketingPlanService,
    private readonly reaches: ReachService,
  ) {}

  @Get('scorecard')
  scorecard(@CurrentUser() u: U, @Query('year') year: string, @Query('brandId') brandId?: string) {
    const b = Number(brandId);
    return this.plan.scorecard(u.companyId, Number(year), Number.isInteger(b) && b > 0 ? b : 0, u);
  }

  /** What Meta reports for a month, all three ways of counting. */
  @Get('reach')
  reach(@CurrentUser() u: U, @Query('month') month: string) {
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(String(month ?? ''))) throw new BadRequestException('month must be YYYY-MM');
    return this.reaches.month(u.companyId, month);
  }

  @Get('brands')
  brands(@CurrentUser() u: U) {
    return this.plan.brandNames(u.companyId);
  }

  @Get('unbranded')
  unbranded(@CurrentUser() u: U, @Query('month') month: string) {
    return this.plan.unbranded(u.companyId, String(month ?? ''));
  }

  @Get('settings')
  @Roles(...PRIVILEGED)
  settings(@CurrentUser() u: U) {
    return this.plan.settings(u.companyId);
  }

  @Put('settings')
  @Roles(...PRIVILEGED)
  saveSettings(@CurrentUser() u: U, @Body() dto: SettingsDto) {
    return this.plan.saveSettings(u.companyId, u.userId, { ...dto });
  }

  @Put('results')
  setResult(@CurrentUser() u: U, @Body() dto: ResultDto) {
    return this.plan.setResult(u.companyId, u, dto);
  }

  @Post('months/:month/open')
  @Roles(...PRIVILEGED)
  open(@CurrentUser() u: U, @Param('month') month: string) {
    return this.plan.setLock(u.companyId, u.userId, month, true);
  }

  @Post('months/:month/close')
  @Roles(...PRIVILEGED)
  close(@CurrentUser() u: U, @Param('month') month: string) {
    return this.plan.setLock(u.companyId, u.userId, month, false);
  }

  @Get('learnings')
  learnings(@CurrentUser() u: U, @Query('month') month: string) {
    return this.plan.learnings(u.companyId, String(month ?? ''), u);
  }

  @Post('learnings')
  writeLearning(@CurrentUser() u: U, @Body() dto: LearningDto) {
    return this.plan.writeLearning(u.companyId, u, dto);
  }

  @Patch('learnings/:id')
  editLearning(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number, @Body() dto: EditLearningDto) {
    return this.plan.editLearning(u.companyId, u, id, dto);
  }

  @Delete('learnings/:id')
  removeLearning(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.plan.removeLearning(u.companyId, u, id);
  }
}
