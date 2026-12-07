-- CreateEnum
CREATE TYPE "PricingMode" AS ENUM ('FIXED', 'CONTACT');

-- CreateEnum
CREATE TYPE "ProductCondition" AS ENUM ('NEW', 'USED', 'REFURBISHED');

-- CreateEnum
CREATE TYPE "InventoryMode" AS ENUM ('TRACKED', 'ORDER_ON_REQUEST');

-- CreateEnum
CREATE TYPE "SeoRouteKind" AS ENUM ('CANONICAL', 'REDIRECT');

-- CreateEnum
CREATE TYPE "SeoTargetType" AS ENUM ('PRODUCT', 'CATEGORY', 'SHOP');

-- AlterEnum
BEGIN;
CREATE TYPE "ProductStatus_new" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
ALTER TABLE "public"."products" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "products" ALTER COLUMN "status" TYPE "ProductStatus_new" USING ("status"::text::"ProductStatus_new");
ALTER TYPE "ProductStatus" RENAME TO "ProductStatus_old";
ALTER TYPE "ProductStatus_new" RENAME TO "ProductStatus";
DROP TYPE "public"."ProductStatus_old";
ALTER TABLE "products" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
COMMIT;

-- DropForeignKey
ALTER TABLE "inventories" DROP CONSTRAINT "inventories_product_id_fkey";

-- DropForeignKey
ALTER TABLE "models" DROP CONSTRAINT "models_brand_id_fkey";

-- DropForeignKey
ALTER TABLE "order_items" DROP CONSTRAINT "order_items_product_id_fkey";

-- DropForeignKey
ALTER TABLE "product_serials" DROP CONSTRAINT "product_serials_product_id_fkey";

-- DropForeignKey
ALTER TABLE "products" DROP CONSTRAINT "products_model_id_fkey";

-- DropForeignKey
ALTER TABLE "products" DROP CONSTRAINT "products_type_id_fkey";

-- DropForeignKey
ALTER TABLE "specification_groups" DROP CONSTRAINT "specification_groups_type_id_fkey";

-- DropForeignKey
ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_product_id_fkey";

-- DropForeignKey
ALTER TABLE "types" DROP CONSTRAINT "types_category_id_fkey";

-- DropIndex
DROP INDEX "inventories_product_id_key";

-- DropIndex
DROP INDEX "order_items_product_id_idx";

-- DropIndex
DROP INDEX "product_serials_product_id_idx";

-- DropIndex
DROP INDEX "product_serials_product_id_status_idx";

-- DropIndex
DROP INDEX "product_specifications_specification_definition_id_specific_idx";

-- DropIndex
DROP INDEX "product_specifications_specification_definition_id_value_bo_idx";

-- DropIndex
DROP INDEX "product_specifications_specification_definition_id_value_nu_idx";

-- DropIndex
DROP INDEX "product_specifications_specification_option_id_idx";

-- DropIndex
DROP INDEX "products_model_id_idx";

-- DropIndex
DROP INDEX "products_sku_key";

-- DropIndex
DROP INDEX "products_status_created_at_idx";

-- DropIndex
DROP INDEX "products_type_id_idx";

-- DropIndex
DROP INDEX "products_type_id_price_idx";

-- DropIndex
DROP INDEX "products_type_id_status_idx";

-- DropIndex
DROP INDEX "specification_groups_type_id_idx";

-- DropIndex
DROP INDEX "specification_groups_type_id_name_key";

-- DropIndex
DROP INDEX "specification_groups_type_id_sort_order_idx";

-- DropIndex
DROP INDEX "stock_movements_product_id_idx";

-- AlterTable
ALTER TABLE "brands" DROP COLUMN "country",
DROP COLUMN "description",
DROP COLUMN "logo",
DROP COLUMN "website_url",
ALTER COLUMN "slug" DROP NOT NULL;

-- AlterTable
ALTER TABLE "categories" DROP COLUMN "image",
ADD COLUMN     "image_alt" TEXT,
ADD COLUMN     "image_storage_key" TEXT,
ADD COLUMN     "parent_id" TEXT,
ADD COLUMN     "seo_description" TEXT,
ADD COLUMN     "seo_title" TEXT;

