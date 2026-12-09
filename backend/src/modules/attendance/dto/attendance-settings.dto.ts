import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PayrollPolicyDto } from './payroll.dto';

// Declared BEFORE AttendanceSettingsDto: decorator metadata references it at
// class-definition time (a later class = TDZ ReferenceError at boot).
export class OfficeNetworkDto {
  @IsString()
  @MaxLength(40)
  label!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  ip!: string;
}

// GPS check-in site: a point + radius (metres). Range checks live in geo-fence.ts.
export class OfficeSiteDto {
  @IsOptional()
  @IsString()
  @MaxLength(24)
  id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  label?: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;

  @IsOptional()
  @IsInt()
  @Min(25)
  @Max(2000)
  radiusM?: number;
}

export class AutoCheckoutDto {
  @IsOptional()
  @IsIn(['off', 'shift_end', 'max_hours'])
  mode?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(600)
  afterEndMin?: number;

  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(20)
  maxHours?: number;

  @IsOptional()
  @IsIn(['activity', 'shift_end'])
  creditAt?: string;
}

export class AttendanceSettingsDto {
  // "HH:MM" 24h, tenant-local. Omit/empty keeps the default (09:30).
  @IsOptional()
  @IsString()
  @Matches(/^(([01]\d|2[0-3]):[0-5]\d)?$/, { message: 'workStartTime must be HH:MM or empty' })
  workStartTime?: string;

  // General shift end "HH:MM" (drives early-leave + overtime). Empty clears it.
  @IsOptional()
  @IsString()
  @Matches(/^(([01]\d|2[0-3]):[0-5]\d)?$/, { message: 'workEndTime must be HH:MM or empty' })
  workEndTime?: string;

  // Grace minutes after shift start before a check-in is Late (0–240).
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(240)
  graceMinutes?: number;

  // Comma-separated office IPs/CIDRs (the office network). Empty clears it.
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  officeIps?: string;

  // Check-in window: minutes after each user's shift start that the check-in CTA
  // stays available (0–1440). null/omit → default 150 (2.5h).
  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(1440)
  checkinWindowMinutes?: number;

  // Tenant payroll policy (late/absence + overtime methods). Merged over defaults.
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => PayrollPolicyDto)
  payrollPolicy?: PayrollPolicyDto;

  // Auto-checkout policy (merged over current, clamped by resolveAutoCheckout).
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AutoCheckoutDto)
  autoCheckout?: AutoCheckoutDto;

  // Company weekly off days, 0 = Sunday … 6 = Saturday.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  weeklyOff?: number[];

  // Default annual paid-leave days (0 = not tracked).
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  annualPaidLeave?: number | null;

  // Named office networks (supersedes the legacy `officeIps` CSV string).
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => OfficeNetworkDto)
  officeNetworks?: OfficeNetworkDto[];

  // GPS check-in sites (geofences). Empty list clears them.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => OfficeSiteDto)
  officeSites?: OfficeSiteDto[];

  // Lock the app for tracked staff after their shift end (+ buffer minutes).
  @IsOptional()
  @IsBoolean()
  lockAfterShift?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(240)
  lockBufferMinutes?: number | null;
}
