import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  Max,
  Min,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ContactStatus } from './update-contact.dto';
import { PurchaseFilterDto } from './purchase-filter.dto';

export class SegmentFilterDto extends PurchaseFilterDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsEnum(ContactStatus)
  status?: ContactStatus;

  @IsOptional()
  @IsDateString()
  lastMessageAfter?: string;

  @IsOptional()
  @IsDateString()
  lastMessageBefore?: string;

  @IsOptional()
  @IsBoolean()
  hasEmail?: boolean;

  /** 'all' (default) = contact has every tag; 'any' = at least one. */
  @IsOptional()
  @IsIn(['all', 'any'])
  tagMode?: 'all' | 'any';

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  excludeTags?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(128)
  city?: string;

  @IsOptional()
  @IsBoolean()
  optedOut?: boolean;

  @IsOptional()
  @IsDateString()
  createdAfter?: string;

  @IsOptional()
  @IsDateString()
  createdBefore?: string;
}

export class SegmentPreviewQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CreateSegmentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  name!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => SegmentFilterDto)
  filter!: SegmentFilterDto;

  @IsOptional()
  @IsBoolean()
  autoTag?: boolean;
}

export class UpdateSegmentDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  name?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => SegmentFilterDto)
  filter?: SegmentFilterDto;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** Stamp `seg: <name>` on members (nightly). */
  @IsOptional()
  @IsBoolean()
  autoTag?: boolean;
}

export class SegmentSettingsDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsBoolean() autoTags?: boolean;
  /** Threshold overrides — null clears one (back to automatic). */
  @IsOptional() @IsObject() overrides?: Record<string, number | null>;
}
