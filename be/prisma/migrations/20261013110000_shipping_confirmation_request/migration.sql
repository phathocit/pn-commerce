ALTER TABLE "orders"
ADD COLUMN "requires_shipping_confirmation" BOOLEAN NOT NULL DEFAULT false;
