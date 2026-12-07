BEGIN;

CREATE TABLE "customer_recent_searches" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "query" VARCHAR(200) NOT NULL,
    "normalized_query" VARCHAR(200) NOT NULL,
    "searched_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customer_recent_searches_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customer_recent_searches_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "customer_recently_viewed_products" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "viewed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customer_recently_viewed_products_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customer_recently_viewed_products_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "customer_recently_viewed_products_product_id_fkey"
        FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "customer_recent_searches_user_id_normalized_query_key"
    ON "customer_recent_searches"("user_id", "normalized_query");
CREATE INDEX "customer_recent_searches_user_id_searched_at_idx"
    ON "customer_recent_searches"("user_id", "searched_at");
CREATE UNIQUE INDEX "customer_recently_viewed_products_user_id_product_id_key"
    ON "customer_recently_viewed_products"("user_id", "product_id");
CREATE INDEX "customer_recently_viewed_products_user_id_viewed_at_idx"
    ON "customer_recently_viewed_products"("user_id", "viewed_at");

COMMIT;
