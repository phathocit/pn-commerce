CREATE TABLE "product_intro_posts" (
    "product_id" TEXT NOT NULL,
    "post_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "product_intro_posts_pkey" PRIMARY KEY ("product_id", "post_id")
);

CREATE UNIQUE INDEX "product_intro_posts_post_id_key" ON "product_intro_posts"("post_id");
CREATE INDEX "product_intro_posts_product_id_sort_order_idx" ON "product_intro_posts"("product_id", "sort_order");

ALTER TABLE "product_intro_posts"
  ADD CONSTRAINT "product_intro_posts_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "product_intro_posts"
  ADD CONSTRAINT "product_intro_posts_post_id_fkey"
  FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "product_intro_posts" ("product_id", "post_id", "sort_order")
SELECT "id", "main_post_id", 0
FROM "products"
WHERE "main_post_id" IS NOT NULL
ON CONFLICT DO NOTHING;
