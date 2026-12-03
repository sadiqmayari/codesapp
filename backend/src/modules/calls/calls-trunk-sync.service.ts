import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { FeatureService } from '../../common/services/feature.service';
import { SipTrunkAuthService } from '../../common/services/sip-trunk-auth.service';
import { runsBackground } from '../../common/utils/process-role';
import { clockParts, TRUNK_SYNC_HOURS } from '../../common/utils/sip-trunk';

const TICK_MS = 10 * 60 * 1000;

/**
 * Worker-only WhatsApp Calling trunk re-sync, twice a day on each TENANT's
 * clock (`companies.timezone`, default Asia/Karachi): once in the 00:00 hour
 * and once in the 15:00 hour. For every company with the `calls` module it
 * re-reads each number's SIP password from Meta and rewrites the Asterisk rows
 * — a tenant who added the SIP server in WhatsApp Manager without pressing
 * Re-sync gets connected, and a password Meta rotated heals by itself.
 * `syncTrunkAuth` never throws and never touches a number Meta returns no SIP
 * password for.
 */
@Injectable()
export class CallsTrunkSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CallsTrunkSyncService.name);
  private timer: NodeJS.Timeout | null = null;
  /** company → last "day:hour" slot already run (in-process; a restart inside
   *  a slot re-runs it once — harmless, the sync is idempotent). */
  private readonly done = new Map<number, string>();
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeatureService,
    private readonly trunk: SipTrunkAuthService,
  ) {}

  onModuleInit() {
    if (!runsBackground()) return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      const granted = await this.features.companiesWith('calls');
      if (!granted.size) return;
      const rows = await this.prisma.company.findMany({
        where: { id: { in: [...granted] } },
        select: { id: true, timezone: true },
      });
      for (const co of rows) {
        const { day, hour } = clockParts(now, co.timezone);
        if (!TRUNK_SYNC_HOURS.includes(hour)) continue;
        const slot = `${day}:${hour}`;
        if (this.done.get(co.id) === slot) continue;
        this.done.set(co.id, slot);
        const r = await this.trunk.syncTrunkAuth(co.id);
        this.logger.log(
          `scheduled trunk sync: company ${co.id} ${r.synced ? 'wired' : `not wired (${r.reason ?? 'unknown'})`}`,
        );
      }
    } catch (e) {
      this.logger.warn(`scheduled trunk sync failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
