CREATE TYPE "ChatKnowledgeEntryType" AS ENUM ('FAQ', 'POLICY');
CREATE TYPE "ChatKnowledgeCategory" AS ENUM (
  'PRODUCT',
  'ORDER',
  'SHIPPING',
  'WARRANTY',
  'PAYMENT',
  'RETURNS',
  'TECH',
  'GENERAL'
);
CREATE TYPE "ChatKnowledgeStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

CREATE TABLE "chat_knowledge_entries" (
  "id" TEXT NOT NULL,
  "entry_type" "ChatKnowledgeEntryType" NOT NULL,
  "category" "ChatKnowledgeCategory" NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "question" VARCHAR(500),
  "content" TEXT NOT NULL,
  "keywords" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "status" "ChatKnowledgeStatus" NOT NULL DEFAULT 'DRAFT',
  "priority" INTEGER NOT NULL DEFAULT 0,
  "published_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  "updated_by_id" TEXT,
  "deleted_at" TIMESTAMPTZ(3),
  CONSTRAINT "chat_knowledge_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "chat_knowledge_entries_status_category_entry_type_idx"
ON "chat_knowledge_entries"("status", "category", "entry_type");
CREATE INDEX "chat_knowledge_entries_status_priority_idx"
ON "chat_knowledge_entries"("status", "priority");
CREATE INDEX "chat_knowledge_entries_updated_at_idx"
ON "chat_knowledge_entries"("updated_at");
