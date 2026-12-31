import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ModuleGuard } from '../../common/guards/module.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { GROWTH_ROLES, isPrivileged } from '../../common/auth/roles';
import { Can } from '../../common/decorators/can.decorator';
import { hidesProfit } from '../../common/auth/profit';
import type { Access } from '../../common/auth/access';
import { HideProfitInterceptor } from '../../common/interceptors/hide-profit.interceptor';
import { OWNER_DECIDES } from './autonomy';
import { GrowthLabService } from './growth-lab.service';

type JwtUser = { userId: number; companyId: number; role: string; access?: Access };

/** The founder's answers hold the product cost: not for someone whose role hides cost and profit. */
function forViewer<T extends { profile: { launch: { intake: Record<string, string> } } }>(u: JwtUser, o: T): T {
  if (!hidesProfit(u)) return o;
  return { ...o, profile: { ...o.profile, launch: { ...o.profile.launch, intake: {} } } };
}
function actionForViewer<T extends { kind: string; payload: unknown }>(u: JwtUser, a: T): T {
  return hidesProfit(u) && a.kind === 'launch_step' ? { ...a, payload: {} } : a;
}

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
 * Growth Lab — the AI marketing team. Owner/admin + the performance marketer,
 * super-admin module grant `growth_lab`. Static routes before `:id` routes.
 * The marketer may not change what the team does alone, its limits, the sprint
 * or the wallet, and may not decide on work that reaches customers directly
 * (broadcasts) or changes the store (`OWNER_DECIDES`).
 */
@Controller('growth-lab')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...GROWTH_ROLES)
@RequireModule('growth_lab')
@Can('growth.view')
@UseInterceptors(HideProfitInterceptor)
export class GrowthLabController {
  constructor(private readonly svc: GrowthLabService) {}

  /** Broadcasts and store edits are decided by an owner or admin. */
  private async mayDecide(u: JwtUser, id: number): Promise<void> {
    if (isPrivileged(u.role)) return;
    const a = await this.svc.actions.get(u.companyId, id);
    if (OWNER_DECIDES.has(a.kind)) throw new ForbiddenException('An owner or admin decides on this one');
  }

  @Get('overview')
  async overview(@CurrentUser() u: JwtUser) {
    return forViewer(u, await this.svc.overview(u.companyId));
  }

  @Patch('profile/:part')
  @Can('growth.manage')
  async patchProfile(@CurrentUser() u: JwtUser, @Param('part') part: string, @Body() dto: PatchDto) {
    if (!['brand', 'settings', 'launch', 'sprint', 'wallet'].includes(part)) throw new BadRequestException('Unknown section');
    if (part !== 'brand' && !isPrivileged(u.role)) throw new ForbiddenException('Only an owner or admin can change this');
    return forViewer(u, await this.svc.patchProfile(u.companyId, u.userId, part as 'brand', dto.data));
  }

  @Post('run')
  @Can('growth.manage')
  run(@CurrentUser() u: JwtUser) {
    return this.svc.runNow(u.companyId);
  }

  @Post('draft')
  @Can('growth.manage')
  draft(@CurrentUser() u: JwtUser, @Body() dto: DraftDto) {
    return this.svc.draft(u.companyId, dto);
  }

  // ── actions ──
  @Get('actions')
  async actions(@CurrentUser() u: JwtUser, @Query() q: PageQuery) {
    const r = await this.svc.actions.list(u.companyId, { status: q.status, role: q.role, kind: q.kind, page: Number(q.page) || 1 });
    return { ...r, rows: r.rows.map((a) => actionForViewer(u, a)) };
  }

  @Get('actions/:id')
  async action(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return actionForViewer(u, await this.svc.actions.get(u.companyId, id));
  }

  @Post('actions/:id/approve')
  @Can('growth.manage')
  async approve(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: ApproveDto) {
    await this.mayDecide(u, id);
    return this.svc.actions.approve({ companyId: u.companyId, userId: u.userId }, id, dto.edits);
  }

  @Post('actions/:id/reject')
  @Can('growth.manage')
  async reject(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: RejectDto) {
    await this.mayDecide(u, id);
    return this.svc.actions.reject({ companyId: u.companyId, userId: u.userId }, id, dto.reason);
  }

  @Post('actions/:id/undo')
  @Can('growth.manage')
  async undo(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    await this.mayDecide(u, id);
    return this.svc.actions.undo({ companyId: u.companyId, userId: u.userId }, id);
  }

  @Post('actions/:id/retry')
  @Can('growth.manage')
  async retry(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    await this.mayDecide(u, id);
    return this.svc.actions.retry({ companyId: u.companyId, userId: u.userId }, id);
  }

  // ── creative lab + studio ──
  @Get('lab')
  lab(@CurrentUser() u: JwtUser) {
    return this.svc.lab.board(u.companyId);
  }

  @Post('lab/run')
  @Can('growth.manage')
  labRun(@CurrentUser() u: JwtUser) {
    return this.svc.labNow(u.companyId);
  }

  @Get('assets')
  assets(@CurrentUser() u: JwtUser, @Query('page') page?: string) {
    return this.svc.producer.list(u.companyId, Number(page) || 1);
  }

  @Post('assets/:id/retry')
  @Can('growth.manage')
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
  @Can('growth.manage')
  briefNow(@CurrentUser() u: JwtUser) {
    return this.svc.briefNow(u.companyId);
  }

  @Post('competitors')
  @Can('growth.manage')
  addCompetitor(@CurrentUser() u: JwtUser, @Body() dto: CompetitorDto) {
    return this.svc.radar.create(u.companyId, dto);
  }

  @Get('competitors/:id')
  competitor(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.radar.detail(u.companyId, id);
  }

  @Patch('competitors/:id')
  @Can('growth.manage')
  editCompetitor(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: CompetitorDto) {
    return this.svc.radar.update(u.companyId, id, dto);
  }

  @Delete('competitors/:id')
  @Can('growth.manage')
  removeCompetitor(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.radar.remove(u.companyId, id);
  }

  @Post('competitors/:id/check')
  @Can('growth.manage')
  checkCompetitor(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.checkCompetitor(u.companyId, id);
  }

  // ── memory ──
  @Get('learnings')
  learnings(@CurrentUser() u: JwtUser) {
    return this.svc.learnings(u.companyId);
  }

  @Post('learnings')
  @Can('growth.manage')
  addLearning(@CurrentUser() u: JwtUser, @Body() dto: LearningDto) {
    return this.svc.addLearning(u.companyId, dto.kind, dto.text);
  }

  @Patch('learnings/:id')
  @Can('growth.manage')
  editLearning(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: LearningPatchDto) {
    return this.svc.editLearning(u.companyId, id, dto);
  }

  @Delete('learnings/:id')
  @Can('growth.manage')
  removeLearning(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.removeLearning(u.companyId, id);
  }
}
