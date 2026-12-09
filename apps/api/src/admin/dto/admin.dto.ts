import { AdminAuditAction, DisputeDecision, ModelStatus, OrderStatus, PaymentStatus, PrinterVerificationStatus, Role } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class AdminPageDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(10000)
  page = 1;

  @Type(() => Number) @IsInt() @Min(1) @Max(50)
  pageSize = 20;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(120)
  search?: string;
}

export class AdminUsersDto extends AdminPageDto {
  @IsOptional() @IsEnum(Role)
  role?: Role;

  @IsOptional() @IsIn(['ACTIVE', 'SUSPENDED'])
  state?: 'ACTIVE' | 'SUSPENDED';
}

export class AdminModelsDto extends AdminPageDto {
  @IsOptional() @IsEnum(ModelStatus)
  status?: ModelStatus;
}

export class AdminOrdersDto extends AdminPageDto {
  @IsOptional() @IsEnum(OrderStatus)
  status?: OrderStatus;

  @IsOptional() @IsEnum(PaymentStatus)
  payment?: PaymentStatus;

  @IsOptional() @IsIn(['OPEN', 'DECIDED'])
  dispute?: 'OPEN' | 'DECIDED';
}

export class AdminVerificationDto extends AdminPageDto {
  @IsOptional() @IsEnum(PrinterVerificationStatus)
  status?: PrinterVerificationStatus;
}

export class AdminAuditDto extends AdminPageDto {
  @IsOptional() @IsEnum(AdminAuditAction)
  action?: AdminAuditAction;
}

export class AdminReasonDto {
  @Transform(trim) @IsString() @Matches(/\S/) @MaxLength(500)
  reason!: string;
}

export class AccountStateDto extends AdminReasonDto {
  @IsIn(['suspend', 'reactivate'])
  action!: 'suspend' | 'reactivate';
}

export class ReviewVerificationDto extends AdminReasonDto {
  @IsIn(['approve', 'reject'])
  action!: 'approve' | 'reject';
}

export class DecideDisputeDto extends AdminReasonDto {
  @IsEnum(DisputeDecision)
  decision!: DisputeDecision;
}
