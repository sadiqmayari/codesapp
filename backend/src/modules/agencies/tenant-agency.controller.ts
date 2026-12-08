import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AgencyService } from './agency.service';

/** Client side: "Managed by <Agency>" + allow-agency-access switch (owner/admin). */
@Controller('settings/agency')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard)
@Roles('owner', 'admin')
export class TenantAgencyController {
  constructor(private readonly agencies: AgencyService) {}

  @Get()
  get(@CurrentUser() u: { companyId: number }) {
    return this.agencies.tenantAgencyInfo(u.companyId);
  }

  @Patch()
  set(@CurrentUser() u: { companyId: number; userId: number }, @Body() body: { accessEnabled?: boolean }) {
    return this.agencies.tenantSetAccess(u.companyId, body?.accessEnabled !== false, u.userId);
  }
}
