CREATE TYPE "ProductDiscountScheduleType" AS ENUM ('DATE_RANGE', 'DAILY_WINDOW');

ALTER TABLE "product_discounts"
ADD COLUMN "schedule_type" "ProductDiscountScheduleType" NOT NULL DEFAULT 'DATE_RANGE',
ADD COLUMN "daily_start_minute" INTEGER,
ADD COLUMN "daily_end_minute" INTEGER;