-- AlterTable
ALTER TABLE "inventories" DROP CONSTRAINT "inventories_pkey",
DROP COLUMN "id",
DROP COLUMN "product_id",
ADD COLUMN     "variant_id" TEXT NOT NULL,
ADD COLUMN     "warehouse_id" TEXT NOT NULL,
ADD CONSTRAINT "inventories_pkey" PRIMARY KEY ("variant_id", "warehouse_id");

-- AlterTable
ALTER TABLE "order_items" DROP COLUMN "product_id",
ADD COLUMN     "variant_id" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "product_images" DROP COLUMN "image",
DROP COLUMN "is_thumbnail",
ADD COLUMN     "storage_key" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "product_serials" DROP COLUMN "product_id",
ADD COLUMN     "variant_id" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "products" DROP COLUMN "compare_price",
DROP COLUMN "is_featured",
DROP COLUMN "is_hotsale",
DROP COLUMN "model_id",
DROP COLUMN "price",
DROP COLUMN "sku",
DROP COLUMN "track_serial",
DROP COLUMN "type_id",
DROP COLUMN "warranty_months",
ADD COLUMN     "brand_id" TEXT,
ADD COLUMN     "product_type_id" TEXT;

-- AlterTable
ALTER TABLE "specification_groups" DROP COLUMN "type_id",
ADD COLUMN     "product_type_id" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "stock_movements" DROP COLUMN "product_id",
ADD COLUMN     "variant_id" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "avatar_storage_key" TEXT;

-- DropTable
DROP TABLE "models";

-- DropTable
DROP TABLE "types";

-- CreateTable
CREATE TABLE "product_types" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "product_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_categories" (
    "product_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,

    CONSTRAINT "product_categories_pkey" PRIMARY KEY ("product_id","category_id")
);

-- CreateTable
CREATE TABLE "product_variants" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "sku" TEXT,
    "pricing_mode" "PricingMode" NOT NULL,
    "price" DECIMAL(18,2),
    "condition" "ProductCondition" NOT NULL DEFAULT 'NEW',
    "condition_note" TEXT,
    "status" "CommonStatus" NOT NULL DEFAULT 'ACTIVE',
    "inventory_mode" "InventoryMode" NOT NULL DEFAULT 'ORDER_ON_REQUEST',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_options" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "specification_definition_id" TEXT,

    CONSTRAINT "product_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_option_values" (
    "id" TEXT NOT NULL,
    "option_id" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "specification_option_id" TEXT,
    "specification_value_number" DECIMAL(18,4),

    CONSTRAINT "product_option_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "variant_option_values" (
    "variant_id" TEXT NOT NULL,
    "value_id" TEXT NOT NULL,

    CONSTRAINT "variant_option_values_pkey" PRIMARY KEY ("variant_id","value_id")
);

-- CreateTable
CREATE TABLE "seo_routes" (
    "path" TEXT NOT NULL,
    "kind" "SeoRouteKind" NOT NULL,
    "target_type" "SeoTargetType" NOT NULL,
    "target_id" TEXT,
    "target_path" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seo_routes_pkey" PRIMARY KEY ("path")
);

-- CreateTable
CREATE TABLE "warehouses" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_specification_option_values" (
    "product_specification_id" TEXT NOT NULL,
    "specification_option_id" TEXT NOT NULL,

    CONSTRAINT "product_specification_option_values_pkey" PRIMARY KEY ("product_specification_id","specification_option_id")
);

