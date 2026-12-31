import { BadRequestException, Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ModuleGuard } from '../../common/guards/module.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { Can } from '../../common/decorators/can.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { GROWTH_ROLES } from '../../common/auth/roles';
import { SharedStateService } from '../../common/services/shared-state.service';
import { GlRadarService } from '../growth-lab/services/gl-radar.service';
import { GlProfileService } from '../growth-lab/services/gl-profile.service';
import { CiInsightsService } from './ci-insights.service';
import { CiAdsService } from './ci-ads.service';
import { CiWorkerService } from './ci-worker.service';
import { STORE_EVERY_HOURS } from './ci-math';

type JwtUser = { userId: number; companyId: number; role: string };

class CompetitorDto {
  @IsString() @MaxLength(191) name!: string;
  @IsOptional() @IsString() @MaxLength(255) fbPage?: string;
  @IsOptional() @IsString() @MaxLength(64) igHandle?: string;
  @IsOptional() @IsString() @MaxLength(64) tiktokHandle?: string;
  @IsOptional() @IsString() @MaxLength(255) website?: string;
  @IsOptional() @IsString() @MaxLength(191) shopifyDomain?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}
class AlertsDto {
  @IsOptional() @IsBoolean() new_product?: boolean;
  @IsOptional() @IsBoolean() price_drop?: boolean;
  @IsOptional() @IsBoolean() sale_start?: boolean;
  @IsOptional() @IsBoolean() sold_out?: boolean;
  @IsOptional() @IsBoolean() hot_product?: boolean;
  @IsOptional() @IsBoolean() new_ad?: boolean;
  @IsOptional() @IsBoolean() proven_ad?: boolean;
  @IsOptional() @IsBoolean() offer?: boolean;
}
class SettingsDto {
  @IsOptional() @IsIn([...STORE_EVERY_HOURS]) storeEveryHours?: number;
  @IsOptional() @IsBoolean() ads?: boolean;
  @IsOptional() @IsBoolean() social?: boolean;
  @IsOptional() @IsBoolean() discovery?: boolean;
  @IsOptional() @IsBoolean() market?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(40, { each: true }) keywords?: string[];
  @IsOptional() @IsObject() @ValidateNested() @Type(() => AlertsDto) alerts?: AlertsDto;
}
class SaveDto {
  @IsBoolean() saved!: boolean;
}
class SwipeQueryDto {
  @IsOptional() @IsString() competitorId?: string;
  @IsOptional() @IsIn(['proven', 'scaling', 'testing', 'stopped']) label?: string;
  @IsOptional() @IsString() @MaxLength(32) angle?: string;
  @IsOptional() @IsIn(['1', 'true']) saved?: string;
  @IsOptional() @IsIn(['1', '0']) active?: string;
  @IsOptional() @IsString() @MaxLength(80) q?: string;
  @IsOptional() @IsIn(['strength', 'newest', 'days']) sort?: 'strength' | 'newest' | 'days';
  @IsOptional() @IsString() page?: string;
}
class H2hQueryDto {
  @IsOptional() @IsString() @MaxLength(60) ids?: string;
}
const int = (v: string | undefined) => {
  const x = Number(v);
  return Number.isInteger(x) && x > 0 ? x : undefined;
};

/** Competitor intel — owner/admin/marketer, module grant `competitor_intel`. */
@Controller('competitors')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...GROWTH_ROLES)
@RequireModule('competitor_intel')
@Can('growth.view')
export class CompetitorIntelController {
  constructor(
    private readonly insights: CiInsightsService,
    private readonly ads: CiAdsService,
    private readonly worker: CiWorkerService,
    private readonly radar: GlRadarService,
    private readonly profiles: GlProfileService,
    private readonly shared: SharedStateService,
  ) {}

  @Get()
  overview(@CurrentUser() u: JwtUser) {
    return this.insights.overview(u.companyId);
  }

