CREATE TABLE "integration_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "google_client_id" TEXT NOT NULL,
    "smtp_host" TEXT NOT NULL,
    "smtp_port" INTEGER NOT NULL,
    "smtp_secure" BOOLEAN NOT NULL DEFAULT false,
    "smtp_user" TEXT NOT NULL,
    "smtp_password_ciphertext" TEXT NOT NULL,
    "smtp_password_iv" TEXT NOT NULL,
    "smtp_password_auth_tag" TEXT NOT NULL,
    "smtp_from" TEXT NOT NULL,
    "updated_by_admin_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "integration_settings_pkey" PRIMARY KEY ("id")
);
