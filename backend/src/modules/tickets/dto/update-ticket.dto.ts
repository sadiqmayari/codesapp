import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { TICKET_STATUSES, TICKET_TYPES } from '../ticket-rules';

export { TICKET_STATUSES };

export class UpdateTicketDto {
  @IsOptional()
  @IsIn(TICKET_STATUSES as unknown as string[])
  status?: string;

  @IsOptional()
  @IsIn(TICKET_TYPES as unknown as string[])
  type?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  // null = unassign
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  assignedUserId?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  resolutionNote?: string;

  @IsOptional()
  @IsString()
  @MaxLength(48)
  resolutionCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(48)
  reasonCode?: string;

  @IsOptional()
  @IsIn(['normal', 'high'])
  priority?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  linkedOrderName?: string;
}

/** Bulk assign / status change from the Tickets list. */
export class BulkTicketsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  ids!: number[];

  @IsIn(['assign', 'status', 'priority'])
  action!: 'assign' | 'status' | 'priority';

  // assign: user id or null · status: a status · priority: normal|high
  @IsOptional()
  value?: number | string | null;

  @IsOptional()
  @IsString()
  @MaxLength(48)
  resolutionCode?: string;
}

/** Owner/admin ticket settings (messages, SLA, auto-close). */
export class TicketSettingsDto {
  @IsOptional()
  ackEnabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  ackText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  replacementText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  resendText?: string;

  @IsOptional()
  slaHours?: { normal?: number; high?: number };

  @IsOptional()
  @IsInt()
  autoCloseDays?: number;
}
