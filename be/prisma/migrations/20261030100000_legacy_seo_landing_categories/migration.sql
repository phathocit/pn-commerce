-- Create the SEO landing categories independently of the legacy catalog.
-- Product assignments are intentionally omitted so a fresh local database
-- can run without importing the retired product catalog.
INSERT INTO "categories" (
    "id", "name", "slug", "status", "sort_order", "seo_title",
    "seo_description", "description", "created_at", "updated_at"
)
VALUES
    (
        'seo-landing-storage-20261030', 'Thiết bị lưu trữ', 'thiet-bi-luu-tru',
        'ACTIVE', 90, 'Thiết bị lưu trữ chính hãng | PNTECH',
        'Khám phá ổ cứng lưu trữ doanh nghiệp và thiết bị lưu trữ băng từ tại PNTECH.',
        'Ổ cứng lưu trữ doanh nghiệp và thiết bị lưu trữ băng từ.', NOW(), NOW()
    ),
    (
        'seo-landing-network-20261030', 'Thiết bị mạng', 'thiet-bi-mang',
        'ACTIVE', 91, 'Thiết bị mạng chính hãng | PNTECH',
        'Khám phá camera giám sát và phụ kiện mạng đang kinh doanh tại PNTECH.',
        'Camera giám sát và phụ kiện mạng.', NOW(), NOW()
    )
ON CONFLICT ("slug") DO UPDATE SET
    "name" = EXCLUDED."name",
    "status" = EXCLUDED."status",
    "seo_title" = EXCLUDED."seo_title",
    "seo_description" = EXCLUDED."seo_description",
    "description" = EXCLUDED."description",
    "deleted_at" = NULL;
