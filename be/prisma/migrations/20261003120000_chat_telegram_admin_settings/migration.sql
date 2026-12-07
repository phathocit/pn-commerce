CREATE TABLE "chat_telegram_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "bot_token_ciphertext" TEXT NOT NULL,
    "bot_token_iv" TEXT NOT NULL,
    "bot_token_auth_tag" TEXT NOT NULL,
    "webhook_secret_ciphertext" TEXT NOT NULL,
    "webhook_secret_iv" TEXT NOT NULL,
    "webhook_secret_auth_tag" TEXT NOT NULL,
    "group_chat_id" TEXT NOT NULL,
    "bot_id" TEXT NOT NULL,
    "bot_username" TEXT,
    "bot_name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updated_by_admin_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "chat_telegram_settings_pkey" PRIMARY KEY ("id")
);
