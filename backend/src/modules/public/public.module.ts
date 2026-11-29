import { Module } from '@nestjs/common';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';
import { PublicLeadsService } from './public-leads.service';

@Module({
  controllers: [PublicController],
  providers: [PublicService, PublicLeadsService],
})
export class PublicModule {}
