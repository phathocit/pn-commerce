ALTER TABLE "orders"
ADD COLUMN "idempotency_key" TEXT;

CREATE UNIQUE INDEX "orders_idempotency_key_key"
ON "orders"("idempotency_key");

CREATE TABLE "order_inventory_reservations" (
    "id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "released_at" TIMESTAMPTZ(3),
    "consumed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "order_item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    CONSTRAINT "order_inventory_reservations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "order_inventory_reservations_order_item_id_warehouse_id_key"
ON "order_inventory_reservations"("order_item_id", "warehouse_id");

CREATE INDEX "order_inventory_reservations_variant_id_warehouse_id_idx"
ON "order_inventory_reservations"("variant_id", "warehouse_id");

ALTER TABLE "order_inventory_reservations"
ADD CONSTRAINT "order_inventory_reservations_order_item_id_fkey"
FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "order_inventory_reservations"
ADD CONSTRAINT "order_inventory_reservations_variant_id_warehouse_id_fkey"
FOREIGN KEY ("variant_id", "warehouse_id") REFERENCES "inventories"("variant_id", "warehouse_id") ON DELETE RESTRICT ON UPDATE CASCADE;
