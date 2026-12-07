CREATE TABLE "product_related_products" (
    "product_id" TEXT NOT NULL,
    "related_product_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_related_products_pkey" PRIMARY KEY ("product_id", "related_product_id")
);

CREATE INDEX "product_related_products_related_product_id_sort_order_idx"
ON "product_related_products"("related_product_id", "sort_order");

ALTER TABLE "product_related_products"
ADD CONSTRAINT "product_related_products_product_id_fkey"
FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "product_related_products"
ADD CONSTRAINT "product_related_products_related_product_id_fkey"
FOREIGN KEY ("related_product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
