import { IsEmail, MinLength } from 'class-validator';
import { NormalizedEmail } from './normalized-email';

export class LoginDto {
  @NormalizedEmail()
  @IsEmail()
  email!: string;

  @MinLength(8)
  password!: string;
}
