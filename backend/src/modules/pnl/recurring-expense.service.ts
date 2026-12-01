import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { runsBackground } from '../../common/utils/process-role';
import { FeatureService } from '../../common/services/feature.service';
import { ExpensesService } from './expenses.service';

const TICK_MS = 60 * 60_000;

/**
 * Worker-only hourly tick: creates each month's row for every active recurring
 * expense (rent, internet…) of tenants with the `pnl` module. Exactly-once per
 * month (see ExpensesService.generateFor).
 */
@Injectable()
export class RecurringExpenseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RecurringExpenseService.name);
  private timer: NodeJS.Timeout | null = null;
  private boot: NodeJS.Timeout | null = null;

  constructor(
    private readonly expenses: ExpensesService,
    private readonly features: FeatureService,
  ) {}

  onModuleInit() {
    if (!runsBackground()) return;
    this.boot = setTimeout(() => void this.tick(), 90_000);
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.boot) clearTimeout(this.boot);
  }

  async tick() {
    try {
      const ids = await this.features.companiesWith('pnl');
      for (const id of ids) {
        try {
          const made = await this.expenses.generateFor(id);
          if (made) this.logger.log(`company ${id}: ${made} recurring expense(s) added`);
        } catch (e) {
          this.logger.warn(`recurring ${id}: ${e instanceof Error ? e.message : e}`);
        }
      }
    } catch (e) {
      this.logger.warn(`recurring tick: ${e instanceof Error ? e.message : e}`);
    }
  }
}
