import { AdminAuditAction, Prisma } from '@prisma/client';

export function writeAdminAudit(
  tx: Prisma.TransactionClient,
  event: {
    actorId: string;
    action: AdminAuditAction;
    targetType: string;
    targetId: string;
    reason: string;
    details?: Prisma.InputJsonObject;
  },
) {
  return tx.adminAuditLog.create({ data: event, select: { id: true } });
}
