"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { retryVnpayPayment } from "@/lib/api/my-orders";
import { verifyVnpayReturn } from "@/lib/api/orders";
import { useCartStore } from "@/store/use-cart-store";
import { useAuthStore } from "@/features/auth/stores/auth.store";

type Result = { valid: boolean; success: boolean; orderId?: string; orderCode?: string; paymentStatus?: string; retryAvailable?: boolean; confirmationEmailStatus?: string | null; note?: string | null; requiresManualRefund?: boolean };

export function VnpayReturnResult() {
  const params = useSearchParams();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");
  const query = params.toString();
  const removeItem = useCartStore((state) => state.removeItem);
  const authStatus = useAuthStore((state) => state.status);
  const cartCleared = useRef(false);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    const check = async () => {
      try {
        const value = await verifyVnpayReturn(query);
        if (!active) return;
        setResult(value);
        setError(false);
        if (value.valid && (value.paymentStatus === "PENDING" || (value.success && value.confirmationEmailStatus !== "SENT" && value.confirmationEmailStatus !== "FAILED")) && attempts < 15) {
          attempts += 1;
          timer = setTimeout(check, 2000);
        }
      } catch {
        if (!active) return;
        setError(true);
        if (attempts < 10) { attempts += 1; timer = setTimeout(check, 2000); }
      }
    };
    void check();
    return () => { active = false; clearTimeout(timer); };
  }, [query]);

  const paid = result?.valid && result.success;
  const pending = result?.valid && result.paymentStatus === "PENDING";
  async function retryPayment() {
    if (!result?.orderId || retrying) return;
    setRetrying(true);
    setRetryError("");
    try {
      const retry = await retryVnpayPayment(result.orderId);
      if (!retry.paymentUrl) throw new Error("Không tạo được liên kết thanh toán mới. Hãy mở lịch sử đơn hàng để kiểm tra.");
      window.location.assign(retry.paymentUrl);
    } catch (cause) {
      setRetryError(cause instanceof Error ? cause.message : "Chưa thể tạo thanh toán mới. Vui lòng thử lại trong lịch sử đơn hàng.");
      setRetrying(false);
    }
  }
  useEffect(() => {
    if (!paid || cartCleared.current) return;
    cartCleared.current = true;
    try {
      const variants = JSON.parse(sessionStorage.getItem("vnpay_pending_variants") ?? "[]");
      if (Array.isArray(variants)) variants.filter((id): id is string => typeof id === "string").forEach(removeItem);
      sessionStorage.removeItem("vnpay_pending_variants");
    } catch { /* A malformed local cart snapshot must not hide a verified payment result. */ }
  }, [paid, removeItem]);
  return (
    <main className="grid min-h-[65vh] place-items-center bg-slate-50 px-4 py-12">
      <section className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-black text-slate-900">{!result && !error ? "Đang xác minh thanh toán" : result?.requiresManualRefund ? "Đã nhận thanh toán, cần đối soát hoàn tiền" : paid ? "Thanh toán thành công" : pending ? "Đang cập nhật thanh toán" : "Thanh toán chưa hoàn tất"}</h1>
        {!result && !error ? <p className="mt-3 text-sm text-slate-600">Đang đối chiếu giao dịch với hệ thống PNTECH.</p> : null}
        {error ? <p className="mt-3 text-sm text-amber-800">Chưa thể tải kết quả. {authStatus === "authenticated" ? "Bạn có thể kiểm tra lại trong lịch sử đơn hàng." : "Vui lòng kiểm tra email xác nhận hoặc quay lại giỏ hàng."}</p> : null}
        {result?.valid && result.orderCode ? <p className="mt-3 text-sm text-slate-600">Mã đơn hàng: <strong>{result.orderCode}</strong></p> : null}
        {pending ? <p className="mt-3 text-sm text-slate-600">VNPay đã chuyển kết quả về. Hệ thống đang chờ xác nhận IPN; trạng thái đơn sẽ cập nhật tự động.</p> : null}
        {paid && !result?.requiresManualRefund ? <p className={`mt-3 rounded-lg border p-4 text-sm leading-6 ${result.confirmationEmailStatus === "FAILED" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-blue-100 bg-blue-50 text-slate-700"}`}>{result.confirmationEmailStatus === "SENT" ? "Email xác nhận đơn hàng đã được gửi đến địa chỉ email bạn đã cung cấp." : result.confirmationEmailStatus === "FAILED" ? "Thanh toán đã được xác nhận nhưng email xác nhận chưa gửi được. PNTECH sẽ kiểm tra và hỗ trợ bạn." : "Thanh toán đã được xác nhận. Email xác nhận đơn hàng đang được gửi đến địa chỉ email bạn đã cung cấp."}</p> : null}
        {result?.requiresManualRefund ? <p className="mt-3 rounded bg-amber-50 p-3 text-sm leading-6 text-amber-900">Giao dịch được ghi nhận sau khi đơn hết hạn hoặc đã hủy. PNTECH cần đối soát và xử lý hoàn tiền thủ công.</p> : null}
        {result?.note && !result.requiresManualRefund ? <p className="mt-3 text-sm text-slate-600">{result.note}</p> : null}
        {result && !result.valid ? <p className="mt-3 text-sm text-slate-600">Giao dịch không hợp lệ hoặc không tìm thấy. Nếu tài khoản ngân hàng đã bị trừ tiền, vui lòng liên hệ PNTECH và cung cấp mã giao dịch.</p> : null}
        {result?.valid && !result.success && !pending ? <p className="mt-3 text-sm text-slate-600">Giao dịch chưa thành công. {result.retryAvailable ? "Đơn cũ đã hủy; thao tác tiếp theo sẽ tạo đơn mới và kiểm tra lại giá, tồn kho cùng phí giao hàng." : "Bạn có thể kiểm tra đơn hàng hoặc tạo đơn mới."}</p> : null}
        {retryError ? <p role="alert" className="mt-3 rounded-[2px] border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{retryError}</p> : null}
        <div className="mt-6 flex flex-wrap justify-center gap-3">{authStatus === "authenticated" && result?.retryAvailable && result.paymentStatus === "FAILED" ? <button type="button" onClick={() => void retryPayment()} disabled={retrying} className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[2px] bg-vnx-primary px-5 py-3 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60">{retrying ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}{retrying ? "Đang tạo đơn mới…" : "Tạo đơn mới để thanh toán lại"}</button> : null}<Link href={authStatus === "authenticated" ? (paid && result?.orderCode ? `/tai-khoan/?tab=orders&orderCode=${encodeURIComponent(result.orderCode)}` : "/tai-khoan/?tab=orders") : "/gio-hang/"} className="rounded-[2px] border border-slate-300 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50">{authStatus === "authenticated" ? (paid ? "Xem đơn vừa mua" : "Xem đơn hàng") : "Quay lại giỏ hàng"}</Link><Link href="/san-pham/" className="rounded-[2px] border border-slate-300 px-5 py-3 text-sm font-bold text-slate-700">Tiếp tục mua sắm</Link></div>
      </section>
    </main>
  );
}
