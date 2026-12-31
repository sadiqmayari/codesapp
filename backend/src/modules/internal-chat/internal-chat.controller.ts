import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '@nestjs/passport';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { TEAM_CHAT_ROLES } from '../../common/auth/roles';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  InternalChatService,
  Actor,
  OrderShare,
  ChatShare,
} from './internal-chat.service';

@Controller('team-chat')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard)
@Roles(...TEAM_CHAT_ROLES)
export class InternalChatController {
  constructor(private readonly chat: InternalChatService) {}

  @Get('roster')
  roster(@CurrentUser() user: Actor) {
    return this.chat.roster(user.companyId, user.userId);
  }

  @Get('presence')
  presence(@CurrentUser() user: Actor) {
    return this.chat.presence(user.companyId);
  }

  @Get('threads')
  threads(@CurrentUser() user: Actor) {
    return this.chat.listThreads(user.companyId, user.userId);
  }

  @Get('unread')
  unread(@CurrentUser() user: Actor) {
    return this.chat.unreadTotal(user.companyId, user.userId);
  }

  @Post('threads/dm')
  openDm(@CurrentUser() user: Actor, @Body() body: { userId?: number }) {
    return this.chat.openDm(user.companyId, user.userId, Number(body?.userId));
  }

  @Get('threads/:id/messages')
  messages(
    @CurrentUser() user: Actor,
    @Param('id', ParseIntPipe) id: number,
    @Query('cursor') cursor?: string,
  ) {
    const c = cursor ? Number(cursor) : undefined;
    return this.chat.getMessages(
      user.companyId,
      user.userId,
      id,
      Number.isFinite(c) ? c : undefined,
    );
  }

  @Post('threads/:id/messages')
  send(
    @CurrentUser() user: Actor,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { text?: string; clientId?: string; replyToId?: number },
  ) {
    return this.chat.sendText(user, id, body?.text ?? '', body?.clientId, body?.replyToId);
  }

  @Post('threads/:id/media')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  sendMedia(
    @CurrentUser() user: Actor,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: { buffer: Buffer; mimetype: string; originalname?: string },
    @Body() body: { kind?: string; clientId?: string; replyToId?: string },
  ) {
    return this.chat.sendMedia(user, id, file, body?.kind, body?.clientId, body?.replyToId ? Number(body.replyToId) : null);
  }

  @Post('threads/:id/order')
  sendOrder(
    @CurrentUser() user: Actor,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: OrderShare & { clientId?: string; replyToId?: number },
  ) {
    return this.chat.sendOrder(user, id, body, body?.clientId, body?.replyToId);
  }

  @Post('threads/:id/chat')
  sendChat(
    @CurrentUser() user: Actor,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ChatShare & { clientId?: string; replyToId?: number },
  ) {
    return this.chat.sendChat(user, id, body, body?.clientId, body?.replyToId);
  }

  @Post('threads/:id/read')
  read(@CurrentUser() user: Actor, @Param('id', ParseIntPipe) id: number) {
    return this.chat.markRead(user.companyId, user.userId, id);
  }

  @Post('threads/:id/delivered')
  delivered(@CurrentUser() user: Actor, @Param('id', ParseIntPipe) id: number) {
    return this.chat.markDelivered(user.companyId, user.userId, id);
  }
}
