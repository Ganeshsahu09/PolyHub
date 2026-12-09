BEGIN;

-- AlterTable
ALTER TABLE "manufacturing_quotes" ADD COLUMN     "replacementOrderId" TEXT,
ADD COLUMN     "scalePercent" INTEGER NOT NULL DEFAULT 100;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "fulfillmentQuoteId" TEXT;

-- AlterTable
ALTER TABLE "printer_profiles" ADD COLUMN     "acceptingOrders" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "maxActiveJobs" INTEGER,
ADD COLUMN     "serviceRadiusKm" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "scaled_manufacturing_measurements" (
    "printerId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "material" TEXT NOT NULL,
    "infillPercent" INTEGER NOT NULL,
    "layerMicrons" INTEGER NOT NULL,
    "scalePercent" INTEGER NOT NULL,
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

    CONSTRAINT "scaled_manufacturing_measurements_pkey" PRIMARY KEY ("printerId","modelId","material","infillPercent","layerMicrons","scalePercent")
);

-- CreateTable
CREATE TABLE "order_quote_revisions" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "previousTotalPaise" INTEGER NOT NULL,
    "adjustmentPaise" INTEGER NOT NULL,
    "simulated" BOOLEAN NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_quote_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "scaled_manufacturing_measurements_modelId_idx" ON "scaled_manufacturing_measurements"("modelId");

-- CreateIndex
CREATE UNIQUE INDEX "order_quote_revisions_quoteId_key" ON "order_quote_revisions"("quoteId");

-- CreateIndex
CREATE UNIQUE INDEX "order_quote_revisions_orderId_revision_key" ON "order_quote_revisions"("orderId", "revision");

-- CreateIndex
CREATE INDEX "manufacturing_quotes_replacementOrderId_idx" ON "manufacturing_quotes"("replacementOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "orders_fulfillmentQuoteId_key" ON "orders"("fulfillmentQuoteId");

-- CreateIndex
CREATE INDEX "print_jobs_printerId_idx" ON "print_jobs"("printerId");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_fulfillmentQuoteId_fkey" FOREIGN KEY ("fulfillmentQuoteId") REFERENCES "manufacturing_quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scaled_manufacturing_measurements" ADD CONSTRAINT "scaled_manufacturing_measurements_printerId_fkey" FOREIGN KEY ("printerId") REFERENCES "printer_profiles"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scaled_manufacturing_measurements" ADD CONSTRAINT "scaled_manufacturing_measurements_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "models_3d"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manufacturing_quotes" ADD CONSTRAINT "manufacturing_quotes_replacementOrderId_fkey" FOREIGN KEY ("replacementOrderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_quote_revisions" ADD CONSTRAINT "order_quote_revisions_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_quote_revisions" ADD CONSTRAINT "order_quote_revisions_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "manufacturing_quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "printer_profiles" ADD CONSTRAINT "printer_service_radius_check" CHECK ("serviceRadiusKm" BETWEEN 0.1 AND 1000);
ALTER TABLE "printer_profiles" ADD CONSTRAINT "printer_max_active_jobs_check" CHECK ("maxActiveJobs" BETWEEN 1 AND 100);
ALTER TABLE "manufacturing_quotes" ADD CONSTRAINT "manufacturing_quote_scale_check" CHECK ("scalePercent" BETWEEN 10 AND 300);
ALTER TABLE "scaled_manufacturing_measurements" ADD CONSTRAINT "scaled_measurement_values_check" CHECK (
  "scalePercent" BETWEEN 10 AND 300 AND "scalePercent" <> 100 AND "infillPercent" BETWEEN 0 AND 100 AND "layerMicrons" > 0 AND
  "partMg" > 0 AND "supportMg" >= 0 AND "printSeconds" > 0 AND "labourSeconds" >= 0 AND
  "xMicrons" > 0 AND "yMicrons" > 0 AND "zMicrons" > 0 AND length(btrim("reference")) > 0
);
ALTER TABLE "order_quote_revisions" ADD CONSTRAINT "order_quote_revisions_values_check" CHECK (
  "revision" > 0 AND "previousTotalPaise" >= 0 AND ("simulated" OR "adjustmentPaise" = 0)
);
CREATE TRIGGER order_quote_revisions_immutable BEFORE UPDATE OR DELETE ON "order_quote_revisions"
  FOR EACH ROW EXECUTE FUNCTION prevent_manufacturing_quote_change();

COMMIT;
