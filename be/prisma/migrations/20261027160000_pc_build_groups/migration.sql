CREATE TABLE "pc_build_groups" (
  "id" TEXT NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "requires_budget" BOOLEAN NOT NULL DEFAULT false,
  "status" "CommonStatus" NOT NULL DEFAULT 'ACTIVE',
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "pc_build_groups_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pc_build_groups_name_key" ON "pc_build_groups"("name");
CREATE INDEX "pc_build_groups_status_sort_order_idx" ON "pc_build_groups"("status", "sort_order");

INSERT INTO "pc_build_groups" ("id", "name", "requires_budget", "sort_order", "updated_at") VALUES
  ('pc-group-price-range', 'Theo khoảng giá', true, 0, CURRENT_TIMESTAMP),
  ('pc-group-office', 'Văn phòng', false, 1, CURRENT_TIMESTAMP),
  ('pc-group-gaming', 'Chơi game', false, 2, CURRENT_TIMESTAMP),
  ('pc-group-ai', 'AI', false, 3, CURRENT_TIMESTAMP),
  ('pc-group-design-video', 'Design, edit video', false, 4, CURRENT_TIMESTAMP),
  ('pc-group-workstation', 'Workstation', false, 5, CURRENT_TIMESTAMP);

ALTER TABLE "pc_build_presets" ADD COLUMN "category_id" TEXT;
UPDATE "pc_build_presets" SET "category_id" = CASE "category"::text
  WHEN 'PRICE_RANGE' THEN 'pc-group-price-range'
  WHEN 'OFFICE' THEN 'pc-group-office'
  WHEN 'GAMING' THEN 'pc-group-gaming'
  WHEN 'AI' THEN 'pc-group-ai'
  WHEN 'DESIGN_VIDEO' THEN 'pc-group-design-video'
  WHEN 'WORKSTATION' THEN 'pc-group-workstation'
END;
ALTER TABLE "pc_build_presets" ALTER COLUMN "category_id" SET NOT NULL;
DROP INDEX "pc_build_presets_category_status_sort_order_idx";
ALTER TABLE "pc_build_presets" DROP COLUMN "category";
DROP TYPE "PcBuildCategory";
CREATE INDEX "pc_build_presets_category_id_status_sort_order_idx"
  ON "pc_build_presets"("category_id", "status", "sort_order");
ALTER TABLE "pc_build_presets" ADD CONSTRAINT "pc_build_presets_category_id_fkey"
  FOREIGN KEY ("category_id") REFERENCES "pc_build_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
