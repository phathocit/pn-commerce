CREATE TABLE "order_confirmation_emails" (
  "id" TEXT NOT NULL,
  "order_id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "locked_until" TIMESTAMPTZ(3),
  "sent_at" TIMESTAMPTZ(3),
  "last_error" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "order_confirmation_emails_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_confirmation_emails_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "order_confirmation_emails_order_id_key" ON "order_confirmation_emails"("order_id");
CREATE INDEX "order_confirmation_emails_status_next_attempt_at_idx" ON "order_confirmation_emails"("status", "next_attempt_at");
