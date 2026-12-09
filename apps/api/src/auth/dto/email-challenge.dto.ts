import { IsEmail, IsJWT, Matches, MaxLength, MinLength } from 'class-validator';
import { NormalizedEmail } from './normalized-email';

export class ResendEmailCodeDto {
  @IsJWT()
  @MaxLength(2048)
  token!: string;
}

export class VerifyEmailCodeDto extends ResendEmailCodeDto {
  @Matches(/^[0-9]{6}$/)
  code!: string;
}

export class ForgotPasswordDto {
  @NormalizedEmail()
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class ResetPasswordDto extends ForgotPasswordDto {
  @Matches(/^[0-9]{6}$/)
  code!: string;

  @MinLength(12)
  @MaxLength(72)
  password!: string;
}
