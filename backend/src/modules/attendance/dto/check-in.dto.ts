import { IsNumber, IsOptional, Max, Min } from 'class-validator';

/** Optional browser GPS fix sent with a self check-in. */
export class CheckInDto {
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;

  // Accuracy radius in metres as reported by the browser.
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100000)
  accuracy?: number;
}
