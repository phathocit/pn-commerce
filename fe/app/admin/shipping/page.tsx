"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ExternalLink,
  PackageCheck,
  Printer,
  Radio,
  RefreshCw,
  Search,
  X,
  XCircle,
} from "lucide-react";
import { io, type Socket } from "socket.io-client";
import { AdminTableLoadingRows } from "@/components/shared/route-skeletons";
import {
  createAdminShipment,
  getAdminOrders,
  getAdminShipmentFeeReconciliation,
  getAdminShipmentOperations,
  getAdminShipmentPrintUrl,
  runAdminShipmentAction,
  syncAdminShipment,
  type AdminOrder,
  type AdminOrderListResponse,
  type AdminShipmentOperations,
  type ShipmentFeeReconciliationEntry,
  type ShipmentFeeReconciliationResponse,
} from "@/lib/api/admin-orders";
import { ensureAuthenticated } from "@/features/auth/services/auth-session.controller";
import {
  ahamoveDeliveryStatusLabel,
  ahamoveFailureReasonLabel,
  ahamoveMainStatusLabel,
  ahamoveSubStatusLabel,
} from "@/lib/logistics/ahamove-status";
import { AdminPagination } from "../components/admin-list-controls";
import { AdminScrollArea } from "../components/admin-scroll-area";
import { AdminResultSummary } from "../components/admin-result-summary";
import { AdminAnimatedCount } from "../components/admin-animated-count";

const money = (value: string | number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(
    Number(value),
  );
const orderStatuses: Record<string, string> = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  SHIPPING: "Đang giao",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
};
const orderStatusTone: Record<string, string> = {
  PENDING: "bg-amber-50 text-amber-800 ring-amber-200",
  CONFIRMED: "bg-blue-50 text-blue-800 ring-blue-200",
  SHIPPING: "bg-violet-50 text-violet-800 ring-violet-200",
  COMPLETED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  CANCELLED: "bg-rose-50 text-rose-800 ring-rose-200",
};
const canGhnReturn = (status: string) =>
  ["DELIVERY_FAIL", "STORING", "WAITING_TO_RETURN", "RETURN"].includes(
    status.toUpperCase(),
  );
const canGhnRedeliver = (status: string) =>
  ["STORING", "WAITING_TO_RETURN"].includes(status.toUpperCase());
const canAhamoveCancel = (status: string) =>
  ["IDLE", "ASSIGNING", "ACCEPTED", "CONFIRMING", "PAYING"].includes(
    status.toUpperCase(),
  );
const shipmentStatusTone = (status?: string | null) => {
  const value = (status ?? "").toUpperCase();
  if (["DELIVERED", "COMPLETED", "RETURNED"].includes(value))
    return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  if (["CANCELLED", "CANCELED", "DELIVERY_FAIL", "ERROR"].includes(value))
    return "bg-rose-50 text-rose-700 ring-rose-200";
  if (
    [
      "IDLE",
      "ASSIGNING",
      "READY_TO_PICK",
      "WAITING_TO_PICK",
      "PICKING",
      "STORING",
      "WAITING_TO_RETURN",
    ].includes(value)
  )
    return "bg-amber-50 text-amber-800 ring-amber-200";
  if (value) return "bg-blue-50 text-blue-700 ring-blue-200";
  return "bg-slate-100 text-slate-600 ring-slate-200";
};
const shipmentStatusCards = [
  {
    key: "waiting",
    label: "Chờ lấy hàng / tài xế",
    tone: "border-amber-200 bg-amber-50 text-amber-900",
  },
  {
    key: "moving",
    label: "Đang vận chuyển",
    tone: "border-blue-200 bg-blue-50 text-blue-900",
  },
  {
    key: "delivered",
    label: "Đã giao thành công",
    tone: "border-emerald-200 bg-emerald-50 text-emerald-900",
  },
  {
    key: "issue",
    label: "Giao thất bại / hoàn hàng",
    tone: "border-rose-200 bg-rose-50 text-rose-900",
  },
  {
    key: "cancelled",
    label: "Đã hủy chuyến giao",
    tone: "border-slate-300 bg-slate-100 text-slate-800",
  },
  {
    key: "other",
    label: "Khác / chưa đồng bộ",
    tone: "border-violet-200 bg-violet-50 text-violet-900",
  },
] as const;
const manualStatusLabels: Record<string, string> = {
  CREATED: "Đã tạo yêu cầu giao",
  IN_TRANSIT: "Đang giao",
  DELIVERED: "Đã giao",
  FAILED: "Giao thất bại",
  CANCELLED: "Đã hủy",
};

