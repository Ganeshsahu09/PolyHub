BEGIN;

ALTER TYPE "OrderStatus" ADD VALUE 'PRINT_COMPLETED';
ALTER TYPE "OrderStatus" ADD VALUE 'QUALITY_PASSED';
ALTER TYPE "OrderStatus" ADD VALUE 'PACKAGED';

CREATE TYPE "QualityInspectionResult" AS ENUM ('PASSED', 'FAILED');

ALTER TABLE "orders" ADD COLUMN "deliveredAt" TIMESTAMP(3);

ALTER TABLE "print_jobs"
    ADD COLUMN "assignedAt" TIMESTAMP(3),
    ADD COLUMN "inspectedAt" TIMESTAMP(3),
    ADD COLUMN "qualityResult" "QualityInspectionResult",
    ADD COLUMN "inspectionNotes" TEXT,
    ADD COLUMN "packagedAt" TIMESTAMP(3),
    ADD CONSTRAINT "print_jobs_inspection_check" CHECK (
        ("qualityResult" IS NULL AND "inspectedAt" IS NULL) OR
        ("qualityResult" IS NOT NULL AND "inspectedAt" IS NOT NULL AND "completedAt" IS NOT NULL)
    ),
    ADD CONSTRAINT "print_jobs_quality_failure_reason_check" CHECK (
        "qualityResult" IS DISTINCT FROM 'FAILED' OR
        ("failureReason" IS NOT NULL AND btrim("failureReason") <> '')
    ),
    ADD CONSTRAINT "print_jobs_packaging_check" CHECK (
        "packagedAt" IS NULL OR "qualityResult" IS NOT DISTINCT FROM 'PASSED'
    );

CREATE TABLE "declined_print_assignments" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "printerId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3),
    "declinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "declined_print_assignments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "declined_print_assignments_orderId_fkey" FOREIGN KEY ("orderId")
        REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "declined_print_assignments_printerId_fkey" FOREIGN KEY ("printerId")
        REFERENCES "printer_profiles"("userId") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "declined_print_assignments_orderId_declinedAt_idx"
    ON "declined_print_assignments"("orderId", "declinedAt");
CREATE INDEX "declined_print_assignments_printerId_declinedAt_idx"
    ON "declined_print_assignments"("printerId", "declinedAt");

CREATE TABLE "shipments" (
    "printJobId" TEXT NOT NULL,
    "courierName" VARCHAR(100) NOT NULL,
    "trackingNumber" VARCHAR(100) NOT NULL,
    "dispatchedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "shipments_pkey" PRIMARY KEY ("printJobId"),
    CONSTRAINT "shipments_printJobId_fkey" FOREIGN KEY ("printJobId")
        REFERENCES "print_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "shipments_courier_tracking_check"
        CHECK (btrim("courierName") <> '' AND btrim("trackingNumber") <> '')
);

COMMIT;
