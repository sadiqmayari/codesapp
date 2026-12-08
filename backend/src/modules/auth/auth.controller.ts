import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { Verify2faDto } from './dto/verify-2fa.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RateLimit, RateLimitGuard } from '../../common/guards/rate-limit.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @UseGuards(RateLimitGuard)
  @RateLimit('register', 5, 3600)
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('verify-email')
  @UseGuards(RateLimitGuard)
  @RateLimit('verify', 20, 600)
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto.token);
  }

  @Post('resend-verification')
  @UseGuards(RateLimitGuard)
  @RateLimit('resend', 5, 3600)
  resendVerification(@Body() dto: ForgotPasswordDto) {
    return this.authService.resendVerification(dto.email);
  }

  @Post('login')
  @UseGuards(RateLimitGuard)
  @RateLimit('login', 15, 600)
  login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    return this.authService.login(dto, res);
  }

  @Post('refresh')
  refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = (req.cookies as Record<string, string>)['refresh_token'];
    return this.authService.refresh(token, res);
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    return this.authService.logout(res);
  }

  @Post('forgot-password')
  @UseGuards(RateLimitGuard)
  @RateLimit('forgot', 5, 3600)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  @Post('reset-password')
  @UseGuards(RateLimitGuard)
  @RateLimit('reset', 10, 600)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.token, dto.password);
  }

  @Get('me')
  @UseGuards(AuthGuard('jwt'))
  async me(@CurrentUser() user: { userId: number; agencySession?: unknown; access?: unknown }) {
    const me = await this.authService.getMe(user.userId);
    // Agency partners: an agency "Open workspace" session sees the capped
    // access + who it is (the app shows an "Agency session" strip).
    return user.agencySession
      ? { ...(me as object), access: user.access, agencySession: user.agencySession }
      : me;
  }

  @Patch('profile')
  @UseGuards(AuthGuard('jwt'))
  updateProfile(
    @CurrentUser() user: { userId: number },
    @Body() dto: UpdateProfileDto,
  ) {
    return this.authService.updateProfile(user.userId, dto.name);
  }

  // Per-tenant timezone preference. Owner/admin only — agents shouldn't
  // change company-wide date formatting. body: { timezone: string | null }
  // (null clears → fall back to viewer's browser timezone).
  @Patch('company/timezone')
  @UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard)
  @Roles('owner', 'admin')
  updateCompanyTimezone(
    @CurrentUser() user: { companyId: number },
    @Body() body: { timezone: string | null },
  ) {
    return this.authService.updateCompanyTimezone(
      user.companyId,
      body?.timezone === null || body?.timezone === undefined
        ? null
        : String(body.timezone),
    );
  }

  @Post('change-password')
  @UseGuards(AuthGuard('jwt'))
  changePassword(
    @CurrentUser() user: { userId: number },
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.changePassword(
      user.userId,
      dto.currentPassword,
      dto.newPassword,
      res,
    );
  }

  // 2FA scaffold — not enforced in v1
  @Post('2fa/setup')
  @UseGuards(AuthGuard('jwt'))
  setup2fa(@CurrentUser() user: { userId: number }) {
    return this.authService.setup2fa(user.userId);
  }

  @Post('2fa/verify')
  @UseGuards(AuthGuard('jwt'))
  verify2fa(@CurrentUser() user: { userId: number }, @Body() dto: Verify2faDto) {
    return this.authService.verify2fa(user.userId, dto.code);
  }
}
