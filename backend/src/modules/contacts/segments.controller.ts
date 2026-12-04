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
import { SegmentsService } from './segments.service';
import { SmartSegmentsService } from './smart-segments.service';
import {
  CreateSegmentDto,
  SegmentPreviewQueryDto,
  SegmentSettingsDto,
  UpdateSegmentDto,
} from './dto/create-segment.dto';
import { INBOX_ROLES, PRIVILEGED } from '../../common/auth/roles';

/**
 * Segments drive broadcast audiences, so create/edit/delete are owner/admin.
 * Reading (list/preview/count) stays open to every member — the broadcast
 * builder and contacts filter need it.
 */
@Controller('contacts/segments')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard)
@Roles(...INBOX_ROLES)
export class SegmentsController {
  constructor(
    private readonly segmentsService: SegmentsService,
    private readonly smart: SmartSegmentsService,
  ) {}

  @Get()
  async list(@CurrentUser() user: { companyId: number }) {
    await this.smart.kick(user.companyId).catch(() => undefined);
    return this.segmentsService.list(user.companyId);
  }

  // ── Smart segments (static routes BEFORE `:id`) ─────────────────────────

  @Get('settings')
  settings(@CurrentUser() user: { companyId: number }) {
    return this.smart.getSettings(user.companyId);
  }

  @Patch('settings')
  @UseGuards(RolesGuard)
  @Roles(...PRIVILEGED)
  setSettings(@CurrentUser() user: { companyId: number }, @Body() dto: SegmentSettingsDto) {
    return this.smart.setSettings(user.companyId, dto);
  }

  @Post('refresh')
  @UseGuards(RolesGuard)
  @Roles(...PRIVILEGED)
  async refresh(@CurrentUser() user: { companyId: number }) {
    await this.smart.enqueue(user.companyId, true);
    return { queued: true };
  }

  @Get('products')
  products(@CurrentUser() user: { companyId: number }, @Query('q') q?: string) {
    return this.smart.products(user.companyId, typeof q === 'string' ? q.slice(0, 100) : undefined);
  }

  @Get('categories')
  categories(@CurrentUser() user: { companyId: number }) {
    return this.smart.categories(user.companyId);
  }

  @Get('bought/:contactId')
  bought(
    @CurrentUser() user: { companyId: number },
    @Param('contactId', ParseIntPipe) contactId: number,
  ) {
    return this.smart.boughtBy(user.companyId, contactId);
  }

  @Post()
  @UseGuards(RolesGuard)
  @Roles(...PRIVILEGED)
  create(
    @CurrentUser() user: { companyId: number },
    @Body() dto: CreateSegmentDto,
  ) {
    return this.segmentsService.create(user.companyId, dto);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles(...PRIVILEGED)
  update(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateSegmentDto,
  ) {
    return this.segmentsService.update(user.companyId, id, dto);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles(...PRIVILEGED)
  remove(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.segmentsService.delete(user.companyId, id);
  }

  @Get(':id/count')
  count(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.segmentsService.count(user.companyId, id);
  }

  @Get(':id/preview')
  preview(
    @CurrentUser() user: { companyId: number },
    @Param('id', ParseIntPipe) id: number,
    @Query() q: SegmentPreviewQueryDto,
  ) {
    return this.segmentsService.preview(user.companyId, id, q.limit ?? 20);
  }
}
