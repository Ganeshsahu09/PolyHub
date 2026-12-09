import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AdminAuditAction, PrinterProfile, PrinterVerificationStatus, Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength } from 'class-validator';
import { isDeepStrictEqual } from 'node:util';
import { writeAdminAudit } from '../admin/admin-audit';
import { fulfillmentTransaction } from '../orders/fulfillment-transaction';
import { PrismaService } from '../prisma/prisma.service';

export const MAX_VERIFICATION_BYTES = 3 * 1024 * 1024;
type Evidence = { buffer: Buffer; mimetype: string };

export class VerificationRequestDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Matches(/\S/) @MaxLength(1000)
  note!: string;
}

export const verificationListSelect = {
  id: true, printerId: true, status: true, note: true, profileSnapshot: true,
  evidenceMime: true, evidenceBytes: true, createdAt: true, reviewedAt: true,
  reviewReason: true, revokedAt: true, revocationReason: true,
} satisfies Prisma.PrinterVerificationRequestSelect;

export function verificationScope(printer: PrinterProfile) {
  const { printerModel, buildVolumeXMm, buildVolumeYMm, buildVolumeZMm, latitude, longitude } = printer;
  const materials = [...new Set(printer.materialsSupported.map(value => value.trim().toUpperCase()).filter(Boolean))].sort();
  return { printerModel: printerModel?.trim() ?? null, buildVolumeXMm, buildVolumeYMm, buildVolumeZMm, latitude, longitude, materials };
}

export async function revokeVerification(
  tx: Prisma.TransactionClient, actorId: string, printerId: string, reason: string,
  action: 'VERIFICATION_REVOKED' | 'VERIFICATION_INVALIDATED',
) {
  const updated = await tx.printerProfile.updateMany({
    where: { userId: printerId, isVerified: true }, data: { isVerified: false },
  });
  if (!updated.count) throw new ConflictException('This printer is not currently verified');
  await tx.printerVerificationRequest.updateMany({
    where: { printerId, status: PrinterVerificationStatus.APPROVED },
    data: { status: PrinterVerificationStatus.REVOKED, revokedAt: new Date(), revocationReason: reason },
  });
  await writeAdminAudit(tx, { actorId, action, targetType: 'printer', targetId: printerId, reason });
}

function inspectEvidence(file: Evidence | undefined) {
  if (!file || !file.buffer?.length || file.buffer.length > MAX_VERIFICATION_BYTES) {
    throw new BadRequestException('Attach one PNG, JPEG or PDF file up to 3 MB');
  }
  const contents = file.buffer;
  const prefix = contents.subarray(0, 8);
  let mime: string | undefined;
  if (prefix.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) mime = 'image/png';
  if (prefix.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) mime = 'image/jpeg';
  if (prefix.subarray(0, 5).equals(Buffer.from('%PDF-'))) mime = 'application/pdf';
  if (!mime || (file.mimetype !== mime && file.mimetype !== 'application/octet-stream')) {
    throw new BadRequestException('Evidence must be a PNG, JPEG or PDF matching the uploaded file type');
  }
  return { evidence: contents, evidenceMime: mime, evidenceBytes: contents.length };
}

@Injectable()
export class PrinterVerificationService {
  constructor(private prisma: PrismaService) {}

  forPrinter(printerId: string) {
    return this.prisma.printerVerificationRequest.findMany({
      where: { printerId }, select: verificationListSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 10,
    });
  }

  submit(printerId: string, note: string, file: Evidence | undefined) {
    const evidence = inspectEvidence(file);
    return fulfillmentTransaction(this.prisma, async tx => {
      const printer = await tx.printerProfile.findUnique({ where: { userId: printerId } });
      if (!printer) throw new NotFoundException('Printer profile not found');
      if (printer.isVerified) throw new ConflictException('This printer is already verified');
      const scope = verificationScope(printer);
      const { latitude, longitude, buildVolumeXMm, buildVolumeYMm, buildVolumeZMm } = scope;
      if (!scope.printerModel || !scope.materials.length || latitude == null || longitude == null ||
          Math.abs(latitude) > 90 || Math.abs(longitude) > 180 ||
          ![buildVolumeXMm, buildVolumeYMm, buildVolumeZMm].every(value => value != null && value > 0)) {
        throw new BadRequestException('Save the printer model, build dimensions, materials and service location first');
      }
      const pending = await tx.printerVerificationRequest.findFirst({
        where: { printerId, status: PrinterVerificationStatus.PENDING }, select: { id: true },
      });
      if (pending) throw new ConflictException('A verification request is already pending');
      const request = await tx.printerVerificationRequest.create({
        data: {
          printerId, note, ...evidence,
          profileSnapshot: { scope, serviceRadiusKm: printer.serviceRadiusKm, maxActiveJobs: printer.maxActiveJobs },
        },
        select: verificationListSelect,
      });
      await writeAdminAudit(tx, {
        actorId: printerId, action: AdminAuditAction.VERIFICATION_SUBMITTED,
        targetType: 'verification', targetId: request.id, reason: 'Printer owner submitted verification evidence',
      });
      return request;
    });
  }

  review(actorId: string, id: string, action: 'approve' | 'reject', reason: string) {
    return fulfillmentTransaction(this.prisma, async tx => {
      const request = await tx.printerVerificationRequest.findUnique({
        where: { id },
        select: {
          status: true, profileSnapshot: true, printerId: true,
          printer: { include: { user: { select: { suspendedAt: true } } } },
        },
      });
      if (!request) throw new NotFoundException('Verification request not found');
      if (request.status !== PrinterVerificationStatus.PENDING) throw new ConflictException('This request has already been reviewed');
      const approve = action === 'approve';
      const snapshot = request.profileSnapshot as Prisma.JsonObject;
      if (approve && request.printer.user.suspendedAt) throw new ConflictException('Reactivate the owner before approving verification');
      if (approve && !isDeepStrictEqual(snapshot.scope, verificationScope(request.printer))) {
        throw new ConflictException('Printer specifications changed. Reject this request with a reason and have the owner submit a new one.');
      }
      if (approve) await tx.printerProfile.update({ where: { userId: request.printerId }, data: { isVerified: true } });
      const updated = await tx.printerVerificationRequest.update({
        where: { id, status: PrinterVerificationStatus.PENDING },
        data: {
          status: approve ? PrinterVerificationStatus.APPROVED : PrinterVerificationStatus.REJECTED,
          reviewerId: actorId, reviewedAt: new Date(), reviewReason: reason,
        },
        select: verificationListSelect,
      });
      await writeAdminAudit(tx, {
        actorId, action: approve ? AdminAuditAction.VERIFICATION_APPROVED : AdminAuditAction.VERIFICATION_REJECTED,
        targetType: 'verification', targetId: id, reason,
      });
      return updated;
    });
  }

  revoke(actorId: string, printerId: string, reason: string) {
    return fulfillmentTransaction(this.prisma, async tx => {
      await revokeVerification(tx, actorId, printerId, reason, AdminAuditAction.VERIFICATION_REVOKED);
      return { printerId, isVerified: false };
    });
  }

  async evidence(id: string) {
    const evidence = await this.prisma.printerVerificationRequest.findUnique({
      where: { id }, select: { evidence: true, evidenceMime: true },
    });
    if (!evidence) throw new NotFoundException('Verification evidence not found');
    return evidence;
  }
}
