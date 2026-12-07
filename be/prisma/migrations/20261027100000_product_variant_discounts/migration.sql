ALTER TABLE "product_variants"
ADD COLUMN "discount_type" "CouponDiscountType",
ADD COLUMN "discount_value" DECIMAL(18,2),
ADD COLUMN "sale_price" DECIMAL(18,2);
