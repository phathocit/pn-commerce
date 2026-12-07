ALTER TABLE "logistics_integration_settings"
  ADD COLUMN "ahamove_webhook_secret_ciphertext" TEXT,
  ADD COLUMN "ahamove_webhook_secret_iv" TEXT,
  ADD COLUMN "ahamove_webhook_secret_auth_tag" TEXT;
