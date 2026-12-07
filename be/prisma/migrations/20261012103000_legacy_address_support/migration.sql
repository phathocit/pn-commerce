ALTER TABLE "customer_addresses"
  ADD COLUMN "address_format" VARCHAR(16) NOT NULL DEFAULT 'CURRENT',
  ADD COLUMN "district_code" TEXT,
  ADD COLUMN "district_name" TEXT;

ALTER TABLE "orders"
  ADD COLUMN "shipping_address_format" VARCHAR(16) NOT NULL DEFAULT 'CURRENT',
  ADD COLUMN "shipping_district_code" TEXT,
  ADD COLUMN "shipping_district" TEXT;
