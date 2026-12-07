ALTER TABLE "order_shipments"
  ADD COLUMN IF NOT EXISTS "sub_status" TEXT,
  ADD COLUMN IF NOT EXISTS "delivery_status" TEXT,
  ADD COLUMN IF NOT EXISTS "cancel_by_user" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "cancel_comment" TEXT;
