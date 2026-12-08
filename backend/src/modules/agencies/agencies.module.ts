import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AgencyAuthService } from './agency-auth.service';
import { AgencyService } from './agency.service';
import { PartnerJwtGuard } from './partner-jwt.guard';
import { PartnerController } from './partner.controller';
import { AgenciesSuperAdminController } from './agencies-super-admin.controller';
import { TenantAgencyController } from './tenant-agency.controller';

/**
 * Agency partners (LEAF — nothing imports it). Billing reaches it through
 * AgencyHooksService (@Global CommonModule).
 */
@Module({
  imports: [AuthModule],
  providers: [AgencyAuthService, AgencyService, PartnerJwtGuard],
  controllers: [PartnerController, AgenciesSuperAdminController, TenantAgencyController],
})
export class AgenciesModule {}
