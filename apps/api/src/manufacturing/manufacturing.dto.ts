import { ManufacturingMeasurementSource } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested, IsDefined } from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const upper = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toUpperCase() : value;
const MAX_RATE = 100_000_000;

class MaterialDto {
  @Transform(upper)
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9 +_-]{0,31}$/)
  material!: string;
}

class PrintSettingsDto extends MaterialDto {
  @IsString() @IsNotEmpty() @MaxLength(80)
  modelId!: string;

  @IsInt() @Min(0) @Max(100)
  infillPercent!: number;

  @IsInt() @Min(20) @Max(2000)
  layerMicrons!: number;

  @IsOptional() @IsInt() @Min(10) @Max(300)
  scalePercent?: number;
}

export class MatchRequestDto extends PrintSettingsDto {
  @IsInt() @Min(1) @Max(100)
  quantity!: number;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 6 }) @Min(-90) @Max(90)
  deliveryLatitude?: number;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 6 }) @Min(-180) @Max(180)
  deliveryLongitude?: number;

  @IsOptional() @IsIn(['recommended', 'price', 'distance', 'turnaround'])
  sort?: 'recommended' | 'price' | 'distance' | 'turnaround';
}

export class QuoteRequestDto extends MatchRequestDto {
  @IsString() @IsNotEmpty() @MaxLength(80)
  printerId!: string;
}

export class AcceptReplacementQuoteDto {
  @IsString() @IsNotEmpty() @MaxLength(80)
  quoteId!: string;

  @IsInt() @Min(1) @Max(999_999_999)
  acknowledgedTotalPaise!: number;

  @IsInt() @Min(-999_999_999) @Max(999_999_999)
  acknowledgedAdjustmentPaise!: number;
}

export class ReplacementLocationDto {
  @IsOptional() @IsNumber({ maxDecimalPlaces: 6 }) @Min(-90) @Max(90)
  deliveryLatitude?: number;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 6 }) @Min(-180) @Max(180)
  deliveryLongitude?: number;

  @IsOptional() @IsIn(['recommended', 'price', 'distance', 'turnaround'])
  sort?: 'recommended' | 'price' | 'distance' | 'turnaround';
}

export class ReplacementPrinterDto extends ReplacementLocationDto {
  @IsString() @IsNotEmpty() @MaxLength(80)
  printerId!: string;
}

class ShippingAddressDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(150)
  line1!: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(150)
  line2?: string;

  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(100)
  city!: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(100)
  state?: string;

  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(20)
  postalCode!: string;

  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(100)
  country!: string;
}

export class AcceptQuoteDto extends QuoteRequestDto {
  @IsString() @IsNotEmpty() @MaxLength(80)
  quoteId!: string;

  @IsDefined() @IsObject() @ValidateNested() @Type(() => ShippingAddressDto)
  shippingAddress!: ShippingAddressDto;
}

export class ManufacturingRateDto extends MaterialDto {
  @IsInt() @Min(1) @Max(MAX_RATE)
  materialPaisePerKg!: number;

  @IsInt() @Min(0) @Max(MAX_RATE)
  electricityPaisePerKwh!: number;

  @IsInt() @Min(1) @Max(10000)
  powerWatts!: number;

  @IsInt() @Min(0) @Max(MAX_RATE)
  machinePaisePerHour!: number;

  @IsInt() @Min(0) @Max(MAX_RATE)
  labourPaisePerHour!: number;

  @IsInt() @Min(0) @Max(10000)
  wasteBps!: number;

  @IsInt() @Min(0) @Max(MAX_RATE)
  deliveryPaise!: number;
}

export class ManufacturingMeasurementDto extends PrintSettingsDto {
  @IsInt() @Min(1) @Max(100_000_000)
  partMg!: number;

  @IsInt() @Min(0) @Max(100_000_000)
  supportMg!: number;

  @IsInt() @Min(1) @Max(2_592_000)
  printSeconds!: number;

  @IsInt() @Min(0) @Max(2_592_000)
  labourSeconds!: number;

  @IsInt() @Min(1) @Max(10_000_000)
  xMicrons!: number;

  @IsInt() @Min(1) @Max(10_000_000)
  yMicrons!: number;

  @IsInt() @Min(1) @Max(10_000_000)
  zMicrons!: number;

  @IsEnum(ManufacturingMeasurementSource)
  source!: ManufacturingMeasurementSource;

  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(240)
  reference!: string;
}

export class DesignerRoyaltyDto {
  @IsInt() @Min(0) @Max(MAX_RATE)
  royaltyPaisePerUnit!: number;
}

export class QuotePolicyDto {
  @IsInt() @Min(0) @Max(10000)
  commissionBps!: number;

  @IsOptional() @Transform(trim) @IsString() @Matches(/\S/) @MaxLength(500)
  reason?: string;
}
