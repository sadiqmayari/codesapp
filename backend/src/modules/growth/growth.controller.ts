import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Put, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '@nestjs/passport';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { GrowthService } from './growth.service';
import { AdManageService, ChangeInput } from './services/ad-manage.service';
import { AdCreateService, UploadedMedia } from './services/ad-create.service';
import { AnyCreateDraft } from './platforms/ad-writer.types';
import {
  CitySearchDto,
  CreateAccountDto,
  CreateCampaignDto,
  ManageChangesDto,
  ManageEntityDto,
  ManageLogDto,
  ManageUndoDto,
  PostsQueryDto,
  RunPostsDto,
  RunTikTokDto,
  RunYoutubeDto,
  UpdatePostDto,
  CreativeListsDto,
  AdsetPlacesDto,
  SaveDraftDto,
  SetTargetDto,
  TargetQueryDto,
} from './dtos/ad-manage.dto';
import { GrowthTargetService } from './services/growth-target.service';
import { GrowthPostsService } from './services/growth-posts.service';
import { GrowthDrivePostsService } from './services/growth-drive-posts.service';
import { GrowthTikTokPostsService } from './services/growth-tiktok-posts.service';
import { GrowthYoutubePostsService } from './services/growth-youtube-posts.service';
import {
  AskGrowthDto,
  ExploreDto,
  CompileRuleDto,
  CreateRuleDto,
  UpdateRuleDto,
  RuleEventsQueryDto,
  RuleEventStatusDto,
  CompilePlaybookDto,
  CreatePlaybookDto,
  UpdatePlaybookDto,
  PlaybookRunsQueryDto,
  ConnectAdAccountDto,
  GoogleAuthUrlDto,
  GoogleConnectDto,
  GoogleExchangeDto,
  GrowthRangeDto,
  GrowthStoreDto,
  TikTokConnectDto,
  MetaAdsExchangeDto,
  MetaAdsConnectDto,
  TikTokExchangeDto,
  UpdateAdAccountDto,
  YoutubeConnectDto,
  YoutubeOverviewDto,
} from './dtos/growth.dto';
import { GoogleOAuthService } from './platforms/google/google-oauth.service';
import { YoutubeService } from './services/youtube.service';
import { GrowthExploreService } from './services/growth-explore.service';
import { GrowthRulesService } from './services/growth-rules.service';
import { GrowthPlaybooksService } from './services/growth-playbooks.service';
import { ExploreSpec, catalogText, DIMENSIONS, DIM_LABEL, METRICS_X } from './explore/explore';
import { TikTokOAuthService } from './platforms/tiktok/tiktok-oauth.service';
import { MetaAdsOAuthService } from './platforms/meta/meta-oauth.service';
import { ModuleGuard } from '../../common/guards/module.guard';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { PRIVILEGED } from '../../common/auth/roles';

type U = { companyId: number; userId: number };

/**
 * Growth module (renamed from the Ad Report): multi-platform ad spend,
 * attribution, profit, forecasts and AI. Owner/admin only — exposes spend,
 * margins and ad credentials. Lives under /api/growth.
 */
@Controller('growth')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...PRIVILEGED)
@RequireModule('growth')
export class GrowthController {
  constructor(
    private readonly growth: GrowthService,
    private readonly manage: AdManageService,
    private readonly creator: AdCreateService,
    private readonly targets: GrowthTargetService,
    private readonly tiktok: TikTokOAuthService,
    private readonly metaOAuth: MetaAdsOAuthService,
    private readonly google: GoogleOAuthService,
    private readonly youtube: YoutubeService,
    private readonly explorer: GrowthExploreService,
    private readonly rules: GrowthRulesService,
    private readonly playbooks: GrowthPlaybooksService,
    private readonly posts: GrowthPostsService,
    private readonly tiktokPosts: GrowthTikTokPostsService,
    private readonly youtubePosts: GrowthYoutubePostsService,
    private readonly drivePosts: GrowthDrivePostsService,
  ) {}

  // ── Monthly net sales target + coach ───────────────────────────────────────
  @Get('targets')
  target(@CurrentUser() u: U, @Query() q: TargetQueryDto) {
    return this.targets.status(u.companyId, q.month, q.storeId);
  }

