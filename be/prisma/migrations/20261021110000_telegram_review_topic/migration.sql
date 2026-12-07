ALTER TYPE "AdminTelegramTopicKey" ADD VALUE IF NOT EXISTS 'REVIEWS';

ALTER TABLE "chat_telegram_settings"
  ADD COLUMN "notify_reviews" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN "reviews_thread_id" INTEGER;
