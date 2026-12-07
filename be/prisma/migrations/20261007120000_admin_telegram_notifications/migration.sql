CREATE TYPE "AdminTelegramTopicKey" AS ENUM (
  'CONSULTATIONS',
  'ORDERS',
  'PAYMENTS',
  'SHIPPING',
  'SYSTEM'
);

CREATE TYPE "AdminTelegramDeliveryStatus" AS ENUM (
  'PENDING',
  'PROCESSING',
  'SENT',
  'FAILED',
  'SKIPPED'
);

ALTER TABLE "chat_telegram_settings"
  ADD COLUMN "notify_consultations" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN "notify_orders" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN "notify_payments" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN "notify_shipping" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN "notify_system" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN "consultations_thread_id" INTEGER,
  ADD COLUMN "orders_thread_id" INTEGER,
  ADD COLUMN "payments_thread_id" INTEGER,
  ADD COLUMN "shipping_thread_id" INTEGER,
  ADD COLUMN "system_thread_id" INTEGER;

CREATE TABLE "admin_telegram_deliveries" (
  "id" TEXT NOT NULL,
  "dedupe_key" VARCHAR(200) NOT NULL,
  "event_type" VARCHAR(40) NOT NULL,
  "topic_key" "AdminTelegramTopicKey" NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "body" VARCHAR(500) NOT NULL,
  "href" VARCHAR(500) NOT NULL,
  "status" "AdminTelegramDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_error" VARCHAR(1000),
  "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processed_at" TIMESTAMPTZ(3),
  "locked_at" TIMESTAMPTZ(3),
  CONSTRAINT "admin_telegram_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "admin_telegram_deliveries_dedupe_key_key"
  ON "admin_telegram_deliveries"("dedupe_key");
CREATE INDEX "admin_telegram_deliveries_status_available_at_idx"
  ON "admin_telegram_deliveries"("status", "available_at");
CREATE INDEX "admin_telegram_deliveries_topic_key_created_at_idx"
  ON "admin_telegram_deliveries"("topic_key", "created_at");
