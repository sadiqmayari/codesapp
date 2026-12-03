import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { OgModule } from '../og/og.module';
import { CreativeStudioController } from './creative-studio.controller';
import { CreativeStudioService } from './creative-studio.service';
import { StudioDataService } from './studio-data.service';
import { StudioImageService } from './studio-image.service';
import { StudioOAuthService } from './studio-oauth.service';
import { StudioWriterService } from './studio-writer.service';

/** Super-admin Creative studio (multichannel posting). LEAF module — nothing imports it. */
@Module({
  imports: [AuthModule, AiModule, OgModule],
  controllers: [CreativeStudioController],
  providers: [CreativeStudioService, StudioDataService, StudioImageService, StudioOAuthService, StudioWriterService],
})
export class CreativeStudioModule {}
