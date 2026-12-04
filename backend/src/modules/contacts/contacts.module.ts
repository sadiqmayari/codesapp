import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UsageMeteringModule } from '../usage-metering/usage-metering.module';
import { WebhooksModule } from '../webhooks/webhooks.module';
import { ContactsController } from './contacts.controller';
import { ContactsService } from './contacts.service';
import { CsvImportService } from './csv-import.service';
import { SegmentsController } from './segments.controller';
import { SegmentsService } from './segments.service';
import { SmartSegmentsService } from './smart-segments.service';

@Module({
  imports: [AuthModule, UsageMeteringModule, WebhooksModule],
  controllers: [SegmentsController, ContactsController],
  providers: [ContactsService, CsvImportService, SegmentsService, SmartSegmentsService],
  exports: [ContactsService, SegmentsService, SmartSegmentsService],
})
export class ContactsModule {}
