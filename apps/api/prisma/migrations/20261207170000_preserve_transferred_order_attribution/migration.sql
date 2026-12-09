CREATE TABLE "order_designer_attributions" (
    "orderId" TEXT NOT NULL,
    "designerId" TEXT NOT NULL,
    CONSTRAINT "order_designer_attributions_pkey" PRIMARY KEY ("orderId"),
    CONSTRAINT "order_designer_attributions_orderId_fkey" FOREIGN KEY ("orderId")
        REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "order_designer_attributions_designerId_fkey" FOREIGN KEY ("designerId")
        REFERENCES "designer_profiles"("userId") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "order_designer_attributions_designerId_idx"
    ON "order_designer_attributions"("designerId");
