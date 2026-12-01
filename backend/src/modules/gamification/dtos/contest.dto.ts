import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PERF_METRICS } from '../../performance/performance-math';

/** Catalogue metrics + the old names (revenue → net, conversion → orders). */
const METRIC_KEYS = [...PERF_METRICS.map((m) => m.key), 'revenue', 'conversion'];

export class ContestPrizeDto {
  @IsInt()
  @Min(1)
  place!: number;

  @IsString()
  @MaxLength(200)
  text!: string;
}

export class CreateContestDto {
  @IsString()
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsIn(METRIC_KEYS)
  metric!: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  targetValue?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  prize?: string;

  @IsDateString()
  startsAt!: string;

  @IsDateString()
  endsAt!: string;

  /** sales = sales team, ops = warehouse team, users = picked people. */
  @IsOptional()
  @IsIn(['sales', 'ops', 'users'])
  audience?: 'sales' | 'ops' | 'users';

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  userIds?: number[];

  /** ranked = people compete; team_goal = everyone wins together. */
  @IsOptional()
  @IsIn(['ranked', 'team_goal'])
  mode?: 'ranked' | 'team_goal';

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ContestPrizeDto)
  prizes?: ContestPrizeDto[];

  /** Must reach at least this to place (higher-is-better metrics). */
  @IsOptional()
  @IsNumber()
  @Min(0)
  minValue?: number | null;
}

export class UpdateContestDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsIn(METRIC_KEYS)
  metric?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  targetValue?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  prize?: string;

  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @IsOptional()
  @IsDateString()
  endsAt?: string;

  /** sales = sales team, ops = warehouse team, users = picked people. */
  @IsOptional()
  @IsIn(['sales', 'ops', 'users'])
  audience?: 'sales' | 'ops' | 'users';

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  userIds?: number[];

  /** ranked = people compete; team_goal = everyone wins together. */
  @IsOptional()
  @IsIn(['ranked', 'team_goal'])
  mode?: 'ranked' | 'team_goal';

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ContestPrizeDto)
  prizes?: ContestPrizeDto[];

  /** Must reach at least this to place (higher-is-better metrics). */
  @IsOptional()
  @IsNumber()
  @Min(0)
  minValue?: number | null;
}
