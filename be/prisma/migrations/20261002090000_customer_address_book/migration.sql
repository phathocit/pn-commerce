CREATE TABLE "customer_addresses" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "receiver_name" TEXT NOT NULL,
    "receiver_phone" TEXT NOT NULL,
    "province_code" TEXT NOT NULL,
    "province_name" TEXT NOT NULL,
    "ward_code" TEXT NOT NULL,
    "ward_name" TEXT NOT NULL,
    "address_detail" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "user_id" TEXT NOT NULL,
    CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "customer_addresses_user_id_is_default_idx"
    ON "customer_addresses"("user_id", "is_default");
CREATE INDEX "customer_addresses_user_id_updated_at_idx"
    ON "customer_addresses"("user_id", "updated_at");
CREATE UNIQUE INDEX "customer_addresses_one_default_per_user_idx"
    ON "customer_addresses"("user_id") WHERE "is_default" = true;

ALTER TABLE "customer_addresses"
    ADD CONSTRAINT "customer_addresses_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
