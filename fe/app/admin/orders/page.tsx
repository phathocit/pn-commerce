"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { io, type Socket } from "socket.io-client";
import { Radio, Search, RefreshCw, X } from "lucide-react";
import { getAdminOrders, type AdminOrder, type AdminOrderListResponse, type OrderStatus } from "@/lib/api/admin-orders";
import { ensureAuthenticated } from "@/features/auth/services/auth-session.controller";
import { AdminPagination } from "../components/admin-list-controls";
import { AdminScrollArea } from "../components/admin-scroll-area";
import { AdminResultSummary } from "../components/admin-result-summary";
import { AdminAnimatedCount } from "../components/admin-animated-count";
import { AdminTableLoadingRows } from "@/components/shared/route-skeletons";

const statusNames: Record<OrderStatus, string> = { PENDING: "Chờ xác nhận", CONFIRMED: "Đã xác nhận", SHIPPING: "Đang giao", COMPLETED: "Hoàn tất", CANCELLED: "Đã hủy" };
const statusStyles: Record<OrderStatus, string> = {
  PENDING: "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200",
  CONFIRMED: "bg-blue-50 text-blue-800 ring-1 ring-inset ring-blue-200",
  SHIPPING: "bg-violet-50 text-violet-800 ring-1 ring-inset ring-violet-200",
  COMPLETED: "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200",
  CANCELLED: "bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-200",
};
const statusCardStyles: Record<OrderStatus, string> = {
  PENDING: "border-amber-200 bg-amber-50/70 text-amber-900",
  CONFIRMED: "border-blue-200 bg-blue-50/70 text-blue-900",
  SHIPPING: "border-violet-200 bg-violet-50/70 text-violet-900",
  COMPLETED: "border-emerald-200 bg-emerald-50/70 text-emerald-900",
  CANCELLED: "border-rose-200 bg-rose-50/70 text-rose-900",
};
const money = (value: string | number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(Number(value));
const paymentNames: Record<string, string> = { COD: "Thanh toán khi nhận hàng", VNPAY: "VNPay" };
const shippingNames: Record<string, string> = { GHN: "GHN", AHAMOVE: "Ahamove", MANUAL: "Chờ chọn cách giao" };

export default function AdminOrdersPage() {
  const searchParams = useSearchParams();
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusSummary, setStatusSummary] = useState<AdminOrderListResponse["meta"]["summary"]>({ PENDING: 0, CONFIRMED: 0, SHIPPING: 0, COMPLETED: 0, CANCELLED: 0 });
  const requestedStatus = searchParams.get("status") ?? "";
  const requestedEmailStatus = searchParams.get("confirmationEmailStatus") ?? "";
  const [status, setStatus] = useState(() => requestedStatus in statusNames ? requestedStatus : "");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [confirmationEmailStatus, setConfirmationEmailStatus] = useState(() => ["PENDING", "SENDING", "SENT", "FAILED", "SKIPPED"].includes(requestedEmailStatus) ? requestedEmailStatus : "");
  const [shippingProvider, setShippingProvider] = useState("");
  const [shipmentState, setShipmentState] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const hasFilters = Boolean(query || status || paymentMethod || paymentStatus || confirmationEmailStatus || shippingProvider || shipmentState || dateFrom || dateTo);
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 450);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    let active = true;
    getAdminOrders({ page, status, q: query, paymentMethod, paymentStatus, confirmationEmailStatus,
      shippingProvider: ["GHN", "AHAMOVE"].includes(shippingProvider) ? shippingProvider : "",
      shippingFulfillmentMode: ["PENDING_PROVIDER", "MANUAL_EXTERNAL"].includes(shippingProvider) ? shippingProvider : "",
      shipmentState, dateFrom, dateTo })
      .then((result) => { if (active) { setOrders(result.data); setTotalPages(Math.max(1, result.meta.totalPages)); setStatusSummary(result.meta.summary); setError(""); } })
      .catch((reason: Error) => { if (active) setError(reason.message || "Không tải được đơn hàng."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, status, query, paymentMethod, paymentStatus, confirmationEmailStatus, shippingProvider, shipmentState, dateFrom, dateTo, reload]);
  useEffect(() => {
    let active = true;
    let socket: Socket | null = null;
    void ensureAuthenticated().then((auth) => {
      if (!active || auth.status !== "authenticated" || !auth.accessToken) return;
      const socketUrl = process.env.NEXT_PUBLIC_CHAT_SOCKET_URL || window.location.origin;
      socket = io(`${socketUrl}/chat`, { path: "/socket.io", auth: { token: auth.accessToken }, transports: ["websocket", "polling"] });
      socket.on("connect", () => { setRealtimeConnected(true); setLoading(true); setReload((n) => n + 1); });
      socket.on("disconnect", () => setRealtimeConnected(false));
      socket.on("logistics:shipment", () => { setLoading(true); setReload((n) => n + 1); });
    });
    return () => { active = false; socket?.disconnect(); setRealtimeConnected(false); };
  }, []);
  return (
    <section className="flex h-full min-h-0 w-full flex-col gap-4">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-bold text-slate-900">Quản lý đơn hàng</h1><span className={`inline-flex items-center gap-1 rounded-[2px] px-2 py-1 text-xs font-semibold ${realtimeConnected ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}><Radio className="h-3.5 w-3.5"/>{realtimeConnected ? "Cập nhật trực tiếp" : "Đang kết nối realtime…"}</span></div><p className="mt-1 text-sm text-slate-500">Đơn COD, giao hàng và trạng thái xử lý.</p></div><button type="button" onClick={() => { setLoading(true); setReload((n) => n + 1); }} aria-label="Làm mới danh sách" title="Làm mới" className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-[2px] border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50" disabled={loading}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /></button></div>
      <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5" aria-label="Tổng quan trạng thái đơn hàng">{(Object.keys(statusNames) as OrderStatus[]).map((value) => <button key={value} type="button" onClick={() => { setStatus((current) => current === value ? "" : value); setPage(1); }} aria-pressed={status === value} className={`rounded-[2px] border p-3 text-left transition-colors hover:brightness-[0.98] ${statusCardStyles[value]} ${status === value ? "ring-2 ring-vnx-primary ring-offset-1" : ""}`}><span className="block text-xs font-semibold">{statusNames[value]}</span><span className="mt-1 block text-xl font-bold tabular-nums">{loading ? "—" : <AdminAnimatedCount value={statusSummary[value]} />}</span></button>)}</div>
      <div className="flex shrink-0 flex-col gap-2 rounded-[2px] border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap gap-2">
          <label className="relative flex min-w-[260px] flex-1"><Search aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Mã đơn, mã vận đơn, người nhận, email, điện thoại" className="h-10 min-w-0 w-full rounded-[2px] border border-slate-300 pl-9 pr-3 text-sm" /></label>
          <select aria-label="Lọc trạng thái đơn hàng" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} className="h-10 min-w-[180px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Tất cả trạng thái đơn</option>{Object.entries(statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <select aria-label="Lọc phương thức thanh toán" value={paymentMethod} onChange={(e) => { setPage(1); setPaymentMethod(e.target.value); }} className="h-10 min-w-[170px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Tất cả thanh toán</option><option value="COD">COD</option><option value="VNPAY">VNPay</option><option value="MOMO">MoMo</option><option value="BANK_TRANSFER">Chuyển khoản</option></select>
          <select aria-label="Lọc trạng thái thanh toán" value={paymentStatus} onChange={(e) => { setPage(1); setPaymentStatus(e.target.value); }} className="h-10 min-w-[175px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Mọi trạng thái thanh toán</option><option value="PENDING">Chờ thanh toán</option><option value="PAID">Đã thanh toán</option><option value="FAILED">Thanh toán thất bại</option><option value="REFUNDED">Đã hoàn tiền</option></select>
          <select aria-label="Lọc email xác nhận đơn" value={confirmationEmailStatus} onChange={(e) => { setPage(1); setConfirmationEmailStatus(e.target.value); }} className="h-10 min-w-[185px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Mọi trạng thái email</option><option value="FAILED">Gửi xác nhận thất bại</option><option value="PENDING">Đang chờ gửi</option><option value="SENDING">Đang gửi</option><option value="SENT">Đã gửi</option><option value="SKIPPED">Đã bỏ qua</option></select>
          <select aria-label="Lọc hình thức giao hàng" value={shippingProvider} onChange={(e) => { setPage(1); setShippingProvider(e.target.value); }} className="h-10 min-w-[180px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Tất cả hình thức giao</option><option value="GHN">GHN</option><option value="AHAMOVE">Ahamove</option><option value="PENDING_PROVIDER">Chờ chọn cách giao</option><option value="MANUAL_EXTERNAL">Giao ngoài hệ thống</option></select>
          <select aria-label="Lọc tình trạng vận đơn" value={shipmentState} onChange={(e) => { setPage(1); setShipmentState(e.target.value); }} className="h-10 min-w-[170px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Mọi tình trạng vận đơn</option><option value="MISSING">Chưa có mã vận đơn</option><option value="CREATED">Đã có mã vận đơn</option></select>
        </div>
        <div className="order-first flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-3"><span className="text-xs font-semibold text-slate-600">Ngày tạo đơn</span><label className="flex h-10 items-center gap-2 text-xs text-slate-500">Từ<input aria-label="Ngày tạo từ" type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => { setPage(1); setDateFrom(e.target.value); }} className="h-10 rounded-[2px] border border-slate-300 px-2 text-sm text-slate-800 outline-none" /></label><label className="flex h-10 items-center gap-2 text-xs text-slate-500">Đến<input aria-label="Ngày tạo đến" type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => { setPage(1); setDateTo(e.target.value); }} className="h-10 rounded-[2px] border border-slate-300 px-2 text-sm text-slate-800 outline-none" /></label></div>
          {hasFilters && <button type="button" onClick={() => { setSearch(""); setQuery(""); setStatus(""); setPaymentMethod(""); setPaymentStatus(""); setConfirmationEmailStatus(""); setShippingProvider(""); setShipmentState(""); setDateFrom(""); setDateTo(""); setPage(1); }} className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[2px] px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100"><X className="h-4 w-4" />Xóa bộ lọc</button>}
        </div>
        {confirmationEmailStatus === "FAILED" ? <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-900"><span><strong>Đơn có email xác nhận gửi thất bại.</strong> Mở chi tiết đơn để xem lỗi trong dòng thời gian.</span><button type="button" onClick={() => { setConfirmationEmailStatus(""); setPage(1); }} className="cursor-pointer rounded-[2px] px-2 py-1 text-xs font-semibold text-orange-900 hover:bg-orange-100">Bỏ lọc</button></div> : null}
        <AdminResultSummary count={orders.length} itemLabel="đơn hàng" loading={loading} query={query} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[2px] border border-slate-200 bg-white"><AdminScrollArea><table className="w-full min-w-[1160px] text-left text-sm"><thead className="sticky top-0 z-[1] bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Mã đơn</th><th className="px-4 py-3">Người nhận</th><th className="px-4 py-3">Ngày tạo</th><th className="px-4 py-3">Sản phẩm</th><th className="px-4 py-3">Tổng tiền</th><th className="px-4 py-3">Vận chuyển</th><th className="px-4 py-3">Thanh toán</th><th className="px-4 py-3">Email xác nhận</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3" /></tr></thead><tbody className="divide-y divide-slate-100">
        {loading ? <AdminTableLoadingRows columns={10} rows={6} /> : null}
        {!loading && error ? <tr><td colSpan={10} className="p-8 text-center text-red-700">{error}</td></tr> : null}
        {!loading && !error && orders.length === 0 ? <tr><td colSpan={10} className="p-8 text-center text-slate-500">Chưa có đơn hàng phù hợp.</td></tr> : null}
        {!loading && !error && orders.map((order) => <tr key={order.id} className="hover:bg-slate-50"><td className="px-4 py-3 font-bold text-vnx-primary"><Link href={`/admin/orders/${order.id}`} className="cursor-pointer rounded-[2px] outline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-vnx-primary">{order.orderCode}</Link>{!order.user ? <span className="ml-2 inline-flex rounded-[2px] bg-slate-100 px-2 py-0.5 align-middle text-xs font-bold text-slate-700 ring-1 ring-inset ring-slate-200">Khách vãng lai</span> : null}{order.invoiceRequested ? <span className="mt-1 block w-fit rounded-[2px] bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800 ring-1 ring-inset ring-amber-200">Chờ xử lý hóa đơn</span> : null}{order.requiresShippingConfirmation ? <span className="mt-1 block w-fit rounded-[2px] bg-rose-50 px-2 py-1 text-xs font-bold text-rose-700 ring-1 ring-inset ring-rose-200">Cần gọi gấp</span> : null}</td><td className="px-4 py-3"><div className="font-semibold text-slate-900">{order.receiverName}</div><div className="text-xs text-slate-500">{order.receiverPhone}</div></td><td className="px-4 py-3 text-slate-600">{new Date(order.createdAt).toLocaleString("vi-VN")}</td><td className="px-4 py-3">{order._count?.items ?? "—"}</td><td className="px-4 py-3 font-semibold">{money(order.totalAmount)}{order.requiresShippingConfirmation ? <div className="text-xs font-normal text-amber-700">Chưa gồm phí giao</div> : null}</td><td className="px-4 py-3"><Link href={`/admin/shipping?q=${encodeURIComponent(order.orderCode)}`} aria-label={`Mở vận đơn của đơn ${order.orderCode}`} title={`Mở vận đơn của đơn ${order.orderCode}`} className="text-vnx-primary hover:underline focus-visible:rounded-[2px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-vnx-primary">{order.shippingFulfillmentMode === "MANUAL_EXTERNAL" ? order.shipment?.providerName || "Giao ngoài hệ thống" : order.shippingFulfillmentMode === "PENDING_PROVIDER" ? "Chờ chọn cách giao" : shippingNames[order.shippingProvider ?? order.shipment?.provider ?? ""] ?? "Chưa chọn"}</Link></td><td className="px-4 py-3 text-slate-700">{paymentNames[order.payment?.method ?? ""] ?? order.payment?.method ?? "—"}</td><td className="px-4 py-3"><span className={`inline-flex rounded-[2px] px-2 py-1 text-xs font-semibold ${order.confirmationEmail?.status === "FAILED" ? "bg-rose-50 text-rose-700" : order.confirmationEmail?.status === "SENT" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{order.confirmationEmail?.status === "FAILED" ? "Gửi thất bại" : order.confirmationEmail?.status === "SENT" ? "Đã gửi" : order.confirmationEmail ? "Đang xử lý" : "Chưa có"}</span>{order.confirmationEmail?.status === "FAILED" ? <div className="mt-1 text-xs text-slate-500">{order.confirmationEmail.attempts} lần thử</div> : null}</td><td className="px-4 py-3"><span className={`inline-flex rounded-[2px] px-2.5 py-1 text-xs font-bold ${statusStyles[order.status]}`}>{statusNames[order.status] ?? order.status}</span></td><td className="px-4 py-3"><Link href={`/admin/orders/${order.id}`} className="font-semibold text-vnx-primary hover:underline">Chi tiết</Link></td></tr>)}
      </tbody></table></AdminScrollArea><AdminPagination page={page} pages={totalPages} onPageChange={setPage}/></div>
    </section>
  );
}
