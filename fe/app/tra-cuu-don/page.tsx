import type { Metadata } from "next";
import { GuestOrderLookupForm } from "./guest-order-lookup-form";

export const metadata: Metadata = {
  title: "Tra cứu đơn hàng | PNTECH",
  robots: { index: false, follow: false },
};

export default async function GuestOrderLookupPage({ searchParams }: { searchParams: Promise<{ orderCode?: string }> }) {
  const { orderCode } = await searchParams;
  return <GuestOrderLookupForm initialOrderCode={orderCode ?? ""} />;
}
