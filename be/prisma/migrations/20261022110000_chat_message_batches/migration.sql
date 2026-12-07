ALTER TABLE "chat_messages"
ADD COLUMN "batch_group_id" UUID;

CREATE INDEX "chat_messages_batch_group_id_idx"
ON "chat_messages"("batch_group_id");
