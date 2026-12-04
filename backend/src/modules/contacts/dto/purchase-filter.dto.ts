import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

/** `?a=x,y` or `?a=x&a=y` (or a JSON array) → string[]. */
export const toList = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  const arr = Array.isArray(value) ? value : String(value).split(',');
  return arr.map((v) => String(v).trim()).filter(Boolean);
};
export const toBool = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  return String(value).toLowerCase() === 'true';
};

/**
 * Smart-segment (purchase) filter fields — mirrors the purchase half of
 * `ContactFilter` (contact-query.ts). Shared by the contacts list/export/bulk
 * query DTO and the stored segment filter, so both select the same people.
 */
export class PurchaseFilterDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) ordersMin?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) ordersMax?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) ltvMin?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) ltvMax?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) aovMin?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10000) returnedMin?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) returnRateMin?: number;
  @IsOptional() @Transform(toBool) @IsBoolean() hasOrders?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) lastOrderWithinDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) noOrderForDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) firstOrderWithinDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) messagedWithinDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) noMessageForDays?: number;
  @IsOptional() @Transform(toBool) @IsBoolean() fromAd?: boolean;

  @IsOptional() @Transform(toList) @IsArray() @ArrayMaxSize(20) @IsString({ each: true })
  boughtProducts?: string[];

  @IsOptional() @IsIn(['all', 'any']) productMode?: 'all' | 'any';

  @IsOptional() @Transform(toList) @IsArray() @ArrayMaxSize(20) @IsString({ each: true })
  notBoughtProducts?: string[];

  @IsOptional() @Transform(toList) @IsArray() @ArrayMaxSize(20) @IsString({ each: true })
  boughtCategories?: string[];

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) boughtWithinDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000) productOrdersMin?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) categoryUnitsMin?: number;
}
