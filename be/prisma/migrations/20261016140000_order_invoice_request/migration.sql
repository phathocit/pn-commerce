ALTER TABLE "orders"
  ADD COLUMN "invoice_requested" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "invoice_buyer_type" VARCHAR(16),
  ADD COLUMN "invoice_uses_shipping_info" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "invoice_name" VARCHAR(200),
  ADD COLUMN "invoice_tax_code" VARCHAR(20),
  ADD COLUMN "invoice_address" VARCHAR(500),
  ADD COLUMN "invoice_email" VARCHAR(254),
  ADD COLUMN "invoice_representative" VARCHAR(120);
