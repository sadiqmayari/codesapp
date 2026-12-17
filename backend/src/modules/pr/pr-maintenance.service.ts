import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { runsBackground } from '../../common/utils/process-role';
import { UNVERIFIED_PURGE_MS } from './pr-rules';

const TICK_MS = 6 * 60 * 60 * 1000; // every 6 h

/**
 * Worker-only: deletes PR form submissions that never sent their WhatsApp
 * code (status `unverified`) after 7 days. They never reached the PR list.
 */
@Injectable()
export class PrMaintenanceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrMaintenanceService.name);
  private timer: NodeJS.Timeout | null = null;
  private boot: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (!runsBackground()) return;
    this.boot = setTimeout(() => void this.purge(), 10 * 60 * 1000);
    this.timer = setInterval(() => void this.purge(), TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.boot) clearTimeout(this.boot);
  }

  async purge() {
    try {
      const r = await this.prisma.prSubmission.deleteMany({
        where: { status: 'unverified', created_at: { lt: new Date(Date.now() - UNVERIFIED_PURGE_MS) } },
      });
      if (r.count) this.logger.log(`PR: removed ${r.count} unverified submission(s)`);
    } catch (e) {
      this.logger.warn(`PR purge failed: ${(e as Error).message}`);
    }
  }
}
