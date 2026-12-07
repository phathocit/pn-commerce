CREATE TABLE "logistics_integration_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "vietmap_key_ciphertext" TEXT,
    "vietmap_key_iv" TEXT,
    "vietmap_key_auth_tag" TEXT,
    "ghn_token_ciphertext" TEXT,
    "ghn_token_iv" TEXT,
    "ghn_token_auth_tag" TEXT,
    "ghn_shop_id" TEXT,
    "ghn_environment" TEXT NOT NULL DEFAULT 'STAGING',
    "ghn_origin_province_id" INTEGER,
    "ghn_origin_province_name" TEXT,
    "ghn_origin_ward_id" INTEGER,
    "ghn_origin_ward_name" TEXT,
    "updated_by_admin_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "logistics_integration_settings_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "logistics_integration_settings"
  ADD COLUMN "ahamove_api_key_ciphertext" TEXT,
  ADD COLUMN "ahamove_api_key_iv" TEXT,
  ADD COLUMN "ahamove_api_key_auth_tag" TEXT,
  ADD COLUMN "ahamove_mobile" TEXT,
  ADD COLUMN "ahamove_partner_id" TEXT,
  ADD COLUMN "ahamove_registered_name" TEXT,
  ADD COLUMN "ahamove_api_domain" TEXT,
  ADD COLUMN "ahamove_pickup_name" TEXT,
  ADD COLUMN "ahamove_pickup_mobile" TEXT,
  ADD COLUMN "ahamove_pickup_address" TEXT,
  ADD COLUMN "ahamove_pickup_lat" DOUBLE PRECISION,
  ADD COLUMN "ahamove_pickup_lng" DOUBLE PRECISION;
