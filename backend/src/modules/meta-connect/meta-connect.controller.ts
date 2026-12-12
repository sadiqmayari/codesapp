import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ModuleGuard } from '../../common/guards/module.guard';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PRIVILEGED } from '../../common/auth/roles';
import { MetaConnectService } from './meta-connect.service';

class WhatsappDto {
  @IsString() @MinLength(10) @MaxLength(2000) code!: string;
  @IsOptional() @IsString() @MaxLength(64) wabaId?: string;
  @IsOptional() @IsString() @MaxLength(64) phoneNumberId?: string;
  @IsOptional() @IsString() @MaxLength(64) businessId?: string;
  @IsOptional() @IsBoolean() coexistence?: boolean;
}

class SocialDto {
  @IsString() @MinLength(10) @MaxLength(2000) code!: string;
}

type U = { companyId: number; userId?: number; id?: number };

/** Connect with Facebook — CodesApp's own Meta app (owner/admin). */
@Controller('meta-connect')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard)
@Roles(...PRIVILEGED)
export class MetaConnectController {
  constructor(private readonly svc: MetaConnectService) {}

  @Get('config')
  config(@CurrentUser() u: U) {
    return this.svc.publicConfig(u.companyId);
  }

  @Post('whatsapp')
  whatsapp(@CurrentUser() u: U, @Body() dto: WhatsappDto) {
    return this.svc.connectWhatsapp(u.companyId, u.userId ?? u.id ?? null, dto);
  }

  @Post('social')
  @UseGuards(ModuleGuard)
  @RequireModule('meta_inbox')
  social(@CurrentUser() u: U, @Body() dto: SocialDto) {
    return this.svc.connectSocial(u.companyId, u.userId ?? u.id ?? null, dto.code);
  }
}
