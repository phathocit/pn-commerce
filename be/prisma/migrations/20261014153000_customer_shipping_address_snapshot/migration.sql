ALTER TABLE "orders" ADD COLUMN "customer_shipping_address" TEXT;

UPDATE "orders" AS o
SET "customer_shipping_address" = COALESCE(
  (
    SELECT NULLIF(concat_ws(', ',
      NULLIF(e."metadata" #>> '{before,address}', ''),
      NULLIF(e."metadata" #>> '{before,ward}', ''),
      NULLIF(e."metadata" #>> '{before,district}', ''),
      NULLIF(e."metadata" #>> '{before,province}', '')
    ), '')
    FROM "order_events" AS e
    WHERE e."order_id" = o."id"
      AND e."type" = 'MANUAL_SHIPPING_ADDRESS_UPDATED'
    ORDER BY e."created_at" ASC
    LIMIT 1
  ),
  o."shipping_address"
);

ALTER TABLE "orders" ALTER COLUMN "customer_shipping_address" SET NOT NULL;
