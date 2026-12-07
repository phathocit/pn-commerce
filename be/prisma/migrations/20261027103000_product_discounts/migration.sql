CREATE TABLE "product_discounts" (
    "id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "discount_type" "CouponDiscountType" NOT NULL,
    "discount_value" DECIMAL(18,2) NOT NULL,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3),
    "status" "CommonStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "product_discounts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "product_discounts_variant_id_status_start_at_end_at_idx"
ON "product_discounts"("variant_id", "status", "start_at", "end_at");

ALTER TABLE "product_discounts"
ADD CONSTRAINT "product_discounts_variant_id_fkey"
FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Carry existing manually configured sale prices forward without inventing an expiry date.
INSERT INTO "product_discounts" (
    "id", "variant_id", "discount_type", "discount_value", "start_at", "end_at", "status", "created_at", "updated_at"
)
SELECT
    'legacy_' || "id", "id", "discount_type", "discount_value", "created_at", NULL, 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "product_variants"
WHERE "discount_type" IS NOT NULL
  AND "discount_value" IS NOT NULL
  AND "sale_price" IS NOT NULL;
