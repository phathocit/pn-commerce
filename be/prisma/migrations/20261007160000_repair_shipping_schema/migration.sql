-- Repair DEV databases where the original shipping migration was recorded as
-- applied but its schema changes are missing. Keep this migration idempotent
-- so it is safe on databases where some or all objects already exist.

ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "shipping_provider" TEXT,
  ADD COLUMN IF NOT EXISTS "shipping_service_id" TEXT,
  ADD COLUMN IF NOT EXISTS "shipping_environment" TEXT,
  ADD COLUMN IF NOT EXISTS "shipping_latitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "shipping_longitude" DOUBLE PRECISION;

CREATE TABLE IF NOT EXISTS "order_shipments" (
  "id" TEXT NOT NULL,
  "order_id" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "service_id" TEXT,
  "environment" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'NOT_CREATED',
  "external_id" TEXT,
  "tracking_url" TEXT,
  "shipping_fee" DECIMAL(18,2),
  "last_synced_at" TIMESTAMPTZ(3),
  "last_error" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "order_shipments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_shipments_order_id_fkey"
    FOREIGN KEY ("order_id") REFERENCES "orders"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "order_shipments_order_id_key"
  ON "order_shipments"("order_id");
CREATE INDEX IF NOT EXISTS "order_shipments_provider_status_idx"
  ON "order_shipments"("provider", "status");