  @Put('targets')
  setTarget(@CurrentUser() u: U, @Body() dto: SetTargetDto) {
    return this.targets.set(u.companyId, u.userId, dto);
  }

  @Get('targets/coach')
  coach(@CurrentUser() u: U, @Query() q: TargetQueryDto) {
    return this.targets.coach(u.companyId, q.month, q.storeId);
  }

  @Get('catalog')
  catalog() {
    return this.growth.catalog();
  }

  @Get('status')
  status(@CurrentUser() u: U) {
    return this.growth.status(u.companyId);
  }

  @Get('overview')
  overview(@CurrentUser() u: U, @Query() q: GrowthRangeDto) {
    return this.growth.query.overview(u.companyId, q);
  }

  @Get('campaigns')
  campaigns(@CurrentUser() u: U, @Query() q: GrowthRangeDto) {
    return this.growth.query.campaigns(u.companyId, q);
  }

  @Get('creatives')
  creatives(@CurrentUser() u: U, @Query() q: GrowthRangeDto) {
    return this.growth.query.creatives(u.companyId, q);
  }

  @Get('attribution')
  attribution(@CurrentUser() u: U, @Query() q: GrowthRangeDto) {
    return this.growth.query.attribution(u.companyId, q);
  }

  @Get('reconciliation')
  reconciliation(@CurrentUser() u: U, @Query() q: GrowthRangeDto) {
    return this.growth.query.reconciliation(u.companyId, q);
  }

  @Get('customers')
  customers(@CurrentUser() u: U, @Query() q: GrowthRangeDto) {
    return this.growth.query.customers(u.companyId, q);
  }

  @Get('forecast')
  forecast(@CurrentUser() u: U, @Query() q: GrowthStoreDto) {
    return this.growth.forecast.forecast(u.companyId, q.storeId);
  }

  @Get('opportunities')
  opportunities(@CurrentUser() u: U, @Query() q: GrowthRangeDto) {
    return this.growth.opportunities.list(u.companyId, q);
  }

  @Get('brief')
  brief(@CurrentUser() u: U, @Query() q: GrowthRangeDto) {
    return this.growth.ai.brief(u.companyId, q);
  }

  /** Flexible metric × breakdown query (the same engine Ask Growth's `explore` tool uses). */
  @Post('explore')
  explore(@CurrentUser() u: U, @Body() dto: ExploreDto) {
    return this.explorer.run(u.companyId, dto as unknown as Partial<ExploreSpec>);
  }

  @Get('explore/catalog')
  exploreCatalog() {
    return {
      metrics: Object.entries(METRICS_X).map(([id, m]) => ({ id, label: m.label, format: m.format, needs: m.needs, desc: m.desc, lowerBetter: !!m.lowerBetter })),
      dimensions: DIMENSIONS.map((id) => ({ id, label: DIM_LABEL[id] })),
      summary: catalogText(),
    };
  }

  // ── Rules (plain-language checks on a schedule; actions are suggestions) ────
  @Post('rules/compile')
  compileRule(@CurrentUser() u: U, @Body() dto: CompileRuleDto) {
    return this.rules.compile(u.companyId, u.userId, dto.text, dto.storeId);
  }

  @Get('rules')
  listRules(@CurrentUser() u: U) {
    return this.rules.list(u.companyId);
  }

  @Post('rules')
  createRule(@CurrentUser() u: U, @Body() dto: CreateRuleDto) {
    return this.rules.create(u.companyId, u.userId, dto);
  }

  @Get('rules/events')
  ruleEvents(@CurrentUser() u: U, @Query() q: RuleEventsQueryDto) {
    return this.rules.events(u.companyId, q);
  }

  @Patch('rules/events/:id')
  ruleEventStatus(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number, @Body() dto: RuleEventStatusDto) {
    return this.rules.setEventStatus(u.companyId, u.userId, id, dto.status);
  }

  @Patch('rules/:id')
  updateRule(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateRuleDto) {
    return this.rules.update(u.companyId, id, dto);
  }

  @Delete('rules/:id')
  deleteRule(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.rules.remove(u.companyId, id);
  }

  @Post('rules/:id/run')
  runRule(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.rules.runNow(u.companyId, id);
  }

  // ── Playbooks (saved routines of report/rule steps) ───────────────────────
  @Get('playbooks/templates')
  playbookTemplates() {
    return this.playbooks.templates();
  }

