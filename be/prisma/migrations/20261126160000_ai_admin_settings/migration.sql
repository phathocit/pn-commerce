ALTER TABLE "integration_settings"
  ADD COLUMN "ai_managed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "ai_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "ai_provider" VARCHAR(32) NOT NULL DEFAULT 'openrouter',
  ADD COLUMN "ai_model" VARCHAR(160) NOT NULL DEFAULT '',
  ADD COLUMN "ai_api_key_ciphertext" TEXT,
  ADD COLUMN "ai_api_key_iv" TEXT,
  ADD COLUMN "ai_api_key_auth_tag" TEXT;
