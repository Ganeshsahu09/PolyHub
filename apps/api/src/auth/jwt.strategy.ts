
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../users/users.service';
import { canUseAccount } from '../demo/demo-scope';
import { requiresEmailVerification } from './email-verification-policy';

export interface JwtPayload {
  sub: string;
  type: 'access' | 'refresh' | 'verify-email';
  version: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService, private users: UsersService) {
    super({
      jwtFromRequest:
        ExtractJwt.fromAuthHeaderAsBearerToken(),

      ignoreExpiration: false,
      algorithms: ['HS256'],

      secretOrKey:
        config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    if (payload.type !== 'access' || typeof payload.sub !== 'string' || !Number.isInteger(payload.version)) {
      throw new UnauthorizedException('Sign in again');
    }
    const user = await this.users.findAccountForSession(payload.sub);
    if (!user || user.suspendedAt || user.sessionVersion !== payload.version || !canUseAccount(user.demoKey) || requiresEmailVerification(user)) {
      throw new UnauthorizedException('Session is no longer active');
    }
    return {
      userId: user.id,
      sessionVersion: user.sessionVersion,
      email: user.email,
      roles: user.roles.map(role => role.role),
    };
  }
}
