ALTER TABLE "logistics_integration_settings"
ADD COLUMN "shipping_fallback_fees" JSONB NOT NULL DEFAULT '[]'::jsonb;
