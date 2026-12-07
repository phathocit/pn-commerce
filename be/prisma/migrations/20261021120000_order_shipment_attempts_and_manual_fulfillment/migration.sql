ALTER TABLE "orders"
ADD COLUMN "shipping_fulfillment_mode" VARCHAR(24) NOT NULL DEFAULT 'INTEGRATED';

UPDATE "orders"
SET "shipping_fulfillment_mode" = 'PENDING_PROVIDER'
WHERE "shipping_provider" = 'MANUAL';

ALTER TABLE "order_shipments"
ADD COLUMN "provider_name" VARCHAR(160),
ADD COLUMN "manual_note" VARCHAR(1000),
ADD COLUMN "attempt_number" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "manual_status" VARCHAR(24),
ADD COLUMN "manual_tracking_code" VARCHAR(160),
ADD COLUMN "manual_tracking_url" VARCHAR(1000),
ADD COLUMN "manual_shipping_fee" DECIMAL(18,2);

CREATE TABLE "order_shipment_attempts" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "attempt_number" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "service_id" TEXT,
    "environment" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "sub_status" TEXT,
    "delivery_status" TEXT,
    "delivery_failure_comment" TEXT,
    "delivery_failed_at" TIMESTAMPTZ(3),
    "cancel_by_user" BOOLEAN,
    "cancel_comment" TEXT,
    "external_id" TEXT,
    "tracking_url" TEXT,
    "shipping_fee" DECIMAL(18,2),
    "provider_name" VARCHAR(160),
    "manual_note" VARCHAR(1000),
    "manual_status" VARCHAR(24),
    "manual_tracking_code" VARCHAR(160),
    "manual_tracking_url" VARCHAR(1000),
    "manual_shipping_fee" DECIMAL(18,2),
    "admin_address_snapshot" JSONB,
    "last_synced_at" TIMESTAMPTZ(3),
    "last_error" TEXT,
    "attempt_created_at" TIMESTAMPTZ(3) NOT NULL,
    "archived_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "order_shipment_attempts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "order_shipment_attempts_order_id_attempt_number_key"
ON "order_shipment_attempts"("order_id", "attempt_number");
CREATE INDEX "order_shipment_attempts_order_id_archived_at_idx"
ON "order_shipment_attempts"("order_id", "archived_at");
ALTER TABLE "order_shipment_attempts"
ADD CONSTRAINT "order_shipment_attempts_order_id_fkey"
FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
