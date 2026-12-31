import { IsEmail, IsIn, IsObject, IsOptional, IsString, MinLength, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { UpdateMemberDto } from '../../attendance/dto/update-member.dto';

export class CreateTeamMemberDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsEmail()
  email!: string;

  // Optional when `access.template` is given (the template decides the base role).
  @IsOptional()
  @IsIn([
    'admin',
    'agent',
    'finance',
    'fulfillment',
    'content_manager',
    'pr_manager',
    'creative_executive',
    'social_media_executive',
    'videographer',
    'graphic_designer',
    'member',
    'hr_manager',
    'employee',
    'marketer',
  ])
  role?:
    | 'admin'
    | 'agent'
    | 'finance'
    | 'fulfillment'
    | 'content_manager'
    | 'pr_manager'
    | 'creative_executive'
    | 'social_media_executive'
    | 'videographer'
    | 'graphic_designer'
    | 'member'
    | 'hr_manager'
    | 'employee'
    | 'marketer';

  @IsString()
  @MinLength(8)
  password!: string;

  /** Role & rights for the new member (Settings → Team, one form). */
  @IsOptional()
  @IsObject()
  access?: {
    template?: string;
    add?: string[];
    remove?: string[];
    settings?: { board?: 'sales' | 'ops' | 'none'; discountMax?: number | null; tracked?: boolean; lockAfterShift?: boolean };
  };

  /** Shift, timing, pay… — same fields as PATCH /attendance/members/:id. */
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateMemberDto)
  attendance?: UpdateMemberDto;
}
