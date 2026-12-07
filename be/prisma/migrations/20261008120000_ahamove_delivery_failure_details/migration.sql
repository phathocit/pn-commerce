ALTER TABLE "order_shipments"
  ADD COLUMN IF NOT EXISTS "delivery_failure_comment" TEXT,
  ADD COLUMN IF NOT EXISTS "delivery_failed_at" TIMESTAMPTZ(3);
