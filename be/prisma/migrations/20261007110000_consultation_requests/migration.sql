CREATE TYPE "ConsultationStatus" AS ENUM (
  'NEW',
  'IN_PROGRESS',
  'CONTACTED',
  'COMPLETED',
  'NOT_QUALIFIED'
);

CREATE TYPE "ConsultationEmailStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

CREATE TABLE "consultation_requests" (
  "id" TEXT NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "phone" VARCHAR(25) NOT NULL,
  "company" VARCHAR(160),
  "service_slug" VARCHAR(80),
  "service_name" VARCHAR(120) NOT NULL,
  "needs" TEXT NOT NULL,
  "status" "ConsultationStatus" NOT NULL DEFAULT 'NEW',
  "internal_note" TEXT,
  "email_status" "ConsultationEmailStatus" NOT NULL DEFAULT 'PENDING',
  "email_error" VARCHAR(500),
  "email_sent_at" TIMESTAMPTZ(3),
  "last_email_attempt_at" TIMESTAMPTZ(3),
  "updated_by_admin_id" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "consultation_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "consultation_requests_status_created_at_idx" ON "consultation_requests"("status", "created_at");
CREATE INDEX "consultation_requests_email_status_created_at_idx" ON "consultation_requests"("email_status", "created_at");
CREATE INDEX "consultation_requests_email_idx" ON "consultation_requests"("email");
