import { IsArray, IsEnum, IsIn, IsNumber, IsString, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { LicenseType } from '@prisma/client';

export class CreateModelDto {
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(5000)
  description!: string;

  @IsArray()
  @IsString({ each: true })
  tags!: string[];

  @IsString()
  category!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99_999_999.99)
  priceBase!: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(LicenseType)
  licenseType?: LicenseType;

  @IsIn(['glb', 'stl', 'obj'])
  fileFormat!: string;

  @IsString()
  originalFilename!: string;
}

export class CreateUploadedModelDto extends CreateModelDto {
  @IsString()
  @MaxLength(160)
  key!: string;
}
