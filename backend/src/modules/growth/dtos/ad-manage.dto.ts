import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';

/** A change list: [{kind:'patch',level,entityId,patch}] | [{kind:'scale',campaignId,pct}]. Shape is checked in AdManageService. */
export class ManageChangesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  changes!: Array<Record<string, unknown>>;
}

export class ManageUndoDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  logId?: number;

  @IsOptional()
  @IsUUID()
  batchId?: string;
}

export class ManageEntityDto {
  @IsIn(['campaign', 'adset', 'ad'])
  level!: 'campaign' | 'adset' | 'ad';

  @IsString()
  @MaxLength(64)
  entityId!: string;
}

export class ManageLogDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  entityId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;
}

export class CreateAccountDto {
  @Type(() => Number)
  @IsInt()
  accountId!: number;
}

export class CitySearchDto extends CreateAccountDto {
  @IsString()
  @MaxLength(80)
  q!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  country?: string;
}

export class CreateCampaignDto extends CreateAccountDto {
  @IsObject()
  draft!: Record<string, unknown>;
}

export class PostRunItemDto {
  @IsInt()
  postId!: number;

  @IsString()
  @MaxLength(2000)
  url!: string;
}

export class PostRunCityDto {
  @IsString()
  @MaxLength(40)
  key!: string;

  @IsString()
  @MaxLength(120)
  name!: string;
}

export class MetaRunItemDto extends PostRunItemDto {
  /** Drive files only: the words of the new ad. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  text?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  headline?: string;
}

/** Run posts (or Drive files) as Facebook + Instagram ads (rules: posts/post-run.ts runProblems). */
export class RunPostsDto extends CreateAccountDto {
  @IsOptional()
  @Matches(/^\d{1,40}$/)
  pageId?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => MetaRunItemDto)
  items!: MetaRunItemDto[];

  @IsIn(['campaign', 'adset', 'existing'])
  mode!: 'campaign' | 'adset' | 'existing';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsIn(['sales', 'traffic'])
  goal?: 'sales' | 'traffic';

  @IsOptional()
  @Matches(/^\d{1,40}$/)
  pixelId?: string | null;

  @IsOptional()
  @Matches(/^\d{1,40}$/)
  campaignId?: string;

  @IsOptional()
  @Matches(/^\d{1,40}$/)
  adsetId?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  budget?: number | null;

  @IsOptional()
  @Matches(/^\d{1,40}$/)
  audienceId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  audienceName?: string | null;

  @IsOptional()
  @Matches(/^\d{1,40}$/)
  excludeAudienceId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @ValidateNested({ each: true })
  @Type(() => PostRunCityDto)
  excludeCities?: PostRunCityDto[];

  @IsString()
  @MaxLength(32)
  cta!: string;

  @IsOptional()
  @IsBoolean()
  watch?: boolean;
}

export class TikTokRunItemDto extends PostRunItemDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  text?: string;
}

/** Run posts on TikTok (rules: posts/tiktok-posts.ts tiktokRunProblems). */
export class RunTikTokDto extends CreateAccountDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => TikTokRunItemDto)
  items!: TikTokRunItemDto[];

  @IsIn(['campaign', 'existing'])
  mode!: 'campaign' | 'existing';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsIn(['sales', 'traffic'])
  goal?: 'sales' | 'traffic';

  @IsOptional()
  @Matches(/^\d{1,40}$/)
  pixelId?: string | null;

  @IsOptional()
  @Matches(/^\d{1,40}$/)
  adsetId?: string;

  @IsOptional()
  @Matches(/^\d{1,40}$/)
  locationId?: string | null;

  @IsOptional()
  @IsNumber()
  budget?: number | null;

  @IsOptional()
  @Matches(/^[\w-]{1,80}$/)
  identityId?: string | null;
}

export class YoutubeRunItemDto extends PostRunItemDto {
  @IsString()
  @MaxLength(200)
  headline!: string;

  @IsString()
  @MaxLength(400)
  description!: string;
}

/** Run posts on YouTube (rules: posts/youtube-posts.ts youtubeRunProblems). */
export class RunYoutubeDto extends CreateAccountDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => YoutubeRunItemDto)
  items!: YoutubeRunItemDto[];

  @IsIn(['campaign', 'existing'])
  mode!: 'campaign' | 'existing';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsIn(['sales', 'traffic'])
  goal?: 'sales' | 'traffic';

  @IsOptional()
  @IsNumber()
  budget?: number | null;

  @IsOptional()
  @Matches(/^\d{1,40}$/)
  adsetId?: string;

  @IsString()
  @MaxLength(100)
  businessName!: string;

  @IsString()
  @MaxLength(80)
  logo!: string;
}

