ALTER TABLE "integration_settings"
ADD COLUMN "vnpay_managed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "vnpay_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "vnpay_tmn_code" TEXT NOT NULL DEFAULT '',
ADD COLUMN "vnpay_hash_secret_ciphertext" TEXT,
ADD COLUMN "vnpay_hash_secret_iv" TEXT,
ADD COLUMN "vnpay_hash_secret_auth_tag" TEXT,
ADD COLUMN "vnpay_payment_url" TEXT NOT NULL DEFAULT 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
ADD COLUMN "vnpay_return_url" TEXT NOT NULL DEFAULT '',
ADD COLUMN "vnpay_ipn_url" TEXT NOT NULL DEFAULT '';
