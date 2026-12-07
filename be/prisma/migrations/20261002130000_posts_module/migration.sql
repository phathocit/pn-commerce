CREATE TYPE "PostKind" AS ENUM ('PRODUCT_INTRO', 'ARTICLE');
CREATE TYPE "PostStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

CREATE TABLE "posts" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT,
    "kind" "PostKind" NOT NULL,
    "excerpt" TEXT,
    "content" JSONB,
    "featured_image_key" TEXT,
    "featured_image_alt" TEXT,
    "seo_title" TEXT,
    "seo_description" TEXT,
    "status" "PostStatus" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    CONSTRAINT "posts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "posts_slug_key" ON "posts"("slug");
CREATE INDEX "posts_kind_status_published_at_idx" ON "posts"("kind", "status", "published_at");
CREATE INDEX "posts_updated_at_idx" ON "posts"("updated_at");

CREATE TABLE "post_categories" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" "CommonStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    CONSTRAINT "post_categories_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "post_categories_slug_key" ON "post_categories"("slug");
CREATE INDEX "post_categories_status_sort_order_idx" ON "post_categories"("status", "sort_order");

CREATE TABLE "post_category_links" (
    "post_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    CONSTRAINT "post_category_links_pkey" PRIMARY KEY ("post_id", "category_id")
);
CREATE INDEX "post_category_links_category_id_idx" ON "post_category_links"("category_id");
ALTER TABLE "post_category_links" ADD CONSTRAINT "post_category_links_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "post_category_links" ADD CONSTRAINT "post_category_links_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "post_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "post_tags" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "CommonStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    CONSTRAINT "post_tags_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "post_tags_slug_key" ON "post_tags"("slug");
CREATE INDEX "post_tags_status_name_idx" ON "post_tags"("status", "name");

CREATE TABLE "post_tag_links" (
    "post_id" TEXT NOT NULL,
    "tag_id" TEXT NOT NULL,
    CONSTRAINT "post_tag_links_pkey" PRIMARY KEY ("post_id", "tag_id")
);
CREATE INDEX "post_tag_links_tag_id_idx" ON "post_tag_links"("tag_id");
ALTER TABLE "post_tag_links" ADD CONSTRAINT "post_tag_links_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "post_tag_links" ADD CONSTRAINT "post_tag_links_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "post_tags"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "post_related_links" (
    "post_id" TEXT NOT NULL,
    "related_post_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "post_related_links_pkey" PRIMARY KEY ("post_id", "related_post_id"),
    CONSTRAINT "post_related_links_not_self_check" CHECK ("post_id" <> "related_post_id")
);
CREATE INDEX "post_related_links_related_post_id_idx" ON "post_related_links"("related_post_id");
CREATE INDEX "post_related_links_post_id_sort_order_idx" ON "post_related_links"("post_id", "sort_order");
ALTER TABLE "post_related_links" ADD CONSTRAINT "post_related_links_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "post_related_links" ADD CONSTRAINT "post_related_links_related_post_id_fkey" FOREIGN KEY ("related_post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "products" ADD COLUMN "main_post_id" TEXT;
CREATE UNIQUE INDEX "products_main_post_id_key" ON "products"("main_post_id");
ALTER TABLE "products" ADD CONSTRAINT "products_main_post_id_fkey" FOREIGN KEY ("main_post_id") REFERENCES "posts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
