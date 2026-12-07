ALTER TABLE "chat_conversations"
  ALTER COLUMN "customer_id" DROP NOT NULL,
  ADD COLUMN "guest_session_hash" VARCHAR(64),
  ADD COLUMN "guest_name" VARCHAR(100),
  ADD COLUMN "guest_phone" VARCHAR(24);

CREATE UNIQUE INDEX "chat_conversations_guest_session_hash_key"
  ON "chat_conversations"("guest_session_hash");
