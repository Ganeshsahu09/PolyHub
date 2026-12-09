import { QualityInspectionResult } from '@prisma/client';
import { IsEnum, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

export class RecordInspectionDto {
  @IsEnum(QualityInspectionResult)
  result!: QualityInspectionResult;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ValidateIf((dto: RecordInspectionDto, value) =>
    dto.result === QualityInspectionResult.FAILED || value !== undefined)
  @IsString()
  @Matches(/\S/)
  @MaxLength(500)
  failureReason?: string;
}

export class DispatchJobDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  courierName!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  trackingNumber!: string;
}