-- CreateTable
CREATE TABLE "variant_specifications" (
    "id" TEXT NOT NULL,
    "value_text" TEXT,
    "value_number" DECIMAL(18,4),
    "value_boolean" BOOLEAN,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "variant_id" TEXT NOT NULL,
    "specification_definition_id" TEXT NOT NULL,
    "specification_option_id" TEXT,

    CONSTRAINT "variant_specifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "variant_specification_option_values" (
    "variant_specification_id" TEXT NOT NULL,
    "specification_option_id" TEXT NOT NULL,

    CONSTRAINT "variant_specification_option_values_pkey" PRIMARY KEY ("variant_specification_id","specification_option_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "product_types_slug_key" ON "product_types"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_sku_key" ON "product_variants"("sku");

-- CreateIndex
CREATE INDEX "product_variants_product_id_idx" ON "product_variants"("product_id");

-- CreateIndex
CREATE INDEX "product_variants_sku_idx" ON "product_variants"("sku");

-- CreateIndex
CREATE INDEX "product_variants_status_idx" ON "product_variants"("status");

-- CreateIndex
CREATE INDEX "product_options_product_id_idx" ON "product_options"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_options_product_id_name_key" ON "product_options"("product_id", "name");

-- CreateIndex
CREATE INDEX "product_option_values_option_id_idx" ON "product_option_values"("option_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_option_values_option_id_value_key" ON "product_option_values"("option_id", "value");

-- CreateIndex
CREATE INDEX "seo_routes_kind_idx" ON "seo_routes"("kind");

-- CreateIndex
CREATE INDEX "seo_routes_target_type_target_id_idx" ON "seo_routes"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "variant_specifications_variant_id_idx" ON "variant_specifications"("variant_id");

-- CreateIndex
CREATE INDEX "variant_specifications_specification_definition_id_idx" ON "variant_specifications"("specification_definition_id");

-- CreateIndex
CREATE UNIQUE INDEX "variant_specifications_variant_id_specification_definition__key" ON "variant_specifications"("variant_id", "specification_definition_id");

-- CreateIndex
CREATE INDEX "categories_parent_id_idx" ON "categories"("parent_id");

-- CreateIndex
CREATE INDEX "order_items_variant_id_idx" ON "order_items"("variant_id");

-- CreateIndex
CREATE INDEX "product_serials_variant_id_idx" ON "product_serials"("variant_id");

-- CreateIndex
CREATE INDEX "product_serials_variant_id_status_idx" ON "product_serials"("variant_id", "status");

-- CreateIndex
CREATE INDEX "products_brand_id_idx" ON "products"("brand_id");

-- CreateIndex
CREATE INDEX "products_product_type_id_idx" ON "products"("product_type_id");

-- CreateIndex
CREATE INDEX "products_published_at_idx" ON "products"("published_at");

-- CreateIndex
CREATE INDEX "specification_groups_product_type_id_idx" ON "specification_groups"("product_type_id");

-- CreateIndex
CREATE INDEX "specification_groups_product_type_id_sort_order_idx" ON "specification_groups"("product_type_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "specification_groups_product_type_id_name_key" ON "specification_groups"("product_type_id", "name");

-- CreateIndex
CREATE INDEX "stock_movements_variant_id_idx" ON "stock_movements"("variant_id");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_product_type_id_fkey" FOREIGN KEY ("product_type_id") REFERENCES "product_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_options" ADD CONSTRAINT "product_options_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_option_values" ADD CONSTRAINT "product_option_values_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "product_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_option_values" ADD CONSTRAINT "variant_option_values_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_option_values" ADD CONSTRAINT "variant_option_values_value_id_fkey" FOREIGN KEY ("value_id") REFERENCES "product_option_values"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventories" ADD CONSTRAINT "inventories_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventories" ADD CONSTRAINT "inventories_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_serials" ADD CONSTRAINT "product_serials_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "specification_groups" ADD CONSTRAINT "specification_groups_product_type_id_fkey" FOREIGN KEY ("product_type_id") REFERENCES "product_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_specification_option_values" ADD CONSTRAINT "product_specification_option_values_product_specification__fkey" FOREIGN KEY ("product_specification_id") REFERENCES "product_specifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_specification_option_values" ADD CONSTRAINT "product_specification_option_values_specification_option_i_fkey" FOREIGN KEY ("specification_option_id") REFERENCES "specification_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_specifications" ADD CONSTRAINT "variant_specifications_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_specifications" ADD CONSTRAINT "variant_specifications_specification_definition_id_fkey" FOREIGN KEY ("specification_definition_id") REFERENCES "specification_definitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_specifications" ADD CONSTRAINT "variant_specifications_specification_option_id_fkey" FOREIGN KEY ("specification_option_id") REFERENCES "specification_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_specification_option_values" ADD CONSTRAINT "variant_specification_option_values_variant_specification__fkey" FOREIGN KEY ("variant_specification_id") REFERENCES "variant_specifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variant_specification_option_values" ADD CONSTRAINT "variant_specification_option_values_specification_option_i_fkey" FOREIGN KEY ("specification_option_id") REFERENCES "specification_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
