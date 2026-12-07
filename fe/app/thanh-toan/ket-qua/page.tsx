import { Suspense } from "react";
import { VnpayReturnResult } from "./vnpay-return-result";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Kết quả thanh toán | PNTECH",
  robots: { index: false, follow: false },
};

export default function PaymentResultPage() {
  return <Suspense fallback={<main className="grid min-h-[60vh] place-items-center">Đang kiểm tra kết quả thanh toán...</main>}><VnpayReturnResult /></Suspense>;
}
