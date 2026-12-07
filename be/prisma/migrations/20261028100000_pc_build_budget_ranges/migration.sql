CREATE TABLE "pc_build_budget_ranges" (
  "id" TEXT NOT NULL,
  "group_id" TEXT NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "min_budget" DECIMAL(18,2) NOT NULL,
  "max_budget" DECIMAL(18,2) NOT NULL,
  "status" "CommonStatus" NOT NULL DEFAULT 'ACTIVE',
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "pc_build_budget_ranges_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pc_build_budget_ranges_group_id_name_key"
  ON "pc_build_budget_ranges"("group_id", "name");
CREATE INDEX "pc_build_budget_ranges_group_id_status_sort_order_idx"
  ON "pc_build_budget_ranges"("group_id", "status", "sort_order");
ALTER TABLE "pc_build_budget_ranges"
  ADD CONSTRAINT "pc_build_budget_ranges_group_id_fkey"
  FOREIGN KEY ("group_id") REFERENCES "pc_build_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "pc_build_presets" ADD COLUMN "budget_range_id" TEXT;

INSERT INTO "pc_build_budget_ranges" ("id", "group_id", "name", "min_budget", "max_budget", "updated_at")
SELECT
  'legacy-' || md5("category_id" || ':' || "min_budget"::text || ':' || "max_budget"::text),
  "category_id",
  'Khoảng cũ ' || to_char("min_budget", 'FM999,999,999,999,990') || ' – ' || to_char("max_budget", 'FM999,999,999,999,990') || ' ₫',
  "min_budget",
  "max_budget",
  CURRENT_TIMESTAMP
FROM "pc_build_presets"
WHERE "min_budget" IS NOT NULL AND "max_budget" IS NOT NULL
GROUP BY "category_id", "min_budget", "max_budget";

UPDATE "pc_build_presets" AS preset
SET "budget_range_id" = range."id"
FROM "pc_build_budget_ranges" AS range
WHERE range."group_id" = preset."category_id"
  AND range."min_budget" = preset."min_budget"
  AND range."max_budget" = preset."max_budget";

ALTER TABLE "pc_build_presets"
  ADD CONSTRAINT "pc_build_presets_budget_range_id_fkey"
  FOREIGN KEY ("budget_range_id") REFERENCES "pc_build_budget_ranges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "pc_build_presets_budget_range_id_idx" ON "pc_build_presets"("budget_range_id");
