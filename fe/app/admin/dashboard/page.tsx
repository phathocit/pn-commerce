"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, CheckCircle2, CircleDollarSign, ClipboardList, Clock3, MailWarning, MessageCircle, Package, RefreshCw, ShoppingBag, Star, Truck } from "lucide-react";
import { getAdminDashboardSummary, type AdminDashboardSummary } from "@/lib/api/admin-dashboard";
import { DailyOrdersChart, OrderStatusChart, RevenueChart } from "./dashboard-charts";
import { AdminScrollArea } from "../components/admin-scroll-area";
import { AdminChartLoadingSkeleton, AdminListLoadingRows } from "@/components/shared/route-skeletons";

const money = (value: string | number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(Number(value));
const orderStatus: Record<string, string> = { PENDING: "Chờ xác nhận", CONFIRMED: "Đã xác nhận", SHIPPING: "Đang giao", COMPLETED: "Hoàn tất", CANCELLED: "Đã hủy" };
const statusTone: Record<string, string> = { PENDING: "bg-amber-50 text-amber-700", CONFIRMED: "bg-blue-50 text-blue-700", SHIPPING: "bg-violet-50 text-violet-700", COMPLETED: "bg-emerald-50 text-emerald-700", CANCELLED: "bg-slate-100 text-slate-600" };

function isoDate(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function getPresetRange(preset: string) {
  const today = new Date();
  const to = isoDate(today);
  const fromDate = new Date(today);
  if (preset === "7d") fromDate.setDate(today.getDate() - 6);
  else if (preset === "30d") fromDate.setDate(today.getDate() - 29);
  else if (preset === "month") fromDate.setDate(1);
  return { from: isoDate(fromDate), to };
}

function AnimatedKpiValue({ value }: { value: string | number }) {
  const text = String(value);
  const match = /-?\d[\d.,]*/.exec(text);
  const target = match ? Number(match[0].replace(/\./g, "").replace(",", ".")) : Number.NaN;
  const [current, setCurrent] = useState(0);
  const previous = useRef<number | null>(null);

  useEffect(() => {
    if (!Number.isFinite(target)) return;
    const start = previous.current ?? 0;
    const startedAt = performance.now();
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1000;
    let frame = 0;
    const animate = (now: number) => {
      const progress = duration === 0 ? 1 : Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = start + (target - start) * eased;
      setCurrent(next);
      if (progress < 1) frame = requestAnimationFrame(animate);
      else previous.current = target;
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  if (!match || !Number.isFinite(target)) return <>{text}</>;
  const digits = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(Math.round(current));
  return <span aria-label={text} aria-live="off">{text.slice(0, match.index)}{digits}{text.slice((match.index ?? 0) + match[0].length)}</span>;
}

export default function AdminDashboardPage() {
  const initialRange = useMemo(() => getPresetRange("7d"), []);
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [preset, setPreset] = useState("7d");
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [reload, setReload] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try { setSummary(await getAdminDashboardSummary(from, to)); setError(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Không tải được bảng điều khiển."); }
    finally { setLoading(false); }
  }, [from, to]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load, reload]);
  useEffect(() => {
    const interval = window.setInterval(() => setReload((value) => value + 1), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const metrics = summary?.metrics;
  const alertCards = [
    { label: "Đơn chờ xác nhận", value: metrics?.pendingOrders, href: "/admin/orders?status=PENDING", icon: ShoppingBag, tone: "text-blue-700 bg-blue-50" },
    { label: "VNPay cần đối soát", value: metrics?.paymentChecks, href: "/admin/orders", icon: CircleDollarSign, tone: "text-amber-700 bg-amber-50" },
    { label: "Vận đơn cần xử lý", value: metrics?.shipmentIssues, href: "/admin/shipping", icon: Truck, tone: "text-rose-700 bg-rose-50" },
    { label: "Email gửi thất bại", value: metrics?.emailFailures, href: "/admin/orders?confirmationEmailStatus=FAILED", icon: MailWarning, tone: "text-orange-700 bg-orange-50" },
    { label: "Tồn kho thấp", value: metrics?.lowStockCount, href: "/admin/inventory?filter=low", icon: Package, tone: "text-red-700 bg-red-50" },
    { label: "Chat đang mở", value: metrics?.openConversations, href: "/admin/chat", icon: MessageCircle, tone: "text-violet-700 bg-violet-50" },
    { label: "Tư vấn mới", value: metrics?.consultationRequestsNew, href: "/admin/consultations", icon: ClipboardList, tone: "text-cyan-700 bg-cyan-50" },
    { label: "Đánh giá ≤ 3 sao", value: metrics?.lowRatingReviews, href: "/admin/product-reviews", icon: Star, tone: "text-rose-700 bg-rose-50" },
  ];
  const kpis = [
    { label: "Doanh thu đã thu", value: metrics ? money(metrics.paidRevenue) : "—", foot: "Thanh toán thành công · Không tính đơn hủy/hoàn tiền", trend: metrics ? trend(metrics.paidRevenue, metrics.previousRevenue) : null, icon: CircleDollarSign, color: "text-emerald-700 bg-emerald-50" },
    { label: "Đơn hàng mới", value: metrics?.orderCount ?? "—", foot: "So với cùng khoảng thời gian trước", trend: metrics ? trend(metrics.orderCount, metrics.previousOrderCount) : null, icon: ShoppingBag, color: "text-blue-700 bg-blue-50" },
    { label: "Giá trị đơn đã thanh toán TB", value: metrics ? money(metrics.averageOrderValue) : "—", foot: `${metrics?.paidOrderCount ?? 0} giao dịch đã thu tiền`, trend: null, icon: CircleDollarSign, color: "text-violet-700 bg-violet-50" },
    { label: "Đơn mới đã thanh toán", value: metrics ? `${metrics.paidOrderRate.toFixed(0)}%` : "—", foot: "Tỷ lệ đơn tạo trong kỳ đã thanh toán", trend: null, icon: CheckCircle2, color: "text-cyan-700 bg-cyan-50" },
  ];
  const statusRows = [...new Set([...Object.keys(orderStatus), ...Object.keys(summary?.orderStatusCounts ?? {})])]
    .map((status): [string, number] => [status, summary?.orderStatusCounts[status] ?? 0]);
  const statusTotal = statusRows.reduce((sum, [, count]) => sum + count, 0);

  function selectPreset(value: string) {
    setPreset(value);
    if (value !== "custom") { const range = getPresetRange(value); setFrom(range.from); setTo(range.to); }
  }

  return <section className="flex h-full min-h-0 w-full flex-col gap-3">
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Tổng quan kinh doanh</h1><p className="mt-1 text-xs text-slate-500 sm:text-sm">Theo dõi doanh thu, đơn hàng và các việc cần xử lý.</p></div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className="flex rounded-[2px] border border-slate-200 bg-white p-0.5">
          {[['7d', '7 ngày'], ['30d', '30 ngày'], ['month', 'Tháng này']].map(([value, label]) => <button key={value} type="button" onClick={() => selectPreset(value)} className={`cursor-pointer rounded-[2px] px-2.5 py-1.5 text-xs font-semibold transition-colors ${preset === value ? "bg-vnx-primary text-white" : "text-slate-600 hover:bg-slate-100"}`}>{label}</button>)}
          <button type="button" onClick={() => selectPreset("custom")} className={`cursor-pointer rounded-[2px] px-2.5 py-1.5 text-xs font-semibold transition-colors ${preset === "custom" ? "bg-vnx-primary text-white" : "text-slate-600 hover:bg-slate-100"}`}>Tùy chọn</button>
        </div>
        {preset === "custom" && <div className="flex items-center gap-1.5 text-xs"><input aria-label="Từ ngày" type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} className="h-8 rounded-[2px] border border-slate-300 px-2" /><span className="text-slate-400">–</span><input aria-label="Đến ngày" type="date" value={to} min={from} max={isoDate(new Date())} onChange={(event) => setTo(event.target.value)} className="h-8 rounded-[2px] border border-slate-300 px-2" /></div>}
        <button type="button" onClick={() => setReload((value) => value + 1)} disabled={loading} title="Làm mới" aria-label="Làm mới bảng điều khiển" className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[2px] border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /></button>
      </div>
    </div>

    {preset === "custom" && <p className="-mt-2 shrink-0 text-right text-xs text-slate-500">{from} → {to} · tối đa 90 ngày</p>}
    {error ? <div role="alert" className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-[2px] border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800"><span>{error}</span><button type="button" onClick={() => setReload((value) => value + 1)} className="cursor-pointer font-semibold underline">Thử lại</button></div> : null}

    <div className="grid shrink-0 gap-2 sm:grid-cols-2 2xl:grid-cols-4">
      {kpis.map(({ label, value, foot, trend: change, icon: Icon, color }) => <article key={label} className="rounded-[2px] border border-slate-200 bg-white px-3.5 py-3 shadow-sm shadow-slate-200/40">
        <div className="flex items-start justify-between gap-2"><span className="text-xs font-semibold text-slate-500">{label}</span><span className={`admin-accent-tile flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] ${color}`}><Icon className="h-4 w-4" /></span></div>
        <strong className="mt-1 block truncate text-xl font-bold tabular-nums text-slate-900"><AnimatedKpiValue value={value} /></strong>
        <div className="mt-1 flex min-h-4 items-center justify-between gap-1"><span className="truncate text-xs text-slate-500">{foot}</span>{change && <span className={`inline-flex shrink-0 items-center text-xs font-bold ${change.positive ? "text-emerald-700" : "text-rose-700"}`}>{change.positive ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{change.label}</span>}</div>
      </article>)}
    </div>

    <section aria-label="Việc cần xử lý" className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-8">
      {alertCards.map(({ label, value, href, icon: Icon, tone }) => <Link key={label} href={href} className="flex min-w-0 items-center gap-2 rounded-[2px] border border-slate-200 bg-white px-2.5 py-2 hover:border-slate-300 hover:bg-slate-50">
        <span className={`admin-accent-tile flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] ${tone}`}><Icon className="h-3.5 w-3.5" /></span><span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-600">{label}</span><strong className={`text-sm tabular-nums ${value ? "text-slate-900" : "text-slate-400"}`}>{summary ? value ?? 0 : "-"}</strong>
      </Link>)}
    </section>

    <div className="grid shrink-0 grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-4">
      <section className="dashboard-chart-card flex min-h-[230px] min-w-0 flex-col overflow-hidden rounded-[2px] border border-slate-200">
        <div className="shrink-0 border-b border-slate-100 px-3 py-2.5"><h2 className="text-xs font-bold text-slate-900">Doanh thu đã thu theo ngày</h2><p className="mt-0.5 truncate text-xs text-slate-500">Cộng giao dịch thành công theo ngày thanh toán · {money(metrics?.paidRevenue ?? 0)}</p></div>
        {loading && !summary ? <AdminChartLoadingSkeleton /> : <RevenueChart points={summary?.dailyRevenue ?? []} />}
      </section>
      <section className="dashboard-chart-card flex min-h-[230px] min-w-0 flex-col overflow-hidden rounded-[2px] border border-slate-200">
        <div className="shrink-0 border-b border-slate-100 px-3 py-2.5"><h2 className="text-xs font-bold text-slate-900">Đơn được tạo theo ngày</h2><p className="mt-0.5 text-xs text-slate-500">Đếm theo ngày tạo, gồm cả đơn đã hủy</p></div>
        {loading && !summary ? <AdminChartLoadingSkeleton /> : <DailyOrdersChart points={summary?.dailyOrders ?? []} />}
      </section>
      <section className="dashboard-chart-card flex min-h-[230px] min-w-0 flex-col overflow-hidden rounded-[2px] border border-slate-200">
        <div className="shrink-0 border-b border-slate-100 px-3 py-2.5"><h2 className="text-xs font-bold text-slate-900">Trạng thái hiện tại của đơn</h2><p className="mt-0.5 text-xs text-slate-500">Tỷ lệ trên {statusTotal} đơn tạo trong kỳ</p></div>
        <OrderStatusChart rows={statusRows} total={statusTotal} />
      </section>
      <section className="flex min-h-[230px] min-w-0 flex-col overflow-hidden rounded-[2px] border border-slate-200 bg-white">
        <div className="shrink-0 border-b border-slate-100 px-3 py-2.5"><h2 className="text-xs font-bold text-slate-900">Sản phẩm bán chạy</h2><p className="mt-0.5 text-xs text-slate-500">Đã thanh toán · theo kỳ</p></div>
        <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto px-3">{loading && !summary ? <AdminListLoadingRows rows={4} /> : null}{summary?.topProducts.map((product, index) => <li key={product.productId} className="flex items-center gap-1.5 py-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-blue-50 text-xs font-bold text-vnx-primary">{index + 1}</span><div className="min-w-0 flex-1"><Link href={`/${product.slug}/`} className="block truncate text-xs font-semibold text-slate-800 hover:text-vnx-primary">{product.productName}</Link><p className="mt-0.5 text-xs text-slate-500">{product.quantity} đã bán</p></div><strong className="shrink-0 text-xs text-slate-700">{money(product.revenue)}</strong></li>)}{summary && !summary.topProducts.length && <li className="py-5 text-center text-xs text-slate-500">Chưa có sản phẩm thanh toán trong kỳ.</li>}</ul>
      </section>
    </div>

    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto md:grid-cols-2 xl:grid-cols-4">
          <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[2px] border border-blue-200 bg-white shadow-sm shadow-blue-100/70">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-blue-100 bg-blue-50/70 px-3 py-2.5"><div><h2 className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900"><span className="h-2 w-2 rounded-full bg-vnx-primary" />Đơn hàng mới</h2><p className="mt-0.5 text-xs text-slate-600">Giao dịch gần nhất</p></div><Link href="/admin/orders" aria-label="Tất cả đơn hàng" className="inline-flex shrink-0 items-center text-xs font-semibold text-vnx-primary hover:underline"><ArrowRight className="h-3.5 w-3.5" /></Link></div>
            {loading && !summary ? <AdminScrollArea><ul><AdminListLoadingRows rows={4} /></ul></AdminScrollArea> : <AdminScrollArea><ul className="divide-y divide-slate-100">{summary?.recentOrders.map((order) => <li key={order.id} className="flex items-center justify-between gap-2 px-3 py-2"><div className="min-w-0"><Link href={`/admin/orders/${order.id}`} className="block truncate text-xs font-bold text-vnx-primary hover:underline">{order.orderCode} <span className="font-normal text-slate-600">· {order.receiverName}</span></Link><p className="mt-0.5 truncate text-xs text-slate-500">{new Date(order.createdAt).toLocaleString("vi-VN")} · {money(order.totalAmount)}</p></div><span className={`shrink-0 rounded-[2px] px-1.5 py-1 text-xs font-semibold ${statusTone[order.status] ?? "bg-slate-100 text-slate-600"}`}>{orderStatus[order.status] ?? order.status}</span></li>)}{summary && !summary.recentOrders.length && <li className="p-5 text-center text-xs text-slate-500">Chưa có đơn hàng.</li>}</ul></AdminScrollArea>}
          </section>
          <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[2px] border border-cyan-200 bg-white shadow-sm shadow-cyan-100/70">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-cyan-100 bg-cyan-50/70 px-3 py-2.5"><div><h2 className="text-xs font-bold text-slate-900">Yêu cầu tư vấn mới</h2><p className="mt-0.5 text-xs text-slate-600">Khách cần được liên hệ</p></div><Link href="/admin/consultations" aria-label="Tất cả yêu cầu tư vấn" className="inline-flex shrink-0 items-center text-xs font-semibold text-vnx-primary hover:underline"><ArrowRight className="h-3.5 w-3.5" /></Link></div>
            {loading && !summary ? <AdminScrollArea><ul><AdminListLoadingRows rows={4} /></ul></AdminScrollArea> : <AdminScrollArea><ul className="divide-y divide-slate-100">{summary?.recentConsultations.map((request) => <li key={request.id} className="flex items-center justify-between gap-2 px-3 py-2"><div className="min-w-0"><Link href={`/admin/consultations?id=${request.id}`} className="block truncate text-xs font-bold text-vnx-primary hover:underline">{request.name}</Link><p className="mt-0.5 truncate text-xs text-slate-500">{request.serviceName} · {new Date(request.createdAt).toLocaleString("vi-VN")}</p></div><span className={`shrink-0 rounded-[2px] px-1.5 py-1 text-xs font-semibold ${request.status === "NEW" ? "bg-cyan-50 text-cyan-800" : "bg-slate-100 text-slate-600"}`}>{request.status === "NEW" ? "Mới" : request.status === "IN_PROGRESS" ? "Đang xử lý" : request.status === "CONTACTED" ? "Đã liên hệ" : request.status === "COMPLETED" ? "Hoàn tất" : "Không phù hợp"}</span></li>)}{summary && !summary.recentConsultations.length && <li className="p-5 text-center text-xs text-slate-500">Chưa có yêu cầu tư vấn.</li>}</ul></AdminScrollArea>}
          </section>
        <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[2px] border border-rose-200 bg-white">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-rose-100 bg-rose-50/60 px-3.5 py-2"><div><h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900"><AlertTriangle className="h-4 w-4 text-rose-600"/>Đơn cần xử lý <span className="rounded-[2px] bg-rose-100 px-1.5 py-0.5 text-xs font-bold text-rose-700">{summary?.needsAttentionCount ?? 0}</span></h2><p className="mt-0.5 text-xs text-slate-600">Quá hạn xác nhận · thanh toán cần kiểm tra · vận đơn chậm</p></div><Link href="/admin/orders" className="shrink-0 text-xs font-semibold text-vnx-primary hover:underline">Quản lý đơn</Link></div>
          <AdminScrollArea><ul className="divide-y divide-slate-100">{summary?.needsAttentionOrders.map((order) => {
            const issueLabel = order.issue === "ORDER_PENDING" ? "Chờ xác nhận quá 15 phút" : order.issue === "PAYMENT_FAILED" ? "Thanh toán thất bại" : order.issue === "PAYMENT_PENDING" ? "VNPay chờ quá 30 phút" : `Vận đơn ${order.shipment?.provider ?? ""} chưa cập nhật quá 48 giờ`;
            const issueTone = order.issue === "PAYMENT_FAILED" ? "bg-rose-50 text-rose-700" : order.issue === "SHIPMENT_STALE" ? "bg-violet-50 text-violet-700" : "bg-amber-50 text-amber-800";
            const generatedAt = summary?.generatedAt ? new Date(summary.generatedAt).getTime() : new Date(order.issueAt).getTime();
            const ageHours = Math.max(0, Math.floor((generatedAt - new Date(order.issueAt).getTime()) / 3_600_000));
            const ageLabel = ageHours < 24 ? `${ageHours} giờ trước` : `${Math.floor(ageHours / 24)} ngày trước`;
            return <li key={order.id} className="flex items-center justify-between gap-2 px-3.5 py-2"><div className="min-w-0"><Link href={`/admin/orders/${order.id}`} className="block truncate text-xs font-bold text-vnx-primary hover:underline">{order.orderCode} <span className="font-normal text-slate-600">· {order.receiverName}</span></Link><span className={`mt-1 inline-flex max-w-full truncate rounded-[2px] px-1.5 py-0.5 text-xs font-semibold ${issueTone}`}>{issueLabel}</span></div><span className="shrink-0 text-xs text-slate-400">{ageLabel}</span></li>;
          })}{summary && !summary.needsAttentionOrders.length && <li className="p-4 text-center text-xs text-slate-500"><CheckCircle2 className="mx-auto mb-1 h-4 w-4 text-emerald-600"/>Không có đơn cần xử lý.</li>}{loading && !summary && <AdminListLoadingRows rows={4} />}</ul></AdminScrollArea>
        </section>

        <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[2px] border border-amber-200 bg-white">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-100 bg-amber-50/60 px-3.5 py-2"><div><h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900"><Package className="h-4 w-4 text-amber-700"/>Tồn kho cần bổ sung <span className="rounded-[2px] bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-800">{metrics?.lowStockCount ?? 0}</span></h2><p className="mt-0.5 text-xs text-slate-600">Tồn khả dụng ≤ {metrics?.lowStockThreshold ?? 5} · mức cảnh báo đã cấu hình</p></div><Link href="/admin/inventory?filter=low" className="shrink-0 text-xs font-semibold text-vnx-primary hover:underline">Mở tồn kho</Link></div>
          <AdminScrollArea><ul className="divide-y divide-slate-100">{summary?.lowStock.map((item) => <li key={item.variantId} className="flex items-center justify-between gap-2 px-3.5 py-2"><div className="min-w-0"><p className="truncate text-xs font-semibold text-slate-800">{item.productName}</p><p className="mt-0.5 text-xs text-slate-500">SKU: {item.sku || "Chưa có SKU"}</p></div><span className={`shrink-0 rounded-[2px] px-2 py-1 text-xs font-bold ${item.available <= 0 ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>{item.available <= 0 ? "Hết hàng" : `${item.available} còn lại`}</span></li>)}{summary && !summary.lowStock.length && <li className="p-4 text-center text-xs text-slate-500"><CheckCircle2 className="mx-auto mb-1 h-4 w-4 text-emerald-600"/>Tồn kho đang trên ngưỡng cảnh báo.</li>}{loading && !summary && <AdminListLoadingRows rows={4} />}</ul></AdminScrollArea>
        </section>
    </div>
    <div className="flex shrink-0 items-center justify-end gap-1.5 text-xs text-slate-400"><Clock3 className="h-3 w-3" />Tự cập nhật mỗi phút{summary?.generatedAt ? ` · Cập nhật lúc ${new Date(summary.generatedAt).toLocaleTimeString("vi-VN")}` : ""}</div>
  </section>;
}

function trend(current: number, previous: number) {
  if (!previous) return { positive: current >= previous, label: current ? "Mới phát sinh" : "0%" };
  const difference = ((current - previous) / previous) * 100;
  return { positive: difference >= 0, label: `${difference > 0 ? "+" : ""}${difference.toFixed(0)}%` };
}
