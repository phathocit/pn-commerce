ALTER TABLE "logistics_integration_settings"
  ADD COLUMN "ghn_webhook_secret_ciphertext" TEXT,
  ADD COLUMN "ghn_webhook_secret_iv" TEXT,
  ADD COLUMN "ghn_webhook_secret_auth_tag" TEXT;
