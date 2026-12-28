import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RateLimit, RateLimitGuard } from '../../../common/guards/rate-limit.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { TenantGuard } from '../../../common/guards/tenant.guard';
import { WooPluginService } from './woo-plugin.service';

class PreviewDto {
  @IsString() @MaxLength(255) site!: string;
  @IsString() @MaxLength(500) return!: string;
}

class ApproveDto extends PreviewDto {
  @Matches(/^[a-f0-9]{32}$/) state!: string;
  @Matches(/^[a-f0-9]{64}$/) challenge!: string;
  @IsOptional() @IsString() @MaxLength(200) name?: string;
}

class ExchangeDto {
  @Matches(/^[a-f0-9]{64}$/) code!: string;
  @Matches(/^[a-f0-9]{64}$/) verifier!: string;
  @IsString() @MaxLength(255) site!: string;
  @Matches(/^ck_[a-f0-9]{40}$/) consumerKey!: string;
  @Matches(/^cs_[a-f0-9]{40}$/) consumerSecret!: string;
  @IsOptional() @IsString() @MaxLength(20) pluginVersion?: string;
}

/** Approval page of the WordPress plugin (owner/admin). */
@Controller('shopify/woo-plugin')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard)
@Roles('owner', 'admin')
export class WooPluginController {
  constructor(private readonly plugin: WooPluginService) {}

  @Get('connect')
  preview(@CurrentUser() user: { companyId: number }, @Query() q: PreviewDto) {
    return this.plugin.preview(user.companyId, q);
  }

  @Post('connect')
  approve(@CurrentUser() user: { companyId: number; userId: number }, @Body() dto: ApproveDto) {
    return this.plugin.approve(user, dto);
  }
}

/** Server-to-server call from the plugin; the one-time code is the proof. */
@Controller('public/woo-plugin')
export class WooPluginPublicController {
  constructor(private readonly plugin: WooPluginService) {}

  @Post('exchange')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit('woo-plugin', 30, 600)
  exchange(@Body() dto: ExchangeDto) {
    return this.plugin.exchange(dto);
  }
}
