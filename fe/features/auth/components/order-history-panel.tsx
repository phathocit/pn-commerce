"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { AlertCircle, CalendarDays, ChevronDown, ChevronUp, CreditCard, LoaderCircle, Printer, RefreshCw, RotateCcw, Search, ShoppingBag, X } from "lucide-react";
import { getMyOrder, getMyOrders, retryVnpayPayment, type MyOrder, type MyOrderDetail } from "@/lib/api/my-orders";
import { resolveCartItemsApi, type CartResolvedItem } from "@/lib/api/cart";
import type { OrderStatus } from "@/lib/api/admin-orders";
import { useCartStore, type CartProduct } from "@/store/use-cart-store";

type ReorderLine = {
  orderItemId: string;
  variantId: string;
  quantity: number;
  oldUnitPrice: number;
  productName: string;
  variantOptions?: Array<{ name: string; value: string }>;
  pcBuild?: { id: string; name: string };
  resolved: CartResolvedItem;
  existingLineId?: string;
  existingQuantity?: number;
};

const statusLabels: Record<OrderStatus, string> = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  SHIPPING: "Đang giao",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
};

const statusStyles: Record<OrderStatus, string> = {
  PENDING: "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200",
  CONFIRMED: "bg-blue-50 text-blue-800 ring-1 ring-inset ring-blue-200",
  SHIPPING: "bg-violet-50 text-violet-800 ring-1 ring-inset ring-violet-200",
  COMPLETED: "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200",
  CANCELLED: "bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-200",
};