  @Post('playbooks/compile')
  compilePlaybook(@CurrentUser() u: U, @Body() dto: CompilePlaybookDto) {
    return this.playbooks.compile(u.companyId, u.userId, dto.text);
  }

  @Get('playbooks')
  listPlaybooks(@CurrentUser() u: U) {
    return this.playbooks.list(u.companyId);
  }

  @Post('playbooks')
  createPlaybook(@CurrentUser() u: U, @Body() dto: CreatePlaybookDto) {
    return this.playbooks.create(u.companyId, u.userId, dto);
  }

  @Get('playbooks/runs')
  playbookRuns(@CurrentUser() u: U, @Query() q: PlaybookRunsQueryDto) {
    return this.playbooks.runs(u.companyId, q);
  }

  @Patch('playbooks/runs/:id')
  playbookRunStatus(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number, @Body() dto: RuleEventStatusDto) {
    return this.playbooks.setRunStatus(u.companyId, u.userId, id, dto.status);
  }

  @Patch('playbooks/:id')
  updatePlaybook(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdatePlaybookDto) {
    return this.playbooks.update(u.companyId, id, dto);
  }

  @Delete('playbooks/:id')
  deletePlaybook(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.playbooks.remove(u.companyId, id);
  }

  @Post('playbooks/:id/run')
  runPlaybook(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.playbooks.runNow(u.companyId, id);
  }

  @Post('ask')
  ask(@CurrentUser() u: U, @Body() dto: AskGrowthDto) {
    return this.growth.ai.ask(u.companyId, u.userId, dto.question, dto, dto.history ?? []);
  }

  // ── Connections ────────────────────────────────────────────────────────────
  @Get('accounts')
  accounts(@CurrentUser() u: U) {
    return this.growth.accounts.list(u.companyId);
  }

  @Post('accounts')
  connect(@CurrentUser() u: U, @Body() dto: ConnectAdAccountDto) {
    return this.growth.connect(u.companyId, dto);
  }

  // ── Meta "Connect with Facebook" (ad accounts, CodesApp's own Meta app) ────
  @Get('meta/oauth/config')
  metaOAuthConfig() {
    return this.metaOAuth.publicConfig();
  }

  @Post('meta/oauth/exchange')
  metaExchange(@CurrentUser() u: U, @Body() dto: MetaAdsExchangeDto) {
    return this.metaOAuth.exchange(u.companyId, dto.code);
  }

  @Post('meta/oauth/connect')
  metaConnect(@CurrentUser() u: U, @Body() dto: MetaAdsConnectDto) {
    return this.growth.connectMeta(u.companyId, dto);
  }

  // ── TikTok "Connect with TikTok" (advertiser authorisation) ────────────────
  @Post('tiktok/oauth/url')
  tiktokAuthUrl(@CurrentUser() u: U) {
    return this.tiktok.authUrl(u.companyId, u.userId);
  }

  @Post('tiktok/oauth/exchange')
  tiktokExchange(@CurrentUser() u: U, @Body() dto: TikTokExchangeDto) {
    return this.tiktok.exchange(u.companyId, u.userId, dto.authCode, dto.state);
  }

  @Post('tiktok/oauth/connect')
  tiktokConnect(@CurrentUser() u: U, @Body() dto: TikTokConnectDto) {
    return this.growth.connectTikTok(u.companyId, dto);
  }

  // ── Google "Connect with Google" (Ads accounts + YouTube channels) ─────────
  @Post('google/oauth/url')
  googleAuthUrl(@CurrentUser() u: U, @Body() dto: GoogleAuthUrlDto) {
    return this.google.authUrl(u.companyId, u.userId, dto.purpose);
  }

  @Post('google/oauth/exchange')
  googleExchange(@CurrentUser() u: U, @Body() dto: GoogleExchangeDto) {
    return this.google.exchange(u.companyId, u.userId, dto.code, dto.state);
  }

  @Post('google/oauth/connect')
  googleConnect(@CurrentUser() u: U, @Body() dto: GoogleConnectDto) {
    return this.growth.connectGoogle(u.companyId, dto);
  }

  // ── YouTube channels (stats, link to Ads, uploads for video ads) ───────────
  @Post('youtube/connect')
  youtubeConnect(@CurrentUser() u: U, @Body() dto: YoutubeConnectDto) {
    return this.youtube.connect(u.companyId, dto.pickId, dto.channelIds);
  }

