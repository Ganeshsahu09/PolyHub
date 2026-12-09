import { IsArray, IsEnum, IsNumber, IsString, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { LicenseType } from '@prisma/client';

const provided = (_: object, value: unknown) => value !== undefined;

// All fields optional — a PATCH only needs to send what's changing.
export class UpdateModelDto {
  @ValidateIf(provided)
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title?: string;

  @ValidateIf(provided)
  @IsString()
  @MinLength(10)
  @MaxLength(5000)
  description?: string;

  @ValidateIf(provided)
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ValidateIf(provided)
  @IsString()
  category?: string;

  @ValidateIf(provided)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99_999_999.99)
  priceBase?: number;

  @ValidateIf(provided)
  @IsEnum(LicenseType)
  licenseType?: LicenseType;
}
