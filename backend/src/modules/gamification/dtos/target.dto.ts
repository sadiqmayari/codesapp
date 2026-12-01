import { IsIn, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { PERF_METRICS } from '../../performance/performance-math';

export type TargetPeriod = 'daily' | 'weekly' | 'monthly';
export const TARGET_PERIODS: TargetPeriod[] = ['daily', 'weekly', 'monthly'];

/** Old metric names still accepted (revenue → net, conversion → orders). */
const METRIC_KEYS = [...PERF_METRICS.map((m) => m.key), 'revenue', 'conversion'];

/** A personal target (`userId`) OR one for everyone in a role (`role`). */
export class SetTargetDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  userId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  role?: string;

  @IsIn(METRIC_KEYS)
  metric!: string;

  @IsNumber()
  @Min(0)
  targetValue!: number;

  @IsIn(TARGET_PERIODS)
  periodType!: TargetPeriod;
}
