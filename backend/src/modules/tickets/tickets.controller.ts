import {
  Body,
  Controller,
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
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TicketsService } from './tickets.service';
import { UpdateTicketDto } from './dto/update-ticket.dto';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { CreateTicketEventDto } from './dto/create-ticket-event.dto';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ModuleGuard } from '../../common/guards/module.guard';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { INBOX_ROLES } from '../../common/auth/roles';

@Controller('tickets')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...INBOX_ROLES, 'fulfillment')
@RequireModule('tickets')
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  // Server-paginated + searchable; pool-model visibility for agents.
  @Get()
  list(
    @CurrentUser() user: { companyId: number; userId: number; role: string },
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('search') search?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.tickets.list(
      user.companyId,
      { status, type, search, sort, page, limit },
      { userId: user.userId, role: user.role },
    );
  }

  @Post()
  async create(
    @CurrentUser() user: { companyId: number; userId: number; role: string },
    @Body() dto: CreateTicketDto,
  ) {
    await this.tickets.assertConversationVisible(user.companyId, dto.conversationId, user);
    await this.tickets.assertAssignee(user.companyId, dto.assignedUserId);
    return this.tickets.createManual(user.companyId, user.userId, dto);
  }

  @Get('conversation/:conversationId')
  async openForConversation(
    @CurrentUser() user: { companyId: number; userId: number; role: string },
    @Param('conversationId', ParseIntPipe) conversationId: number,
  ) {
    await this.tickets.assertConversationVisible(user.companyId, conversationId, user);
    return this.tickets.findOpenForConversation(user.companyId, conversationId);
  }

  @Get(':id')
  async get(
    @CurrentUser() user: { companyId: number; userId: number; role: string },
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.tickets.assertVisible(user.companyId, id, { userId: user.userId, role: user.role });
    return this.tickets.get(user.companyId, id);
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: { companyId: number; userId: number; role: string },
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTicketDto,
  ) {
    await this.tickets.assertVisible(user.companyId, id, user);
    await this.tickets.assertAssignee(user.companyId, dto.assignedUserId);
    return this.tickets.update(user.companyId, id, dto, user.userId);
  }

  @Post(':id/events')
  async addNote(
    @CurrentUser() user: { companyId: number; userId: number; role: string },
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateTicketEventDto,
  ) {
    await this.tickets.assertVisible(user.companyId, id, user);
    return this.tickets.addNote(user.companyId, id, dto.body, user.userId);
  }
}
