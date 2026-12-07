CREATE TABLE "admin_notifications" (
    "id" TEXT NOT NULL,
    "recipient_id" TEXT NOT NULL,
    "type" VARCHAR(40) NOT NULL,
    "title" VARCHAR(180) NOT NULL,
    "body" VARCHAR(500) NOT NULL,
    "href" VARCHAR(500) NOT NULL,
    "dedupe_key" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMPTZ(3),

    CONSTRAINT "admin_notifications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "admin_notifications_recipient_id_dedupe_key_key"
    ON "admin_notifications"("recipient_id", "dedupe_key");
CREATE INDEX "admin_notifications_recipient_id_read_at_created_at_idx"
    ON "admin_notifications"("recipient_id", "read_at", "created_at");

ALTER TABLE "admin_notifications"
    ADD CONSTRAINT "admin_notifications_recipient_id_fkey"
    FOREIGN KEY ("recipient_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