  @Get('settings')
  settings(@CurrentUser() u: JwtUser) {
    return this.insights.settings(u.companyId);
  }

  @Patch('settings')
  saveSettings(@CurrentUser() u: JwtUser, @Body() dto: SettingsDto) {
    return this.insights.saveSettings(u.companyId, dto as unknown as Record<string, unknown>);
  }

  @Get('ads')
  swipe(@CurrentUser() u: JwtUser, @Query() q: SwipeQueryDto) {
    return this.ads.swipe(u.companyId, {
      competitorId: int(q.competitorId),
      label: q.label,
      angle: q.angle,
      saved: !!q.saved,
      active: q.active === '1' ? true : q.active === '0' ? false : undefined,
      q: q.q?.trim() || undefined,
      sort: q.sort,
      page: int(q.page),
    });
  }

  @Post('ads/:id/save')
  save(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: SaveDto) {
    return this.ads.setSaved(u.companyId, id, dto.saved);
  }

  @Post('ads/:id/breakdown')
  breakdown(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.ads.breakdown(u.companyId, id);
  }

  @Get('head-to-head')
  h2h(@CurrentUser() u: JwtUser, @Query() q: H2hQueryDto) {
    const ids = (q.ids ?? '')
      .split(',')
      .map((x) => int(x))
      .filter((x): x is number => !!x);
    return this.insights.headToHead(u.companyId, ids);
  }

  @Get('market')
  market(@CurrentUser() u: JwtUser) {
    return this.insights.market(u.companyId);
  }

  @Get('suggestions')
  suggestions(@CurrentUser() u: JwtUser) {
    return this.insights.suggestions(u.companyId);
  }

  @Post('suggestions/run')
  async discover(@CurrentUser() u: JwtUser) {
    const key = `ci:discover-now:${u.companyId}`;
    if (await this.shared.get<number>(key)) throw new BadRequestException('A search ran a moment ago — try again in an hour');
    await this.shared.set(key, Date.now(), 3600);
    const cap = await this.profiles
      .get(u.companyId)
      .then((p) => p.settings.monthlyGenCapCents)
      .catch(() => 0);
    return this.insights.discover(u.companyId, cap);
  }

  @Post('suggestions/:id/add')
  async accept(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    const c = await this.insights.acceptSuggestion(u.companyId, id);
    await this.worker.checkNow(u.companyId, c.id);
    return c;
  }

  @Post('suggestions/:id/ignore')
  ignore(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.insights.ignoreSuggestion(u.companyId, id);
  }

  @Post('summary')
  async summary(@CurrentUser() u: JwtUser) {
    const key = `ci:summary-now:${u.companyId}`;
    if (await this.shared.get<number>(key)) throw new BadRequestException('A summary was made a moment ago');
    await this.shared.set(key, Date.now(), 600);
    return this.insights.weeklySummary(u.companyId);
  }

  @Get('products/:pid/history')
  productHistory(@CurrentUser() u: JwtUser, @Param('pid', ParseIntPipe) pid: number) {
    return this.insights.productHistory(u.companyId, pid);
  }

  @Post()
  async create(@CurrentUser() u: JwtUser, @Body() dto: CompetitorDto) {
    const c = await this.radar.create(u.companyId, dto);
    await this.worker.checkNow(u.companyId, c.id);
    return c;
  }

  @Get(':id')
  profile(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.insights.profile(u.companyId, id);
  }

  @Patch(':id')
  async update(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: CompetitorDto) {
    const c = await this.radar.update(u.companyId, id, dto);
    return c;
  }

  @Delete(':id')
  remove(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.radar.remove(u.companyId, id);
  }

  @Post(':id/check')
  async check(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    const key = `ci:check-now:${id}`;
    if (await this.shared.get<number>(key)) return { queued: false, reason: 'Checked a few minutes ago' };
    await this.shared.set(key, Date.now(), 600);
    return this.worker.checkNow(u.companyId, id);
  }
}
