import { ArrayNotEmpty, ArrayUnique, IsArray, IsEmail, IsIn, MinLength } from 'class-validator';
import { Role } from '@prisma/client';
import { NormalizedEmail } from './normalized-email';

export const SELF_REGISTERABLE_ROLES: readonly Role[] = [Role.BUYER, Role.DESIGNER, Role.PRINTER_OWNER];

export class RegisterDto {
  @NormalizedEmail()
  @IsEmail()
  email!: string;

  @MinLength(8)
  password!: string;

  @MinLength(2)
  name!: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn([...SELF_REGISTERABLE_ROLES], { each: true })
  roles!: Role[];
}
