import { BadRequestException, Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ModuleGuard } from '../../common/guards/module.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PRIVILEGED } from '../../common/auth/roles';
import { GrowthLabService } from './growth-lab.service';

type JwtUser = { userId: number; companyId: number; role: string };

class PatchDto {
  @IsObject()
  data!: Record<string, unknown>;
}
class ApproveDto {
  @IsOptional()
  @IsObject()
  edits?: Record<string, unknown>;
}
class RejectDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
class DraftDto {
  @IsIn(['post', 'video', 'image', 'broadcast', 'seo_product', 'seo_article', 'ads'])
  kind!: string;
  @IsOptional()
  @IsString()
  @MaxLength(191)
  variantId?: string;
  @IsOptional()
  @IsString()
  @MaxLength(200)
  angle?: string;
  @IsOptional()
  @IsIn(['avatar', 'product', 'slides'])
  style?: 'avatar' | 'product' | 'slides';
  @IsOptional()
  @IsInt()
  segmentId?: number;
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
class CompetitorDto {
  @IsString()
  @MaxLength(191)
  name!: string;
  @IsOptional() @IsString() @MaxLength(255) fbPage?: string;
  @IsOptional() @IsString() @MaxLength(64) igHandle?: string;
  @IsOptional() @IsString() @MaxLength(64) tiktokHandle?: string;
  @IsOptional() @IsString() @MaxLength(255) website?: string;
  @IsOptional() @IsString() @MaxLength(191) shopifyDomain?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}
class LearningDto {
  @IsIn(['lesson', 'never_do'])
  kind!: 'lesson' | 'never_do';
  @IsString()
  @MaxLength(500)
  text!: string;
}
class LearningPatchDto {
  @IsOptional() @IsString() @MaxLength(500) text?: string;
  @IsOptional() @IsBoolean() pinned?: boolean;
}
class PageQuery {
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() role?: string;
  @IsOptional() @IsString() kind?: string;
  @IsOptional() @IsString() page?: string;
}

/**
 * Growth Lab — the AI marketing team. Owner/admin only, super-admin module
 * grant `growth_lab`. Static routes before `:id` routes.
 */
@Controller('growth-lab')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...PRIVILEGED)
@RequireModule('growth_lab')
export class GrowthLabController {
  constructor(private readonly svc: GrowthLabService) {}

  @Get('overview')
  overview(@CurrentUser() u: JwtUser) {
    return this.svc.overview(u.companyId);
  }

  @Patch('profile/:part')
  patchProfile(@CurrentUser() u: JwtUser, @Param('part') part: string, @Body() dto: PatchDto) {
    if (!['brand', 'settings', 'launch', 'sprint', 'wallet'].includes(part)) throw new BadRequestException('Unknown section');
    return this.svc.patchProfile(u.companyId, u.userId, part as 'brand', dto.data);
  }

  @Post('run')
  run(@CurrentUser() u: JwtUser) {
    return this.svc.runNow(u.companyId);
  }

  @Post('draft')
  draft(@CurrentUser() u: JwtUser, @Body() dto: DraftDto) {
    return this.svc.draft(u.companyId, dto);
  }

  // ── actions ──
  @Get('actions')
  actions(@CurrentUser() u: JwtUser, @Query() q: PageQuery) {
    return this.svc.actions.list(u.companyId, { status: q.status, role: q.role, kind: q.kind, page: Number(q.page) || 1 });
  }

  @Get('actions/:id')
  action(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.actions.get(u.companyId, id);
  }

  @Post('actions/:id/approve')
  approve(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: ApproveDto) {
    return this.svc.actions.approve({ companyId: u.companyId, userId: u.userId }, id, dto.edits);
  }

  @Post('actions/:id/reject')
  reject(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: RejectDto) {
    return this.svc.actions.reject({ companyId: u.companyId, userId: u.userId }, id, dto.reason);
  }

  @Post('actions/:id/undo')
  undo(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.actions.undo({ companyId: u.companyId, userId: u.userId }, id);
  }

  @Post('actions/:id/retry')
  retry(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.actions.retry({ companyId: u.companyId, userId: u.userId }, id);
  }

  // ── creative lab + studio ──
  @Get('lab')
  lab(@CurrentUser() u: JwtUser) {
    return this.svc.lab.board(u.companyId);
  }

  @Post('lab/run')
  labRun(@CurrentUser() u: JwtUser) {
    return this.svc.labNow(u.companyId);
  }

  @Get('assets')
  assets(@CurrentUser() u: JwtUser, @Query('page') page?: string) {
    return this.svc.producer.list(u.companyId, Number(page) || 1);
  }

  @Post('assets/:id/retry')
  assetRetry(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.producer.retryAsset(u.companyId, id);
  }

  @Get('library')
  library() {
    return this.svc.library();
  }

  // ── wallet ──
  @Get('wallet')
  wallet(@CurrentUser() u: JwtUser) {
    return this.svc.ads.walletSummary(u.companyId);
  }

  @Get('wallet/campaigns')
  walletCampaigns(@CurrentUser() u: JwtUser) {
    return this.svc.walletCampaigns(u.companyId);
  }

  // ── competitors ──
  @Get('competitors')
  competitors(@CurrentUser() u: JwtUser) {
    return this.svc.radar.list(u.companyId);
  }

  @Get('competitors/brief')
  brief(@CurrentUser() u: JwtUser) {
    return this.svc.radar.latestBrief(u.companyId);
  }

  @Post('competitors/brief')
  briefNow(@CurrentUser() u: JwtUser) {
    return this.svc.briefNow(u.companyId);
  }

  @Post('competitors')
  addCompetitor(@CurrentUser() u: JwtUser, @Body() dto: CompetitorDto) {
    return this.svc.radar.create(u.companyId, dto);
  }

  @Get('competitors/:id')
  competitor(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.radar.detail(u.companyId, id);
  }

  @Patch('competitors/:id')
  editCompetitor(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: CompetitorDto) {
    return this.svc.radar.update(u.companyId, id, dto);
  }

  @Delete('competitors/:id')
  removeCompetitor(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.radar.remove(u.companyId, id);
  }

  @Post('competitors/:id/check')
  checkCompetitor(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.checkCompetitor(u.companyId, id);
  }

  // ── memory ──
  @Get('learnings')
  learnings(@CurrentUser() u: JwtUser) {
    return this.svc.learnings(u.companyId);
  }

  @Post('learnings')
  addLearning(@CurrentUser() u: JwtUser, @Body() dto: LearningDto) {
    return this.svc.addLearning(u.companyId, dto.kind, dto.text);
  }

  @Patch('learnings/:id')
  editLearning(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: LearningPatchDto) {
    return this.svc.editLearning(u.companyId, id, dto);
  }

  @Delete('learnings/:id')
  removeLearning(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.removeLearning(u.companyId, id);
  }
}
