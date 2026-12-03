import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { SuperAdminIpGuard } from '../../common/guards/super-admin-ip.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ComposeInput, CreativeStudioService, StudioConfigData } from './creative-studio.service';
import { StudioOAuthService, isOAuthProvider } from './studio-oauth.service';

const ids = (v: unknown): number[] =>
  Array.isArray(v) ? v.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0) : [];
const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
type Who = { id?: number; userId?: number; sub?: number };
const uid = (u: Who | undefined) => Number(u?.id ?? u?.userId ?? u?.sub ?? 0);

/** Super-admin → Creative studio (CodesApp's own social accounts). */
@Controller('super-admin/creative')
@UseGuards(AuthGuard('jwt'), SuperAdminIpGuard, RolesGuard)
@Roles('super_admin')
export class CreativeStudioController {
  constructor(
    private readonly studio: CreativeStudioService,
    private readonly oauth: StudioOAuthService,
  ) {}

  @Get('overview')
  overview() {
    return this.studio.overview();
  }

  @Get('facts')
  facts() {
    return this.studio.facts();
  }

  // ── posts ──
  @Get('posts')
  posts(@Query('status') status?: string, @Query('page') page?: string) {
    return this.studio.listPosts(status, Number(page) || 1);
  }

  @Post('compose')
  compose(@Body() body: ComposeInput) {
    return this.studio.compose(body ?? {}, 'manual');
  }

  @Post('approve')
  approveMany(@Body() body: { ids?: unknown }) {
    return this.studio.approve(ids(body?.ids));
  }

  @Get('posts/:id')
  post(@Param('id', ParseIntPipe) id: number) {
    return this.studio.getPost(id);
  }

  @Patch('posts/:id')
  updatePost(@Param('id', ParseIntPipe) id: number, @Body() body: { scheduledFor?: string | null }) {
    return this.studio.updatePost(id, body ?? {});
  }

  @Post('posts/:id/approve')
  approve(@Param('id', ParseIntPipe) id: number) {
    return this.studio.approve([id]);
  }

  @Post('posts/:id/post-now')
  postNow(@Param('id', ParseIntPipe) id: number) {
    return this.studio.approve([id], true);
  }

  @Post('posts/:id/unapprove')
  unapprove(@Param('id', ParseIntPipe) id: number) {
    return this.studio.unapprove(id);
  }

  @Post('posts/:id/reject')
  reject(@Param('id', ParseIntPipe) id: number) {
    return this.studio.reject(id);
  }

  @Post('posts/:id/retry')
  retry(@Param('id', ParseIntPipe) id: number) {
    return this.studio.retry(id);
  }

  @Post('posts/:id/rewrite')
  rewrite(@Param('id', ParseIntPipe) id: number, @Body() body: { instruction?: string; images?: boolean }) {
    return this.studio.rewritePost(id, body ?? {});
  }

  @Post('posts/:id/image/regenerate')
  regenerate(@Param('id', ParseIntPipe) id: number, @Body() body: { source?: string; template?: string; brief?: string }) {
    return this.studio.regenerateImage(id, body ?? {});
  }

  @Post('posts/:id/image')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 15 * 1024 * 1024 } }))
  upload(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: { buffer: Buffer; mimetype: string } | undefined,
    @Body() body: { variantId?: string },
  ) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a picture');
    if (!IMAGE_MIMES.includes(file.mimetype)) throw new BadRequestException('Use a JPG, PNG or WebP picture');
    return this.studio.uploadImage(id, file.buffer, body?.variantId ? Number(body.variantId) : undefined);
  }

  @Patch('variants/:id')
  updateVariant(@Param('id', ParseIntPipe) id: number, @Body() body: { text?: string; title?: string | null; enabled?: boolean }) {
    return this.studio.updateVariant(id, body ?? {});
  }

  @Post('variants/:id/rewrite')
  rewriteVariant(@Param('id', ParseIntPipe) id: number, @Body() body: { instruction?: string }) {
    return this.studio.rewriteVariant(id, body?.instruction ?? '');
  }

  @Delete('variants/:id/image')
  removeImage(@Param('id', ParseIntPipe) id: number) {
    return this.studio.removeImage(id);
  }

  // ── sayings + topics ──
  @Get('sayings')
  sayings() {
    return this.studio.listSayings();
  }

  @Post('sayings')
  addSayings(@Body() body: { text?: string }) {
    return this.studio.addSayings(body?.text ?? '');
  }

  @Patch('sayings/:id')
  updateSaying(@Param('id', ParseIntPipe) id: number, @Body() body: { text?: string; archived?: boolean }) {
    return this.studio.updateSaying(id, body ?? {});
  }

  @Delete('sayings/:id')
  deleteSaying(@Param('id', ParseIntPipe) id: number) {
    return this.studio.deleteSaying(id);
  }

  @Get('topics')
  topics() {
    return this.studio.listTopics();
  }

  @Post('topics')
  addTopics(@Body() body: { topic?: string; notes?: string; kind?: string; csv?: string }) {
    return this.studio.addTopics(body ?? {});
  }

  @Delete('topics/:id')
  deleteTopic(@Param('id', ParseIntPipe) id: number) {
    return this.studio.deleteTopic(id);
  }

  // ── settings ──
  @Get('config')
  config() {
    return this.studio.getConfig();
  }

  @Put('config')
  saveConfig(@Body() body: Partial<StudioConfigData>) {
    return this.studio.updateConfig(body ?? {});
  }

  @Post('run')
  run() {
    return this.studio.tick(true);
  }

  // ── accounts ──
  @Get('accounts')
  accounts() {
    return this.studio.listAccounts();
  }

  @Post('accounts/oauth-url')
  oauthUrl(@Body() body: { provider?: string }, @CurrentUser() user: Who) {
    if (!isOAuthProvider(body?.provider)) throw new BadRequestException('Unknown provider');
    return this.oauth.authUrl(body.provider, uid(user));
  }

  @Post('accounts/oauth/exchange')
  exchange(@Body() body: { code?: string; state?: string }, @CurrentUser() user: Who) {
    return this.oauth.exchange(String(body?.code ?? ''), String(body?.state ?? ''), uid(user));
  }

  @Post('accounts/meta')
  meta(@Body() body: { token?: string }, @CurrentUser() user: Who) {
    return this.oauth.metaPick(String(body?.token ?? ''), uid(user));
  }

  @Post('accounts/connect')
  connect(@Body() body: { pickId?: string; accounts?: Array<{ channel: string; externalId: string }> }, @CurrentUser() user: Who) {
    const picks = Array.isArray(body?.accounts) ? body.accounts.map((a) => ({ channel: String(a?.channel), externalId: String(a?.externalId) })) : [];
    return this.studio.connect(String(body?.pickId ?? ''), picks, uid(user));
  }

  @Patch('accounts/:channel')
  updateAccount(@Param('channel') channel: string, @Body() body: { enabled?: boolean; mode?: string }) {
    return this.studio.updateAccount(channel, body ?? {});
  }

  @Delete('accounts/:channel')
  disconnect(@Param('channel') channel: string) {
    return this.studio.disconnect(channel);
  }
}
