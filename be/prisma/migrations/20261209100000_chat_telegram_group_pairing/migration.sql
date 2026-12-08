CREATE TABLE "chat_telegram_group_pairings" (
    "id" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "bot_token_ciphertext" TEXT NOT NULL,
    "bot_token_iv" TEXT NOT NULL,
    "bot_token_auth_tag" TEXT NOT NULL,
    "bot_username" TEXT NOT NULL,
    "update_offset" BIGINT NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_telegram_group_pairings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "chat_telegram_group_pairings_code_hash_key"
ON "chat_telegram_group_pairings"("code_hash");

CREATE INDEX "chat_telegram_group_pairings_expires_at_idx"
ON "chat_telegram_group_pairings"("expires_at");
