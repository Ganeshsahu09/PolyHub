import { BadRequestException, ConflictException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { RegisterDto, SELF_REGISTERABLE_ROLES } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import type { JwtPayload } from './jwt.strategy';
import { canUseAccount, requireDemoImportKey } from '../demo/demo-scope';
import { EmailChallengeService } from './email-challenge.service';
import { requiresEmailVerification } from './email-verification-policy';
import { normalizeEmail } from './dto/normalized-email';

type SessionAccount = { id: string; email: string; name: string; emailVerifiedAt: Date | null;
  sessionVersion: number; demoKey?: string | null; roles: { role: string }[] };

const SALT_ROUNDS = 12;

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private challenges: EmailChallengeService,
  ) {}

  async register(dto: RegisterDto, demoKey?: string) {
    if (demoKey) requireDemoImportKey(demoKey);
    const email = normalizeEmail(dto.email);
    if (!demoKey && email.endsWith('@polyhub-demo.test')) {
      throw new BadRequestException('This email domain is reserved for local demonstration accounts');
    }
    if (!dto.roles.length || dto.roles.some(role => !SELF_REGISTERABLE_ROLES.includes(role))) {
      throw new BadRequestException('Unsupported registration role');
    }
    const existing = await this.usersService.findByEmail(email);
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await this.hashPassword(dto.password);
    const user = await this.usersService.create({
      email,
      passwordHash,
      name: dto.name,
      roles: dto.roles,
      demoKey,
    }).catch(error => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    });

    return demoKey ? this.issueTokens(user) : this.startVerification(user);
  }

  async login(dto: LoginDto) {
    const user = await this.usersService.findByEmail(dto.email);
    if (!user || user.suspendedAt || !canUseAccount(user.demoKey)) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return requiresEmailVerification(user) ? this.pendingVerification(user) : this.issueTokens(user);
  }

  async refresh(refreshToken: string) {
    let payload: JwtPayload;
    try {
      payload = this.jwtService.verify<JwtPayload>(refreshToken, { algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh' || typeof payload.sub !== 'string' || !Number.isInteger(payload.version)) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.usersService.findAccountForSession(payload.sub);
    if (!user || user.suspendedAt || user.sessionVersion !== payload.version || !canUseAccount(user.demoKey) || requiresEmailVerification(user)) {
      throw new UnauthorizedException('Session is no longer active');
    }
    return this.issueTokens(user);
  }

  async activateRole(userId: string, sessionVersion: number, role: Role) {
    if (!SELF_REGISTERABLE_ROLES.includes(role)) throw new BadRequestException('Unsupported workspace');
    const account = await this.usersService.activateMarketplaceRole(userId, sessionVersion, role);
    return this.sessionUser(account);
  }

  async enrollEmail(userId: string) {
    const user = await this.usersService.findAccountForSession(userId);
    if (!user || user.demoKey || user.suspendedAt || user.emailVerifiedAt) {
      throw new BadRequestException('Email verification is unavailable for this account.');
    }
    return this.startVerification(user);
  }

  async resendVerification(token: string) {
    return this.challenges.send(await this.verificationAccount(token), 'VERIFY_EMAIL');
  }

  async verifyEmail(token: string, code: string) {
    const user = await this.verificationAccount(token);
    await this.challenges.consume(user, 'VERIFY_EMAIL', code, {
      emailVerifiedAt: new Date(), sessionVersion: { increment: 1 },
    });
    const verified = await this.usersService.findAccountForSession(user.id);
    if (!verified || verified.suspendedAt) throw new UnauthorizedException('Sign in again');
    return this.issueTokens(verified);
  }

  async forgotPassword(email: string) {
    const user = await this.usersService.findByEmail(email);
    if (user && !user.demoKey && !user.suspendedAt) {
      try {
        await this.challenges.send(user, 'RESET_PASSWORD');
      } catch (error) {
        if (!(error instanceof ServiceUnavailableException)) throw error;
        // Keep the public response identical for unknown addresses and delivery failures.
      }
    }
    return { message: 'If this is an eligible account, check your inbox and spam folder for a reset code. If it does not arrive, try again in a minute or contact support.' };
  }

  async resetPassword(email: string, code: string, password: string) {
    const user = await this.usersService.findByEmail(email);
    if (!user || user.demoKey || user.suspendedAt) {
      throw new BadRequestException('Invalid, expired or used code. Request a new code if needed.');
    }
    await this.challenges.consume(user, 'RESET_PASSWORD', code, {
      passwordHash: await this.hashPassword(password),
      sessionVersion: { increment: 1 },
    });
    return { reset: true };
  }

  // Re-confirms the logged-in user's identity before a sensitive action
  // (e.g. deleting a model). Doesn't issue tokens — just says yes/no.
  async verifyPassword(userId: string, password: string): Promise<boolean> {
    const user = await this.usersService.findById(userId);
    if (!user || user.suspendedAt || !canUseAccount(user.demoKey)) return false;
    return bcrypt.compare(password, user.passwordHash);
  }

  private hashPassword(password: string) {
    if (Buffer.byteLength(password, 'utf8') > 72) throw new BadRequestException('Password exceeds the supported length.');
    return bcrypt.hash(password, SALT_ROUNDS);
  }

  private pendingVerification(account: { id: string; email: string; sessionVersion: number },
    delivery: 'not_requested' | 'sent' | 'failed' | 'cooldown' = 'not_requested') {
    return {
      requiresEmailVerification: true as const, email: account.email, delivery,
      token: this.jwtService.sign({ sub: account.id, type: 'verify-email', version: account.sessionVersion }, { expiresIn: '30m' }),
    };
  }

  private async startVerification(account: { id: string; email: string; sessionVersion: number }) {
    try {
      const { delivery } = await this.challenges.send(account, 'VERIFY_EMAIL');
      return this.pendingVerification(account, delivery);
    } catch (error) {
      if (!(error instanceof ServiceUnavailableException)) throw error;
      return this.pendingVerification(account, 'failed');
    }
  }

  private async verificationAccount(token: string) {
    let payload: JwtPayload;
    try {
      payload = this.jwtService.verify<JwtPayload>(token, { algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedException('Verification session expired. Sign in to request a new code.');
    }
    if (payload.type !== 'verify-email' || typeof payload.sub !== 'string' || !Number.isInteger(payload.version)) {
      throw new UnauthorizedException('Verification session expired. Sign in to request a new code.');
    }
    const user = await this.usersService.findAccountForSession(payload.sub);
    if (!user || user.demoKey || user.suspendedAt || user.emailVerifiedAt || user.sessionVersion !== payload.version) {
      throw new UnauthorizedException('Verification session ended. Sign in again.');
    }
    return user;
  }

  private sessionUser({ id, email, name, emailVerifiedAt, demoKey, roles }: SessionAccount) {
    return { id, email, name, emailVerified: Boolean(emailVerifiedAt), roles: roles.map(({ role }) => role),
      ...(demoKey ? { isDemo: true } : {}) };
  }

  private issueTokens(account: SessionAccount) {
    const { id, sessionVersion } = account;
    const payload = { sub: id, version: sessionVersion };
    return {
      accessToken: this.jwtService.sign({ ...payload, type: 'access' }, { expiresIn: '15m' }),
      refreshToken: this.jwtService.sign({ ...payload, type: 'refresh' }, { expiresIn: '7d' }),
      user: this.sessionUser(account),
    };
  }
}
