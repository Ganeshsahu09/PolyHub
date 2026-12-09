ALTER TYPE "ManufacturingMeasurementSource" ADD VALUE 'GEOMETRY_ESTIMATE';

ALTER TABLE "users" ADD COLUMN "demoKey" TEXT;
ALTER TABLE "models_3d" ADD COLUMN "demoKey" TEXT;
ALTER TABLE "orders" ADD COLUMN "demoKey" TEXT, ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "users_demoKey_key" ON "users"("demoKey");
CREATE UNIQUE INDEX "models_3d_demoKey_key" ON "models_3d"("demoKey");
CREATE UNIQUE INDEX "orders_demoKey_key" ON "orders"("demoKey");
ALTER TABLE "orders" ADD CONSTRAINT "seed_order_requires_demo" CHECK ("demoKey" IS NULL OR "isDemo");

CREATE OR REPLACE FUNCTION prevent_admin_history_change() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('polyhub.demo_cleanup', true) = 'phase7' THEN
    IF TG_TABLE_NAME = 'admin_audit_logs' THEN
      IF EXISTS (SELECT 1 FROM "users" WHERE id = OLD."actorId" AND "demoKey" LIKE 'phase7:%') THEN
        RETURN OLD;
      END IF;
    ELSIF TG_TABLE_NAME = 'order_dispute_resolutions' THEN
      IF EXISTS (SELECT 1 FROM "orders" WHERE id = OLD."orderId" AND "demoKey" LIKE 'phase7:%' AND "isDemo") THEN
        RETURN OLD;
      END IF;
    END IF;
  END IF;
  RAISE EXCEPTION 'Administrative history is append-only';
END;
$$ LANGUAGE plpgsql;
