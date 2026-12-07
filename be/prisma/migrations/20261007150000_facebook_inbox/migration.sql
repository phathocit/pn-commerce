CREATE TYPE "FacebookMessageDirection" AS ENUM ('INBOUND', 'OUTBOUND');

CREATE TABLE "facebook_conversations" (
    "id" TEXT NOT NULL,
    "page_scoped_user_id" VARCHAR(100) NOT NULL,
    "display_name" VARCHAR(160) NOT NULL,
    "status" "ChatConversationStatus" NOT NULL DEFAULT 'OPEN',
    "last_message_at" TIMESTAMPTZ(3),
    "admin_read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "facebook_conversations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "facebook_messages" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "direction" "FacebookMessageDirection" NOT NULL,
    "sender_name" VARCHAR(160) NOT NULL,
    "content" VARCHAR(4096) NOT NULL,
    "facebook_message_id" VARCHAR(200) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "facebook_messages_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "facebook_conversations_page_scoped_user_id_key" ON "facebook_conversations"("page_scoped_user_id");
CREATE INDEX "facebook_conversations_status_last_message_at_idx" ON "facebook_conversations"("status", "last_message_at");
CREATE UNIQUE INDEX "facebook_messages_facebook_message_id_key" ON "facebook_messages"("facebook_message_id");
CREATE INDEX "facebook_messages_conversation_id_created_at_idx" ON "facebook_messages"("conversation_id", "created_at");

ALTER TABLE "facebook_messages" ADD CONSTRAINT "facebook_messages_conversation_id_fkey"
FOREIGN KEY ("conversation_id") REFERENCES "facebook_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
