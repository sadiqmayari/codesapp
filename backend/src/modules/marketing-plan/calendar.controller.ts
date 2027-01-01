import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ModuleGuard } from '../../common/guards/module.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Can } from '../../common/decorators/can.decorator';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { GROWTH_ROLES, MARKETING_PLAN_ROLES } from '../../common/auth/roles';
import { CAMPAIGN_TYPES, CampaignType, LINK_KINDS, LinkKind } from './calendar-math';
import { CalendarService } from './calendar.service';

type U = { companyId: number; userId: number; role?: string };

class EventDto {
  @IsOptional() @IsString() @MaxLength(160) title?: string;
  @IsOptional() @IsIn([...CAMPAIGN_TYPES]) type?: CampaignType;
  @IsOptional() @IsInt() @Min(0) brandId?: number;
  @IsOptional() @IsString() @MaxLength(10) from?: string;
  @IsOptional() @IsString() @MaxLength(10) to?: string;
  @IsOptional() @IsBoolean() datesOpen?: boolean;
  @IsOptional() @IsBoolean() quiet?: boolean;
  @IsOptional() @IsString() @MaxLength(255) offer?: string | null;
  @IsOptional() @IsString() @MaxLength(10000) brief?: string | null;
  @IsOptional() @IsNumber() @Min(-0.9) @Max(20) uplift?: number | null;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) @MaxLength(191, { each: true }) productKeys?: string[];
}
class OccasionDto {
  @IsOptional() @IsString() @MaxLength(10) from?: string;
  @IsOptional() @IsString() @MaxLength(10) to?: string;
  @IsOptional() @IsBoolean() quiet?: boolean;
  @IsOptional() @IsBoolean() hidden?: boolean;
  @IsOptional() @IsBoolean() reset?: boolean;
}
class NoteDto {
  @IsOptional() @IsString() @MaxLength(2000) note?: string | null;
}
class LinkDto {
  @IsIn([...LINK_KINDS]) kind!: LinkKind;
  @IsString() @MaxLength(64) ref!: string;
}

/** Marketing calendar. The whole marketing team reads it; owner, admin and marketer change it. */
@Controller('marketing-plan/calendar')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...MARKETING_PLAN_ROLES)
@RequireModule('marketing_plan')
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Get()
  year(@CurrentUser() u: U, @Query('year') year: string) {
    return this.calendar.year(u.companyId, Number(year), u);
  }

  @Get('month')
  month(@CurrentUser() u: U, @Query('month') month: string) {
    return this.calendar.month(u.companyId, String(month ?? ''));
  }

  @Get('day')
  day(@CurrentUser() u: U, @Query('date') date: string) {
    return this.calendar.day(u.companyId, String(date ?? ''));
  }

  @Post('events')
  @Roles(...GROWTH_ROLES)
  @Can('growth.manage')
  create(@CurrentUser() u: U, @Body() dto: EventDto) {
    return this.calendar.create(u.companyId, u.userId, dto);
  }

  @Get('events/:id')
  event(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.calendar.event(u.companyId, id, u);
  }

  @Patch('events/:id')
  @Roles(...GROWTH_ROLES)
  @Can('growth.manage')
  update(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number, @Body() dto: EventDto) {
    return this.calendar.update(u.companyId, u.userId, id, dto);
  }

  @Delete('events/:id')
  @Roles(...GROWTH_ROLES)
  @Can('growth.manage')
  remove(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.calendar.remove(u.companyId, u.userId, id);
  }

  @Get('events/:id/suggestions')
  @Roles(...GROWTH_ROLES)
  suggestions(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.calendar.suggestions(u.companyId, id);
  }

  @Post('events/:id/links')
  @Roles(...GROWTH_ROLES)
  @Can('growth.manage')
  link(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number, @Body() dto: LinkDto) {
    return this.calendar.link(u.companyId, u.userId, id, dto.kind, dto.ref);
  }

  @Delete('events/:id/links/:linkId')
  @Roles(...GROWTH_ROLES)
  @Can('growth.manage')
  unlink(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number, @Param('linkId', ParseIntPipe) linkId: number) {
    return this.calendar.unlink(u.companyId, id, linkId);
  }

  @Post('events/:id/content-folder')
  @Roles(...GROWTH_ROLES)
  @Can('growth.manage')
  contentFolder(@CurrentUser() u: U, @Param('id', ParseIntPipe) id: number) {
    return this.calendar.contentFolder(u.companyId, u.userId, id);
  }

  @Put('occasions/:key')
  @Roles(...GROWTH_ROLES)
  @Can('growth.manage')
  occasion(@CurrentUser() u: U, @Param('key') key: string, @Body() dto: OccasionDto) {
    return this.calendar.occasion(u.companyId, u.userId, key, dto);
  }

  @Put('notes/:month')
  @Roles(...GROWTH_ROLES)
  @Can('growth.manage')
  note(@CurrentUser() u: U, @Param('month') month: string, @Body() dto: NoteDto) {
    return this.calendar.note(u.companyId, month, dto.note ?? null);
  }
}