  @Get('youtube/channels')
  youtubeChannels(@CurrentUser() u: U) {
    return this.youtube.list(u.companyId);
  }

  @Delete('youtube/channels/:id')
  youtubeDisconnect(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.youtube.disconnect(u.companyId, id);
  }

  @Post('youtube/sync')
  youtubeSync(@CurrentUser() u: U) {
    return this.youtube.requestForCompany(u.companyId);
  }

  @Get('youtube/overview')
  youtubeOverview(@CurrentUser() u: U, @Query() q: YoutubeOverviewDto) {
    return this.youtube.overview(u.companyId, q);
  }

  @Patch('accounts/:id')
  updateAccount(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateAdAccountDto) {
    return this.growth.accounts.update(u.companyId, id, dto);
  }

  @Delete('accounts/:id')
  disconnect(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.growth.disconnect(u.companyId, id);
  }

  @Post('accounts/:id/sync')
  async syncAccount(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    await this.growth.accounts.get(u.companyId, id);
    return this.growth.sync.request(id);
  }

  @Post('sync/today')
  syncToday(@CurrentUser() u: U) {
    return this.growth.sync.requestToday(u.companyId);
  }

  @Post('sync')
  syncAll(@CurrentUser() u: U) {
    return this.growth.sync.requestForCompany(u.companyId);
  }

  @Post('rebuild')
  rebuild(@CurrentUser() u: U) {
    return this.growth.rebuild(u.companyId);
  }

  @Post('backfill/attribution')
  backfillAttribution(@CurrentUser() u: U) {
    return this.growth.backfillAttribution(u.companyId);
  }

  @Get('backfill/financials')
  financialsCoverage(@CurrentUser() u: U) {
    return this.growth.financialsCoverage(u.companyId);
  }

  @Post('backfill/financials')
  backfillFinancials(@CurrentUser() u: U) {
    return this.growth.backfillFinancials(u.companyId);
  }

  @Post('cogs/sync')
  syncCogs(@CurrentUser() u: U) {
    return this.growth.syncCogs(u.companyId);
  }
  // ── Ad management (the ONLY write path to ad platforms) ────────────────────
  @Get('manage/access')
  manageAccess(@CurrentUser() u: U) {
    return this.manage.access(u.companyId);
  }

  @Get('manage/settings')
  manageSettings(@CurrentUser() u: U, @Query() q: ManageEntityDto) {
    return this.manage.settings(u.companyId, q.level, q.entityId);
  }

  @Post('manage/preview')
  managePreview(@CurrentUser() u: U, @Body() dto: ManageChangesDto) {
    return this.manage.preview(u.companyId, dto.changes as unknown as ChangeInput[]);
  }

  @Post('manage/publish')
  @RequireModule('growth_publish')
  managePublish(@CurrentUser() u: U, @Body() dto: ManageChangesDto) {
    return this.manage.publish({ companyId: u.companyId, userId: u.userId }, dto.changes as unknown as ChangeInput[]);
  }

  @Post('manage/duplicate')
  @RequireModule('growth_publish')
  manageDuplicate(@CurrentUser() u: U, @Body() dto: ManageEntityDto) {
    return this.manage.duplicate({ companyId: u.companyId, userId: u.userId }, dto.level, dto.entityId);
  }

  @Get('manage/log')
  manageLog(@CurrentUser() u: U, @Query() q: ManageLogDto) {
    return this.manage.log(u.companyId, q);
  }

  @Post('manage/undo')
  @RequireModule('growth_publish')
  manageUndo(@CurrentUser() u: U, @Body() dto: ManageUndoDto) {
    return this.manage.undo({ companyId: u.companyId, userId: u.userId }, dto);
  }

  // ── Creatives library: Instagram + Facebook posts, run as ads (created PAUSED) ──
  @Get('posts')
  listPosts(@CurrentUser() u: U, @Query() q: PostsQueryDto) {
    return this.posts.list(u.companyId, q.accountId, q.tiktokId, q.googleId);
  }

  @Get('posts/options')
  postOptions(@CurrentUser() u: U, @Query() q: CreateAccountDto) {
    return this.posts.options(u.companyId, q.accountId);
  }

