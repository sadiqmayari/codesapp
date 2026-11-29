import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Response } from 'express';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TicketsService, ListTicketsOpts } from './tickets.service';
import { BulkTicketsDto, TicketSettingsDto, UpdateTicketDto } from './dto/update-ticket.dto';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { CreateTicketEventDto } from './dto/create-ticket-event.dto';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ModuleGuard } from '../../common/guards/module.guard';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { INBOX_ROLES, PRIVILEGED } from '../../common/auth/roles';

type Caller = { companyId: number; userId: number; role: string };

@Controller('tickets')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...INBOX_ROLES, 'fulfillment')
@RequireModule('tickets')
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  private opts(q: Record<string, string | undefined>): ListTicketsOpts {
    return {
      status: q.status,
      type: q.type,
      search: q.search,
      sort: q.sort,
      page: q.page,
      limit: q.limit,
      assignee: q.assignee,
      priority: q.priority,
      createdBy: q.createdBy,
    };
  }

  // Server-paginated + searchable; pool-model visibility for agents.
  @Get()
  list(@CurrentUser() user: Caller, @Query() q: Record<string, string | undefined>) {
    return this.tickets.list(user.companyId, this.opts(q), { userId: user.userId, role: user.role });
  }

  // ── Static routes BEFORE ':id' ──────────────────────────────────────────

  @Get('export')
  @Roles(...PRIVILEGED)
  async export(@CurrentUser() user: Caller, @Query() q: Record<string, string | undefined>, @Res() res: Response) {
    const csv = await this.tickets.exportCsv(user.companyId, this.opts(q), user);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="tickets-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csv);
  }

  @Get('report')
  @Roles(...PRIVILEGED)
  report(@CurrentUser() user: Caller, @Query('from') from?: string, @Query('to') to?: string) {
    return this.tickets.report(user.companyId, from, to);
  }

  @Get('settings')
  settings(@CurrentUser() user: Caller) {
    return this.tickets.getSettings(user.companyId);
  }

  @Patch('settings')
  @Roles(...PRIVILEGED)
  setSettings(@CurrentUser() user: Caller, @Body() dto: TicketSettingsDto) {
    return this.tickets.setSettings(user.companyId, dto);
  }

  @Post('bulk')
  @Roles(...INBOX_ROLES)
  bulk(@CurrentUser() user: Caller, @Body() dto: BulkTicketsDto) {
    return this.tickets.bulk(user.companyId, dto, user);
  }

  @Post()
  @Roles(...INBOX_ROLES)
  async create(@CurrentUser() user: Caller, @Body() dto: CreateTicketDto) {
    await this.tickets.assertConversationVisible(user.companyId, dto.conversationId, user);
    await this.tickets.assertAssignee(user.companyId, dto.assignedUserId);
    return this.tickets.createManual(user.companyId, user.userId, dto);
  }

  @Get('conversation/:conversationId')
  async openForConversation(
    @CurrentUser() user: Caller,
    @Param('conversationId', ParseIntPipe) conversationId: number,
  ) {
    await this.tickets.assertConversationVisible(user.companyId, conversationId, user);
    return this.tickets.findOpenForConversation(user.companyId, conversationId);
  }

  @Get(':id')
  async get(@CurrentUser() user: Caller, @Param('id', ParseIntPipe) id: number) {
    await this.tickets.assertVisible(user.companyId, id, user);
    return this.tickets.get(user.companyId, id);
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: Caller,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTicketDto,
  ) {
    await this.tickets.assertVisible(user.companyId, id, user);
    await this.tickets.assertAssignee(user.companyId, dto.assignedUserId);
    return this.tickets.update(user.companyId, id, dto, user.userId);
  }

  @Post(':id/events')
  async addNote(
    @CurrentUser() user: Caller,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateTicketEventDto,
  ) {
    await this.tickets.assertVisible(user.companyId, id, user);
    return this.tickets.addNote(user.companyId, id, dto.body, user.userId);
  }
}