const money = (value: string | number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(Number(value));

function paymentLabel(method?: string) {
  if (method === "VNPAY") return "Thanh toán qua VNPay";
  if (method === "COD") return "Thanh toán khi nhận hàng";
  return "Chưa xác định phương thức thanh toán";
}

export function OrderHistoryPanel({ initialOrderId, initialOrderCode }: { initialOrderId?: string; initialOrderCode?: string }) {
  const router = useRouter();
  const syncCart = useCartStore((state) => state.syncWithServer);
  const addCartItem = useCartStore((state) => state.addItem);
  const updateCartQuantity = useCartStore((state) => state.updateQuantity);
  const [orders, setOrders] = useState<MyOrder[]>([]);
  const [statusSummary, setStatusSummary] = useState<Record<OrderStatus, number>>({ PENDING: 0, CONFIRMED: 0, SHIPPING: 0, COMPLETED: 0, CANCELLED: 0 });
  const [search, setSearch] = useState(initialOrderCode ?? "");
  const [searchQuery, setSearchQuery] = useState(initialOrderCode ?? "");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [showDateFilters, setShowDateFilters] = useState(false);
  const [dateQuery, setDateQuery] = useState({ from: "", to: "" });
  const [status, setStatus] = useState<OrderStatus | "">("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [pageLimit, setPageLimit] = useState(20);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<MyOrderDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [retryingPaymentOrderId, setRetryingPaymentOrderId] = useState<string | null>(null);
  const [retryPaymentError, setRetryPaymentError] = useState("");
  const [reorderingOrderId, setReorderingOrderId] = useState<string | null>(null);
  const [reorderOrder, setReorderOrder] = useState<MyOrderDetail | null>(null);
  const [reorderLines, setReorderLines] = useState<ReorderLine[]>([]);
  const [reorderLoading, setReorderLoading] = useState(false);
  const [reorderSaving, setReorderSaving] = useState(false);
  const [reorderError, setReorderError] = useState("");
  const [reorderResults, setReorderResults] = useState<string[] | null>(null);
  const [printPortal, setPrintPortal] = useState<HTMLElement | null>(null);
  const autoOpenedOrderId = useRef<string | null>(null);
  const printLogoRef = useRef<HTMLImageElement>(null);

  useEffect(() => setPrintPortal(document.body), []);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    getMyOrders(page, searchQuery, dateQuery.from, dateQuery.to, status)
      .then((result) => {
        setOrders(result.data);
        setTotalPages(Math.max(1, result.meta.totalPages));
        setPageLimit(result.meta.limit);
        setStatusSummary(result.meta.statusSummary);
      })
      .catch((reason: Error) => setError(reason.message || "Không tải được lịch sử đơn hàng."))
      .finally(() => setLoading(false));
  }, [page, searchQuery, dateQuery, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(search.trim());
      setDateQuery({ from: fromDate, to: toDate });
      setPage(1);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [search, fromDate, toDate]);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    const target = initialOrderId
      ? orders.find((order) => order.id === initialOrderId)
      : initialOrderCode
        ? orders.find((order) => order.orderCode === initialOrderCode)
        : undefined;
    const targetKey = initialOrderId ?? initialOrderCode;
    if (!target || !targetKey || loading || error || autoOpenedOrderId.current === targetKey) return;
    autoOpenedOrderId.current = targetKey;
    setSelectedOrderId(target.id);
    setSelectedOrder(null);
    setDetailError("");
    setDetailLoading(true);
    getMyOrder(target.id)
      .then(setSelectedOrder)
      .catch((reason: Error) => setDetailError(reason.message || "Không tải được chi tiết đơn hàng."))
      .finally(() => setDetailLoading(false));
  }, [initialOrderId, initialOrderCode, loading, error, orders]);

  async function toggleDetails(orderId: string) {
    if (selectedOrderId === orderId) {
      setSelectedOrderId(null);
      setSelectedOrder(null);
      setDetailError("");
      return;
    }
    setSelectedOrderId(orderId);
    setSelectedOrder(null);
    setDetailError("");
    setDetailLoading(true);
    try {
      setSelectedOrder(await getMyOrder(orderId));
    } catch (reason) {
      setDetailError(reason instanceof Error ? reason.message : "Không tải được chi tiết đơn hàng.");
    } finally {
      setDetailLoading(false);
    }
  }

  async function retryPayment(orderId: string) {
    if (retryingPaymentOrderId) return;
    setRetryingPaymentOrderId(orderId);
    setRetryPaymentError("");
    try {
      const result = await retryVnpayPayment(orderId);
      if (!result.paymentUrl) throw new Error("Không tạo được liên kết thanh toán mới. Vui lòng tải lại đơn hàng.");
      window.location.assign(result.paymentUrl);
    } catch (cause) {
      setRetryPaymentError(cause instanceof Error ? cause.message : "Chưa thể tạo thanh toán mới. Vui lòng thử lại.");
    } finally {
      setRetryingPaymentOrderId(null);
    }
  }

  async function openReorder(order: MyOrder) {
    if (reorderingOrderId || reorderLoading || reorderSaving) return;
    setReorderingOrderId(order.id);
    try {
      const detail = selectedOrder?.id === order.id ? selectedOrder : await getMyOrder(order.id);
      await previewReorder(detail);
    } catch (cause) {
      setSelectedOrderId(order.id);
      setSelectedOrder(null);
      setDetailError(cause instanceof Error ? cause.message : "Không tải được chi tiết đơn hàng.");
    } finally {
      setReorderingOrderId(null);
    }
  }

  async function previewReorder(order: MyOrderDetail) {
    setReorderOrder(order);
    setReorderLines([]);
    setReorderResults(null);
    setReorderError("");
    setReorderLoading(true);
    try {
      await syncCart();
      const cart = useCartStore.getState();
      if (cart.syncStatus !== "ready") {
        throw new Error(cart.syncError || "Không thể đồng bộ giỏ hàng. Vui lòng thử lại.");
      }

      const resolved = await resolveCartItemsApi(order.items.map((item) => ({
        variantId: item.variantId,
        quantity: item.quantity,
      })));
      setReorderLines(order.items.map((item, index) => {
        const current = resolved.items[index];
        if (!current) throw new Error("Không nhận đủ thông tin sản phẩm để dựng lại giỏ hàng.");
        const pcBuild = item.productSnapshot.pcBuild;
        const existing = cart.items.find((cartItem) =>
          cartItem.product.variantId === item.variantId &&
          (cartItem.pcBuild?.id ?? null) === (pcBuild?.id ?? null),
        );
        return {
          orderItemId: item.id,
          variantId: item.variantId,
          quantity: item.quantity,
          oldUnitPrice: Number(item.unitPrice),
          productName: item.productSnapshot.productName ?? "Sản phẩm",
          variantOptions: item.productSnapshot.variantOptions,
          pcBuild,
          resolved: current,
          existingLineId: existing?.lineId,
          existingQuantity: existing?.quantity,
        };
      }));
    } catch (cause) {
      setReorderError(cause instanceof Error ? cause.message : "Không thể kiểm tra sản phẩm của đơn hàng.");
    } finally {
      setReorderLoading(false);
    }
  }

  async function confirmReorder() {
    if (reorderSaving || !reorderOrder) return;
    setReorderSaving(true);
    setReorderError("");
    const results: string[] = [];
    try {
      await syncCart();
      const cart = useCartStore.getState();
      if (cart.syncStatus !== "ready") {
        throw new Error(cart.syncError || "Không thể đồng bộ giỏ hàng. Vui lòng thử lại.");
      }
      const latest = await resolveCartItemsApi(reorderLines.map((line) => ({
        variantId: line.variantId,
        quantity: line.quantity,
      })));
      const currentLines = reorderLines.map((line, index) => {
        const resolved = latest.items[index];
        if (!resolved) throw new Error("Không nhận đủ thông tin sản phẩm để cập nhật giỏ hàng.");
        const existing = cart.items.find((cartItem) =>
          cartItem.product.variantId === line.variantId &&
          (cartItem.pcBuild?.id ?? null) === (line.pcBuild?.id ?? null),
        );
        return { ...line, resolved, existingLineId: existing?.lineId, existingQuantity: existing?.quantity };
      });
      const previewChanged = currentLines.some((line, index) => {
        const previous = reorderLines[index];
        return line.resolved.price !== previous.resolved.price ||
          line.resolved.purchasable !== previous.resolved.purchasable ||
          line.resolved.reason !== previous.resolved.reason ||
          line.resolved.productName !== previous.resolved.productName ||
          line.resolved.variantName !== previous.resolved.variantName ||
          line.existingLineId !== previous.existingLineId ||
          line.existingQuantity !== previous.existingQuantity;
      });
      if (previewChanged) {
        setReorderLines(currentLines);
        setReorderError("Giá, tình trạng hàng hoặc giỏ hàng vừa thay đổi. Vui lòng kiểm tra lại rồi xác nhận.");
        return;
      }

      for (const line of reorderLines) {
        const name = line.resolved.productName || line.productName;
        if (!line.resolved.purchasable || line.resolved.price == null) {
          results.push(`${name}: ${line.resolved.message || "Hiện không thể mua đúng số lượng trong đơn cũ."} Giỏ hàng được giữ nguyên.`);
          continue;
        }
        if (line.existingLineId && line.existingQuantity === line.quantity) {
          results.push(`${name}: đã có đúng số lượng trong giỏ, giữ nguyên.`);
          continue;
        }

        const result = line.existingLineId
          ? await updateCartQuantity(line.existingLineId, line.quantity)
          : await addCartItem({
              id: line.resolved.productId ?? line.variantId,
              variantId: line.variantId,
              name: line.resolved.productName,
              slug: line.resolved.productSlug ?? "",
              imageUrl: line.resolved.imageUrl,
              price: line.resolved.price,
              sku: line.resolved.sku,
              variantName: line.resolved.variantName,
            } satisfies CartProduct, line.quantity, { pcBuild: line.pcBuild });

        results.push(result.success
          ? `${name}: ${line.existingLineId ? "đã cập nhật" : "đã thêm vào giỏ"} với số lượng ${line.quantity}.`
          : `${name}: chưa cập nhật được. ${result.message || "Vui lòng thử lại."}`);
      }
      setReorderResults(results);
    } catch (cause) {
      setReorderError(cause instanceof Error ? cause.message : "Không cập nhật được giỏ hàng. Vui lòng thử lại.");
    } finally {
      setReorderSaving(false);
    }
  }

  async function printOrder() {
    if (!selectedOrder) return;
    try {
      await printLogoRef.current?.decode();
    } catch {
      // Continue printing the order details if the logo cannot be decoded.
    }
    window.print();
  }

  return (
    <>
    <section aria-labelledby="order-history-heading">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 sm:mb-5 sm:gap-3 sm:pb-4">
        <div>
          <h2 id="order-history-heading" className="text-lg font-bold tracking-tight text-vnx-navy sm:text-xl">Lịch sử đơn hàng</h2>
          <p className="mt-1 text-xs text-slate-500">Theo dõi các đơn hàng bạn đã đặt tại PNTECH.</p>
        </div>
        <button type="button" onClick={load} disabled={loading} className="hidden h-9 items-center gap-2 rounded border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:inline-flex">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Làm mới
        </button>
      </div>

      <div className="mb-3 grid items-end gap-2 sm:mb-4 sm:grid-cols-2 sm:gap-3 lg:grid-cols-[minmax(0,1fr)_190px_190px]">
      <div className="col-span-full flex items-end gap-2 sm:contents">
        <label className="block min-w-0 flex-1 text-xs font-medium text-slate-600">
          <span className="mb-1 block">Từ khóa</span>
          <span className="relative block">
            <Search aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(event) => { setSearch(event.target.value); setSelectedOrderId(null); setSelectedOrder(null); }} placeholder="Mã đơn, tên sản phẩm hoặc SKU" className="h-10 w-full rounded-[2px] border border-slate-300 bg-white pl-9 pr-3 text-sm font-normal text-slate-800 outline-none placeholder:text-slate-400 focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" />
          </span>
        </label>
        <button
          type="button"
          aria-label="Làm mới danh sách đơn hàng"
          title="Làm mới"
          onClick={load}
          disabled={loading}
          className="mb-0 inline-grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-[2px] border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-50 sm:hidden"
        >
          <RefreshCw aria-hidden="true" className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>
      <button
        type="button"
        aria-expanded={showDateFilters}
        onClick={() => setShowDateFilters((visible) => !visible)}
        className="inline-flex h-10 cursor-pointer items-center justify-between gap-2 rounded-[2px] border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 sm:hidden"
      >
        <span className="inline-flex items-center gap-2"><CalendarDays aria-hidden="true" className="h-4 w-4 text-vnx-primary" />Lọc theo ngày</span>
        {showDateFilters ? <ChevronUp aria-hidden="true" className="h-4 w-4" /> : <ChevronDown aria-hidden="true" className="h-4 w-4" />}
      </button>
      <label className={`${showDateFilters ? "block" : "hidden"} text-xs font-medium text-slate-600 sm:block`}><span className="mb-1 block">Từ ngày</span><input type="date" value={fromDate} max={toDate || undefined} onChange={(event) => { setFromDate(event.target.value); setSelectedOrderId(null); setSelectedOrder(null); }} className="h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3 text-sm font-normal text-slate-800 focus:border-vnx-primary focus:outline-none focus:ring-2 focus:ring-[#dce8ce]" /></label>
      <label className={`${showDateFilters ? "block" : "hidden"} text-xs font-medium text-slate-600 sm:block`}><span className="mb-1 block">Đến ngày</span><input type="date" value={toDate} min={fromDate || undefined} onChange={(event) => { setToDate(event.target.value); setSelectedOrderId(null); setSelectedOrder(null); }} className="h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3 text-sm font-normal text-slate-800 focus:border-vnx-primary focus:outline-none focus:ring-2 focus:ring-[#dce8ce]" /></label>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 sm:mb-4 sm:flex sm:flex-wrap sm:items-center" aria-label="Lọc đơn hàng theo trạng thái">
        <button type="button" aria-pressed={!status} onClick={() => { setStatus(""); setPage(1); setSelectedOrderId(null); setSelectedOrder(null); }} className={`w-full rounded-full px-2 py-1 text-xs font-semibold ring-1 ring-inset sm:w-auto sm:px-3 sm:py-1.5 ${!status ? "bg-slate-800 text-white ring-slate-800" : "bg-white text-slate-600 ring-slate-300 hover:bg-slate-50"}`}>Tất cả ({Object.values(statusSummary).reduce((sum, count) => sum + count, 0)})</button>
        {(Object.keys(statusLabels) as OrderStatus[]).map((value) => <button key={value} type="button" aria-pressed={status === value} onClick={() => { setStatus(value); setPage(1); setSelectedOrderId(null); setSelectedOrder(null); }} className={`w-full rounded-full px-2 py-1 text-xs font-semibold ring-1 ring-inset sm:w-auto sm:px-3 sm:py-1.5 ${status === value ? statusStyles[value] : "bg-white text-slate-600 ring-slate-300 hover:bg-slate-50"}`}>{statusLabels[value]} ({statusSummary[value]})</button>)}
      </div>

      {loading ? <div className="py-12 text-center text-sm text-slate-500">Đang tải đơn hàng...</div> : null}
      {!loading && error ? <div role="alert" className="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div> : null}
      {!loading && !error && orders.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 px-5 py-12 text-center">
          <ShoppingBag className="mx-auto h-9 w-9 text-slate-400" />
          <p className="mt-3 font-semibold text-slate-800">{searchQuery ? "Không tìm thấy đơn hàng phù hợp" : "Bạn chưa có đơn hàng nào"}</p>
          <p className="mt-1 text-sm text-slate-500">{searchQuery ? "Kiểm tra lại mã đơn hàng bạn đã nhập." : "Đơn hàng sẽ xuất hiện tại đây sau khi bạn đặt hàng."}</p>
        </div>
      ) : null}
      {!loading && !error && orders.length > 0 ? (
        <div className="space-y-2 sm:space-y-3">
          {orders.map((order, index) => (
            <article
              key={order.id}
              tabIndex={0}
              aria-label={`Mở chi tiết đơn hàng ${order.orderCode}`}
              onClick={(event) => {
                if ((event.target as HTMLElement).closest("button, a, input, textarea, select, [data-order-details]")) return;
                void toggleDetails(order.id);
              }}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
                event.preventDefault();
                void toggleDetails(order.id);
              }}
              className="cursor-pointer rounded-lg border border-slate-200 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary sm:p-5"
            >
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:flex sm:flex-wrap sm:justify-between sm:gap-3">
                <div className="flex min-w-0 items-start gap-2">
                  <span className="mt-0.5 shrink-0 rounded-[2px] bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 sm:hidden">#{(page - 1) * pageLimit + index + 1}</span>
                  <div className="min-w-0">
                    <p className="break-all text-sm font-bold text-vnx-primary sm:text-base">{order.orderCode}</p>
                    <p className="mt-1 text-xs text-slate-500">{new Date(order.createdAt).toLocaleString("vi-VN")}</p>
                  </div>
                </div>
                <div className="flex self-end flex-col items-end gap-1 pb-0.5 sm:self-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-2 sm:pb-0">
                  <span className={`order-1 rounded-full px-2 py-1 text-xs font-bold sm:order-2 sm:px-3 ${statusStyles[order.status]}`}>{statusLabels[order.status]}</span>
                  {order.hasUnreviewedReview ? <span className="order-2 rounded-full bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800 ring-1 ring-inset ring-amber-200 sm:order-1 sm:px-2.5">Chưa đánh giá</span> : null}
                </div>
              </div>
              {order.requiresShippingConfirmation ? <p className="mt-3 rounded-[2px] border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-5 text-amber-900">PNTECH sẽ gọi xác nhận phí giao hàng và tổng tiền COD. Số tiền đang hiển thị là tạm tính, chưa gồm phí giao.</p> : null}
              {order.status === "CANCELLED" ? <p className="mt-3 rounded-[2px] border border-rose-100 bg-rose-50/70 px-3 py-2 text-xs leading-5 text-rose-900"><strong>Lý do hủy:</strong> {order.cancelNote?.trim() || "Đơn đã được hủy. Vui lòng liên hệ PNTECH nếu bạn cần hỗ trợ thêm."}</p> : null}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm sm:mt-4 sm:gap-3">
                <div className="text-slate-600">{order._count?.items ?? 0} sản phẩm <span className="mx-1.5 text-slate-300">•</span> {paymentLabel(order.payment?.method)}</div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-right"><div className="font-bold text-slate-900">{money(order.totalAmount)}</div>{order.requiresShippingConfirmation ? <div className="text-xs font-medium text-amber-700">Tạm tính</div> : null}</div>
                  {(order.status === "COMPLETED" || order.status === "CANCELLED") ? <button type="button" onClick={() => void openReorder(order)} disabled={reorderingOrderId !== null || reorderLoading || reorderSaving} className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-[2px] border border-vnx-primary bg-white px-1 text-xs font-semibold text-vnx-primary hover:bg-[#edf7dc] disabled:cursor-wait disabled:opacity-60 sm:gap-2 sm:px-3 sm:text-sm">
                    {reorderingOrderId === order.id ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : <RotateCcw aria-hidden="true" className="h-4 w-4" />}
                    Mua lại
                  </button> : null}
                  <button type="button" aria-expanded={selectedOrderId === order.id} onClick={() => toggleDetails(order.id)} className="font-semibold text-vnx-primary hover:underline">
                    {selectedOrderId === order.id ? "Ẩn chi tiết" : "Xem chi tiết"}
                  </button>
                </div>
              </div>
              {selectedOrderId === order.id ? (
                <div data-order-details className="mt-4 border-t border-slate-100 pt-4">
                  {detailLoading ? <p className="text-sm text-slate-500">Đang tải chi tiết đơn hàng...</p> : null}
                  {!detailLoading && detailError ? <p role="alert" className="text-sm text-red-700">{detailError}</p> : null}
                  {!detailLoading && selectedOrder ? (
                    <div className="space-y-5 text-sm">
                      <div className="flex flex-wrap justify-end gap-2">
                        <button type="button" onClick={printOrder} className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:border-vnx-primary hover:bg-[#edf7dc] hover:text-vnx-primary">
                          <Printer aria-hidden="true" className="h-4 w-4" /> In thông tin đơn hàng
                        </button>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <h3 className="mb-1 font-bold text-slate-900">Thông tin nhận hàng</h3>
                          <p className="text-slate-700">{selectedOrder.receiverName} · {selectedOrder.receiverPhone}</p>
                          <p className="text-slate-600">{selectedOrder.receiverEmail}</p>
                          <p className="text-slate-600">{selectedOrder.shippingAddress}</p>
                        </div>
                        <div>
                          <h3 className="mb-1 font-bold text-slate-900">Thanh toán</h3>
                          <p className="text-slate-600">{paymentLabel(selectedOrder.payment?.method)}</p>
                          <p className="text-slate-600">Trạng thái: {selectedOrder.payment?.status === "PAID" ? "Đã thanh toán" : "Chưa thanh toán"}</p>
                          {selectedOrder.payment?.note ? <p className="mt-2 rounded bg-amber-50 p-2 text-amber-900">{selectedOrder.payment.note}</p> : null}
                          {selectedOrder.status === "PENDING" && selectedOrder.payment?.method === "VNPAY" && selectedOrder.payment.status === "PENDING" ? <div className="mt-3"><p className="text-xs leading-5 text-slate-500">Đơn đang chờ thanh toán. Nếu thời hạn giữ hàng đã kết thúc, hệ thống sẽ báo để bạn tạo đơn mới.</p><button type="button" onClick={() => void retryPayment(selectedOrder.id)} disabled={retryingPaymentOrderId !== null} className="mt-2 inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60">{retryingPaymentOrderId === selectedOrder.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}{retryingPaymentOrderId === selectedOrder.id ? "Đang mở VNPay…" : "Tiếp tục thanh toán đơn này"}</button>{retryPaymentError ? <p role="alert" className="mt-2 text-xs text-rose-700">{retryPaymentError}</p> : null}</div> : null}
                          {selectedOrder.status === "CANCELLED" && selectedOrder.cancelReason === "SYSTEM_TIMEOUT" && selectedOrder.payment?.method === "VNPAY" && selectedOrder.payment.status === "FAILED" ? <div className="mt-3"><p className="text-xs leading-5 text-slate-500">Đơn cũ đã hủy và hàng không còn được giữ. Thao tác sẽ tạo đơn mới, kiểm tra lại giá, tồn kho và phí giao hàng trước khi chuyển sang VNPay.</p><button type="button" onClick={() => void retryPayment(selectedOrder.id)} disabled={retryingPaymentOrderId !== null} className="mt-2 inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60">{retryingPaymentOrderId === selectedOrder.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}{retryingPaymentOrderId === selectedOrder.id ? "Đang tạo đơn mới…" : "Tạo đơn mới để thanh toán lại"}</button>{retryPaymentError ? <p role="alert" className="mt-2 text-xs text-rose-700">{retryPaymentError}</p> : null}</div> : null}
                          {selectedOrder.note ? <p className="mt-2 text-slate-600">Ghi chú: {selectedOrder.note}</p> : null}
                        </div>
                      </div>
                      {selectedOrder.requiresShippingConfirmation ? <div className="rounded-[2px] border border-amber-200 bg-amber-50 p-3 text-amber-900">Nhân viên PNTECH sẽ gọi đến <strong>{selectedOrder.receiverPhone}</strong> để xác nhận phí giao hàng và tổng tiền COD trước khi giao.</div> : null}
                      <div>
                        <h3 className="mb-2 font-bold text-slate-900">Sản phẩm</h3>
                        <div className="divide-y divide-slate-100 rounded border border-slate-200">
                          {selectedOrder.items.map((item) => (
                            <div key={item.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                              <div>
                                <p className="font-semibold text-slate-800">{item.productSnapshot.productName ?? "Sản phẩm"}</p>
                                {item.productSnapshot.variantOptions?.length ? <p className="mt-1 text-xs text-slate-500">{item.productSnapshot.variantOptions.map((option) => `${option.name}: ${option.value}`).join(" · ")}</p> : null}
                                {item.productSnapshot.sku ? <p className="mt-1 text-xs text-slate-500">SKU: {item.productSnapshot.sku}</p> : null}
                                <p className="mt-1 text-xs text-slate-500">Số lượng: {item.quantity} × {money(item.unitPrice)}</p>
                                {selectedOrder.status === "COMPLETED" && item.variant?.product.status === "PUBLISHED" ? <Link href={`/${item.variant.product.slug}/#danh-gia`} className="mt-2 inline-flex min-h-9 items-center font-semibold text-vnx-primary hover:underline">Đánh giá sản phẩm</Link> : null}
                              </div>
                              <p className="font-semibold text-slate-900">{money(item.subtotal)}</p>
                            </div>
                          ))}
                        </div>
                        <div className="ml-auto mt-3 grid max-w-xs grid-cols-2 gap-y-1 text-right">
                          <span className="text-slate-500">Tạm tính</span><span>{money(selectedOrder.subtotal)}</span>
                          <span className="text-slate-500">VAT sản phẩm</span><span>{money(selectedOrder.vatAmount)}</span>
                          <span className="text-slate-500">Phí giao hàng</span><span>{selectedOrder.requiresShippingConfirmation ? "Chờ xác nhận" : money(selectedOrder.shippingFee)}</span>
                          <span className="pt-1 font-bold text-slate-900">{selectedOrder.requiresShippingConfirmation ? "Tạm tính tiền hàng" : "Tổng cộng"}</span><span className="pt-1 font-bold text-slate-900">{money(selectedOrder.totalAmount)}</span>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </article>
          ))}
          <div className="flex items-center justify-between pt-2 text-sm text-slate-600">
            <span>Trang {page} / {totalPages}</span>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="rounded border border-slate-300 px-3 py-2 disabled:opacity-40">Trước</button>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)} className="rounded border border-slate-300 px-3 py-2 disabled:opacity-40">Sau</button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
    {reorderOrder ? <div data-order-details className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-3 sm:p-6">
      <section role="dialog" aria-modal="true" aria-labelledby="reorder-title" className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-[4px] bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="reorder-title" className="text-lg font-bold text-slate-900">Mua lại đơn {reorderOrder.orderCode}</h2>
            <p className="mt-1 text-sm text-slate-600">Kiểm tra phiên bản, số lượng và giá hiện tại trước khi cập nhật giỏ hàng.</p>
          </div>
          <button type="button" aria-label="Đóng" onClick={() => { if (!reorderSaving) { setReorderOrder(null); setReorderResults(null); setReorderError(""); } }} disabled={reorderSaving} className="cursor-pointer rounded-[2px] p-1 text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {reorderLoading ? <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-600"><LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin" />Đang kiểm tra sản phẩm và giỏ hàng…</div> : null}
          {reorderError ? <p role="alert" className="mb-3 flex items-start gap-2 rounded-[2px] border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />{reorderError}</p> : null}
          {!reorderLoading && reorderLines.length > 0 && reorderResults === null ? <div className="divide-y divide-slate-100 rounded-[2px] border border-slate-200">
            {reorderLines.map((line) => {
              const available = line.resolved.purchasable && line.resolved.price != null;
              const priceChanged = available && Math.round(Number(line.resolved.price) * 100) !== Math.round(line.oldUnitPrice * 100);
              return <div key={line.orderItemId} className="p-3 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900">{line.resolved.productName || line.productName}</p>
                    {line.variantOptions?.length ? <p className="mt-1 text-xs text-slate-600">{line.variantOptions.map((option) => `${option.name}: ${option.value}`).join(" · ")}</p> : null}
                    {line.resolved.sku || line.resolved.variantName ? <p className="mt-1 text-xs text-slate-500">{line.resolved.sku ? `SKU: ${line.resolved.sku}` : line.resolved.variantName}</p> : null}
                    <p className="mt-1 text-xs font-medium text-slate-600">Số lượng đơn cũ: {line.quantity}</p>
                  </div>
                  <span className={`rounded-[2px] px-2 py-1 text-xs font-semibold ${available ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
                    {!available ? "Không thể mua đủ" : line.existingLineId ? line.existingQuantity === line.quantity ? "Đã có đúng số lượng" : `Giỏ hiện có ${line.existingQuantity} · sẽ đổi thành ${line.quantity}` : "Sẽ thêm vào giỏ"}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">Giá đơn cũ: {money(line.oldUnitPrice)} · Giá hiện tại: {line.resolved.price == null ? "Liên hệ / không khả dụng" : money(line.resolved.price)}</span>
                  {priceChanged ? <span className="font-semibold text-amber-800">Giá đã thay đổi</span> : null}
                </div>
                {!available ? <p className="mt-2 text-xs leading-5 text-amber-900">{line.resolved.message || "Không thể mua đủ số lượng cũ."} Giỏ hàng hiện tại sẽ được giữ nguyên cho sản phẩm này.</p> : null}
              </div>;
            })}
          </div> : null}
          {reorderResults ? <div className="space-y-2">
            <p className="mb-3 font-semibold text-slate-900">Kết quả cập nhật giỏ hàng</p>
            <ul className="space-y-2 text-sm text-slate-700">{reorderResults.map((result, index) => <li key={`${index}-${result}`} className="rounded-[2px] bg-slate-50 px-3 py-2">{result}</li>)}</ul>
          </div> : null}
          {!reorderLoading && !reorderError && reorderLines.length === 0 && reorderResults === null ? <p className="py-8 text-center text-sm text-slate-500">Đơn hàng không có sản phẩm để mua lại.</p> : null}
        </div>
        <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-5 py-3">
          {reorderResults ? <>
            <button type="button" onClick={() => { setReorderOrder(null); setReorderResults(null); setReorderError(""); }} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Đóng</button>
            <button type="button" onClick={() => router.push("/gio-hang")} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover"><ShoppingBag aria-hidden="true" className="h-4 w-4" />Đến giỏ hàng</button>
          </> : <>
            <button type="button" onClick={() => { if (!reorderSaving) { setReorderOrder(null); setReorderResults(null); setReorderError(""); } }} disabled={reorderSaving} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed">Hủy</button>
            <button type="button" onClick={() => void confirmReorder()} disabled={reorderLoading || reorderSaving || reorderLines.every((line) => !line.resolved.purchasable || line.resolved.price == null)} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50">
              {reorderSaving ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : <ShoppingBag aria-hidden="true" className="h-4 w-4" />}
              {reorderSaving ? "Đang cập nhật…" : "Xác nhận cập nhật giỏ hàng"}
            </button>
          </>}
        </footer>
      </section>
    </div> : null}
    {printPortal && selectedOrder ? createPortal(
      <div className="customer-order-print hidden" aria-hidden="true">
        <header className="order-print-header">
          <Image ref={printLogoRef} src="/pntech-logo.svg" alt="PNTECH" width={220} height={50} loading="eager" unoptimized className="order-print-logo" />
          <h1>PHIẾU THÔNG TIN ĐƠN HÀNG</h1>
          <p><strong>Mã đơn:</strong> {selectedOrder.orderCode}</p>
          <p><strong>Ngày đặt:</strong> {new Date(selectedOrder.createdAt).toLocaleString("vi-VN")}</p>
          <p><strong>Trạng thái:</strong> {statusLabels[selectedOrder.status]}</p>
        </header>
        <section className="order-print-section">
          <h2>Thông tin người nhận</h2>
          <p>{selectedOrder.receiverName} · {selectedOrder.receiverPhone}</p>
          <p>{selectedOrder.receiverEmail}</p>
          <p>{selectedOrder.shippingAddress}</p>
        </section>
        <section className="order-print-section">
          <h2>Sản phẩm</h2>
          <table>
            <thead><tr><th>Sản phẩm</th><th>SL</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead>
            <tbody>{selectedOrder.items.map((item) => (
              <tr key={item.id}>
                <td>
                  <strong>{item.productSnapshot.productName ?? "Sản phẩm"}</strong>
                  {item.productSnapshot.variantOptions?.length ? <small>{item.productSnapshot.variantOptions.map((option) => `${option.name}: ${option.value}`).join(" · ")}</small> : null}
                  {item.productSnapshot.sku ? <small>SKU: {item.productSnapshot.sku}</small> : null}
                </td>
                <td>{item.quantity}</td>
                <td>{money(item.unitPrice)}</td>
                <td>{money(item.subtotal)}</td>
              </tr>
            ))}</tbody>
          </table>
          <div className="order-print-totals">
            <p><span>Tạm tính</span><strong>{money(selectedOrder.subtotal)}</strong></p>
            <p><span>VAT sản phẩm</span><strong>{money(selectedOrder.vatAmount)}</strong></p>
            <p><span>Phí giao hàng</span><strong>{selectedOrder.requiresShippingConfirmation ? "Chờ xác nhận" : money(selectedOrder.shippingFee)}</strong></p>
            <p className="order-print-grand-total"><span>{selectedOrder.requiresShippingConfirmation ? "Tạm tính tiền hàng" : "Tổng cộng"}</span><strong>{money(selectedOrder.totalAmount)}</strong></p>
          </div>
        </section>
        <section className="order-print-section">
          <h2>Thanh toán</h2>
          <p>{paymentLabel(selectedOrder.payment?.method)}</p>
          <p>Trạng thái: {selectedOrder.payment?.status === "PAID" ? "Đã thanh toán" : "Chưa thanh toán"}</p>
          {selectedOrder.note ? <p>Ghi chú: {selectedOrder.note}</p> : null}
        </section>
      </div>,
      printPortal,
    ) : null}
    <style jsx global>{`
      @media print {
        @page { size: A4; margin: 0; }
        body > *:not(.customer-order-print) { display: none !important; }
        .customer-order-print {
          display: block !important;
          box-sizing: border-box;
          width: auto;
          margin: 0;
          padding: 12mm;
          background: #fff;
          color: #111;
          font: 12px/1.5 Arial, sans-serif;
        }
        .order-print-header { border-bottom: 1px solid #94a3b8; padding-bottom: 12px; }
        .order-print-logo { display: block; width: 220px; height: 46px; object-fit: contain; object-position: left; }
        .order-print-header h1 { margin: 12px 0; text-align: center; font-size: 16px; }
        .order-print-section { margin-top: 14px; break-inside: avoid; }
        .order-print-section h2 { margin-bottom: 5px; font-size: 14px; }
        .customer-order-print p { margin: 2px 0; }
        .customer-order-print table { width: 100%; border-collapse: collapse; }
        .customer-order-print th, .customer-order-print td { border-bottom: 1px solid #cbd5e1; padding: 6px 4px; text-align: left; vertical-align: top; }
        .customer-order-print th:nth-child(n+2), .customer-order-print td:nth-child(n+2) { text-align: right; white-space: nowrap; }
        .customer-order-print small { display: block; color: #475569; }
        .order-print-totals { margin: 12px 0 0 auto; width: min(100%, 300px); }
        .order-print-totals p { display: flex; justify-content: space-between; gap: 12px; }
        .order-print-grand-total { border-top: 1px solid #64748b; padding-top: 6px; font-size: 14px; }
        .customer-order-print tr { break-inside: avoid; }
      }
    `}</style>
    </>
  );
}