  @Post('posts/sync')
  syncPosts(@CurrentUser() u: U, @Body() dto: CreateAccountDto) {
    return this.posts.request(u.companyId, dto.accountId);
  }

  @Post('posts/run')
  @RequireModule('growth_publish')
  runPosts(@CurrentUser() u: U, @Body() dto: RunPostsDto) {
    return this.posts.run({ companyId: u.companyId, userId: u.userId }, dto);
  }

  @Get('posts/tiktok/options')
  tiktokOptions(@CurrentUser() u: U, @Query() q: CreateAccountDto) {
    return this.tiktokPosts.options(u.companyId, q.accountId);
  }

  @Post('posts/tiktok/run')
  @RequireModule('growth_publish')
  runTikTok(@CurrentUser() u: U, @Body() dto: RunTikTokDto) {
    return this.tiktokPosts.request({ companyId: u.companyId, userId: u.userId }, dto);
  }

  @Get('posts/youtube/options')
  youtubeOptions(@CurrentUser() u: U, @Query() q: CreateAccountDto) {
    return this.youtubePosts.options(u.companyId, q.accountId);
  }

  @Post('posts/youtube/run')
  @RequireModule('growth_publish')
  runYoutube(@CurrentUser() u: U, @Body() dto: RunYoutubeDto) {
    return this.youtubePosts.request({ companyId: u.companyId, userId: u.userId }, dto);
  }

  /** Google's own page to pick files (or to connect Drive first). */
  @Get('posts/drive/pick')
  drivePick(@CurrentUser() u: U) {
    return this.drivePosts.pickUrl(u.companyId);
  }

  @Delete('posts/:id')
  removeFile(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.drivePosts.remove(u.companyId, id);
  }

  /** How a run in the background went. */
  @Get('posts/run/:logId')
  runProgress(@CurrentUser() u: U, @Param('logId', ParseIntPipe) logId: number) {
    return this.tiktokPosts.progress(u.companyId, logId);
  }

  @Get('posts/places')
  adsetPlaces(@CurrentUser() u: U, @Query() q: AdsetPlacesDto) {
    return this.posts.places(u.companyId, q.accountId, q.adsetId);
  }

  @Put('posts/lists')
  creativeLists(@CurrentUser() u: U, @Body() dto: CreativeListsDto) {
    return this.posts.saveLists(u.companyId, dto);
  }

  @Get('posts/:id/play')
  playPost(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.posts.play(u.companyId, id);
  }

  @Get('ads/:adId/play')
  playAd(@CurrentUser() u: U, @Param('adId') adId: string) {
    return this.posts.playAd(u.companyId, adId);
  }

  @Patch('posts/:id')
  updatePost(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdatePostDto) {
    return this.posts.update(u.companyId, id, dto);
  }

  // ── Create (everything is created PAUSED) ──────────────────────────────────
  @Get('create/assets')
  createAssets(@CurrentUser() u: U, @Query() q: CreateAccountDto) {
    return this.creator.assets(u.companyId, q.accountId);
  }

  @Get('create/cities')
  createCities(@CurrentUser() u: U, @Query() q: CitySearchDto) {
    return this.creator.searchCities(u.companyId, q.accountId, q.q, q.country ?? 'PK');
  }

  @Post('create/media')
  @RequireModule('growth_publish')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 200 * 1024 * 1024 } }))
  createMedia(@CurrentUser() u: U, @Query() q: CreateAccountDto, @UploadedFile() file?: UploadedMedia) {
    return this.creator.uploadMedia(u.companyId, q.accountId, file);
  }

  @Get('create/draft')
  getDraft(@CurrentUser() u: U) {
    return this.creator.getDraft({ companyId: u.companyId, userId: u.userId });
  }

  @Put('create/draft')
  saveDraft(@CurrentUser() u: U, @Body() dto: SaveDraftDto) {
    return this.creator.saveDraft({ companyId: u.companyId, userId: u.userId }, dto.payload ?? null);
  }

  @Post('create')
  @RequireModule('growth_publish')
  createCampaign(@CurrentUser() u: U, @Body() dto: CreateCampaignDto) {
    return this.creator.create({ companyId: u.companyId, userId: u.userId }, dto.accountId, dto.draft as unknown as AnyCreateDraft);
  }
}
