BEGIN;

-- CreateEnum
CREATE TYPE "PrinterVerificationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "DisputeDecision" AS ENUM ('REPRINT_RECOMMENDED', 'REFUND_RECOMMENDED', 'NO_ACTION');

-- CreateEnum
CREATE TYPE "AdminAuditAction" AS ENUM ('ADMIN_BOOTSTRAPPED', 'USER_SUSPENDED', 'USER_REACTIVATED', 'MODEL_FLAGGED', 'MODEL_UNFLAGGED', 'VERIFICATION_SUBMITTED', 'VERIFICATION_APPROVED', 'VERIFICATION_REJECTED', 'VERIFICATION_REVOKED', 'VERIFICATION_INVALIDATED', 'DISPUTE_DECIDED', 'COMMISSION_UPDATED');

-- AlterTable
ALTER TABLE "models_3d" ADD COLUMN     "moderationPreviousStatus" "ModelStatus";

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "sessionVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "suspendedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "printer_verification_requests" (
    "id" TEXT NOT NULL,
    "printerId" TEXT NOT NULL,
    "status" "PrinterVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "profileSnapshot" JSONB NOT NULL,
    "note" VARCHAR(1000) NOT NULL,
    "evidence" BYTEA NOT NULL,
    "evidenceMime" VARCHAR(40) NOT NULL,
    "evidenceBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewerId" TEXT,
    "reviewReason" VARCHAR(500),
    "revokedAt" TIMESTAMP(3),
    "revocationReason" VARCHAR(500),

    CONSTRAINT "printer_verification_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_dispute_resolutions" (
    "orderId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "decision" "DisputeDecision" NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_dispute_resolutions_pkey" PRIMARY KEY ("orderId")
);

-- CreateTable
CREATE TABLE "admin_audit_logs" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" "AdminAuditAction" NOT NULL,
    "targetType" VARCHAR(35) NOT NULL,
    "targetId" TEXT NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "printer_verification_requests_status_createdAt_idx" ON "printer_verification_requests"("status", "createdAt");

-- CreateIndex
CREATE INDEX "printer_verification_requests_printerId_createdAt_idx" ON "printer_verification_requests"("printerId", "createdAt");

-- CreateIndex
CREATE INDEX "admin_audit_logs_createdAt_idx" ON "admin_audit_logs"("createdAt");

-- CreateIndex
CREATE INDEX "admin_audit_logs_targetType_targetId_idx" ON "admin_audit_logs"("targetType", "targetId");

-- AddForeignKey
ALTER TABLE "printer_verification_requests" ADD CONSTRAINT "printer_verification_requests_printerId_fkey" FOREIGN KEY ("printerId") REFERENCES "printer_profiles"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "printer_verification_requests" ADD CONSTRAINT "printer_verification_requests_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_dispute_resolutions" ADD CONSTRAINT "order_dispute_resolutions_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_dispute_resolutions" ADD CONSTRAINT "order_dispute_resolutions_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "users" ADD CONSTRAINT "users_session_version_check" CHECK ("sessionVersion" >= 0);
CREATE UNIQUE INDEX "printer_verification_one_pending_idx" ON "printer_verification_requests" ("printerId") WHERE status = 'PENDING';
CREATE UNIQUE INDEX "printer_verification_one_approved_idx" ON "printer_verification_requests" ("printerId") WHERE status = 'APPROVED';
ALTER TABLE "printer_verification_requests" ADD CONSTRAINT "printer_verification_evidence_check" CHECK (
  "evidenceBytes" BETWEEN 1 AND 3145728 AND "evidenceBytes" = octet_length(evidence) AND
  "evidenceMime" IN ('image/png', 'image/jpeg', 'application/pdf') AND length(btrim(note)) > 0
);
ALTER TABLE "printer_verification_requests" ADD CONSTRAINT "printer_verification_decision_check" CHECK (
  (status = 'PENDING' AND "reviewedAt" IS NULL AND "reviewerId" IS NULL AND "reviewReason" IS NULL) OR
  (status <> 'PENDING' AND "reviewedAt" IS NOT NULL AND "reviewerId" IS NOT NULL AND "reviewReason" IS NOT NULL AND length(btrim("reviewReason")) > 0)
);
ALTER TABLE "printer_verification_requests" ADD CONSTRAINT "printer_verification_revocation_check" CHECK (
  (status <> 'REVOKED' AND "revokedAt" IS NULL AND "revocationReason" IS NULL) OR
  (status = 'REVOKED' AND "revokedAt" IS NOT NULL AND "revocationReason" IS NOT NULL AND length(btrim("revocationReason")) > 0)
);
CREATE FUNCTION prevent_admin_history_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Administrative history is append-only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER admin_audit_logs_append_only BEFORE UPDATE OR DELETE ON "admin_audit_logs"
  FOR EACH ROW EXECUTE FUNCTION prevent_admin_history_change();
CREATE TRIGGER order_dispute_resolutions_append_only BEFORE UPDATE OR DELETE ON "order_dispute_resolutions"
  FOR EACH ROW EXECUTE FUNCTION prevent_admin_history_change();

COMMIT;