function summarizeShipmentStatuses(
  rows: AdminOrderListResponse["meta"]["shipmentSummary"],
) {
  const result: Record<(typeof shipmentStatusCards)[number]["key"], number> = {
    waiting: 0,
    moving: 0,
    delivered: 0,
    issue: 0,
    cancelled: 0,
    other: 0,
  };
  const waiting = new Set([
    "AWAITINGADMIN",
    "CREATED",
    "NOTCREATED",
    "IDLE",
    "ASSIGNING",
    "ACCEPTED",
    "CONFIRMING",
    "PAYING",
    "BOARDED",
    "ARRIVED",
    "READYTOPICK",
    "WAITINGTOPICK",
    "PICKING",
    "MONEYCOLLECTPICKING",
  ]);
  const moving = new Set([
    "INPROCESS",
    "COMPLETING",
    "PICKED",
    "PICKEDUP",
    "STORING",
    "TRANSPORTING",
    "SORTING",
    "DELIVERING",
  ]);
  const delivered = new Set(["COMPLETED", "DELIVERED"]);
  const issue = new Set([
    "DELIVERYFAIL",
    "FAILED",
    "EXCEPTION",
    "DAMAGE",
    "LOST",
    "RETURNED",
    "RETURN",
    "INRETURN",
    "WAITINGTORETURN",
    "ERROR",
  ]);
  const cancelled = new Set(["CANCEL", "CANCELLED", "CANCELED"]);
  for (const row of rows) {
    const manualStatus = (row.manualStatus ?? "").toUpperCase();
    if (manualStatus) {
      result[
        manualStatus === "DELIVERED"
          ? "delivered"
          : manualStatus === "IN_TRANSIT"
            ? "moving"
            : manualStatus === "FAILED"
              ? "issue"
              : manualStatus === "CANCELLED"
                ? "cancelled"
                : "waiting"
      ] += row.count;
      continue;
    }
    const status = row.status.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const subStatus = (row.subStatus ?? "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    const deliveryStatus = (row.deliveryStatus ?? "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    const combined = `${status}${subStatus}`;
    const key = cancelled.has(status)
      ? "cancelled"
      : deliveryStatus === "FAILED" ||
          [...issue].some((value) => combined.includes(value))
        ? "issue"
        : delivered.has(status) &&
            !["INRETURN", "RETURNED"].some((value) => subStatus.includes(value))
          ? "delivered"
          : waiting.has(status)
            ? "waiting"
            : moving.has(status)
              ? "moving"
              : "other";
    result[key] += row.count;
  }
  return result;
}

export default function AdminShippingPage() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q")?.trim() ?? "";
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [shipmentSummary, setShipmentSummary] = useState<
    AdminOrderListResponse["meta"]["shipmentSummary"]
  >([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [provider, setProvider] = useState("");
  const [fulfillmentMode, setFulfillmentMode] = useState("");
  const [shipmentStatus, setShipmentStatus] = useState("");
  const [statusSearch, setStatusSearch] = useState("");
  const [orderStatus, setOrderStatus] = useState("");
  const [shipmentState, setShipmentState] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [ops, setOps] = useState<Record<string, AdminShipmentOperations>>({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [view, setView] = useState<"shipments" | "reconciliation">(() => searchParams.get("view") === "reconciliation" ? "reconciliation" : "shipments");
  const [expandedReconciliationOrder, setExpandedReconciliationOrder] =
    useState<string | null>(null);
  const [reconciliationStatus, setReconciliationStatus] = useState("");
  const [reconciliation, setReconciliation] =
    useState<ShipmentFeeReconciliationResponse | null>(null);

  function changeView(next: "shipments" | "reconciliation") {
    setView(next);
    setPage(1);
    const params = new URLSearchParams(window.location.search);
    if (next === "shipments") params.delete("view"); else params.set("view", next);
    const query = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }

  const load = useCallback(() => {
    setLoading(true);
    const request =
      view === "reconciliation"
        ? getAdminShipmentFeeReconciliation({
            page,
            q: query,
            provider,
            status: reconciliationStatus,
            dateFrom,
            dateTo,
          })
        : getAdminOrders({
            page,
            q: query,
            status: orderStatus,
            shippingProvider: provider,
            shippingFulfillmentMode: fulfillmentMode,
            shipmentStatus,
            shipmentState,
            dateFrom,
            dateTo,
            shippingOnly: true,
          });
    request
      .then((result) => {
        if (view === "reconciliation")
          setReconciliation(result as ShipmentFeeReconciliationResponse);
        else {
          const ordersResult = result as AdminOrderListResponse;
          setOrders(ordersResult.data);
          setPages(Math.max(1, ordersResult.meta.totalPages));
          setShipmentSummary(ordersResult.meta.shipmentSummary);
        }
        setError("");
      })
      .catch((reason: Error) =>
        setError(reason.message || "Không tải được danh sách vận đơn."),
      )
      .finally(() => setLoading(false));
  }, [
    view,
    page,
    query,
    orderStatus,
    provider,
    fulfillmentMode,
    shipmentStatus,
    shipmentState,
    dateFrom,
    dateTo,
    reconciliationStatus,
  ]);
  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load, reload]);

  useEffect(() => {
    let active = true;
    let socket: Socket | null = null;
    void ensureAuthenticated().then((auth) => {
      if (!active || auth.status !== "authenticated" || !auth.accessToken)
        return;
      const socketUrl =
        process.env.NEXT_PUBLIC_CHAT_SOCKET_URL || window.location.origin;
      socket = io(`${socketUrl}/chat`, {
        path: "/socket.io",
        auth: { token: auth.accessToken },
        transports: ["websocket", "polling"],
      });
      socket.on("connect", () => {
        setRealtimeConnected(true);
        setReload((value) => value + 1);
      });
      socket.on("disconnect", () => setRealtimeConnected(false));
      socket.on("logistics:shipment", () => setReload((value) => value + 1));
    });
    return () => {
      active = false;
      socket?.disconnect();
      setRealtimeConnected(false);
    };
  }, []);

  async function act(
    order: AdminOrder,
    action: "create" | "sync" | "cancel" | "return" | "redeliver" | "cod",
  ) {
    if (busy) return;
    let codAmount: number | undefined;
    if (
      ["cancel", "return", "redeliver"].includes(action) &&
      !window.confirm(
        (
          {
            cancel: "Hủy vận đơn trên hãng?",
            return: "Yêu cầu GHN hoàn hàng?",
            redeliver: "Yêu cầu GHN giao lại?",
          } as Record<string, string>
        )[action],
      )
    )
      return;
    if (action === "cod") {
      const entered = window.prompt(
        "Nhập số tiền COD mới theo đơn vị đồng:",
        String(
          Math.round(
            Number(ops[order.id]?.detail?.codAmount ?? order.totalAmount),
          ),
        ),
      );
      if (entered === null) return;
      codAmount = Number(entered);
      if (!Number.isInteger(codAmount) || codAmount < 0) {
        setError("Số tiền COD phải là số nguyên không âm.");
        return;
      }
    }
    setBusy(order.id);
    setError("");
    setMessage("");
    try {
      if (action === "create") await createAdminShipment(order.id);
      else if (action === "sync") await syncAdminShipment(order.id);
      else await runAdminShipmentAction(order.id, action, codAmount);
      setMessage("Đã gửi thao tác cho đơn vị vận chuyển.");
      await load();
      if (expanded === order.id) await readOperations(order.id);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Không xử lý được vận đơn.",
      );
    } finally {
      setBusy("");
    }
  }

  async function readOperations(id: string) {
    setBusy(id);
    setError("");
    try {
      const result = await getAdminShipmentOperations(id);
      setOps((current) => ({ ...current, [id]: result }));
      setExpanded(id);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Không tra cứu được vận đơn.",
      );
    } finally {
      setBusy("");
    }
  }

  async function printLabel(id: string) {
    const printWindow = window.open("about:blank", "_blank");
    if (!printWindow) {
      setError(
        "Trình duyệt đã chặn cửa sổ in. Hãy cho phép mở tab mới rồi thử lại.",
      );
      return;
    }
    printWindow.opener = null;
    setBusy(id);
    setError("");
    try {
      const size = window
        .prompt("Khổ in GHN: A5, 80x80 hoặc 52x70", "A5")
        ?.toUpperCase();
      if (!size || !["A5", "80X80", "52X70"].includes(size)) {
        printWindow.close();
        return;
      }
      const format =
        size === "80X80" ? "80x80" : size === "52X70" ? "52x70" : "A5";
      const result = await getAdminShipmentPrintUrl(id, format);
      printWindow.location.href = result.url;
    } catch (reason) {
      printWindow.close();
      setError(
        reason instanceof Error
          ? reason.message
          : "Không lấy được phiếu in GHN.",
      );
    } finally {
      setBusy("");
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setQuery(search.trim());
    }, 450);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setShipmentStatus(statusSearch.trim());
    }, 450);
    return () => window.clearTimeout(timer);
  }, [statusSearch]);
  function clearFilters() {
    setSearch("");
    setQuery("");
    setStatusSearch("");
    setShipmentStatus("");
    setOrderStatus("");
    setProvider("");
    setFulfillmentMode("");
    setReconciliationStatus("");
    setShipmentState("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  }
  const activeFilterCount =
    view === "reconciliation"
      ? [query, provider, reconciliationStatus, dateFrom, dateTo].filter(
          Boolean,
        ).length
      : [
          query,
          shipmentStatus,
          orderStatus,
          provider || fulfillmentMode,
          shipmentState,
          dateFrom,
          dateTo,
        ].filter(Boolean).length;
  const statusCounts = summarizeShipmentStatuses(shipmentSummary);
  const reconciliationMeta = reconciliation?.meta;
  const reconciliationGroups = useMemo(() => {
    const grouped = new Map<string, ShipmentFeeReconciliationEntry[]>();
    for (const attempt of reconciliation?.data ?? []) {
      const attempts = grouped.get(attempt.orderId) ?? [];
      attempts.push(attempt);
      grouped.set(attempt.orderId, attempts);
    }
    return Array.from(grouped, ([orderId, attempts]) => ({
      orderId,
      attempts,
      latest:
        attempts.find(
          (attempt) => attempt.attemptNumber === attempt.latestAttemptNumber,
        ) ?? attempts[0],
    }));
  }, [reconciliation?.data]);

  return (
    <section className="flex h-full min-h-0 w-full flex-col gap-4">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">
              {view === "shipments"
                ? "Quản lý vận đơn"
                : "Chi phí vận chuyển"}
            </h1>
            {view === "shipments" ? (
              <span
                className={`inline-flex items-center gap-1 rounded-[2px] px-2 py-1 text-xs font-semibold ${realtimeConnected ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}
              >
                <Radio className="h-3.5 w-3.5" />
                {realtimeConnected
                  ? "Đang cập nhật trực tiếp"
                  : "Đang kết nối realtime…"}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {view === "shipments"
              ? "Tra cứu, đồng bộ và xử lý vòng đời giao hàng GHN, Ahamove."
              : "Theo dõi cước hãng báo, cước theo chứng từ và phần chênh với phí khách đã trả."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReload((n) => n + 1)}
          aria-label="Làm mới"
          title="Làm mới"
          className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-[2px] border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          disabled={loading}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>
      <div className="flex shrink-0 gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => changeView("shipments")}
          className={`cursor-pointer border-b-2 px-3 py-2 text-sm font-semibold ${view === "shipments" ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500 hover:text-slate-800"}`}
        >
          Vận đơn
        </button>
        <button
          type="button"
          onClick={() => changeView("reconciliation")}
          className={`cursor-pointer border-b-2 px-3 py-2 text-sm font-semibold ${view === "reconciliation" ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500 hover:text-slate-800"}`}
        >
          Chi phí vận chuyển
        </button>
      </div>
      {view === "shipments" ? (
        <div
          className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-3 2xl:grid-cols-6"
          aria-label="Tổng quan trạng thái vận đơn"
        >
          {shipmentStatusCards.map((card) => (
            <article
              key={card.key}
              className={`min-w-0 rounded-[2px] border p-3 ${card.tone}`}
            >
              <p className="min-h-8 text-xs font-semibold leading-4 opacity-80">
                {card.label}
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums">
                {loading ? (
                  "—"
                ) : (
                  <AdminAnimatedCount value={statusCounts[card.key]} />
                )}
              </p>
            </article>
          ))}
        </div>
      ) : (
        <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
          {[
            {
              label: "Đơn đủ dữ liệu cước",
              value: reconciliationMeta?.ordersWithCarrierFees ?? 0,
              tone: "border-emerald-200 bg-emerald-50 text-emerald-900",
            },
            {
              label: "Đơn thiếu dữ liệu cước",
              value: reconciliationMeta?.ordersMissingCarrierFees ?? 0,
              tone: "border-amber-200 bg-amber-50 text-amber-900",
            },
            {
              label: "Phí dự kiến thu · đơn đủ dữ liệu",
              value: money(reconciliationMeta?.customerFeeTotal ?? 0),
              tone: "border-blue-200 bg-blue-50 text-blue-900",
            },
            {
              label: "Cước hãng · đơn đủ dữ liệu",
              value: money(reconciliationMeta?.carrierFeeTotal ?? 0),
              tone: "border-violet-200 bg-violet-50 text-violet-900",
            },
            {
              label: "Chênh lệch theo dữ liệu cước",
              value: money(reconciliationMeta?.differenceTotal ?? 0),
              tone: "border-slate-300 bg-slate-50 text-slate-900",
            },
          ].map((card) => (
            <article
              key={card.label}
              className={`min-w-0 rounded-[2px] border p-3 ${card.tone}`}
            >
              <p className="min-h-8 text-xs font-semibold leading-4 opacity-80">
                {card.label}
              </p>
              <p className="mt-1 break-words text-lg font-bold tabular-nums">
                {loading ? "—" : card.value}
              </p>
            </article>
          ))}
        </div>
      )}
      <div className="shrink-0 rounded-[2px] border border-slate-200 bg-white p-3">
        <div className="flex flex-col gap-2">
          <div className="order-first flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold text-slate-600">
                Ngày tạo đơn
              </span>
              <label className="flex h-10 items-center gap-2 text-xs text-slate-500">
                Từ
                <input
                  aria-label="Ngày tạo từ"
                  type="date"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(event) => {
                    setPage(1);
                    setDateFrom(event.target.value);
                  }}
                  className="h-10 rounded-[2px] border border-slate-300 px-2 text-sm text-slate-800 outline-none"
                />
              </label>
              <label className="flex h-10 items-center gap-2 text-xs text-slate-500">
                Đến
                <input
                  aria-label="Ngày tạo đến"
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(event) => {
                    setPage(1);
                    setDateTo(event.target.value);
                  }}
                  className="h-10 rounded-[2px] border border-slate-300 px-2 text-sm text-slate-800 outline-none"
                />
              </label>
            </div>
            {activeFilterCount > 0 ? (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[2px] px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
                Xóa bộ lọc
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="relative flex min-w-[260px] flex-1">
              <Search
                aria-hidden="true"
                className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Mã đơn, mã vận đơn, mã giao thủ công, người nhận"
                aria-label="Tìm đơn giao hàng"
                className="h-10 min-w-0 w-full rounded-[2px] border border-slate-300 pl-9 pr-3 text-sm"
              />
            </label>
            {view === "shipments" ? (
              <select
                aria-label="Lọc trạng thái đơn hàng"
                value={orderStatus}
                onChange={(event) => {
                  setPage(1);
                  setOrderStatus(event.target.value);
                }}
                className="h-10 min-w-[180px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Tất cả trạng thái đơn</option>
                {Object.entries(orderStatuses).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            ) : null}
            <select
              aria-label={
                view === "shipments"
                  ? "Lọc hình thức giao hàng"
                  : "Lọc đơn vị vận chuyển"
              }
              value={provider || (view === "shipments" ? fulfillmentMode : "")}
              onChange={(e) => {
                const value = e.target.value;
                setPage(1);
                setProvider(
                  ["GHN", "AHAMOVE", "MANUAL"].includes(value) ? value : "",
                );
                setFulfillmentMode(
                  ["PENDING_PROVIDER", "MANUAL_EXTERNAL"].includes(value)
                    ? value
                    : "",
                );
              }}
              className="h-10 min-w-[180px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">
                {view === "shipments"
                  ? "Tất cả hình thức giao"
                  : "Tất cả đơn vị giao"}
              </option>
              <option value="GHN">GHN</option>
              <option value="AHAMOVE">Ahamove</option>
              {view === "shipments" ? (
                <>
                  <option value="PENDING_PROVIDER">Chờ chọn cách giao</option>
                  <option value="MANUAL_EXTERNAL">Giao ngoài hệ thống</option>
                </>
              ) : (
                <option value="MANUAL">Giao thủ công</option>
              )}
            </select>
            {view === "shipments" ? (
              <>
                <select
                  aria-label="Lọc tình trạng mã theo dõi"
                  value={shipmentState}
                  onChange={(e) => {
                    setPage(1);
                    setShipmentState(e.target.value);
                  }}
                  className="h-10 min-w-[180px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="">Có hoặc chưa có mã</option>
                  <option value="MISSING">Chưa có mã theo dõi</option>
                  <option value="CREATED">Đã có mã theo dõi</option>
                </select>
                <input
                  aria-label="Lọc trạng thái giao hàng"
                  value={statusSearch}
                  onChange={(e) => setStatusSearch(e.target.value)}
                  placeholder="Trạng thái: DELIVERED…"
                  className="h-10 min-w-[200px] rounded-[2px] border border-slate-300 px-3 text-sm outline-none placeholder:text-slate-400 focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]"
                />
              </>
            ) : (
              <select
                aria-label="Lọc dữ liệu cước"
                value={reconciliationStatus}
                onChange={(event) => {
                  setPage(1);
                  setReconciliationStatus(event.target.value);
                }}
                className="h-10 min-w-[180px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Tất cả dữ liệu cước</option>
                <option value="WITH_FEES">Có dữ liệu cước</option>
                <option value="MISSING_FEES">Thiếu dữ liệu cước</option>
              </select>
            )}
          </div>
          <AdminResultSummary
            count={
              view === "shipments"
                ? orders.length
                : reconciliationGroups.length
            }
            itemLabel="đơn hàng"
            loading={loading}
            query={query}
            detail={
              view === "shipments" && shipmentStatus
                ? { label: "Trạng thái giao hàng", value: shipmentStatus }
                : undefined
            }
          />
        </div>
      </div>
      {error ? (
        <p
          role="alert"
          className="shrink-0 rounded-[2px] border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}
      {message ? (
        <p
          role="status"
          className="shrink-0 rounded-[2px] border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {message}
        </p>
      ) : null}
      {view === "reconciliation" ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[2px] border border-slate-200 bg-white">
          <AdminScrollArea>
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead className="sticky top-0 z-[1] bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Đơn hàng / lần giao</th>
                  <th className="px-4 py-3">Hãng vận chuyển</th>
                  <th className="px-4 py-3">Mã vận đơn</th>
                  <th className="px-4 py-3">Phí dự kiến thu khách</th>
                  <th className="px-4 py-3">Phí hãng</th>
                  <th className="px-4 py-3">Chênh lệch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? <AdminTableLoadingRows columns={6} rows={5} /> : null}
                {!loading && !error && reconciliationGroups.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      Không có đơn hàng phù hợp bộ lọc.
                    </td>
                  </tr>
                ) : null}
                {!loading
                  ? reconciliationGroups.map(({ orderId, attempts, latest }) => {
                      const multipleAttempts = attempts.length > 1;
                      const isExpanded = expandedReconciliationOrder === orderId;
                      const fullyReconciled = latest.orderFullyReconciled;
                      const feesAvailable = latest.orderFeesAvailable;
                      const availableFeeCount = attempts.filter(
                        (attempt) =>
                          attempt.finalFee != null ||
                          attempt.reportedFee != null ||
                          attempt.quotedFee != null,
                      ).length;
                      const difference = feesAvailable
                        ? Number(latest.orderDifference)
                        : null;
                      const latestCarrierFee = latest.finalFee ?? latest.reportedFee ?? latest.quotedFee;
                      const latestFeeSource = latest.finalFee != null
                        ? "Theo chứng từ"
                        : latest.reportedFee != null
                          ? "Hãng ghi nhận · tham khảo"
                          : latest.quotedFee != null
                            ? "Giá API báo · tham khảo"
                            : "Chưa có dữ liệu cước";
                      return (
                        <Fragment key={orderId}>
                          <tr className="align-top hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <Link
                                href={`/admin/orders/${orderId}`}
                                className="font-bold text-vnx-primary hover:underline"
                              >
                                {latest.orderCode}
                              </Link>
                              {multipleAttempts ? (
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() =>
                                    setExpandedReconciliationOrder(
                                      isExpanded ? null : orderId,
                                    )
                                  }
                                  className="mt-1 flex items-center gap-1 text-xs font-semibold text-vnx-primary hover:underline"
                                >
                                  <ChevronDown
                                    className={`h-3.5 w-3.5 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                                  />
                                  {attempts.length} lần giao
                                </button>
                              ) : (
                                <p className="mt-1 text-xs text-slate-500">
                                  Lần giao {latest.attemptNumber} · {orderStatuses[latest.orderStatus] ?? latest.orderStatus}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <strong>{latest.providerName}</strong>
                              <p className="mt-1 text-xs text-slate-500">
                                {multipleAttempts ? "Lần giao mới nhất" : latest.serviceId ?? latest.shipmentStatus}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs">
                              {latest.externalId ?? latest.trackingCode ?? "—"}
                            </td>
                            <td className="px-4 py-3 font-semibold">
                              {money(latest.customerFee)}
                              {multipleAttempts ? (
                                <p className="mt-1 text-xs font-normal text-slate-500">Thu một lần cho đơn</p>
                              ) : null}
                            </td>
                            <td className="px-4 py-3">
                              {multipleAttempts ? (
                                <>
                                  <strong className="font-semibold">
                                    {feesAvailable
                                      ? money(latest.orderCarrierFeeTotal ?? 0)
                                      : `${availableFeeCount}/${attempts.length} lần có cước`}
                                  </strong>
                                  <p className="mt-1 text-xs text-slate-500">
                                    {feesAvailable
                                      ? fullyReconciled
                                        ? "Tổng cước theo chứng từ"
                                        : "Tổng theo số liệu hãng báo"
                                      : "Chưa cộng vì thiếu dữ liệu cước"}
                                  </p>
                                </>
                              ) : (
                                <>
                                  <strong className="font-semibold">
                                    {latestCarrierFee == null ? "Chưa có cước" : money(latestCarrierFee)}
                                  </strong>
                                  <p className="mt-1 text-xs text-slate-500">
                                    {latestFeeSource}
                                  </p>
                                </>
                              )}
                            </td>
                            <td className={`px-4 py-3 font-semibold ${difference == null ? "text-slate-400" : difference > 0 ? "text-rose-700" : difference < 0 ? "text-emerald-700" : "text-slate-700"}`}>
                              {difference == null ? (
                                "Chưa đủ dữ liệu cước"
                              ) : (
                                <>
                                  <span>{difference > 0 ? "+" : ""}{money(difference)}</span>
                                  <span className="mt-1 block text-xs font-normal text-slate-500">
                                    {fullyReconciled
                                      ? "Tổng cước chứng từ trừ phí thu khách một lần"
                                      : "Ước tính theo số liệu hãng trả về"}
                                  </span>
                                  <span className={`mt-2 inline-flex rounded-[2px] px-2 py-1 text-xs font-semibold ${difference > 0 ? "bg-rose-50 text-rose-700" : difference < 0 ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>
                                    {difference > 0 ? "Shop chịu thêm" : difference < 0 ? "Cước thấp hơn phí thu" : "Khớp phí"}
                                  </span>
                                </>
                              )}
                            </td>
                          </tr>
                          {multipleAttempts && isExpanded
                            ? attempts.map((attempt) => {
                                const attemptReconciled = Boolean(attempt.feeReconciledAt);
                                return (
                                  <tr key={`${orderId}:${attempt.attemptNumber}`} className="align-top bg-slate-50/70">
                                    <td className="border-l-2 border-vnx-primary px-4 py-3 pl-6">
                                      <strong>Lần giao {attempt.attemptNumber}</strong>
                                      <p className="mt-1 text-xs text-slate-500">{attempt.shipmentStatus}</p>
                                      <p className="mt-1 text-xs text-slate-400">
                                        {new Date(attempt.attemptCreatedAt).toLocaleString("vi-VN")}
                                      </p>
                                    </td>
                                    <td className="px-4 py-3">
                                      <strong>{attempt.providerName}</strong>
                                      <p className="mt-1 text-xs text-slate-500">{attempt.serviceId ?? attempt.shipmentStatus}</p>
                                    </td>
                                    <td className="px-4 py-3 font-mono text-xs">{attempt.externalId ?? attempt.trackingCode ?? "—"}</td>
                                    <td
                                      className="px-4 py-3 text-slate-400"
                                      title="Phí dự kiến đã thu một lần cho đơn; không thu lại theo lần giao."
                                    >
                                      —
                                    </td>
                                    <td className="px-4 py-3">
                                      <strong className="font-semibold">
                                        {attempt.finalFee != null
                                          ? money(attempt.finalFee)
                                          : attempt.reportedFee != null
                                            ? money(attempt.reportedFee)
                                            : attempt.quotedFee != null
                                              ? money(attempt.quotedFee)
                                              : "Chưa có cước"}
                                      </strong>
                                      <p className="mt-1 text-xs text-slate-500">
                                        {attemptReconciled
                                          ? "Theo chứng từ"
                                          : attempt.reportedFee != null
                                            ? "Hãng ghi nhận · tham khảo"
                                            : attempt.quotedFee != null
                                              ? "Giá API báo · tham khảo"
                                              : "Chưa có dữ liệu cước"}
                                      </p>
                                      {attemptReconciled ? (
                                        <p className="mt-1 text-xs text-slate-500">
                                          {new Date(attempt.feeReconciledAt!).toLocaleString("vi-VN")}
                                          {attempt.feeReconciledByName ? ` · ${attempt.feeReconciledByName}` : ""}
                                        </p>
                                      ) : null}
                                      {attempt.feeReconciliationNote ? (
                                        <p className="mt-1 break-words text-xs text-slate-600">{attempt.feeReconciliationNote}</p>
                                      ) : null}
                                    </td>
                                    <td className="px-4 py-3 text-xs text-slate-500">
                                      {latest.orderFeesAvailable
                                        ? "Đã tính trong chênh lệch tổng đơn"
                                        : "Chưa đủ dữ liệu tính chênh lệch"}
                                    </td>
                                  </tr>
                                );
                              })
                            : null}
                        </Fragment>
                      );
                    })
                  : null}
              </tbody>
            </table>
          </AdminScrollArea>
          <AdminPagination
            page={page}
            pages={reconciliation?.meta.totalPages ?? 1}
            onPageChange={setPage}
          />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[2px] border border-slate-200 bg-white">
          <AdminScrollArea>
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead className="sticky top-0 z-[1] bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Đơn hàng</th>
                  <th className="px-4 py-3">Người nhận</th>
                  <th className="px-4 py-3">Hình thức giao</th>
                  <th className="px-4 py-3">Mã theo dõi / nội bộ</th>
                  <th className="px-4 py-3">Trạng thái giao</th>
                  <th className="px-4 py-3">Thanh toán / phí</th>
                  <th className="px-4 py-3">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? <AdminTableLoadingRows columns={7} rows={5} /> : null}
                {!loading && !error && orders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-500">
                      Không có đơn phù hợp bộ lọc.
                    </td>
                  </tr>
                ) : null}
                {!loading &&
                  orders.map((order) => {
                    const shipment = order.shipment;
                    const isBusy = busy === order.id;
                    const data = ops[order.id];
                    const isManual =
                      order.shippingFulfillmentMode === "MANUAL_EXTERNAL";
                    const isPendingChoice =
                      order.shippingFulfillmentMode === "PENDING_PROVIDER";
                    const liveStatus = String(
                      data?.detail?.status ?? shipment?.status ?? "",
                    ).toUpperCase();
                    return (
                      <Fragment key={order.id}>
                        <tr className="transition-colors hover:bg-[#edf7dc]/30">
                          <td className="px-4 py-3">
                            <Link
                              href={`/admin/orders/${order.id}`}
                              className="font-bold text-vnx-primary hover:underline"
                            >
                              {order.orderCode}
                            </Link>
                            <div
                              className={`mt-1 flex w-fit rounded-[2px] px-2 py-1 text-xs font-semibold ring-1 ring-inset ${orderStatusTone[order.status]}`}
                            >
                              {orderStatuses[order.status]}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold">
                              {order.receiverName}
                            </div>
                            <div className="text-xs text-slate-500">
                              {order.receiverPhone}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-semibold">
                              {isManual
                                ? shipment?.providerName ||
                                  "Giao ngoài hệ thống"
                                : isPendingChoice
                                  ? "Chờ chọn cách giao"
                                  : shipment?.provider === "GHN"
                                    ? "GHN"
                                    : shipment?.provider === "AHAMOVE"
                                      ? "Ahamove"
                                      : "Chưa chọn cách giao"}
                            </span>
                            <div className="text-xs text-slate-500">
                              {isManual
                                ? "Giao thủ công"
                                : isPendingChoice
                                  ? "Chưa tạo vận đơn"
                                  : (shipment?.environment ?? "—")}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">
                            {isManual ? (
                              shipment?.manualTrackingCode ? (
                                <>
                                  <span className="rounded-[2px] bg-slate-50 px-2 py-1 text-slate-700">
                                    {shipment.manualTrackingCode}
                                  </span>
                                  <div className="mt-1 font-sans text-xs text-slate-500">
                                    Mã đơn vị giao
                                  </div>
                                </>
                              ) : (
                                <>
                                  <span className="text-slate-700">
                                    {order.orderCode}-MANUAL-
                                    {shipment?.attemptNumber || 1}
                                  </span>
                                  <div className="mt-1 font-sans text-xs text-slate-500">
                                    Mã nội bộ
                                  </div>
                                </>
                              )
                            ) : shipment?.externalId ? (
                              <span className="rounded-[2px] bg-slate-50 px-2 py-1 text-slate-700">
                                {shipment.externalId}
                              </span>
                            ) : (
                              <span className="text-slate-400">Chưa tạo</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-[2px] px-2 py-1 text-xs font-semibold ring-1 ring-inset ${shipmentStatusTone(isManual ? shipment?.manualStatus : shipment?.status)}`}
                            >
                              {isManual
                                ? manualStatusLabels[
                                    shipment?.manualStatus || ""
                                  ] || "Đã tạo yêu cầu giao"
                                : isPendingChoice
                                  ? "Chờ chọn cách giao"
                                  : shipment?.provider === "AHAMOVE" &&
                                      shipment.status
                                    ? ahamoveMainStatusLabel(shipment.status)
                                    : (shipment?.status ??
                                      "Chưa có trạng thái")}
                            </span>
                            {!isManual &&
                            shipment?.provider === "AHAMOVE" &&
                            shipment.subStatus ? (
                              <div className="mt-1 text-xs text-slate-600">
                                {ahamoveSubStatusLabel(shipment.subStatus)}
                              </div>
                            ) : null}
                            {!isManual &&
                            shipment?.provider === "AHAMOVE" &&
                            shipment.deliveryStatus ? (
                              <div
                                className={`mt-1 text-xs font-semibold ${shipment.deliveryStatus === "FAILED" ? "text-rose-700" : "text-emerald-700"}`}
                              >
                                {ahamoveDeliveryStatusLabel(
                                  shipment.deliveryStatus,
                                )}
                              </div>
                            ) : null}
                            {!isManual &&
                            shipment?.provider === "AHAMOVE" &&
                            shipment.deliveryStatus === "FAILED" ? (
                              <div className="mt-1 max-w-[240px] text-xs text-rose-700">
                                {ahamoveFailureReasonLabel(
                                  shipment.deliveryFailureComment,
                                ) || "Chưa rõ lý do"}
                                <div className="text-slate-500">
                                  {shipment.deliveryFailedAt
                                    ? new Date(
                                        shipment.deliveryFailedAt,
                                      ).toLocaleString("vi-VN")
                                    : "Chưa rõ thời điểm"}
                                </div>
                              </div>
                            ) : null}
                            {!isManual && shipment?.lastError ? (
                              <div className="mt-1 max-w-[220px] text-xs text-red-600">
                                {shipment.lastError}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold">
                              {order.payment?.method === "COD"
                                ? money(order.totalAmount)
                                : (order.payment?.method ?? "—")}
                            </div>
                            <div className="text-xs text-slate-500">
                              {isManual
                                ? `Phí thực tế ${shipment?.manualShippingFee != null ? money(shipment.manualShippingFee) : "chưa nhập"}`
                                : `Phí giao ${shipment?.shippingFee != null ? money(shipment.shippingFee) : money(order.shippingFee)}`}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1.5">
                              {order.status === "CANCELLED" ? (
                                <span className="w-full text-xs font-semibold text-rose-700">
                                  Đơn đã hủy
                                </span>
                              ) : null}
                              {isPendingChoice &&
                              order.status !== "CANCELLED" ? (
                                <Link
                                  href={`/admin/orders/${order.id}`}
                                  className="rounded-[2px] bg-vnx-primary px-2.5 py-1.5 text-xs font-bold text-white hover:bg-vnx-primary-hover"
                                >
                                  Chọn cách giao
                                </Link>
                              ) : null}
                              {isManual ? (
                                <Link
                                  href={`/admin/orders/${order.id}`}
                                  className="rounded-[2px] border border-vnx-primary px-2.5 py-1.5 text-xs font-bold text-vnx-primary hover:bg-[#edf7dc]"
                                >
                                  Quản lý giao thủ công
                                </Link>
                              ) : null}
                              {!shipment?.externalId &&
                              shipment &&
                              shipment.provider !== "MANUAL" &&
                              ["CONFIRMED", "SHIPPING"].includes(
                                order.status,
                              ) ? (
                                <button
                                  disabled={isBusy}
                                  onClick={() => void act(order, "create")}
                                  className="rounded-[2px] bg-vnx-primary px-2.5 py-1.5 text-xs font-bold text-white hover:bg-vnx-primary-hover disabled:opacity-50"
                                >
                                  Tạo vận đơn
                                </button>
                              ) : null}
                              {order.status === "CANCELLED" &&
                              !shipment?.externalId &&
                              !isManual ? (
                                <span className="w-full text-xs text-slate-500">
                                  Không tạo chuyến mới
                                </span>
                              ) : null}
                              {shipment?.externalId ? (
                                <>
                                  <button
                                    aria-label="Đồng bộ trạng thái"
                                    disabled={isBusy}
                                    onClick={() => void act(order, "sync")}
                                    title="Đồng bộ trạng thái"
                                    className="rounded-[2px] border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                  >
                                    <RefreshCw
                                      className={`h-4 w-4 ${isBusy ? "animate-spin" : ""}`}
                                    />
                                  </button>
                                  <button
                                    disabled={isBusy}
                                    onClick={() =>
                                      void readOperations(order.id)
                                    }
                                    className="rounded-[2px] border border-vnx-primary px-2.5 py-1.5 text-xs font-bold text-vnx-primary hover:bg-[#edf7dc]"
                                  >
                                    Chi tiết
                                  </button>
                                  {shipment.trackingUrl ? (
                                    <a
                                      href={shipment.trackingUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      title="Mở tracking"
                                      aria-label="Mở tracking"
                                      className="rounded-[2px] border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-50"
                                    >
                                      <ExternalLink className="h-4 w-4" />
                                    </a>
                                  ) : null}
                                </>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                        {expanded === order.id && data ? (
                          <tr>
                            <td colSpan={7} className="bg-slate-50 px-5 py-4">
                              <div className="flex flex-wrap items-start justify-between gap-4">
                                <div className="grid min-w-[300px] flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                  <div>
                                    <div className="text-xs text-slate-500">
                                      Trạng thái chi tiết
                                    </div>
                                    <strong>
                                      {data.detail?.status ??
                                        data.detail?.order_status ??
                                        shipment?.status}
                                    </strong>
                                  </div>
                                  <div>
                                    <div className="text-xs text-slate-500">
                                      COD hãng
                                    </div>
                                    <strong>
                                      {data.codAmount != null
                                        ? money(data.codAmount)
                                        : data.detail?.cod_amount != null
                                          ? money(data.detail.cod_amount)
                                          : "—"}
                                    </strong>
                                  </div>
                                  <div>
                                    <div className="text-xs text-slate-500">
                                      COD đã thu / chuyển
                                    </div>
                                    <strong>
                                      {data.detail?.codCollected == null
                                        ? "—"
                                        : data.detail.codCollected
                                          ? "Đã thu"
                                          : "Chưa thu"}{" "}
                                      /{" "}
                                      {data.detail?.codTransferred == null
                                        ? "—"
                                        : data.detail.codTransferred
                                          ? "Đã chuyển"
                                          : "Chưa chuyển"}
                                    </strong>
                                  </div>
                                  <div>
                                    <div className="text-xs text-slate-500">
                                      Thời gian đồng bộ
                                    </div>
                                    <strong>
                                      {shipment?.lastSyncedAt
                                        ? new Date(
                                            shipment.lastSyncedAt,
                                          ).toLocaleString("vi-VN")
                                        : "—"}
                                    </strong>
                                  </div>
                                  {data.detail?.total_fee != null ? (
                                    <div>
                                      <div className="text-xs text-slate-500">
                                        Phí hãng
                                      </div>
                                      <strong>
                                        {money(data.detail.total_fee)}
                                      </strong>
                                    </div>
                                  ) : null}
                                  {data.trackingUrl ? (
                                    <div>
                                      <div className="text-xs text-slate-500">
                                        Theo dõi
                                      </div>
                                      <a
                                        href={data.trackingUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 font-semibold text-vnx-primary hover:underline"
                                      >
                                        Mở tracking{" "}
                                        <ExternalLink className="h-3.5 w-3.5" />
                                      </a>
                                    </div>
                                  ) : null}
                                  {data.fees ? (
                                    <div className="sm:col-span-2">
                                      <div className="text-xs text-slate-500">
                                        Chi tiết phí GHN
                                      </div>
                                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                                        {Object.entries(data.fees).map(
                                          ([name, value]) => (
                                            <span key={name}>
                                              {name}:{" "}
                                              <b>{money(Number(value))}</b>
                                            </span>
                                          ),
                                        )}
                                      </div>
                                    </div>
                                  ) : null}
                                  {data.feesError ? (
                                    <div className="sm:col-span-2 text-xs text-amber-800">
                                      {data.feesError}
                                    </div>
                                  ) : null}
                                  {data.detail?.note ? (
                                    <div className="sm:col-span-2">
                                      <div className="text-xs text-slate-500">
                                        Ghi chú vận đơn
                                      </div>
                                      {data.detail.note}
                                    </div>
                                  ) : null}
                                </div>
                                <div className="flex max-w-full flex-wrap gap-2">
                                  {shipment?.provider === "GHN" ? (
                                    <>
                                      <button
                                        onClick={() =>
                                          void printLabel(order.id)
                                        }
                                        disabled={isBusy}
                                        className="inline-flex items-center gap-1.5 rounded-[2px] border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100"
                                      >
                                        <Printer className="h-3.5 w-3.5" /> In
                                        phiếu
                                      </button>
                                      <button
                                        onClick={() => void act(order, "cod")}
                                        disabled={isBusy}
                                        className="rounded-[2px] border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100"
                                      >
                                        Sửa COD
                                      </button>
                                      {canGhnRedeliver(liveStatus) ? (
                                        <button
                                          onClick={() =>
                                            void act(order, "redeliver")
                                          }
                                          disabled={isBusy}
                                          className="inline-flex items-center gap-1.5 rounded-[2px] border border-vnx-primary bg-white px-2.5 py-1.5 text-xs font-semibold text-vnx-primary hover:bg-[#edf7dc]"
                                        >
                                          <PackageCheck className="h-3.5 w-3.5" />{" "}
                                          Giao lại
                                        </button>
                                      ) : null}
                                      {canGhnReturn(liveStatus) ? (
                                        <button
                                          onClick={() =>
                                            void act(order, "return")
                                          }
                                          disabled={isBusy}
                                          className="rounded-[2px] border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                                        >
                                          Hoàn hàng
                                        </button>
                                      ) : null}
                                    </>
                                  ) : null}
                                  {(
                                    shipment?.provider === "GHN"
                                      ? ![
                                          "CANCELLED",
                                          "DELIVERED",
                                          "RETURNED",
                                        ].includes(liveStatus)
                                      : canAhamoveCancel(liveStatus)
                                  ) ? (
                                    <button
                                      onClick={() => void act(order, "cancel")}
                                      disabled={isBusy}
                                      className="inline-flex items-center gap-1.5 rounded-[2px] border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                                    >
                                      <XCircle className="h-3.5 w-3.5" /> Hủy
                                      vận đơn
                                    </button>
                                  ) : null}
                                  <button
                                    onClick={() => setExpanded(null)}
                                    className="rounded-[2px] px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white"
                                  >
                                    Thu gọn
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
              </tbody>
            </table>
          </AdminScrollArea>
          <AdminPagination page={page} pages={pages} onPageChange={setPage} />
        </div>
      )}
    </section>
  );
}
