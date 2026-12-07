CREATE TYPE "PcBuildCategory" AS ENUM (
  'PRICE_RANGE',
  'OFFICE',
  'GAMING',
  'AI',
  'DESIGN_VIDEO',
  'WORKSTATION'
);

CREATE TYPE "PcBuildPartKey" AS ENUM (
  'CPU',
  'MAINBOARD',
  'RAM',
  'SSD',
  'CASE',
  'PSU',
  'GPU',
  'COOLER'
);

CREATE TABLE "pc_build_presets" (
  "id" TEXT NOT NULL,
  "category" "PcBuildCategory" NOT NULL,
  "name" TEXT NOT NULL,
  "description" VARCHAR(500),
  "min_budget" DECIMAL(18,2),
  "max_budget" DECIMAL(18,2),
  "status" "CommonStatus" NOT NULL DEFAULT 'ACTIVE',
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "pc_build_presets_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pc_build_preset_items" (
  "id" TEXT NOT NULL,
  "preset_id" TEXT NOT NULL,
  "part_key" "PcBuildPartKey" NOT NULL,
  "variant_id" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "pc_build_preset_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "pc_build_presets_category_status_sort_order_idx"
  ON "pc_build_presets"("category", "status", "sort_order");
CREATE UNIQUE INDEX "pc_build_preset_items_preset_id_part_key_key"
  ON "pc_build_preset_items"("preset_id", "part_key");
CREATE INDEX "pc_build_preset_items_variant_id_idx"
  ON "pc_build_preset_items"("variant_id");

ALTER TABLE "pc_build_preset_items"
  ADD CONSTRAINT "pc_build_preset_items_preset_id_fkey"
  FOREIGN KEY ("preset_id") REFERENCES "pc_build_presets"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pc_build_preset_items"
  ADD CONSTRAINT "pc_build_preset_items_variant_id_fkey"
  FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
