import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '@nestjs/passport';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { IsIn, IsOptional } from 'class-validator';
import { CompanyService, MOTION_LEVELS, MotionLevel } from './company.service';

class MotionDefaultDto {
  /** 'full' | 'reduced' | 'off', or null = built-in default (full). */
  @IsOptional()
  @IsIn([...MOTION_LEVELS, null])
  level?: MotionLevel | null;
}

/**
 * Shell-Polish-A: company branding logo. Lives under the global /api prefix.
 * Owner/admin only — agents cannot change company branding.
 */
@Controller('settings/company')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard)
@Roles('owner', 'admin')
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  @Post('logo')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 2 * 1024 * 1024 }, // 2MB hard cap
    }),
  )
  uploadLogo(
    @CurrentUser() user: { companyId: number },
    @UploadedFile()
    file?: { buffer: Buffer; mimetype: string; size: number },
  ) {
    return this.companyService.uploadLogo(user.companyId, file);
  }

  @Delete('logo')
  deleteLogo(@CurrentUser() user: { companyId: number }) {
    return this.companyService.deleteLogo(user.companyId);
  }

  /** Current public-tracking slug for this company (owner/admin). */
  @Get('public-slug')
  getPublicSlug(@CurrentUser() user: { companyId: number }) {
    return this.companyService.getPublicSlug(user.companyId);
  }

  /** Set/change the public-tracking slug (owner/admin). */
  @Patch('public-slug')
  setPublicSlug(
    @CurrentUser() user: { companyId: number },
    @Body('slug') slug?: string,
  ) {
    return this.companyService.setPublicSlug(user.companyId, slug);
  }

  /** Motion system: workspace default for UI animations (owner/admin). */
  @Patch('motion')
  setMotion(
    @CurrentUser() user: { companyId: number; userId: number },
    @Body() dto: MotionDefaultDto,
  ) {
    return this.companyService.setMotionDefault(
      user.companyId,
      dto.level ?? null,
      user.userId,
    );
  }
}
