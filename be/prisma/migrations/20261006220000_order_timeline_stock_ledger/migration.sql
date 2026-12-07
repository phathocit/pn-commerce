ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'RESERVE';
ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'RELEASE';

CREATE TABLE "order_events" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "order_id" TEXT NOT NULL,
    "actor_id" TEXT,
    CONSTRAINT "order_events_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "stock_movements"
  ADD COLUMN "warehouse_id" TEXT,
  ADD COLUMN "quantity_before" INTEGER,
  ADD COLUMN "quantity_after" INTEGER,
  ADD COLUMN "reserved_before" INTEGER,
  ADD COLUMN "reserved_after" INTEGER;

CREATE INDEX "order_events_order_id_created_at_idx" ON "order_events"("order_id", "created_at");
CREATE INDEX "order_events_actor_id_idx" ON "order_events"("actor_id");
CREATE INDEX "stock_movements_warehouse_id_created_at_idx" ON "stock_movements"("warehouse_id", "created_at");

ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_actor_id_fkey"
  FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_warehouse_id_fkey"
  FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
