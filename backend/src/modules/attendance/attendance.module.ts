import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { InboxModule } from '../inbox/inbox.module';
import { CommissionsModule } from '../commissions/commissions.module';
import { AttendanceController } from './attendance.controller';
import { AttendanceCronController } from './attendance-cron.controller';
import { AttendanceService } from './attendance.service';
import { AutoCheckoutService } from './auto-checkout.service';
import { ReverseGeocodeService } from './reverse-geocode.service';

@Module({
  imports: [AuthModule, InboxModule, CommissionsModule],
  controllers: [AttendanceController, AttendanceCronController],
  providers: [AttendanceService, AutoCheckoutService, ReverseGeocodeService],
  exports: [AttendanceService],
})
export class AttendanceModule {}