/** One post: set aside, or give it a label (null = read it from the caption again). */
export class UpdatePostDto {
  @IsOptional()
  @IsBoolean()
  skip?: boolean;

  /** Not the same video as the posts it was grouped with. */
  @IsOptional()
  @IsBoolean()
  alone?: boolean;

  @IsOptional()
  @Matches(/^[a-z0-9-]{1,24}$/)
  category?: string | null;

  @IsOptional()
  @Matches(/^[a-z0-9-]{1,24}$/)
  type?: string | null;
}

/** Cleaned by posts/library.ts resolveLists. */
export class CreativeListsDto {
  @IsArray()
  @ArrayMaxSize(30)
  @IsObject({ each: true })
  categories!: Array<Record<string, unknown>>;

  @IsArray()
  @ArrayMaxSize(30)
  @IsObject({ each: true })
  types!: Array<Record<string, unknown>>;
}

export class AdsetPlacesDto extends CreateAccountDto {
  @Matches(/^\d{1,40}$/)
  adsetId!: string;
}

export class PostsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  accountId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  tiktokId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  googleId?: number;
}

export class SaveDraftDto {
  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown> | null;
}

export class TargetQueryDto {
  @IsString()
  @MaxLength(7)
  month!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  storeId?: number;
}

export class SetTargetDto extends TargetQueryDto {
  /** null / 0 clears the target. */
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  netSalesTarget!: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  ordersTarget?: number | null;

  @IsOptional()
  @Type(() => Number)
  @Min(0)
  adBudget?: number | null;
}

// ── Targets per brand and per product ───────────────────────────────────────
export class PlanBrandDto {
  @IsOptional() @IsInt() id?: number;
  @IsString() @MaxLength(80) name!: string;
  @IsIn(['store', 'products', 'rest']) kind!: 'store' | 'products' | 'rest';
  @IsOptional() @IsInt() storeId?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(3000) @IsString({ each: true }) @MaxLength(191, { each: true }) productKeys?: string[];
}
export class SavePlanBrandsDto {
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => PlanBrandDto) brands!: PlanBrandDto[];
}
export class PlanTargetItemDto {
  @IsInt() brandId!: number;
  @IsString() @MaxLength(7) month!: string;
  @IsOptional() @IsIn(['gross', 'net']) basis?: 'gross' | 'net';
  @IsOptional() @IsNumber() @Min(0) @Max(1e12) amount?: number | null;
  @IsOptional() @IsNumber() @Min(0.05) @Max(1) keepRate?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(2) adRatio?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(1e12) reach?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(1e6) content?: number | null;
}
export class SavePlanTargetsDto {
  @IsArray() @ArrayMaxSize(240) @ValidateNested({ each: true }) @Type(() => PlanTargetItemDto) items!: PlanTargetItemDto[];
  /** The person saw that an earlier whole-workspace target is replaced. */
  @IsOptional() @IsBoolean() replaceTotals?: boolean;
}
export class PlanSizeDto {
  @IsString() @MaxLength(120) label!: string;
  @IsInt() @Min(0) @Max(1e8) units!: number;
}
export class PlanProductItemDto {
  @IsString() @MaxLength(191) key!: string;
  @IsOptional() @IsInt() @Min(0) @Max(1e8) units!: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(1e12) adBudget?: number | null;
  @IsOptional() @IsArray() @ArrayMaxSize(60) @ValidateNested({ each: true }) @Type(() => PlanSizeDto) sizes?: PlanSizeDto[] | null;
}
export class SavePlanProductsDto {
  @IsString() @MaxLength(7) month!: string;
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => PlanProductItemDto) items!: PlanProductItemDto[];
}
export class PlanUndoDto {
  @IsOptional() @IsBoolean() replaceTotals?: boolean;
}
export class PlanAdLinkDto {
  @IsIn(['ad', 'campaign']) level!: 'ad' | 'campaign';
  @IsString() @MaxLength(64) externalId!: string;
  @IsOptional() @IsString() @MaxLength(191) productKey?: string | null;
  @IsOptional() @IsInt() brandId?: number | null;
}
