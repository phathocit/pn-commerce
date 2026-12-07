CREATE TYPE "ChatControlMode" AS ENUM ('AI_ACTIVE', 'HUMAN_ACTIVE', 'AI_ASSIST');
CREATE TYPE "ChatAssignmentStatus" AS ENUM ('UNASSIGNED', 'WAITING', 'ASSIGNED');
ALTER TYPE "ChatMessageSource" ADD VALUE IF NOT EXISTS 'AI_SUGGESTION';

ALTER TABLE "chat_conversations"
  ADD COLUMN "control_mode" "ChatControlMode" NOT NULL DEFAULT 'AI_ACTIVE',
  ADD COLUMN "assignment_status" "ChatAssignmentStatus" NOT NULL DEFAULT 'UNASSIGNED',
  ADD COLUMN "assigned_admin_id" TEXT,
  ADD COLUMN "pending_assignee_id" TEXT,
  ADD COLUMN "transfer_requested_at" TIMESTAMPTZ(3),
  ADD COLUMN "control_version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "last_ai_trigger_message_id" TEXT,
  ADD COLUMN "waiting_since" TIMESTAMPTZ(3),
  ADD COLUMN "wait_alerted_at" TIMESTAMPTZ(3),
  ADD COLUMN "shopping_context" JSONB,
  ADD COLUMN "shopping_context_at" TIMESTAMPTZ(3);

UPDATE "chat_conversations" c
SET "shopping_context" = recent."product_context", "shopping_context_at" = recent."created_at"
FROM (
  SELECT DISTINCT ON ("conversation_id") "conversation_id", "product_context", "created_at"
  FROM "chat_messages"
  WHERE "product_context" IS NOT NULL AND "created_at" >= now() - interval '30 days'
  ORDER BY "conversation_id", "created_at" DESC, "id" DESC
) recent
WHERE c."id" = recent."conversation_id";

ALTER TABLE "chat_conversations"
  ADD CONSTRAINT "chat_conversations_assigned_admin_id_fkey"
    FOREIGN KEY ("assigned_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "chat_conversations_pending_assignee_id_fkey"
    FOREIGN KEY ("pending_assignee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "chat_conversations" c SET "control_mode" = 'HUMAN_ACTIVE'
WHERE EXISTS (
  SELECT 1 FROM "chat_messages" m
  WHERE m."conversation_id" = c."id" AND m."source" = 'WEB_ADMIN'
);

ALTER TABLE "chat_conversations" DROP CONSTRAINT IF EXISTS "chat_conversations_customer_id_key";
ALTER TABLE "chat_conversations" DROP CONSTRAINT IF EXISTS "chat_conversations_guest_session_hash_key";
CREATE UNIQUE INDEX "chat_conversations_one_open_customer" ON "chat_conversations"("customer_id")
  WHERE "customer_id" IS NOT NULL AND "status" = 'OPEN';
CREATE UNIQUE INDEX "chat_conversations_one_open_guest" ON "chat_conversations"("guest_session_hash")
  WHERE "guest_session_hash" IS NOT NULL AND "status" = 'OPEN';
CREATE INDEX "chat_conversations_assignment_status_waiting_since_idx" ON "chat_conversations"("assignment_status", "waiting_since");
CREATE INDEX "chat_conversations_assigned_admin_id_status_idx" ON "chat_conversations"("assigned_admin_id", "status");
CREATE INDEX "chat_conversations_pending_assignee_id_idx" ON "chat_conversations"("pending_assignee_id");
CREATE INDEX "chat_conversations_customer_id_status_created_at_idx" ON "chat_conversations"("customer_id", "status", "created_at");
CREATE INDEX "chat_conversations_guest_session_hash_status_created_at_idx" ON "chat_conversations"("guest_session_hash", "status", "created_at");
