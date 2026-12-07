"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, LoaderCircle, Mail, Search } from "lucide-react";
import { ApiError } from "@/lib/http/api-error";
import { requestGuestOrderLookupCode, verifyGuestOrderLookupCode, type GuestOrderLookup } from "@/lib/api/guest-order-lookup";

const money = (value: string | number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(Number(value));
const statusLabels: Record<string, string> = { PENDING: "Chờ xác nhận", CONFIRMED: "Đã xác nhận", SHIPPING: "Đang giao", COMPLETED: "Hoàn tất", CANCELLED: "Đã hủy" };

export function GuestOrderLookupForm({ initialOrderCode = "" }: { initialOrderCode?: string }) {
  const [orderCode, setOrderCode] = useState(initialOrderCode);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [requested, setRequested] = useState(false);
  const [order, setOrder] = useState<GuestOrderLookup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendCode();
  }

  async function sendCode() {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await requestGuestOrderLookupCode(orderCode.trim(), email.trim());
      setNotice(result.message);
      setRequested(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Chưa gửi được mã xác minh. Vui lòng thử lại.");
    } finally { setBusy(false); }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      setOrder(await verifyGuestOrderLookupCode(orderCode.trim(), email.trim(), code.trim()));
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Không xác minh được đơn hàng. Vui lòng thử lại.");
    } finally { setBusy(false); }
  }

  return (
    <main className="min-h-[60vh] bg-slate-50 px-4 py-10 sm:py-14">
      <div className="mx-auto max-w-2xl">
        <Link href="/" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-vnx-primary hover:underline"><ArrowLeft className="h-4 w-4" />Trang chủ</Link>
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <h1 className="text-2xl font-black text-slate-900">Tra cứu đơn hàng</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">Nhập mã đơn và email đã dùng khi đặt hàng. Chúng tôi sẽ gửi mã xác minh đến email đó.</p>
          <p className="mt-3 text-sm leading-6 text-slate-600">Nếu bạn đã đăng nhập khi đặt hàng, hãy xem đơn trong <Link href="/tai-khoan/?tab=orders" className="font-semibold text-vnx-primary hover:underline">Lịch sử đơn hàng</Link>. Form này dành cho đơn đặt với tư cách khách vãng lai.</p>

          {!order ? <form onSubmit={requested ? verifyCode : requestCode} className="mt-6 space-y-4">
            <label className="block text-sm font-semibold text-slate-700">Mã đơn hàng<input required minLength={5} maxLength={40} autoComplete="off" value={orderCode} onChange={(event) => setOrderCode(event.target.value)} placeholder="Ví dụ: VNX-XXXXXXXX-XXXXXXXX" className="mt-1.5 h-11 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
            <label className="block text-sm font-semibold text-slate-700">Email nhận xác nhận đơn<input required type="email" maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="email@example.com" className="mt-1.5 h-11 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
            {requested ? <>
              <p className="flex items-start gap-2 rounded-[2px] border border-blue-100 bg-blue-50 p-3 text-sm leading-5 text-blue-900"><Mail className="mt-0.5 h-4 w-4 shrink-0" />{notice} Nếu chưa thấy email, vui lòng kiểm tra cả thư mục Spam/Thư rác.</p>
              <label className="block text-sm font-semibold text-slate-700">Mã xác minh<input required inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6 chữ số" className="mt-1.5 h-11 w-full rounded-[2px] border border-slate-300 px-3 font-normal tracking-[0.3em] outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
            </> : null}
            {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={busy} className="inline-flex h-11 items-center justify-center gap-2 rounded-[2px] bg-vnx-primary px-5 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:opacity-60">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : requested ? <CheckCircle2 className="h-4 w-4" /> : <Search className="h-4 w-4" />}{busy ? "Đang xử lý..." : requested ? "Xác minh và xem đơn" : "Gửi mã xác minh"}</button>
              {requested ? <><button type="button" onClick={() => void sendCode()} disabled={busy} className="h-11 rounded-[2px] border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">Gửi lại mã</button><button type="button" onClick={() => { setRequested(false); setCode(""); setNotice(""); setError(""); }} className="h-11 rounded-[2px] px-3 text-sm font-semibold text-slate-600 hover:underline">Đổi thông tin</button></> : null}
            </div>
          </form> : <div className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4"><div><p className="text-xs text-slate-500">Mã đơn hàng</p><p className="text-lg font-bold text-vnx-primary">{order.orderCode}</p></div><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">{statusLabels[order.status] ?? order.status}</span></div>
            {order.status === "CANCELLED" ? <p className="mt-4 rounded border border-rose-100 bg-rose-50 p-3 text-sm text-rose-800"><strong>Lý do hủy:</strong> {order.cancelNote || "Đơn hàng đã được hủy."}</p> : null}
            <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2"><div><p className="text-xs text-slate-500">Ngày đặt</p><p className="mt-1 font-medium">{new Date(order.createdAt).toLocaleString("vi-VN")}</p></div><div><p className="text-xs text-slate-500">Thanh toán</p><p className="mt-1 font-medium">{order.payment?.method === "VNPAY" ? "VNPay" : "Thanh toán khi nhận hàng"} · {order.payment?.status === "PAID" ? "Đã thanh toán" : "Chưa thanh toán"}</p></div><div className="sm:col-span-2"><p className="text-xs text-slate-500">Địa chỉ giao hàng</p><p className="mt-1 font-medium">{order.shippingAddress}</p></div></div>
            <div className="mt-5 border-t border-slate-100 pt-4"><h2 className="font-bold text-slate-900">Sản phẩm</h2><div className="mt-2 divide-y divide-slate-100">{order.items.map((item) => <div key={item.id} className="flex justify-between gap-4 py-3 text-sm"><div>{item.productSnapshot.pcBuild ? <p className="mb-1 text-xs font-bold text-vnx-primary">Bộ PC: {item.productSnapshot.pcBuild.name}</p> : null}<p className="font-semibold">{item.productSnapshot.productName ?? "Sản phẩm"}</p>{item.productSnapshot.variantOptions?.length ? <p className="mt-1 text-xs text-slate-500">{item.productSnapshot.variantOptions.map((option) => `${option.name}: ${option.value}`).join(" · ")}</p> : null}<p className="mt-1 text-xs text-slate-500">Số lượng: {item.quantity}</p></div><p className="shrink-0 font-semibold">{money(item.subtotal)}</p></div>)}</div></div>
            <div className="ml-auto mt-4 grid max-w-xs grid-cols-2 gap-y-2 text-right text-sm"><span className="text-slate-500">Tiền hàng</span><span>{money(order.subtotal)}</span><span className="text-slate-500">VAT sản phẩm</span><span>{money(order.vatAmount)}</span><span className="text-slate-500">Phí giao hàng</span><span>{order.requiresShippingConfirmation ? "Chờ xác nhận" : money(order.shippingFee)}</span><strong className="border-t border-slate-200 pt-2 text-slate-900">{order.requiresShippingConfirmation ? "Tạm tính" : "Tổng cộng"}</strong><strong className="border-t border-slate-200 pt-2 text-slate-900">{money(order.totalAmount)}</strong></div>
            {order.requiresShippingConfirmation ? <p className="mt-4 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Nhân viên PNTECH sẽ liên hệ để xác nhận phí giao hàng và tổng tiền COD.</p> : null}
            <button type="button" onClick={() => { setOrder(null); setRequested(false); setCode(""); setNotice(""); }} className="mt-5 text-sm font-semibold text-vnx-primary hover:underline">Tra cứu đơn khác</button>
          </div>}
        </section>
      </div>
    </main>
  );
}
