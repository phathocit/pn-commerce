CREATE TYPE "ChatConversationStatus" AS ENUM ('OPEN', 'CLOSED');
CREATE TYPE "ChatMessageSource" AS ENUM ('WEB_CUSTOMER', 'WEB_ADMIN', 'TELEGRAM_ADMIN');
CREATE TYPE "ChatMessageVisibility" AS ENUM ('CUSTOMER', 'INTERNAL');
CREATE TYPE "ChatTelegramDeliveryType" AS ENUM ('CREATE_TOPIC', 'SEND_MESSAGE');
CREATE TYPE "ChatTelegramDeliveryStatus" AS ENUM ('PENDING', 'PROCESSED', 'FAILED');

CREATE TABLE "chat_conversations" (
    "id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "status" "ChatConversationStatus" NOT NULL DEFAULT 'OPEN',
    "telegram_chat_id" TEXT,
    "telegram_thread_id" INTEGER,
    "last_message_at" TIMESTAMPTZ(3),
    "admin_read_at" TIMESTAMPTZ(3),
    "customer_read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "chat_conversations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "chat_messages" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "author_id" TEXT,
    "sender_name" TEXT NOT NULL,
    "source" "ChatMessageSource" NOT NULL,
    "visibility" "ChatMessageVisibility" NOT NULL DEFAULT 'CUSTOMER',
    "content" VARCHAR(4096) NOT NULL,
    "telegram_message_id" INTEGER,
    "telegram_update_id" BIGINT,
    "reply_to_message_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "chat_conversations_customer_id_key" ON "chat_conversations"("customer_id");
CREATE INDEX "chat_conversations_status_last_message_at_idx" ON "chat_conversations"("status", "last_message_at");
CREATE UNIQUE INDEX "chat_messages_telegram_update_id_key" ON "chat_messages"("telegram_update_id");
CREATE INDEX "chat_messages_conversation_id_created_at_idx" ON "chat_messages"("conversation_id", "created_at");

ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "chat_telegram_admin_links" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "telegram_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "chat_telegram_admin_links_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "chat_telegram_admin_links_user_id_key" ON "chat_telegram_admin_links"("user_id");
CREATE UNIQUE INDEX "chat_telegram_admin_links_telegram_user_id_key" ON "chat_telegram_admin_links"("telegram_user_id");
ALTER TABLE "chat_telegram_admin_links" ADD CONSTRAINT "chat_telegram_admin_links_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "chat_telegram_link_codes" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "chat_telegram_link_codes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "chat_telegram_link_codes_code_hash_key" ON "chat_telegram_link_codes"("code_hash");
CREATE INDEX "chat_telegram_link_codes_user_id_expires_at_idx" ON "chat_telegram_link_codes"("user_id", "expires_at");
ALTER TABLE "chat_telegram_link_codes" ADD CONSTRAINT "chat_telegram_link_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "chat_telegram_deliveries" (
    "id" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "event_type" "ChatTelegramDeliveryType" NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "message_id" TEXT,
    "status" "ChatTelegramDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(3),
    CONSTRAINT "chat_telegram_deliveries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "chat_telegram_deliveries_dedupe_key_key" ON "chat_telegram_deliveries"("dedupe_key");
CREATE INDEX "chat_telegram_deliveries_status_available_at_idx" ON "chat_telegram_deliveries"("status", "available_at");
CREATE INDEX "chat_telegram_deliveries_conversation_id_created_at_idx" ON "chat_telegram_deliveries"("conversation_id", "created_at");
ALTER TABLE "chat_telegram_deliveries" ADD CONSTRAINT "chat_telegram_deliveries_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_telegram_deliveries" ADD CONSTRAINT "chat_telegram_deliveries_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "chat_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
