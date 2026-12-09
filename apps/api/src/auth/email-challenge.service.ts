import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { EmailChallengePurpose, Prisma } from '@prisma/client';
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

const lifetimeMs = 10 * 60_000;
const cooldownMs = 60_000;
const maxAttempts = 5;

type Account = { id: string; email: string; sessionVersion: number };

function codeDigest(account: Account, purpose: EmailChallengePurpose, generation: string, code: string) {
  const key = process.env.AUTH_OTP_SECRET;
  if (!key || Buffer.byteLength(key, 'utf8') < 32) {
    throw new ServiceUnavailableException('Account email security is not configured. Contact PolyHub support.');
  }
  return createHmac('sha256', key).update(JSON.stringify([account.id, account.sessionVersion, purpose, generation, code])).digest('hex');
}

@Injectable()
export class EmailChallengeService {
  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  async send(account: Account, purpose: EmailChallengePurpose) {
    const now = new Date();
    const generation = randomUUID();
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const digest = codeDigest(account, purpose, generation, code);
    const resendAfter = new Date(now.getTime() + cooldownMs);
    const expiresAt = new Date(now.getTime() + lifetimeMs);
    const inserted = await this.prisma.$executeRaw`
      INSERT INTO "email_challenges" ("userId", purpose, generation, digest, "sessionVersion", "expiresAt", "resendAfter")
      SELECT id, ${purpose}::"EmailChallengePurpose", ${generation}, ${digest}, "sessionVersion", ${expiresAt}, ${resendAfter}
      FROM "users"
      WHERE id = ${account.id} AND "sessionVersion" = ${account.sessionVersion} AND "suspendedAt" IS NULL AND "demoKey" IS NULL
      ON CONFLICT ("userId", purpose) DO UPDATE SET generation = EXCLUDED.generation, digest = EXCLUDED.digest,
        "sessionVersion" = EXCLUDED."sessionVersion", "expiresAt" = EXCLUDED."expiresAt", "resendAfter" = EXCLUDED."resendAfter",
        attempts = 0, "consumedAt" = NULL
      WHERE "email_challenges"."sessionVersion" < EXCLUDED."sessionVersion"
        OR ("email_challenges"."sessionVersion" = EXCLUDED."sessionVersion" AND "email_challenges"."resendAfter" <= ${now})
    `;
    if (!inserted) return { delivery: 'cooldown' as const };

    try {
      await this.notifications.sendAccountCode(account.email, code, purpose);
    } catch (error) {
      await this.prisma.emailChallenge.updateMany({
        where: { userId: account.id, purpose, generation }, data: { expiresAt: new Date() },
      });
      throw error;
    }
    return { delivery: 'sent' as const };
  }

  async consume(account: Account, purpose: EmailChallengePurpose, code: string, changes: Prisma.UserUpdateManyMutationInput) {
    const applied = await this.prisma.$transaction(async tx => {
      // Row lock serializes attempts and ensures a successful code can be consumed only once.
      const [challenge] = await tx.$queryRaw<Array<{ generation: string; digest: string; sessionVersion: number;
        attempts: number; expiresAt: Date; consumedAt: Date | null }>>`
        SELECT generation, digest, "sessionVersion", attempts, "expiresAt", "consumedAt"
        FROM "email_challenges" WHERE "userId" = ${account.id} AND purpose = ${purpose}::"EmailChallengePurpose" FOR UPDATE
      `;
      const now = new Date();
      if (!challenge || challenge.consumedAt || challenge.expiresAt <= now || challenge.attempts >= maxAttempts ||
          challenge.sessionVersion !== account.sessionVersion) return false;

      const key = { userId_purpose: { userId: account.id, purpose } };
      const expected = Buffer.from(codeDigest(account, purpose, challenge.generation, code), 'hex');
      if (!timingSafeEqual(Buffer.from(challenge.digest, 'hex'), expected)) {
        await tx.emailChallenge.update({ where: key, data: { attempts: { increment: 1 } } });
        return false;
      }
      const changed = await tx.user.updateMany({
        where: { id: account.id, sessionVersion: account.sessionVersion, demoKey: null, suspendedAt: null }, data: changes,
      });
      if (!changed.count) return false;
      await tx.emailChallenge.update({ where: key, data: { consumedAt: now } });
      return true;
    });
    if (!applied) throw new BadRequestException('Invalid, expired or used code. Request a new code if needed.');
  }
}
