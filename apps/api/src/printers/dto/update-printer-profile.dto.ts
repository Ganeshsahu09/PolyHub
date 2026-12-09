import { IsArray, IsBoolean, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class UpdatePrinterProfileDto {
  @IsOptional()
  @IsString()
  printerModel?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  buildVolumeXMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  buildVolumeYMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  buildVolumeZMm?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  materialsSupported?: string[];

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 }) @Min(-90) @Max(90)
  latitude?: number | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 }) @Min(-180) @Max(180)
  longitude?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  avgTurnaroundDays?: number;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.1) @Max(1000)
  serviceRadiusKm?: number | null;

  @IsOptional() @IsInt() @Min(1) @Max(100)
  maxActiveJobs?: number | null;

  @IsOptional() @IsBoolean()
  acceptingOrders?: boolean;
}
