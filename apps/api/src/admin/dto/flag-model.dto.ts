import { IsIn } from 'class-validator';
import { AdminReasonDto } from './admin.dto';

export class FlagModelDto extends AdminReasonDto {
  @IsIn(['flag', 'unflag'])
  action!: 'flag' | 'unflag';
}
