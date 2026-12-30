import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, MaxLength } from 'class-validator';
import { PRIVILEGED } from '../../common/auth/roles';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ModuleGuard } from '../../common/guards/module.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { SendApiService } from './send-api.service';

class ApiKeyDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  secret?: string;

  /** null = the workspace's main number. */
  @IsOptional()
  @IsInt()
  whatsappNumberId?: number | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  templateIds?: number[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  @IsString({ each: true })
  countries?: string[];

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

class TestSendDto {
  @IsString()
  @MaxLength(20)
  to!: string;

  @IsInt()
  templateId!: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(1024, { each: true })
  variables?: string[];
}

interface Me {
  companyId: number;
  userId: number;
}

/** Settings → Sending API. The secret is write-only: no answer ever holds it. */
@Controller('settings/api-keys')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...PRIVILEGED)
@RequireModule('send_api')
export class SendApiSettingsController {
  constructor(private readonly api: SendApiService) {}

  @Get()
  overview(@CurrentUser() me: Me) {
    return this.api.overview(me.companyId);
  }

  @Post()
  create(@CurrentUser() me: Me, @Body() dto: ApiKeyDto) {
    return this.api.createKey(me.companyId, me.userId, dto);
  }

  @Patch(':id')
  update(@CurrentUser() me: Me, @Param('id', ParseIntPipe) id: number, @Body() dto: ApiKeyDto) {
    return this.api.updateKey(me.companyId, me.userId, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() me: Me, @Param('id', ParseIntPipe) id: number) {
    return this.api.deleteKey(me.companyId, me.userId, id);
  }

  @Post(':id/test')
  @HttpCode(200)
  test(@CurrentUser() me: Me, @Param('id', ParseIntPipe) id: number, @Body() dto: TestSendDto) {
    return this.api.sendTest(me.companyId, id, dto);
  }
}
