import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsString } from 'class-validator';
import { Role } from '@prisma/client';
import { AuthService } from './auth.service';
import { RegisterDto, SELF_REGISTERABLE_ROLES } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { ForgotPasswordDto, ResendEmailCodeDto, ResetPasswordDto, VerifyEmailCodeDto } from './dto/email-challenge.dto';

class RefreshDto {
  @IsString()
  refreshToken!: string;
}

class VerifyPasswordDto {
  @IsString()
  password!: string;
}

class ActivateRoleDto {
  @IsIn([...SELF_REGISTERABLE_ROLES])
  role!: Role;
}

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  // Tighter than the global 100/min default — login/register are the
  // classic brute-force/credential-stuffing targets, so they get their
  // own stricter limit regardless of what the rest of the API allows.
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('refresh')
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @Post('roles')
  activateRole(@Req() req: any, @Body() dto: ActivateRoleDto) {
    return this.authService.activateRole(req.user.userId, req.user.sessionVersion, dto.role);
  }

  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 4, ttl: 60000 } })
  @Post('email/start')
  enrollEmail(@Req() req: any) {
    return this.authService.enrollEmail(req.user.userId);
  }

  @Throttle({ default: { limit: 4, ttl: 60000 } })
  @Post('email/resend')
  resendVerification(@Body() dto: ResendEmailCodeDto) {
    return this.authService.resendVerification(dto.token);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('email/verify')
  verifyEmail(@Body() dto: VerifyEmailCodeDto) {
    return this.authService.verifyEmail(dto.token, dto.code);
  }

  @Throttle({ default: { limit: 4, ttl: 60000 } })
  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.email, dto.code, dto.password);
  }

  @UseGuards(JwtAuthGuard)
  @Post('verify-password')
  async verifyPassword(@Req() req: any, @Body() dto: VerifyPasswordDto) {
    const valid = await this.authService.verifyPassword(req.user.userId, dto.password);
    return { valid };
  }
}
