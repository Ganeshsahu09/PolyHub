CREATE OR REPLACE FUNCTION prevent_manufacturing_quote_change() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('polyhub.demo_cleanup', true) = 'phase7' THEN
    IF TG_TABLE_NAME = 'manufacturing_quotes' THEN
      IF EXISTS (
        SELECT 1 FROM "users" buyer, "models_3d" model, "users" printer
        WHERE buyer.id = OLD."buyerId" AND buyer."demoKey" LIKE 'phase7:%'
          AND model.id = OLD."modelId" AND model."demoKey" LIKE 'phase7:%'
          AND printer.id = OLD."printerId" AND printer."demoKey" LIKE 'phase7:%'
      ) THEN
        RETURN OLD;
      END IF;
    ELSIF TG_TABLE_NAME = 'order_quote_revisions' THEN
      IF OLD.simulated AND EXISTS (
        SELECT 1 FROM "orders" WHERE id = OLD."orderId" AND "demoKey" LIKE 'phase7:%' AND "isDemo"
      ) THEN
        RETURN OLD;
      END IF;
    END IF;
  END IF;
  RAISE EXCEPTION 'Manufacturing quotation snapshots are immutable';
END;
$$ LANGUAGE plpgsql;
