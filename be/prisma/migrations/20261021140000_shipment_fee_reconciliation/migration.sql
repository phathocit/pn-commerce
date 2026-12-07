ALTER TABLE "order_shipments"
ADD COLUMN "quoted_shipping_fee" DECIMAL(18,2),
ADD COLUMN "reconciled_shipping_fee" DECIMAL(18,2),
ADD COLUMN "fee_reconciled_at" TIMESTAMPTZ(3),
ADD COLUMN "fee_reconciled_by_id" TEXT,
ADD COLUMN "fee_reconciliation_note" VARCHAR(1000);

ALTER TABLE "order_shipment_attempts"
ADD COLUMN "quoted_shipping_fee" DECIMAL(18,2),
ADD COLUMN "reconciled_shipping_fee" DECIMAL(18,2),
ADD COLUMN "fee_reconciled_at" TIMESTAMPTZ(3),
ADD COLUMN "fee_reconciled_by_id" TEXT,
ADD COLUMN "fee_reconciliation_note" VARCHAR(1000);

CREATE INDEX "order_shipments_fee_reconciled_at_idx" ON "order_shipments"("fee_reconciled_at");
CREATE INDEX "order_shipment_attempts_fee_reconciled_at_idx" ON "order_shipment_attempts"("fee_reconciled_at");
