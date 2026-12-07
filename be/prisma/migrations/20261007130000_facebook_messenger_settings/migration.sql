ALTER TABLE "integration_settings"
  ADD COLUMN "facebook_enabled" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "facebook_page_id" TEXT,
  ADD COLUMN "facebook_page_name" TEXT,
  ADD COLUMN "facebook_page_token_ciphertext" TEXT,
  ADD COLUMN "facebook_page_token_iv" TEXT,
  ADD COLUMN "facebook_page_token_auth_tag" TEXT,
  ADD COLUMN "facebook_app_secret_ciphertext" TEXT,
  ADD COLUMN "facebook_app_secret_iv" TEXT,
  ADD COLUMN "facebook_app_secret_auth_tag" TEXT,
  ADD COLUMN "facebook_verify_token_ciphertext" TEXT,
  ADD COLUMN "facebook_verify_token_iv" TEXT,
  ADD COLUMN "facebook_verify_token_auth_tag" TEXT,
  ADD COLUMN "facebook_verified_at" TIMESTAMPTZ(3);
