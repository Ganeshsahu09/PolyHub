import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const actions = ['accept', 'decline', 'start', 'complete', 'pack', 'fail'] as const;

export class UpdateJobStatusDto {
  @IsIn([...actions])
  action!: (typeof actions)[number];

  @IsOptional()
  @IsString()
  @Matches(/\S/)
  @MaxLength(500)
  failureReason?: string;
}
