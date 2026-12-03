import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { FeatureService } from '../../common/services/feature.service';
import { SipTrunkAuthService } from '../../common/services/sip-trunk-auth.service';
import { runsBackground } from '../../common/utils/process-role';

const TICK_MS = 10 * 60 * 1000;
/** Platform clock for the nightly run (CodesApp ops are in Pakistan). */
const TZ = 'Asia/Karachi';

/** Tenant-free "YYYY-MM-DD" + hour on the platform clock. */
function clockParts(d: Date): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}

/**
 * Worker-only nightly WhatsApp Calling trunk re-sync (00:00–00:59 PKT, once per
 * day). For every company with the `calls` module it re-reads each number's SIP
 * password from Meta and rewrites the Asterisk rows — so a tenant who added the
 * SIP server in WhatsApp Manager without pressing Re-sync gets connected, and a
 * password Meta rotated heals by itself. `syncTrunkAuth` never throws and never
 * touches a number Meta returns no SIP password for.
 */
@Injectable()
export class CallsTrunkSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CallsTrunkSyncService.name);
  private timer: NodeJS.Timeout | null = null;
  private lastDay: string | null = null;
  private running = false;

  constructor(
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
    const { day, hour } = clockParts(now);
    if (hour !== 0 || this.lastDay === day || this.running) return;
    this.lastDay = day;
    await this.runAll();
  }

  async runAll() {
    this.running = true;
    try {
      const companies = await this.features.companiesWith('calls');
      let wired = 0;
      for (const id of companies) {
        const r = await this.trunk.syncTrunkAuth(id);
        if (r.synced) wired++;
        else this.logger.log(`nightly trunk sync: company ${id} not wired (${r.reason ?? 'unknown'})`);
      }
      this.logger.log(`nightly trunk sync: ${wired}/${companies.size} companies wired`);
    } catch (e) {
      this.logger.warn(`nightly trunk sync failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
