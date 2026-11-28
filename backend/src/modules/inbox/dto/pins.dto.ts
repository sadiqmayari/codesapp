import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
  Min,
  ValidateNested,
} from 'class-validator';

/** POST /inbox/conversations/:id/pin — optional atomic swap when pins are full. */
export class PinConversationDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  replaceConversationId?: number;
}

/** PUT /inbox/pins/order — the caller's pins, top → bottom. */
export class ReorderPinsDto {
  @IsArray()
  @ArrayMaxSize(20)
  @IsInt({ each: true })
  conversationIds!: number[];
}

export class RestorePinRowDto {
  @IsInt()
  @Min(1)
  userId!: number;

  @IsInt()
  @Min(1)
  conversationId!: number;

  @IsOptional()
  @IsDateString()
  pinnedAt?: string;
}

/** POST /inbox/pins/restore — Undo for an admin unpin / clear-stale. */
export class RestorePinsDto {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => RestorePinRowDto)
  rows!: RestorePinRowDto[];
}
