BEGIN;

-- CreateEnum
CREATE TYPE "ManufacturingMeasurementSource" AS ENUM ('SLICER', 'MEASURED');

-- AlterTable
ALTER TABLE "models_3d" ADD COLUMN     "designerRoyaltyPaise" INTEGER;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "quoteId" TEXT;

-- CreateTable
CREATE TABLE "printer_manufacturing_rates" (
    "printerId" TEXT NOT NULL,
    "material" TEXT NOT NULL,
    "materialPaisePerKg" INTEGER NOT NULL,
    "electricityPaisePerKwh" INTEGER NOT NULL,
    "powerWatts" INTEGER NOT NULL,
    "machinePaisePerHour" INTEGER NOT NULL,
    "labourPaisePerHour" INTEGER NOT NULL,
    "wasteBps" INTEGER NOT NULL,
    "deliveryPaise" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "printer_manufacturing_rates_pkey" PRIMARY KEY ("printerId","material")
);

-- CreateTable
CREATE TABLE "manufacturing_measurements" (
    "printerId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "material" TEXT NOT NULL,
    "infillPercent" INTEGER NOT NULL,
    "layerMicrons" INTEGER NOT NULL,
    "partMg" INTEGER NOT NULL,
    "supportMg" INTEGER NOT NULL,
    "printSeconds" INTEGER NOT NULL,
    "labourSeconds" INTEGER NOT NULL,
    "xMicrons" INTEGER NOT NULL,
    "yMicrons" INTEGER NOT NULL,
    "zMicrons" INTEGER NOT NULL,
    "source" "ManufacturingMeasurementSource" NOT NULL,
    "reference" VARCHAR(240) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "manufacturing_measurements_pkey" PRIMARY KEY ("printerId","modelId","material","infillPercent","layerMicrons")
);

-- CreateTable
CREATE TABLE "manufacturing_quote_policy" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "commissionBps" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "manufacturing_quote_policy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manufacturing_quotes" (
    "id" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "printerId" TEXT NOT NULL,
    "material" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "infillPercent" INTEGER NOT NULL,
    "layerMicrons" INTEGER NOT NULL,
    "totalPaise" INTEGER NOT NULL,
    "designerPayoutPaise" INTEGER NOT NULL,
    "printerPayoutPaise" INTEGER NOT NULL,
    "platformFeePaise" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "fingerprint" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "manufacturing_quotes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "manufacturing_measurements_modelId_idx" ON "manufacturing_measurements"("modelId");

-- CreateIndex
CREATE INDEX "manufacturing_quotes_buyerId_createdAt_idx" ON "manufacturing_quotes"("buyerId", "createdAt");

-- CreateIndex
CREATE INDEX "manufacturing_quotes_modelId_idx" ON "manufacturing_quotes"("modelId");

-- CreateIndex
CREATE INDEX "manufacturing_quotes_printerId_idx" ON "manufacturing_quotes"("printerId");

-- CreateIndex
CREATE UNIQUE INDEX "orders_quoteId_key" ON "orders"("quoteId");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "manufacturing_quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "printer_manufacturing_rates" ADD CONSTRAINT "printer_manufacturing_rates_printerId_fkey" FOREIGN KEY ("printerId") REFERENCES "printer_profiles"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manufacturing_measurements" ADD CONSTRAINT "manufacturing_measurements_printerId_fkey" FOREIGN KEY ("printerId") REFERENCES "printer_profiles"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manufacturing_measurements" ADD CONSTRAINT "manufacturing_measurements_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "models_3d"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manufacturing_quotes" ADD CONSTRAINT "manufacturing_quotes_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "manufacturing_quotes" ADD CONSTRAINT "manufacturing_quotes_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "models_3d"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "manufacturing_quotes" ADD CONSTRAINT "manufacturing_quotes_printerId_fkey" FOREIGN KEY ("printerId") REFERENCES "printer_profiles"("userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "models_3d" ADD CONSTRAINT "models_3d_designer_royalty_check" CHECK ("designerRoyaltyPaise" >= 0);
ALTER TABLE "printer_manufacturing_rates" ADD CONSTRAINT "printer_manufacturing_rates_values_check" CHECK (
  "materialPaisePerKg" > 0 AND "electricityPaisePerKwh" >= 0 AND "powerWatts" > 0 AND
  "machinePaisePerHour" >= 0 AND "labourPaisePerHour" >= 0 AND "wasteBps" BETWEEN 0 AND 10000 AND "deliveryPaise" >= 0
);
ALTER TABLE "manufacturing_measurements" ADD CONSTRAINT "manufacturing_measurements_values_check" CHECK (
  "infillPercent" BETWEEN 0 AND 100 AND "layerMicrons" > 0 AND "partMg" > 0 AND "supportMg" >= 0 AND
  "printSeconds" > 0 AND "labourSeconds" >= 0 AND "xMicrons" > 0 AND "yMicrons" > 0 AND "zMicrons" > 0 AND btrim("reference") <> ''
);
ALTER TABLE "manufacturing_quote_policy" ADD CONSTRAINT "manufacturing_quote_policy_values_check" CHECK ("id" = 1 AND "commissionBps" BETWEEN 0 AND 10000);
ALTER TABLE "manufacturing_quotes" ADD CONSTRAINT "manufacturing_quotes_values_check" CHECK (
  "quantity" BETWEEN 1 AND 100 AND "infillPercent" BETWEEN 0 AND 100 AND "layerMicrons" > 0 AND
  "totalPaise" > 0 AND "designerPayoutPaise" >= 0 AND "printerPayoutPaise" >= 0 AND "platformFeePaise" >= 0 AND
  "totalPaise" = "designerPayoutPaise"::BIGINT + "printerPayoutPaise" + "platformFeePaise" AND "expiresAt" > "createdAt"
);

CREATE FUNCTION prevent_manufacturing_quote_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Manufacturing quotation snapshots are immutable';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER manufacturing_quotes_immutable BEFORE UPDATE OR DELETE ON "manufacturing_quotes"
  FOR EACH ROW EXECUTE FUNCTION prevent_manufacturing_quote_change();

COMMIT;
