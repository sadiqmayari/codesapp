import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsEmail()
  @MaxLength(190)
  email: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  companyName: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  address?: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  // ── Signup context (all optional; stored on companies.signup_meta) ──
  /** WhatsApp / phone number the owner gave. */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  /** Plan the visitor picked on the pricing card (plan id). */
  @IsOptional()
  @IsString()
  @MaxLength(16)
  plan?: string;

  @IsOptional() @IsString() @MaxLength(120) utmSource?: string;
  @IsOptional() @IsString() @MaxLength(120) utmMedium?: string;
  @IsOptional() @IsString() @MaxLength(160) utmCampaign?: string;
  @IsOptional() @IsString() @MaxLength(160) utmContent?: string;
  @IsOptional() @IsString() @MaxLength(160) utmTerm?: string;
  @IsOptional() @IsString() @MaxLength(500) referrer?: string;
  @IsOptional() @IsString() @MaxLength(500) landingPage?: string;
  /** Agency referral code from /register?agency=<code> (agency partners). */
  @IsOptional() @IsString() @MaxLength(32) agencyRef?: string;
}
