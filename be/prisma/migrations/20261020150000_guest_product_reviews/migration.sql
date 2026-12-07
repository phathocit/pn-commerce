ALTER TYPE "OutboxEventType" ADD VALUE 'GUEST_PRODUCT_REVIEW_EMAIL';

ALTER TABLE "product_reviews"
  ALTER COLUMN "user_id" DROP NOT NULL,
  ADD COLUMN "order_item_id" TEXT;

CREATE UNIQUE INDEX "product_reviews_order_item_id_key"
  ON "product_reviews"("order_item_id");

ALTER TABLE "product_reviews"
  DROP CONSTRAINT "product_reviews_user_id_fkey",
  ADD CONSTRAINT "product_reviews_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "product_reviews_order_item_id_fkey"
    FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
