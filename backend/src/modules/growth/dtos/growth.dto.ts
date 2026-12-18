import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AD_PLATFORMS } from '../platforms/ad-platform.types';
import { MODELS } from '../attribution/attribution';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Every Growth read takes tenant-local calendar days (YYYY-MM-DD). */
export class GrowthRangeDto {
  @Matches(DAY, { message: 'from must be YYYY-MM-DD' })
  from!: string;

  @Matches(DAY, { message: 'to must be YYYY-MM-DD' })
  to!: string;

  @IsOptional()
  @IsIn(['prev', 'yoy', 'none'])
  compare?: 'prev' | 'yoy' | 'none';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  storeId?: number;

  @IsOptional()
  @IsIn(MODELS)
  model?: (typeof MODELS)[number];

  @IsOptional()
  @Type(() => Number)
  @IsIn([1, 7, 28])
  win?: number;
}

export class GrowthStoreDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  storeId?: number;
}

export class ConnectAdAccountDto {
  @IsIn(AD_PLATFORMS)
  platform!: (typeof AD_PLATFORMS)[number];

  @IsString()
  @Matches(/^(act_)?[\w-]{3,64}$/, { message: 'Enter the ad account id' })
  externalId!: string;

  @IsOptional()
  @IsString()
  @MinLength(20)
  @MaxLength(2000)
  token?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  storeId?: number | null;
}

export class UpdateAdAccountDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  syncIntervalMin?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  storeId?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  token?: string | null;

  @IsOptional()
  @IsBoolean()
  capiEnabled?: boolean;

  @IsOptional()
  @IsString()
  @Matches(/^\d{5,32}$/, { message: 'Dataset (pixel) id is numeric' })
  capiDatasetId?: string | null;
}

class AskTurnDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @MaxLength(4000)
  text!: string;
}

export class AskGrowthDto extends GrowthRangeDto {
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  question!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => AskTurnDto)
  history?: AskTurnDto[];
}

export class GoogleAuthUrlDto {
  @IsIn(['ads', 'youtube'])
  purpose!: 'ads' | 'youtube';
}

export class GoogleExchangeDto {
  @IsString()
  @MinLength(4)
  @MaxLength(1024)
  code!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(512)
  state!: string;
}

export class GoogleConnectDto {
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  pickId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  customerIds!: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  storeId?: number | null;
}

export class YoutubeConnectDto {
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  pickId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  channelIds!: string[];
}

export class YoutubeOverviewDto {
  @IsOptional()
  @IsString()
  @MaxLength(10)
  from?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  channelId?: number;
}

export class TikTokExchangeDto {
  @IsString()
  @MinLength(4)
  @MaxLength(512)
  authCode!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(512)
  state!: string;
}

export class TikTokConnectDto {
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  pickId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  advertiserIds!: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  storeId?: number | null;
}

/** "Connect with Facebook" (ads): the Facebook Login code from the browser. */
export class MetaAdsExchangeDto {
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  code!: string;
}

export class MetaAdsConnectDto {
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  pickId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  accountIds!: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  storeId?: number | null;
}

/** POST /growth/explore — shape only; the pure engine (explore/explore.ts) validates every value. */
export class ExploreDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @IsString({ each: true })
  metrics!: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @IsString({ each: true })
  by?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  filters?: Array<Record<string, unknown>>;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  having?: Array<Record<string, unknown>>;

  @IsOptional()
  sort?: Record<string, unknown>;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  storeId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  model?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  win?: number;

  @IsOptional()
  @IsIn(['prev', 'none'])
  compare?: 'prev' | 'none';
}

/** POST /growth/rules/compile — the AI turns the text into a RuleSpec (validated by explore/rules.ts). */
export class CompileRuleDto {
  @IsString()
  @MinLength(8)
  @MaxLength(1000)
  text!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  storeId?: number;
}

/** POST /growth/rules — the spec is re-validated by normalizeRule before saving. */
export class CreateRuleDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsString()
  @MaxLength(1000)
  text!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @IsObject()
  spec!: Record<string, unknown>;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  storeId?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  checkEveryMin?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  cooldownHours?: number;

  @IsOptional()
  @IsBoolean()
  notifyEmail?: boolean;
}

export class UpdateRuleDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  checkEveryMin?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  cooldownHours?: number;

  @IsOptional()
  @IsBoolean()
  notifyEmail?: boolean;
}

export class RuleEventsQueryDto {
  @IsOptional()
  @IsIn(['open', 'published', 'dismissed'])
  status?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  ruleId?: number;
}

export class RuleEventStatusDto {
  @IsIn(['open', 'published', 'dismissed'])
  status!: string;
}

/** POST /growth/playbooks/compile — the AI turns a routine into steps (validated by explore/playbooks.ts). */
export class CompilePlaybookDto {
  @IsString()
  @MinLength(8)
  @MaxLength(3000)
  text!: string;
}

export class CreatePlaybookDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsString()
  @MaxLength(3000)
  text!: string;

  @IsArray()
  @ArrayMaxSize(8)
  steps!: Array<Record<string, unknown>>;

  @IsObject()
  schedule!: Record<string, unknown>;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  storeId?: number | null;

  @IsOptional()
  @IsBoolean()
  notifyEmail?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  templateKey?: string;
}

export class UpdatePlaybookDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsObject()
  schedule?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  notifyEmail?: boolean;
}

export class PlaybookRunsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  playbookId?: number;

  @IsOptional()
  @IsIn(['open', 'published', 'dismissed'])
  status?: string;
}
