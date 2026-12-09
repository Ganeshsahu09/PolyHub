import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma, Role } from '@prisma/client';
import { normalizeEmail } from '../auth/dto/normalized-email';

const sessionAccountSelect = {
  id: true, email: true, name: true, suspendedAt: true, sessionVersion: true, demoKey: true,
  emailVerifiedAt: true, emailVerificationRequired: true,
  roles: { select: { role: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  findByEmail(email: string) {
    return this.prisma.user.findFirst({
      where: { email: { equals: normalizeEmail(email), mode: 'insensitive' } },
      include: { roles: true },
    });
  }

  findById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      include: { roles: true },
    });
  }

  findAccountForSession(id: string) {
    return this.prisma.user.findUnique({ where: { id }, select: sessionAccountSelect });
  }

  activateMarketplaceRole(id: string, sessionVersion: number, role: Role) {
    return this.prisma.$transaction(async tx => {
      // Serialize role activation with other activations and account suspension or password reset.
      await tx.$queryRaw`SELECT id FROM "users" WHERE id = ${id} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id }, select: sessionAccountSelect });
      if (!user || user.suspendedAt || user.sessionVersion !== sessionVersion) {
        throw new UnauthorizedException('Session is no longer active');
      }
      if (user.demoKey || role === Role.ADMIN || user.roles.some(membership => membership.role === Role.ADMIN)) {
        throw new ForbiddenException('This account cannot activate marketplace workspaces');
      }
      if (!user.emailVerifiedAt) throw new ForbiddenException('Verify your email before adding a workspace');

      if (role === Role.DESIGNER) {
        await tx.designerProfile.upsert({ where: { userId: id }, create: { userId: id }, update: {} });
      } else if (role === Role.PRINTER_OWNER) {
        await tx.printerProfile.upsert({ where: { userId: id }, create: { userId: id }, update: {} });
      }
      await tx.userRole.upsert({
        where: { userId_role: { userId: id, role } }, create: { userId: id, role }, update: {},
      });
      return tx.user.findUniqueOrThrow({ where: { id }, select: sessionAccountSelect });
    });
  }

  async create(params: { email: string; passwordHash: string; name: string; roles: Role[]; demoKey?: string }) {
    return this.prisma.user.create({
      data: {
        email: normalizeEmail(params.email),
        passwordHash: params.passwordHash,
        name: params.name,
        demoKey: params.demoKey,
        emailVerificationRequired: !params.demoKey,
        roles: {
          create: params.roles.map((role) => ({ role })),
        },
        // Auto-provision the profile rows a designer/printer-owner needs.
        // Without this, a DESIGNER can register but can't upload a model
        // yet because models_3d requires a DesignerProfile row to exist.
        designerProfile: params.roles.includes(Role.DESIGNER)
          ? { create: {} }
          : undefined,
        printerProfile: params.roles.includes(Role.PRINTER_OWNER)
          ? { create: {} }
          : undefined,
      },
      include: { roles: true },
    });
  }
}
