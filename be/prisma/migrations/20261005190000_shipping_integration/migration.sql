ALTER TABLE "product_variants"
  ADD COLUMN "shipping_weight_grams" INTEGER,
  ADD COLUMN "shipping_length_cm" INTEGER,
  ADD COLUMN "shipping_width_cm" INTEGER,
  ADD COLUMN "shipping_height_cm" INTEGER;

ALTER TABLE "orders"
  ADD COLUMN "shipping_provider" TEXT,
  ADD COLUMN "shipping_service_id" TEXT,
  ADD COLUMN "shipping_environment" TEXT,
  ADD COLUMN "shipping_latitude" DOUBLE PRECISION,
  ADD COLUMN "shipping_longitude" DOUBLE PRECISION;

CREATE TABLE "order_shipments" (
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
  CONSTRAINT "order_shipments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "order_shipments_order_id_key" ON "order_shipments"("order_id");
CREATE INDEX "order_shipments_provider_status_idx" ON "order_shipments"("provider", "status");
