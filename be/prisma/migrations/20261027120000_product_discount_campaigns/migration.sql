CREATE TABLE "product_discount_campaigns" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "discount_type" "CouponDiscountType" NOT NULL,
    "discount_value" DECIMAL(18,2) NOT NULL,
    "schedule_type" "ProductDiscountScheduleType" NOT NULL DEFAULT 'DATE_RANGE',
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "daily_start_minute" INTEGER,
    "daily_end_minute" INTEGER,
    "status" "CommonStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "product_discount_campaigns_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "product_discounts" ADD COLUMN "campaign_id" TEXT;

CREATE INDEX "product_discount_campaigns_status_start_at_end_at_idx"
ON "product_discount_campaigns"("status", "start_at", "end_at");

CREATE INDEX "product_discount_campaigns_created_at_idx"
ON "product_discount_campaigns"("created_at");

CREATE INDEX "product_discounts_campaign_id_idx"
ON "product_discounts"("campaign_id");

ALTER TABLE "product_discounts"
ADD CONSTRAINT "product_discounts_campaign_id_fkey"
FOREIGN KEY ("campaign_id") REFERENCES "product_discount_campaigns"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
