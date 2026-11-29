import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FeatureService } from '../../common/services/feature.service';
import { runsBackground } from '../../common/utils/process-role';
import { TicketsService } from './tickets.service';

const TICK_MS = 60 * 60 * 1000; // hourly

/**
 * Worker-only scheduler: auto-closes `awaiting_customer` tickets that have
 * been silent longer than the tenant's `autoCloseDays` (0 = off, the default).
 * Only tenants with the `tickets` module granted AND a saved setting run.
 */
@Injectable()
export class TicketMaintenanceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TicketMaintenanceService.name);
  private timer: NodeJS.Timeout | null = null;
  private boot: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeatureService,
    private readonly tickets: TicketsService,
  ) {}

  onModuleInit() {
    if (!runsBackground()) return;
    this.boot = setTimeout(() => void this.tick(), 5 * 60 * 1000);
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.boot) clearTimeout(this.boot);
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const granted = await this.features.companiesWith('tickets');
      if (!granted.size) return;
      const rows = await this.prisma.company.findMany({
        where: { id: { in: [...granted] }, NOT: { ticket_settings: { equals: Prisma.DbNull } } },
        select: { id: true },
      });
      for (const { id } of rows) {
        try {
          const n = await this.tickets.autoCloseStale(id);
          if (n) this.logger.log(`auto-closed ${n} stale ticket(s) for company ${id}`);
        } catch (e) {
          this.logger.warn(`auto-close company ${id} failed: ${(e as Error).message}`);
        }
      }
    } catch (e) {
      this.logger.warn(`ticket maintenance tick failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
