import {
  IsDateString,
  IsIn,
  IsNumberString,
  IsOptional,
  Matches,
} from 'class-validator';

/**
 * Query for the comprehensive analytics dashboard.
 *  - `from` / `to` define the active window (defaults: last 30 days → now).
 *  - `granularity` controls the time-series bucket: `hour` for ≤2-day windows,
 *    `day` for the typical 7/30/90-day windows.
 *  - `compare=true` adds previous-period values (same window length ending at
 *    `from`) into every KPI so the UI can render deltas / sparkline arrows.
 */
export class DashboardDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  /**
   * Optional explicit comparison window (both or neither). Used for
   * like-for-like compares: "today so far" vs "yesterday to the same time",
   * "this month so far" vs "the same days last month". Omitted = the window of
   * the same length ending at `from`.
   */
  @IsOptional()
  @IsDateString()
  prevFrom?: string;

  @IsOptional()
  @IsDateString()
  prevTo?: string;

  @IsOptional()
  @IsIn(['hour', 'day'])
  granularity?: 'hour' | 'day';

  @IsOptional()
  @IsIn(['true', 'false'])
  compare?: 'true' | 'false';

  /**
   * Sales basis for the Orders analytics board / Dashboard:
   *  - `order` (default) = orders placed in the window, minus their own
   *    cancellations / returns (common/utils/sales.ts).
   *  - `ship` = orders handed to a courier in the window − returns physically
   *    received in the window (common/utils/sales-by-ship.ts — same as the P&L
   *    and the Returns-received sheet).
   */
  @IsOptional()
  @IsIn(['order', 'ship'])
  basis?: 'order' | 'ship';

  /**
   * Multi-Store: restrict the Orders analytics board to one connected store
   * (the "All stores" filter). Omitted = combined across every store. Passed as
   * a query-string number.
   */
  @IsOptional()
  @IsNumberString()
  storeId?: string;

  /**
   * Product-ROAS report only: the calendar month to view ("YYYY-MM"). Omitted =
   * the current (tenant-local) month. For the current month "Till Date" is MTD
   * and "Today" is the live day; for a past month the whole month is shown and
   * "Today" is that month's last day.
   */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}$/)
  month?: string;
}
