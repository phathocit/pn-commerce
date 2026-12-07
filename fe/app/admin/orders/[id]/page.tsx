"use client";

import Link from "next/link";
import Image from "next/image";
import { createPortal } from "react-dom";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  ImageIcon,
  LoaderCircle,
  PackageCheck,
  Radio,
  RefreshCw,
  Truck,
  XCircle,
  Clock3,
  Printer,
} from "lucide-react";
import {
  assignAdminShippingProvider,
  confirmAdminShipping,
  createAdminManualShipment,
  createAdminShipment,
  getAdminOrder,
  getAdminShipmentPrintUrl,
  quoteAdminShippingConfirmation,
  receiveAdminOrderStock,
  reconcileAdminVnpayPayment,
  retryAdminAhamoveShipment,
  syncAdminShipment,
  updateAdminManualShippingAddress,
  updateAdminManualShipment,
  updateAdminOrderItemShippingDimensions,
  updateAdminPcBuildShippingPackages,
  updateAdminOrderStatus,
  type AdminOrder,
  type AdminShippingAddressInput,
  type AdminShippingConfirmationInput,
  type AdminShippingQuote,
  type ManualShipmentUpdate,
  type OrderStatus,
  type PcBuildPackageInput,
} from "@/lib/api/admin-orders";
import { getMediaUrl } from "@/lib/api/products";
import {
  VietmapAddressInput,
  type VietmapAddress,
  type VietmapCoordinates,
} from "@/features/addresses/components/vietmap-address-input";
import {
  AddressAutocomplete,
  type AddressOption,
} from "@/features/addresses/components/address-autocomplete";
import { browserApi } from "@/lib/http/browser-api";
import { getCancellationNotice } from "@/lib/orders/cancellation-notice";
import {
  ahamoveDeliveryStatusLabel,
  ahamoveFailureReasonLabel,
  ahamoveMainStatusLabel,
  ahamoveSubStatusLabel,
} from "@/lib/logistics/ahamove-status";
import { ensureAuthenticated } from "@/features/auth/services/auth-session.controller";
import { AdminPageSkeleton } from "@/components/shared/route-skeletons";

const statusNames: Record<OrderStatus, string> = {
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
  COMPLETED:
    "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200",
  CANCELLED: "bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-200",
};
const money = (value: string | number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(
    Number(value),
  );
const manualShipmentStatuses: Record<string, string> = {
  CREATED: "Đã tạo yêu cầu giao",
  IN_TRANSIT: "Đang giao",
  DELIVERED: "Đã giao",
  FAILED: "Giao thất bại",
  CANCELLED: "Đã hủy",
};
const manualShipmentTransitions: Record<string, string[]> = {
  CREATED: ["IN_TRANSIT", "FAILED", "CANCELLED"],
  IN_TRANSIT: ["DELIVERED", "FAILED", "CANCELLED"],
};
type PcBuildPackageDraft = Record<string, string>;
type ShippingItemDimensionsDraft = { weightGrams: string; lengthCm: string; widthCm: string; heightCm: string };
const pcBuildGroupsForOrder = (items: AdminOrder["items"] = []) => {
  const groups = new Map<string, { id: string; name: string; quantity: number }>();
  for (const item of items ?? []) {
    const pcBuild = item.productSnapshot.pcBuild;
    if (pcBuild?.id) groups.set(pcBuild.id, { id: pcBuild.id, name: pcBuild.name, quantity: item.quantity });
  }
  return [...groups.values()];
};

export default function AdminOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [order, setOrder] = useState<AdminOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingPcBuildPackages, setSavingPcBuildPackages] = useState(false);
  const [pcBuildPackageMessage, setPcBuildPackageMessage] = useState("");
  const [confirmOrderOpen, setConfirmOrderOpen] = useState(false);
  const [cancelOrderOpen, setCancelOrderOpen] = useState(false);
  const [retryShipmentOpen, setRetryShipmentOpen] = useState(false);
  const [retryCustomerConfirmed, setRetryCustomerConfirmed] = useState(false);
  const [manualShipmentOpen, setManualShipmentOpen] = useState(false);
  const [manualProviderName, setManualProviderName] = useState("");
  const [manualTrackingCode, setManualTrackingCode] = useState("");
  const [manualTrackingUrl, setManualTrackingUrl] = useState("");
  const [manualShippingFee, setManualShippingFee] = useState("");
  const [manualShipmentNote, setManualShipmentNote] = useState("");
  const [manualStatusToUpdate, setManualStatusToUpdate] = useState<
    ManualShipmentUpdate["status"] | null
  >(null);
  const [manualStatusNote, setManualStatusNote] = useState("");
  const [cancelNote, setCancelNote] = useState("");
  const [reconciling, setReconciling] = useState(false);
  const [shipmentBusy, setShipmentBusy] = useState(false);
  const [receivingStockItemId, setReceivingStockItemId] = useState("");
  const [printingLabel, setPrintingLabel] = useState(false);
  const [printSize, setPrintSize] = useState<"A5" | "80x80" | "52x70">("A5");
  const [reconcileMessage, setReconcileMessage] = useState("");
  const [stockReceivedMessage, setStockReceivedMessage] = useState("");
  const [error, setError] = useState("");
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [shippingFixOpen, setShippingFixOpen] = useState(false);
  const [shippingDimensionsItem, setShippingDimensionsItem] = useState<NonNullable<AdminOrder["items"]>[number] | null>(null);
  const [shippingDimensionsDraft, setShippingDimensionsDraft] = useState<ShippingItemDimensionsDraft>({ weightGrams: "", lengthCm: "", widthCm: "", heightCm: "" });
  const [addressReviewMode, setAddressReviewMode] = useState(false);
  const [shippingPhone, setShippingPhone] = useState("");
  const [shippingProvince, setShippingProvince] = useState("");
  const [shippingWard, setShippingWard] = useState("");
  const [shippingAddressDetail, setShippingAddressDetail] = useState("");
  const [shippingAddressFormat, setShippingAddressFormat] = useState<
    "CURRENT" | "LEGACY"
  >("CURRENT");
  const [manualAddressEntry, setManualAddressEntry] = useState(false);
  const [provinces, setProvinces] = useState<AddressOption[]>([]);
  const [districts, setDistricts] = useState<AddressOption[]>([]);
  const [wards, setWards] = useState<AddressOption[]>([]);
  const [provinceCode, setProvinceCode] = useState("");
  const [districtCode, setDistrictCode] = useState("");
  const [wardCode, setWardCode] = useState("");
  const [addressOptionsLoading, setAddressOptionsLoading] = useState(false);
  const [selectedShippingAddress, setSelectedShippingAddress] =
    useState<VietmapAddress | null>(null);
  const [shippingCoordinates, setShippingCoordinates] =
    useState<VietmapCoordinates | null>(null);
  const [shippingCoordinatesLoading, setShippingCoordinatesLoading] =
    useState(false);
  const [pcBuildPackageDrafts, setPcBuildPackageDrafts] = useState<
    Record<string, PcBuildPackageDraft>
  >({});
  const [shippingQuotes, setShippingQuotes] = useState<AdminShippingQuote[]>(
    [],
  );
  const [selectedShippingQuote, setSelectedShippingQuote] = useState("");
  const [quotingShipping, setQuotingShipping] = useState(false);
  const [shippingUnavailable, setShippingUnavailable] = useState<string[]>([]);
  const [shippingResolveError, setShippingResolveError] = useState("");
  const pcBuildGroups = useMemo(() => pcBuildGroupsForOrder(order?.items), [order?.items]);
  const savedPcBuildPackages = useMemo(() => order?.pcBuildShippingPackages ?? [], [order?.pcBuildShippingPackages]);
  const savedPcBuildPackageMap = useMemo(() => new Map(savedPcBuildPackages.map((entry) => [entry.pcBuildId, entry])), [savedPcBuildPackages]);
  const currentPcBuildPackages = useMemo(() => pcBuildGroups.map((group) => {
    const draft = pcBuildPackageDrafts[group.id];
    const saved = savedPcBuildPackageMap.get(group.id);
    return {
      pcBuildId: group.id,
      weightGrams: Number(draft?.weightGrams ?? saved?.weightGrams ?? ""),
      lengthCm: Number(draft?.lengthCm ?? saved?.lengthCm ?? ""),
      widthCm: Number(draft?.widthCm ?? saved?.widthCm ?? ""),
      heightCm: Number(draft?.heightCm ?? saved?.heightCm ?? ""),
    };
  }), [pcBuildGroups, pcBuildPackageDrafts, savedPcBuildPackageMap]);
  const pcBuildPackagesReady = currentPcBuildPackages.every((entry) =>
    [entry.weightGrams, entry.lengthCm, entry.widthCm, entry.heightCm].every((value) => Number.isSafeInteger(value) && value > 0),
  );
  const pcBuildPackagesSavedReady = pcBuildGroups.every((group) => {
    const saved = savedPcBuildPackageMap.get(group.id);
    const current = currentPcBuildPackages.find((entry) => entry.pcBuildId === group.id);
    return Boolean(
      saved && current &&
      [saved.weightGrams, saved.lengthCm, saved.widthCm, saved.heightCm].every(
        (value) => Number.isSafeInteger(value) && value > 0,
      ) &&
      saved.weightGrams === current.weightGrams &&
      saved.lengthCm === current.lengthCm &&
      saved.widthCm === current.widthCm &&
      saved.heightCm === current.heightCm,
    );
  });
  const missingShippingProductItems = useMemo(() => (order?.items ?? []).filter((item) => {
    if (item.productSnapshot.pcBuild) return false;
    return ([
      [item.productSnapshot.shippingWeightGrams, item.variant?.shippingWeightGrams],
      [item.productSnapshot.shippingLengthCm, item.variant?.shippingLengthCm],
      [item.productSnapshot.shippingWidthCm, item.variant?.shippingWidthCm],
      [item.productSnapshot.shippingHeightCm, item.variant?.shippingHeightCm],
    ] as const).some(([snapshotValue, variantValue]) => {
      const value = snapshotValue != null && Number(snapshotValue) > 0 ? snapshotValue : variantValue;
      return value == null || !Number.isInteger(Number(value)) || Number(value) <= 0;
    });
  }), [order?.items]);
  const renderPcBuildPackageInputs = () => pcBuildGroups.length ? (
    <section className="rounded-[2px] border border-blue-200 bg-blue-50/70 p-3">
      <h3 className="text-sm font-bold text-slate-900">Kiện PC sau khi lắp ráp</h3>
      <p className="mt-1 text-xs leading-5 text-slate-600">Nhập kích thước thùng và tổng khối lượng bộ PC đã lắp, gồm vật liệu đóng gói. Hệ thống sẽ tự báo lại phí theo địa chỉ hiện tại và dùng thông số này để tạo vận đơn.</p>
      <div className="mt-2 grid gap-3">
        {pcBuildGroups.map((group) => {
          const draft = pcBuildPackageDrafts[group.id] ?? {};
          const saved = savedPcBuildPackageMap.get(group.id);
          return <div key={group.id} className="rounded-[2px] border border-blue-100 bg-white p-3">
            <p className="mb-2 text-xs font-semibold text-slate-800">{group.name} · {group.quantity} bộ</p>
            <div className="grid grid-cols-4 gap-2">
              {([['lengthCm', 'D', 'Dài'], ['widthCm', 'R', 'Rộng'], ['heightCm', 'C', 'Cao'], ['weightGrams', 'KL', 'Khối lượng']] as const).map(([key, label, fullLabel]) => (
                <label key={key} title={fullLabel} className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-600">
                  <span>{label} ({key === "weightGrams" ? "g" : "cm"})</span>
                  <input aria-label={`${fullLabel} (${key === "weightGrams" ? "g" : "cm"})`} type="number" min={1} max={key === "weightGrams" ? 50000 : 200} step={1} value={draft[key] ?? saved?.[key] ?? ""} onChange={(event) => { setPcBuildPackageDrafts((current) => ({ ...current, [group.id]: { ...current[group.id], [key]: event.target.value } })); setPcBuildPackageMessage(""); setShippingQuotes([]); setSelectedShippingQuote(""); }} className="h-8 min-w-0 w-full rounded-[2px] border border-slate-300 px-1.5 text-xs font-normal text-slate-800" />
                </label>
              ))}
            </div>
          </div>;
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {pcBuildPackageMessage ? (
          <p role="status" className="mr-auto text-xs font-medium text-emerald-700">
            {pcBuildPackageMessage}
          </p>
        ) : null}
        <button
          type="button"
          disabled={savingPcBuildPackages || !pcBuildPackagesReady}
          onClick={() => void savePcBuildPackages()}
          className="h-9 cursor-pointer rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {savingPcBuildPackages ? "Đang lưu…" : "Lưu thông số kiện"}
        </button>
      </div>
    </section>
  ) : null;
  const shippingQuoteInFlight = useRef(false);
  const printDateRef = useRef<HTMLSpanElement>(null);
  const printLogoRef = useRef<HTMLImageElement>(null);
  const [printPortal, setPrintPortal] = useState<HTMLElement | null>(null);
  useEffect(() => setPrintPortal(document.body), []);
  const printOrder = useCallback(async () => {
    if (printDateRef.current)
      printDateRef.current.textContent = new Date().toLocaleString("vi-VN");
    try {
      await printLogoRef.current?.decode();
    } catch {
      // Continue printing the order details if the logo cannot be decoded.
    }
    window.print();
  }, []);
  useEffect(() => {
    const handlePrintShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") {
        event.preventDefault();
        printOrder();
      }
    };
    window.addEventListener("keydown", handlePrintShortcut);
    return () => window.removeEventListener("keydown", handlePrintShortcut);
  }, [printOrder]);
  useEffect(() => {
    let active = true;
    browserApi<AddressOption[]>(
      `/logistics/addresses/provinces?format=${shippingAddressFormat}`,
      { cache: "no-store" },
    )
      .then((items) => {
        if (active) setProvinces(items);
      })
      .catch(() => {
        if (active) setProvinces([]);
      });
    return () => {
      active = false;
    };
  }, [shippingAddressFormat]);
  useEffect(() => {
    if (!provinceCode) return;
    let active = true;
    const path =
      shippingAddressFormat === "LEGACY"
        ? `/logistics/addresses/provinces/${encodeURIComponent(provinceCode)}/districts`
        : `/logistics/addresses/provinces/${encodeURIComponent(provinceCode)}/wards`;
    browserApi<AddressOption[]>(path, { cache: "no-store" })
      .then((items) => {
        if (active && shippingAddressFormat === "LEGACY") setDistricts(items);
        else if (active) setWards(items);
      })
      .catch(() => {
        if (active && shippingAddressFormat === "LEGACY") setDistricts([]);
        else if (active) setWards([]);
      })
      .finally(() => {
        if (active) setAddressOptionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [provinceCode, shippingAddressFormat]);
  useEffect(() => {
    if (shippingAddressFormat !== "LEGACY" || !districtCode) return;
    let active = true;
    browserApi<AddressOption[]>(
      `/logistics/addresses/districts/${encodeURIComponent(districtCode)}/wards`,
      { cache: "no-store" },
    )
      .then((items) => {
        if (active) setWards(items);
      })
      .catch(() => {
        if (active) setWards([]);
      })
      .finally(() => {
        if (active) setAddressOptionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [districtCode, shippingAddressFormat]);
  const load = useCallback(() => {
    setLoading(true);
    getAdminOrder(id)
      .then((nextOrder) => {
        setOrder(nextOrder);
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setLoading(false));
  }, [id]);
  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useEffect(() => setPcBuildPackageDrafts({}), [id]);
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
        load();
      });
      socket.on("disconnect", () => setRealtimeConnected(false));
      socket.on("logistics:shipment", (update: { orderId?: string }) => {
        if (update.orderId === id) load();
      });
    });
    return () => {
      active = false;
      socket?.disconnect();
      setRealtimeConnected(false);
    };
  }, [id, load]);
  async function setStatus(
    status: OrderStatus,
    cancelNote?: string,
    pcBuildPackages?: PcBuildPackageInput[],
  ) {
    if (!order || saving) return;
    setSaving(true);
    setError("");
    try {
      await updateAdminOrderStatus(order.id, status, cancelNote, pcBuildPackages);
      load();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Không cập nhật được trạng thái đơn.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function reconcilePayment() {
    if (!order || reconciling) return;
    setReconciling(true);
    setError("");
    setReconcileMessage("");
    try {
      const result = await reconcileAdminVnpayPayment(order.id);
      setReconcileMessage(result.message);
      load();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Không thể đối soát giao dịch VNPay.",
      );
    } finally {
      setReconciling(false);
    }
  }

  async function receiveStockForOrder(itemId: string, quantity: number) {
    if (
      !order ||
      receivingStockItemId ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    )
      return;
    setReceivingStockItemId(itemId);
    setError("");
    setStockReceivedMessage("");
    try {
      const result = await receiveAdminOrderStock(order.id, itemId, quantity);
      setOrder(await getAdminOrder(order.id));
      const stockAction = [
        result.reusedQuantity > 0 ? `dùng ${result.reusedQuantity} sản phẩm có sẵn` : null,
        result.addedQuantity > 0 ? `nhập thêm ${result.addedQuantity} sản phẩm` : null,
      ].filter(Boolean).join(", ");
      if (result.remainingForOrder > 0)
        setStockReceivedMessage(
          `Đã ${stockAction} và giữ cho đơn. Mặt hàng này còn cần ${result.remainingForOrder}.`,
        );
      else
        setStockReceivedMessage(
          `Đã ${stockAction} và giữ đủ mặt hàng này cho đơn.`,
        );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Không thể nhập và giữ hàng cho đơn.",
      );
    } finally {
      setReceivingStockItemId("");
    }
  }

  async function savePcBuildPackages() {
    if (!order || savingPcBuildPackages || !pcBuildPackagesReady) return;
    setSavingPcBuildPackages(true);
    setPcBuildPackageMessage("");
    try {
      const updated = await updateAdminPcBuildShippingPackages(
        order.id,
        currentPcBuildPackages,
      );
      setOrder(updated);
      setPcBuildPackageDrafts({});
      setPcBuildPackageMessage(
        order.shippingFulfillmentMode === "INTEGRATED" &&
          updated.shippingFulfillmentMode === "PENDING_PROVIDER"
          ? "Đã lưu. Hãy chọn lại hãng để báo phí theo kiện mới."
          : "Đã lưu thông số kiện PC.",
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Không thể lưu thông số kiện PC.",
      );
    } finally {
      setSavingPcBuildPackages(false);
    }
  }

  async function openShippingConfirmation() {
    if (!order) return;
    const addressFormat =
      order.shippingAddressFormat === "LEGACY" ? "LEGACY" : "CURRENT";
    setShippingPhone(order.receiverPhone);
    setShippingProvince(order.shippingProvince);
    setShippingWard(order.shippingWard);
    setShippingAddressDetail(order.shippingAddressDetail);
    setShippingAddressFormat(addressFormat);
    setSelectedShippingAddress(null);
    const latitude = order.shippingLatitude;
    const longitude = order.shippingLongitude;
    setShippingCoordinates(
      latitude != null && longitude != null ? { latitude, longitude } : null,
    );
    setShippingCoordinatesLoading(false);
    setManualAddressEntry(false);
    setAddressReviewMode(false);
    setProvinceCode(order.shippingProvinceCode ?? "");
    setDistrictCode(order.shippingDistrictCode ?? "");
    setWardCode(order.shippingWardCode ?? "");
    setShippingQuotes([]);
    setSelectedShippingQuote("");
    setShippingUnavailable([]);
    setShippingResolveError("");
    setShippingFixOpen(true);
    if (!pcBuildPackagesSavedReady) {
      setShippingResolveError(
        "Chưa lưu đủ thông số kiện PC. Hãy đóng cửa sổ này, lưu thông số trong box Kiện PC sau khi lắp ráp rồi chọn hãng lại.",
      );
    }
  }

  const shippingAddressInput = useCallback((): AdminShippingAddressInput => {
    const province = selectedShippingAddress?.provinceCode ?? provinceCode;
    const district = selectedShippingAddress?.districtCode ?? districtCode;
    const ward = selectedShippingAddress?.wardCode ?? wardCode;
    if (
      (addressReviewMode && !selectedShippingAddress && !manualAddressEntry) ||
      !province ||
      !ward ||
      (shippingAddressFormat === "LEGACY" && !district)
    )
      throw new Error(
        "Hãy chọn địa chỉ VietMap hoặc nhập đủ tỉnh/thành phố, phường/xã và quận/huyện nếu dùng địa chỉ cũ.",
      );
    const provinceName =
      selectedShippingAddress?.provinceName ??
      provinces.find((item) => item.id === province)?.name ??
      shippingProvince;
    const districtName =
      selectedShippingAddress?.districtName ??
      districts.find((item) => item.id === district)?.name ??
      "";
    const wardName =
      selectedShippingAddress?.wardName ??
      wards.find((item) => item.id === ward)?.name ??
      shippingWard;
    if (!pcBuildPackagesSavedReady)
      throw new Error("Hãy lưu đủ thông số kiện PC trước khi chọn hãng vận chuyển.");
    return {
      receiverPhone: shippingPhone,
      shippingAddressFormat,
      shippingProvinceCode: province,
      shippingProvince: provinceName,
      ...(shippingAddressFormat === "LEGACY"
        ? { shippingDistrictCode: district, shippingDistrict: districtName }
        : {}),
      shippingWardCode: ward,
      shippingWard: wardName,
      shippingAddressDetail,
      ...(currentPcBuildPackages.length ? { pcBuildPackages: currentPcBuildPackages } : {}),
      ...(shippingCoordinates
        ? {
            destinationLatitude: shippingCoordinates.latitude,
            destinationLongitude: shippingCoordinates.longitude,
          }
        : {}),
    };
  }, [
    addressReviewMode,
    districtCode,
    districts,
    manualAddressEntry,
    provinceCode,
    provinces,
    selectedShippingAddress,
    shippingAddressDetail,
    shippingAddressFormat,
    shippingCoordinates,
    currentPcBuildPackages,
    pcBuildPackagesSavedReady,
    shippingPhone,
    shippingProvince,
    shippingWard,
    wardCode,
    wards,
  ]);

  function shippingConfirmationInput(
    quote: AdminShippingQuote,
  ): AdminShippingConfirmationInput {
    const address = shippingAddressInput();
    if (
      quote.provider === "AHAMOVE" &&
      (!shippingCoordinates || !quote.serviceId)
    )
      throw new Error(
        "Ahamove cần địa chỉ có tọa độ VietMap và dịch vụ khả dụng.",
      );
    return {
      ...address,
      shippingProvider: quote.provider,
      ...(quote.serviceId ? { shippingServiceId: quote.serviceId } : {}),
    };
  }

  const quoteShipping = useCallback(async () => {
    if (!order || shippingQuoteInFlight.current) return;
    shippingQuoteInFlight.current = true;
    setQuotingShipping(true);
    setShippingResolveError("");
    setShippingQuotes([]);
    setSelectedShippingQuote("");
    setShippingUnavailable([]);
    try {
      const result = await quoteAdminShippingConfirmation(
        order.id,
        shippingAddressInput(),
      );
      setShippingQuotes(result.options);
      setShippingUnavailable(result.unavailable);
      if (!result.options.length && !result.unavailable.length)
        setShippingResolveError(
          "Chưa có hãng vận chuyển nào báo được phí cho địa chỉ này.",
        );
      else if (!result.options.length)
        setShippingResolveError(result.unavailable.join(" "));
    } catch (reason) {
      setShippingResolveError(
        reason instanceof Error
          ? reason.message
          : "Đơn vị vận chuyển chưa báo được phí cho địa chỉ này.",
      );
    } finally {
      shippingQuoteInFlight.current = false;
      setQuotingShipping(false);
    }
  }, [order, shippingAddressInput]);

  function openShippingDimensions(item: NonNullable<AdminOrder["items"]>[number]) {
    const value = (snapshotValue?: number | null, variantValue?: number | null) =>
      String(snapshotValue != null && snapshotValue > 0 ? snapshotValue : variantValue ?? "");
    setShippingDimensionsItem(item);
    setShippingDimensionsDraft({
      weightGrams: value(item.productSnapshot.shippingWeightGrams, item.variant?.shippingWeightGrams),
      lengthCm: value(item.productSnapshot.shippingLengthCm, item.variant?.shippingLengthCm),
      widthCm: value(item.productSnapshot.shippingWidthCm, item.variant?.shippingWidthCm),
      heightCm: value(item.productSnapshot.shippingHeightCm, item.variant?.shippingHeightCm),
    });
  }

  async function saveShippingDimensions() {
    if (!order || !shippingDimensionsItem || saving) return;
    const dimensions = Object.fromEntries(Object.entries(shippingDimensionsDraft).map(([key, value]) => [key, Number(value)])) as Record<keyof ShippingItemDimensionsDraft, number>;
    if (Object.values(dimensions).some((value) => !Number.isSafeInteger(value) || value <= 0)) {
      setShippingResolveError("Nhập số nguyên lớn hơn 0 cho đủ khối lượng và kích thước.");
      return;
    }
    setSaving(true);
    setShippingResolveError("");
    try {
      const updated = await updateAdminOrderItemShippingDimensions(order.id, {
        itemId: shippingDimensionsItem.id,
        ...dimensions,
      });
      setOrder(updated);
      setShippingDimensionsItem(null);
      setShippingQuotes([]);
      setSelectedShippingQuote("");
      await quoteShipping();
    } catch (reason) {
      setShippingResolveError(reason instanceof Error ? reason.message : "Không thể lưu thông số sản phẩm.");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    const canChangeCarrier =
      order?.status === "CONFIRMED" &&
      ["PENDING_PROVIDER", "INTEGRATED"].includes(order.shippingFulfillmentMode ?? "") &&
      !order.shipment?.externalId;
    const addressReady = Boolean(
      selectedShippingAddress ||
      ((manualAddressEntry || (canChangeCarrier && !addressReviewMode)) &&
        provinceCode &&
        wardCode &&
        (shippingAddressFormat !== "LEGACY" || districtCode)),
    );
    const shouldQuote = canChangeCarrier
      ? !manualAddressEntry && (!addressReviewMode || Boolean(selectedShippingAddress))
      : addressReviewMode && Boolean(selectedShippingAddress);
    if (!shippingFixOpen || !shouldQuote || !addressReady || shippingCoordinatesLoading || !pcBuildPackagesSavedReady)
      return;
    const timer = window.setTimeout(() => void quoteShipping(), 350);
    return () => window.clearTimeout(timer);
  }, [
    addressReviewMode,
    districtCode,
    manualAddressEntry,
    order,
    provinceCode,
    quoteShipping,
    selectedShippingAddress,
    shippingFixOpen,
    shippingAddressFormat,
    shippingCoordinatesLoading,
    pcBuildPackagesSavedReady,
    wardCode,
  ]);

  async function saveShippingConfirmation() {
    if (!order || saving) return;
    setSaving(true);
    setShippingResolveError("");
    try {
      const quote = shippingQuotes.find(
        (item) =>
          `${item.provider}:${item.serviceId ?? ""}` === selectedShippingQuote,
      );
      if (!quote)
        throw new Error(
          "Hãy tính phí và chọn đơn vị vận chuyển trước khi lưu.",
        );
      if (manualCarrierSelection) {
        const address = shippingAddressInput();
        await updateAdminManualShippingAddress(order.id, {
          receiverName: order.receiverName,
          receiverPhone: address.receiverPhone,
          addressFormat: address.shippingAddressFormat,
          provinceCode: address.shippingProvinceCode,
          districtCode: address.shippingDistrictCode,
          wardCode: address.shippingWardCode,
          addressDetail: address.shippingAddressDetail,
          latitude: address.destinationLatitude,
          longitude: address.destinationLongitude,
          pcBuildPackages: address.pcBuildPackages,
        });
        await assignAdminShippingProvider(
          order.id,
          quote.provider,
          quote.serviceId ?? undefined,
          quote.fee,
        );
      } else {
        await confirmAdminShipping(order.id, {
          ...shippingConfirmationInput(quote),
          shippingFee: quote.fee,
        });
      }
      setShippingFixOpen(false);
      setOrder(await getAdminOrder(order.id));
    } catch (reason) {
      setShippingResolveError(
        reason instanceof Error
          ? reason.message
          : "Không lưu được phí giao hàng.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function runShipment(action: "create" | "sync") {
    if (!order || shipmentBusy) return;
    setShipmentBusy(true);
    setError("");
    try {
      if (action === "create") await createAdminShipment(order.id);
      else await syncAdminShipment(order.id);
      // Shipment endpoints return a compact order payload without timeline events.
      // Reload the full order so syncing cannot replace the history with an empty list.
      setOrder(await getAdminOrder(order.id));
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Không thể xử lý vận đơn.",
      );
      load();
    } finally {
      setShipmentBusy(false);
    }
  }

  async function createManualDelivery() {
    if (!order || shipmentBusy || !manualProviderName.trim()) return;
    setShipmentBusy(true);
    setError("");
    try {
      await createAdminManualShipment(order.id, {
        providerName: manualProviderName.trim(),
        ...(manualTrackingCode.trim()
          ? { trackingCode: manualTrackingCode.trim() }
          : {}),
        ...(manualTrackingUrl.trim()
          ? { trackingUrl: manualTrackingUrl.trim() }
          : {}),
        ...(manualShippingFee
          ? { shippingFee: Number(manualShippingFee) }
          : {}),
        ...(manualShipmentNote.trim()
          ? { note: manualShipmentNote.trim() }
          : {}),
      });
      setManualShipmentOpen(false);
      setManualProviderName("");
      setManualTrackingCode("");
      setManualTrackingUrl("");
      setManualShippingFee("");
      setManualShipmentNote("");
      setOrder(await getAdminOrder(order.id));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Không thể ghi nhận giao thủ công.",
      );
    } finally {
      setShipmentBusy(false);
    }
  }

  async function updateManualDelivery(input: ManualShipmentUpdate) {
    if (!order || shipmentBusy) return false;
    setShipmentBusy(true);
    setError("");
    try {
      await updateAdminManualShipment(order.id, input);
      setOrder(await getAdminOrder(order.id));
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Không thể cập nhật giao thủ công.",
      );
      return false;
    } finally {
      setShipmentBusy(false);
    }
  }

  async function saveManualStatus() {
    if (!manualStatusToUpdate) return;
    const saved = await updateManualDelivery({
      status: manualStatusToUpdate,
      note: manualStatusNote.trim(),
    });
    if (saved) {
      setManualStatusToUpdate(null);
      setManualStatusNote("");
    }
  }

  async function retryAhamoveDelivery() {
    if (!order || shipmentBusy || !retryCustomerConfirmed) return;
    setShipmentBusy(true);
    setError("");
    try {
      await retryAdminAhamoveShipment(order.id);
      setRetryShipmentOpen(false);
      setRetryCustomerConfirmed(false);
      setOrder(await getAdminOrder(order.id));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Không thể tạo chuyến giao lại.",
      );
      load();
    } finally {
      setShipmentBusy(false);
    }
  }

  async function printGhnLabel() {
    if (!order || printingLabel) return;
    const printWindow = window.open("about:blank", "_blank");
    if (!printWindow) {
      setError(
        "Trình duyệt đang chặn cửa sổ in. Hãy cho phép mở tab mới rồi thử lại.",
      );
      return;
    }
    printWindow.opener = null;
    setPrintingLabel(true);
    setError("");
    try {
      const result = await getAdminShipmentPrintUrl(order.id, printSize);
      printWindow.location.href = result.url;
    } catch (reason) {
      printWindow.close();
      setError(
        reason instanceof Error
          ? reason.message
          : "Không lấy được phiếu in GHN.",
      );
    } finally {
      setPrintingLabel(false);
    }
  }

  if (loading) return <AdminPageSkeleton kind="detail" />;
  if (!order)
    return (
      <div className="space-y-4">
        <p className="text-red-700">{error || "Không tìm thấy đơn hàng."}</p>
        <Link href="/admin/orders" className="text-vnx-primary">
          Quay lại danh sách
        </Link>
      </div>
    );
  const activeReservedQuantity = (
    item: NonNullable<AdminOrder["items"]>[number],
  ) =>
    item.inventoryReservations
      ?.filter(
        (reservation) => !reservation.releasedAt && !reservation.consumedAt,
      )
      .reduce((sum, reservation) => sum + reservation.quantity, 0) ?? 0;
  const hasUnreceivedOrderOnRequestItems =
    ["CONFIRMED", "SHIPPING"].includes(order.status) &&
    (order.items?.some(
      (item) =>
        item.variant?.inventoryMode === "ORDER_ON_REQUEST" &&
        activeReservedQuantity(item) < item.quantity,
    ) ??
      false);
  const ahamoveReturnInProgress =
    order.shipment?.provider === "AHAMOVE" &&
    ["IN_RETURN", "RETURNED"].includes(order.shipment.subStatus ?? "");
  const ahamoveReturnedAfterFailure =
    order.status === "SHIPPING" &&
    order.shipment?.provider === "AHAMOVE" &&
    order.shipment.subStatus === "RETURNED" &&
    order.shipment.deliveryStatus === "FAILED";
  const ahamoveAutoCancelledNoDriver =
    order.shipment?.provider === "AHAMOVE" &&
    order.shipment.status === "CANCELLED" &&
    /auto[_\s-]*cancel.*no[_\s-]*driver[_\s-]*accepted|system_auto_cancel_no_driver_accepted/i.test(
      order.shipment.cancelComment ?? "",
    );
  const ahamoveAutoCancelledWhileShipping =
    order.status === "SHIPPING" && ahamoveAutoCancelledNoDriver;
  const canRetryAhamoveShipment =
    ahamoveReturnedAfterFailure || ahamoveAutoCancelledWhileShipping;
  const ahamoveDeliveryConfirmed =
    order.shipment?.provider !== "AHAMOVE" ||
    (order.shipment.status === "COMPLETED" &&
      order.shipment.deliveryStatus === "COMPLETED" &&
      !ahamoveReturnInProgress);
  const ahamoveCompletionHint = ahamoveReturnInProgress
    ? "Đơn đang/đã hoàn hàng; cần xử lý hàng hoàn trước khi hoàn tất đơn."
    : order.shipment?.deliveryStatus === "FAILED"
      ? "Ahamove báo giao thất bại; chưa thể hoàn tất đơn."
      : "Chờ Ahamove xác nhận điểm giao COMPLETED.";
  const manualCarrierSelection =
    order.status === "CONFIRMED" &&
    ["PENDING_PROVIDER", "INTEGRATED"].includes(order.shippingFulfillmentMode ?? "") &&
    !order.shipment?.externalId;
  const currentShipmentTerminal = [
    "ERROR",
    "CANCEL",
    "CANCELLED",
    "CANCELED",
    "DELIVERY_FAIL",
  ].includes((order.shipment?.status ?? "").toUpperCase());
  const manualDeliveryEnded = ["FAILED", "CANCELLED"].includes(
    order.shipment?.manualStatus ?? "",
  );
  const cancellationNotice = getCancellationNotice(order);
  const canCreateManualDelivery =
    ["CONFIRMED", "SHIPPING"].includes(order.status) &&
    !hasUnreceivedOrderOnRequestItems &&
    (order.shippingFulfillmentMode === "PENDING_PROVIDER" ||
      (order.status === "CONFIRMED" &&
        !order.shipment?.externalId &&
        ["NOT_CREATED", "ERROR", "AWAITING_ADMIN"].includes(
          order.shipment?.status ?? "",
        )) ||
      currentShipmentTerminal ||
      manualDeliveryEnded ||
      ahamoveReturnedAfterFailure);
  const carrierShippingFee =
    order.shippingFulfillmentMode === "MANUAL_EXTERNAL"
      ? order.shipment?.manualShippingFee
      : order.shipment?.shippingFee;
  const hasCarrierShippingFee =
    carrierShippingFee != null && Number.isFinite(Number(carrierShippingFee));
  const quotedCarrierShippingFee =
    order.shippingFulfillmentMode === "MANUAL_EXTERNAL"
      ? null
      : order.shipment?.quotedShippingFee;
  const hasQuotedCarrierShippingFee =
    quotedCarrierShippingFee != null &&
    Number.isFinite(Number(quotedCarrierShippingFee));
  const carrierFeeForComparison = hasCarrierShippingFee
    ? Number(carrierShippingFee)
    : hasQuotedCarrierShippingFee
      ? Number(quotedCarrierShippingFee)
      : null;
  const shippingFeeDifference =
    carrierFeeForComparison != null
      ? carrierFeeForComparison - Number(order.shippingFee)
      : null;

  return (
    <section className="w-full min-w-0 space-y-3">
      {hasUnreceivedOrderOnRequestItems && (
        <p
          role="status"
          className="rounded-[2px] border border-amber-200 bg-amber-50 p-3 text-sm leading-5 text-amber-900"
        >
          Đơn còn mặt hàng đặt theo yêu cầu chưa nhận đủ. Nhập và giữ số lượng
          cho từng mặt hàng ngay trong danh sách sản phẩm bên dưới; chế độ kho
          của sản phẩm không thay đổi.
        </p>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Link
          href="/admin/orders"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-vnx-primary"
        >
          <ArrowLeft className="h-4 w-4" /> Danh sách đơn hàng
        </Link>
        <div className="flex flex-wrap justify-end gap-2">
          {order.payment?.method === "VNPAY" &&
          order.payment.status !== "PAID" ? (
            <button
              disabled={reconciling || saving}
              onClick={reconcilePayment}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] border border-vnx-primary px-3 text-sm font-bold text-vnx-primary hover:bg-[#edf7dc] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${reconciling ? "animate-spin" : ""}`}
              />
              {reconciling ? "Đang đối soát..." : "Đối soát với VNPay"}
            </button>
          ) : null}
          {order.status === "PENDING" ? (
            <button
              disabled={
                saving ||
                order.requiresShippingConfirmation ||
                (order.payment?.method === "VNPAY" &&
                  order.payment.status !== "PAID")
              }
              title={
                order.requiresShippingConfirmation
                  ? "Chốt phí và đơn vị vận chuyển trước"
                  : undefined
              }
              onClick={() => setConfirmOrderOpen(true)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" /> Xác nhận đơn
            </button>
          ) : null}
          {order.status === "CONFIRMED" ? (
            <button
              disabled={
                saving ||
                hasUnreceivedOrderOnRequestItems ||
                (order.shippingProvider === "MANUAL" &&
                  order.shippingFulfillmentMode !== "MANUAL_EXTERNAL")
              }
              title={
                hasUnreceivedOrderOnRequestItems
                  ? "Cần chuẩn bị đủ hàng cho từng mặt hàng đặt theo yêu cầu"
                  : order.shippingProvider === "MANUAL" &&
                      order.shippingFulfillmentMode !== "MANUAL_EXTERNAL"
                    ? "Chọn GHN, Ahamove hoặc giao ngoài hệ thống trong phần vận chuyển trước"
                    : undefined
              }
              onClick={() => setStatus("SHIPPING")}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Truck className="h-4 w-4" />
              {saving
                ? "Đang chuẩn bị giao..."
                : order.shippingProvider && !order.shipment?.externalId
                  ? "Tạo vận đơn & bắt đầu giao"
                  : "Bắt đầu giao"}
            </button>
          ) : null}
          {order.status === "SHIPPING" ? (
            <button
              disabled={
                saving ||
                !ahamoveDeliveryConfirmed ||
                (order.shippingFulfillmentMode === "MANUAL_EXTERNAL" &&
                  order.shipment?.manualStatus !== "DELIVERED")
              }
              title={
                order.shippingFulfillmentMode === "MANUAL_EXTERNAL" &&
                order.shipment?.manualStatus !== "DELIVERED"
                  ? "Cập nhật giao thủ công thành Đã giao trước"
                  : !ahamoveDeliveryConfirmed
                    ? ahamoveCompletionHint
                    : undefined
              }
              onClick={() => setStatus("COMPLETED")}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <PackageCheck className="h-4 w-4" />{" "}
              {order.payment?.method === "VNPAY"
                ? "Hoàn tất đơn"
                : "Hoàn tất / đã thu COD"}
            </button>
          ) : null}
          {canRetryAhamoveShipment ? (
            <button
              disabled={shipmentBusy || hasUnreceivedOrderOnRequestItems}
              onClick={() => {
                setRetryCustomerConfirmed(false);
                setRetryShipmentOpen(true);
              }}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Truck className="h-4 w-4" />
              {ahamoveAutoCancelledNoDriver
                ? "Tạo chuyến Ahamove mới"
                : "Tạo chuyến giao lại"}
            </button>
          ) : null}
          {(["PENDING", "CONFIRMED"].includes(order.status) ||
            canRetryAhamoveShipment) &&
          !(
            order.payment?.method === "VNPAY" && order.payment.status === "PAID"
          ) ? (
            <button
              disabled={saving}
              onClick={() => {
                setCancelNote(
                  ahamoveReturnedAfterFailure
                    ? "Ahamove đã hoàn hàng về điểm lấy; hủy đơn theo xác nhận với khách hàng."
                    : ahamoveAutoCancelledNoDriver
                      ? "Ahamove tự hủy vì không có tài xế nhận đơn; hủy đơn theo xác nhận với khách hàng."
                      : "",
                );
                setCancelOrderOpen(true);
              }}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] border border-red-200 px-3 text-sm font-bold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <XCircle className="h-4 w-4" /> Hủy đơn và hoàn kho
            </button>
          ) : null}
          {(["PENDING", "CONFIRMED"].includes(order.status) ||
            canRetryAhamoveShipment) &&
          order.payment?.method === "VNPAY" &&
          order.payment.status === "PAID" ? (
            <p className="my-auto text-sm text-amber-800">
              Đơn đã nhận tiền VNPay; cần hoàn tiền trước khi hủy.
            </p>
          ) : null}
          {saving ? (
            <LoaderCircle className="my-auto h-5 w-5 animate-spin text-slate-500" />
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-slate-200 bg-white p-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Mã đơn hàng
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-black text-slate-900">
              {order.orderCode}
            </h1>
            {!order.user ? (
              <span className="inline-flex rounded-[2px] bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 ring-1 ring-inset ring-slate-200">
                Khách vãng lai
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Tạo lúc {new Date(order.createdAt).toLocaleString("vi-VN")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label="In phiếu thông tin đơn hàng"
            title="In phiếu thông tin đơn hàng (Ctrl+P)"
            onClick={printOrder}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[2px] border border-slate-200 bg-white text-slate-500 transition-colors hover:border-[#a8b7a1] hover:bg-[#edf7dc] hover:text-vnx-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary/30"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
          </button>
          <span
            className={`inline-flex rounded-[2px] px-2.5 py-1 text-xs font-bold ${statusStyles[order.status]}`}
          >
            {statusNames[order.status]}
          </span>
          {order.requiresShippingConfirmation ? (
            <span className="inline-flex rounded-[2px] bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 ring-1 ring-inset ring-rose-200">
              Cần gọi xác nhận gấp
            </span>
          ) : null}
        </div>
      </div>
      {printPortal
        ? createPortal(
      <div className="internal-invoice-print hidden" aria-hidden="true">
        <header className="pb-4">
          <div className="flex justify-start">
            <Image
              ref={printLogoRef}
              src="/pntech-logo.svg"
              alt="PNTECH"
              width={220}
              height={46}
              loading="eager"
              unoptimized
              className="h-[46px] w-[220px] object-contain object-left"
            />
          </div>
          <div className="mt-3">
            <h1 className="text-center text-lg font-bold leading-tight">
              PHIẾU THÔNG TIN ĐƠN HÀNG
            </h1>
          </div>
          <div className="mt-4 text-xs leading-5">
            <p>
              <strong>Mã đơn:</strong>{" "}
              <span className="font-bold text-slate-900">
                {order.orderCode}
              </span>
            </p>
            <div className="mt-2 space-y-1">
              <p>
                <span className="mr-2 text-xs font-semibold text-slate-600">
                  Ngày in:
                </span>
                <span className="font-medium text-slate-800">
                  <span ref={printDateRef}>—</span>
                </span>
              </p>
              <p>
                <span className="mr-2 text-xs font-semibold text-slate-600">
                  Ngày tạo:
                </span>
                <span className="font-medium text-slate-800">
                  {new Date(order.createdAt).toLocaleString("vi-VN")}
                </span>
              </p>
            </div>
          </div>
        </header>
        <section className="mt-5 border border-slate-300 p-4 text-sm">
          <h2 className="mb-3 font-bold">
            {order.invoiceRequested
              ? "Thông tin yêu cầu hóa đơn"
              : "Thông tin người mua"}
          </h2>
          <div className="grid grid-cols-2 gap-x-6 gap-y-2">
            <p>
              <strong>Tên người mua / công ty:</strong>{" "}
              {order.invoiceRequested
                ? order.invoiceName || order.receiverName
                : order.receiverName}
            </p>
            <p>
              <strong>Mã số thuế / định danh:</strong>{" "}
              {order.invoiceRequested
                ? order.invoiceTaxCode || "Không cung cấp"
                : "Không yêu cầu hóa đơn"}
            </p>
            <p>
              <strong>Email nhận hóa đơn:</strong>{" "}
              {order.invoiceRequested
                ? order.invoiceEmail || order.receiverEmail
                : order.receiverEmail}
            </p>
            <p className="col-span-2">
              <strong>Địa chỉ trên hóa đơn:</strong>{" "}
              {order.invoiceRequested
                ? order.invoiceAddress || order.shippingAddress
                : order.shippingAddress}
            </p>
            {order.invoiceRequested && order.invoiceRepresentative ? (
              <p>
                <strong>Người đại diện / liên hệ:</strong>{" "}
                {order.invoiceRepresentative}
              </p>
            ) : null}
            {order.invoiceRequested ? (
              <p className="col-span-2 mt-1 border-t border-slate-200 pt-2 text-xs">
                {order.invoiceUsesShippingInfo
                  ? "Dùng thông tin giao hàng tại thời điểm đặt đơn."
                  : "Khách đã nhập thông tin hóa đơn riêng."}{" "}
                Chưa phát hành hóa đơn điện tử.
              </p>
            ) : null}
          </div>
        </section>
        <section className="mt-4 grid grid-cols-2 gap-5 border border-slate-300 p-4 text-sm">
          <div>
            <h2 className="mb-2 font-bold">Thanh toán</h2>
            <p>
              {order.payment?.method === "VNPAY"
                ? "VNPay"
                : "Thanh toán khi nhận hàng (COD)"}
            </p>
          </div>
          <div>
            <h2 className="mb-2 font-bold">Thông tin giao hàng</h2>
            <p>Người nhận: {order.receiverName}</p>
            <p>Số điện thoại: {order.receiverPhone}</p>
            <p>Địa chỉ giao: {order.shippingAddress}</p>
          </div>
        </section>
        <table className="mt-6 w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-y border-slate-400">
              <th className="py-2 pr-2">Sản phẩm</th>
              <th className="py-2 px-2 text-right">SL</th>
              <th className="py-2 px-2 text-right">Đơn giá</th>
              <th className="py-2 pl-2 text-right">Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            {order.items?.map((item) => (
              <tr key={item.id} className="border-b border-slate-200">
                <td className="py-2 pr-2">
                  {item.productSnapshot.pcBuild && <span className="mb-1 block text-xs font-bold text-vnx-primary">Bộ PC: {item.productSnapshot.pcBuild.name}</span>}
                  {item.productSnapshot.productName || "Sản phẩm"}
                  <span className="block text-xs">
                    SKU: {item.productSnapshot.sku || "—"}
                  </span>
                  {item.productSnapshot.variantOptions?.length ? (
                    <span className="block text-xs">
                      {item.productSnapshot.variantOptions
                        .map((option) => `${option.name}: ${option.value}`)
                        .join(" · ")}
                    </span>
                  ) : null}
                </td>
                <td className="py-2 px-2 text-right">{item.quantity}</td>
                <td className="py-2 px-2 text-right">
                  {money(item.unitPrice)}
                </td>
                <td className="py-2 pl-2 text-right">{money(item.subtotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="internal-invoice-closing">
        <section className="ml-auto mt-5 w-full max-w-xs space-y-2 text-sm">
          <p className="flex justify-between">
            <span>Tiền hàng</span>
            <strong>{money(order.subtotal)}</strong>
          </p>
          <p className="flex justify-between">
            <span>VAT</span>
            <strong>{money(order.vatAmount)}</strong>
          </p>
          <p className="flex justify-between">
            <span>Phí giao hàng</span>
            <strong>{money(order.shippingFee)}</strong>
          </p>
          <p className="flex justify-between border-t border-slate-400 pt-2 text-base">
            <span className="font-bold">Tổng thanh toán</span>
            <strong>{money(order.totalAmount)}</strong>
          </p>
        </section>
        {order.note ? (
          <p className="mt-5 text-sm">
            <strong>Ghi chú đơn hàng:</strong> {order.note}
          </p>
        ) : null}
        <footer className="mt-12 grid grid-cols-2 text-center text-sm">
          <p>
            Người mua
            <br />
            <br />
            <br />
            ____________________
          </p>
          <p>
            Người lập phiếu
            <br />
            <br />
            <br />
            ____________________
          </p>
        </footer>
        </div>
      </div>,
      printPortal,
    )
        : null}
      <style jsx global>{`
        @media print {
          @page {
            size: A4;
            margin: 0;
          }
          body > *:not(.internal-invoice-print) {
            display: none !important;
          }
          .internal-invoice-print {
            display: block !important;
            position: static;
            box-sizing: border-box;
            width: auto;
            margin: 0;
            padding: 12mm;
            -webkit-box-decoration-break: clone;
            box-decoration-break: clone;
            background: #fff;
            color: #111;
          }
          .internal-invoice-print thead {
            display: table-header-group;
          }
          .internal-invoice-print tr,
          .internal-invoice-closing {
            break-inside: avoid;
            page-break-inside: avoid;
          }
        }
      `}</style>
      {order.invoiceRequested ? (
        <section className="mb-[6px] rounded-[2px] border border-blue-200 bg-blue-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              Yêu cầu xuất hóa đơn
            </h2>
            <span className="rounded-[2px] bg-blue-100 px-2 py-1 text-xs font-bold text-blue-800">
              {order.invoiceBuyerType === "BUSINESS"
                ? "Doanh nghiệp"
                : "Cá nhân"}
            </span>
          </div>
          <div className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <p>
              <span className="text-slate-500">Tên người mua / công ty:</span>{" "}
              <strong className="text-slate-900">
                {order.invoiceName || "—"}
              </strong>
            </p>
            <p>
              <span className="text-slate-500">Mã số thuế / định danh:</span>{" "}
              <strong className="text-slate-900">
                {order.invoiceTaxCode || "Không cung cấp"}
              </strong>
            </p>
            <p>
              <span className="text-slate-500">Email nhận hóa đơn:</span>{" "}
              <strong className="break-all text-slate-900">
                {order.invoiceEmail || "—"}
              </strong>
            </p>
            <p className="break-words sm:col-span-2">
              <span className="text-slate-500">Địa chỉ trên hóa đơn:</span>{" "}
              <strong className="text-slate-900">
                {order.invoiceAddress || "—"}
              </strong>
            </p>
            {order.invoiceRepresentative ? (
              <p>
                <span className="text-slate-500">
                  Người đại diện / liên hệ:
                </span>{" "}
                <strong className="text-slate-900">
                  {order.invoiceRepresentative}
                </strong>
              </p>
            ) : null}
            <p className="sm:col-span-2 text-xs text-slate-500">
              {order.invoiceUsesShippingInfo
                ? "Dùng thông tin giao hàng tại thời điểm đặt đơn."
                : "Khách đã nhập thông tin hóa đơn riêng."}{" "}
              Chưa phát hành hóa đơn điện tử.
            </p>
          </div>
        </section>
      ) : null}
      <div className="grid items-start gap-[6px] xl:grid-cols-2">
        <div className="space-y-[6px]">
          <div className="grid items-stretch gap-[6px] xl:grid-cols-2">
            <section className="rounded-[2px] border border-slate-200 bg-white p-4">
              <div className="min-w-0">
                <section className="min-w-0">
                  <h2 className="mb-2 text-base font-bold text-slate-900">
                    Địa chỉ khách cung cấp
                  </h2>
                  <p className="text-base font-semibold text-slate-800">
                    {order.receiverName}
                  </p>
                  <p className="text-sm text-slate-600">
                    {order.receiverPhone} · {order.receiverEmail}
                  </p>
                  <p className="mt-1.5 text-sm leading-6 text-slate-700">
                    {order.shippingAddress}
                  </p>
                  {order.note ? (
                    <p className="mt-2 rounded-[2px] bg-slate-50 p-2 text-sm text-slate-600">
                      Ghi chú: {order.note}
                    </p>
                  ) : null}
                </section>
              </div>
            </section>
            <section className="rounded-[2px] border border-slate-200 bg-white p-4">
              <div className="min-w-0">
                {order.shippingProvider ? (
                  <section className="min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="flex flex-wrap items-center gap-2 font-bold text-slate-900">
                          Vận chuyển ·{" "}
                          {order.shippingFulfillmentMode === "MANUAL_EXTERNAL"
                            ? order.shipment?.providerName ||
                              "Giao ngoài hệ thống"
                            : order.shippingProvider === "GHN"
                              ? "Giao Hàng Nhanh"
                              : order.shippingProvider === "AHAMOVE"
                                ? "Ahamove"
                                : "Chờ chọn đơn vị vận chuyển"}
                          <span
                            className={`inline-flex items-center gap-1 rounded-[2px] px-2 py-1 text-xs font-semibold ${realtimeConnected ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}
                          >
                            <Radio className="h-3 w-3" />
                            {realtimeConnected
                              ? "Cập nhật trực tiếp"
                              : "Đang kết nối realtime…"}
                          </span>
                        </h2>
                        <p className="mt-1 text-sm text-slate-600">
                          Dịch vụ:{" "}
                          {order.shippingFulfillmentMode === "MANUAL_EXTERNAL"
                            ? "Giao ngoài ứng dụng"
                            : order.shipment?.serviceId ||
                              order.shippingServiceId ||
                              (order.shippingProvider === "MANUAL"
                                ? "Phí dự phòng · chờ Admin xử lý"
                                : "Mặc định")}{" "}
                          · Môi trường {order.shipment?.environment || "—"}
                        </p>
                        <p className="mt-1 text-sm text-slate-600">
                          Trạng thái:{" "}
                          <strong>
                            {order.shippingFulfillmentMode === "MANUAL_EXTERNAL"
                              ? manualShipmentStatuses[
                                  order.shipment?.manualStatus || "CREATED"
                                ] || "Đã tạo yêu cầu giao"
                              : order.shippingFulfillmentMode ===
                                  "PENDING_PROVIDER"
                                ? "Chờ chọn hãng hoặc giao ngoài hệ thống"
                                : order.shipment?.provider === "AHAMOVE"
                                  ? ahamoveMainStatusLabel(
                                      order.shipment.status,
                                    )
                                  : order.shipment?.status ||
                                    "Chưa tạo vận đơn"}
                          </strong>
                          {order.shippingFulfillmentMode === "MANUAL_EXTERNAL"
                            ? order.shipment?.manualTrackingCode
                              ? ` · Mã vận chuyển ${order.shipment.manualTrackingCode}`
                              : ""
                            : order.shipment?.provider === "AHAMOVE" &&
                                order.shipment?.status
                              ? ` (${order.shipment.status})`
                              : ""}
                          {order.shippingFulfillmentMode !==
                            "MANUAL_EXTERNAL" && order.shipment?.externalId
                            ? ` · Mã vận đơn ${order.shipment.externalId}`
                            : ""}
                        </p>
                        {order.shippingFulfillmentMode !==
                        "PENDING_PROVIDER" ? (
                          <div className="mt-2 rounded-[2px] border border-slate-200 bg-slate-50 p-2.5 text-xs">
                            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                              <span>
                                Phí khách đã trả:{" "}
                                <strong>{money(order.shippingFee)}</strong>
                              </span>
                              <span>
                                Cước hãng báo:{" "}
                                <strong>
                                  {hasQuotedCarrierShippingFee
                                    ? money(Number(quotedCarrierShippingFee))
                                    : "Chưa ghi nhận"}
                                </strong>
                              </span>
                              <span>
                                Cước hãng ghi nhận:{" "}
                                <strong>
                                  {hasCarrierShippingFee
                                    ? money(Number(carrierShippingFee))
                                    : "Chưa ghi nhận"}
                                </strong>
                              </span>
                            </div>
                            {shippingFeeDifference != null ? (
                              <p
                                className={`mt-1 font-semibold ${shippingFeeDifference > 0 ? "text-amber-800" : shippingFeeDifference < 0 ? "text-emerald-800" : "text-slate-700"}`}
                              >
                                {shippingFeeDifference > 0
                                  ? `${hasCarrierShippingFee ? "Cửa hàng chịu thêm" : "Theo cước báo, cửa hàng chịu thêm"} ${money(shippingFeeDifference)}`
                                  : shippingFeeDifference < 0
                                    ? `${hasCarrierShippingFee ? "Cước hãng thấp hơn phí khách trả" : "Theo cước báo, thấp hơn phí khách trả"} ${money(Math.abs(shippingFeeDifference))}`
                                    : hasCarrierShippingFee
                                      ? "Cước hãng bằng phí khách đã trả"
                                      : "Theo cước báo, bằng phí khách đã trả"}
                              </p>
                            ) : (
                              <p className="mt-1 text-slate-500">
                                Cước sẽ được hiển thị sau khi hãng trả phí vận
                                đơn hoặc Admin nhập phí giao ngoài.
                              </p>
                            )}
                            <p className="mt-1 text-slate-500">
                              Tổng tiền đã chốt với khách được giữ nguyên; không
                              tự thu thêm sau thanh toán.
                            </p>
                          </div>
                        ) : null}
                        {order.shippingFulfillmentMode === "MANUAL_EXTERNAL" ? (
                          <div className="mt-2 rounded-[2px] border border-blue-100 bg-blue-50 p-3 text-sm text-blue-950">
                            <p>
                              Đơn vị giao:{" "}
                              <strong>{order.shipment?.providerName}</strong> ·
                              Mã nội bộ{" "}
                              <strong>
                                {order.orderCode}-MANUAL-
                                {order.shipment?.attemptNumber || 1}
                              </strong>
                            </p>
                            {order.shipment?.manualTrackingCode ? (
                              <p className="mt-1">
                                Mã của đơn vị giao:{" "}
                                <strong>
                                  {order.shipment.manualTrackingCode}
                                </strong>
                              </p>
                            ) : null}
                            {order.shipment?.manualShippingFee != null ? (
                              <p className="mt-1">
                                Phí thực tế:{" "}
                                <strong>
                                  {money(order.shipment.manualShippingFee)}
                                </strong>
                              </p>
                            ) : null}
                            {order.shipment?.manualNote ? (
                              <p className="mt-1">
                                Ghi chú: {order.shipment.manualNote}
                              </p>
                            ) : null}
                            {order.shipment?.manualTrackingUrl ? (
                              <a
                                className="mt-1 inline-flex items-center gap-1 font-semibold text-vnx-primary hover:underline"
                                href={order.shipment.manualTrackingUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Theo dõi chuyến{" "}
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            ) : null}
                          </div>
                        ) : null}
                        {order.shipment?.adminAddressSnapshot ? (
                          <p className="mt-2 rounded-[2px] border border-blue-100 bg-blue-50 p-2 text-sm text-blue-950">
                            <strong>Địa chỉ dùng cho hãng:</strong>{" "}
                            {order.shipment.adminAddressSnapshot.fullAddress} ·{" "}
                            {order.shipment.adminAddressSnapshot.receiverName} ·{" "}
                            {order.shipment.adminAddressSnapshot.receiverPhone}
                            <span className="ml-1 text-xs text-blue-700">
                              (địa chỉ khách vẫn giữ nguyên)
                            </span>
                          </p>
                        ) : null}
                        {order.shipment?.provider === "AHAMOVE" &&
                        order.shipment.subStatus ? (
                          <p className="mt-1 text-sm text-slate-600">
                            Tiến trình:{" "}
                            <strong>
                              {ahamoveSubStatusLabel(order.shipment.subStatus)}
                            </strong>{" "}
                            ({order.shipment.subStatus})
                          </p>
                        ) : null}
                        {order.shipment?.provider === "AHAMOVE" &&
                        order.shipment.deliveryStatus ? (
                          <p
                            className={`mt-1 text-sm font-semibold ${order.shipment.deliveryStatus === "FAILED" ? "text-rose-700" : "text-emerald-700"}`}
                          >
                            Kết quả điểm giao:{" "}
                            {ahamoveDeliveryStatusLabel(
                              order.shipment.deliveryStatus,
                            )}
                          </p>
                        ) : null}
                        {order.shipment?.provider === "AHAMOVE" &&
                        order.shipment.deliveryStatus === "FAILED" ? (
                          <div className="mt-2 rounded-[2px] border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
                            <p className="font-semibold">
                              Lần giao thất bại gần nhất
                            </p>
                            <p className="mt-1">
                              Lý do:{" "}
                              {ahamoveFailureReasonLabel(
                                order.shipment.deliveryFailureComment,
                              ) || "Ahamove chưa cung cấp lý do cụ thể."}
                            </p>
                            <p className="mt-1 text-xs text-rose-700">
                              Thời điểm:{" "}
                              {order.shipment.deliveryFailedAt
                                ? new Date(
                                    order.shipment.deliveryFailedAt,
                                  ).toLocaleString("vi-VN")
                                : "Ahamove chưa cung cấp thời gian."}
                            </p>
                          </div>
                        ) : null}
                        {order.shipment?.provider === "AHAMOVE" &&
                        order.shipment.status === "CANCELLED" ? (
                          <p className="mt-1 text-sm text-amber-800">
                            {ahamoveAutoCancelledNoDriver
                              ? "Ahamove tự hủy: không có tài xế nhận đơn"
                              : order.shipment.cancelByUser === true
                                ? "Hủy bởi người dùng Ahamove"
                                : order.shipment.cancelByUser === false
                                  ? "Hủy bởi tài xế hoặc hệ thống Ahamove"
                                  : "Chưa rõ bên hủy"}
                            {order.shipment.cancelComment
                              ? ` · ${order.shipment.cancelComment}`
                              : ""}
                          </p>
                        ) : null}
                        {order.shipment?.lastError ? (
                          <p className="mt-2 rounded bg-red-50 p-2 text-xs text-red-700">
                            {order.shipment.lastError}
                          </p>
                        ) : null}
                        {order.shipment?.lastSyncedAt ? (
                          <p className="mt-1 text-xs text-slate-500">
                            Cập nhật lúc{" "}
                            {new Date(
                              order.shipment.lastSyncedAt,
                            ).toLocaleString("vi-VN")}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {canCreateManualDelivery ? (
                          <button
                            type="button"
                            disabled={shipmentBusy}
                            onClick={() => {
                              setManualProviderName("");
                              setManualTrackingCode("");
                              setManualTrackingUrl("");
                              setManualShippingFee("");
                              setManualShipmentNote("");
                              setManualShipmentOpen(true);
                            }}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] border border-vnx-primary px-3 py-2 text-sm font-bold text-vnx-primary hover:bg-[#edf7dc] disabled:opacity-50"
                          >
                            <Truck className="h-4 w-4" />
                            {order.shippingFulfillmentMode ===
                              "MANUAL_EXTERNAL" ||
                            currentShipmentTerminal ||
                            ahamoveReturnedAfterFailure
                              ? "Tạo lần giao ngoài hệ thống"
                              : "Giao ngoài hệ thống"}
                          </button>
                        ) : null}
                        {!order.shipment?.externalId &&
                        order.status === "SHIPPING" ? (
                          <button
                            disabled={
                              shipmentBusy ||
                              hasUnreceivedOrderOnRequestItems ||
                              order.shippingFulfillmentMode ===
                                "MANUAL_EXTERNAL"
                            }
                            title={
                              order.shippingFulfillmentMode ===
                              "MANUAL_EXTERNAL"
                                ? "Đơn đang giao ngoài hệ thống; không thể tạo vận đơn qua hãng"
                                : hasUnreceivedOrderOnRequestItems
                                  ? "Cần chuẩn bị đủ hàng cho từng mặt hàng đặt theo yêu cầu"
                                  : undefined
                            }
                            onClick={() => void runShipment("create")}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-3 py-2 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Truck className="h-4 w-4" />
                            {shipmentBusy
                              ? "Đang tạo..."
                              : order.shipment?.status === "ERROR"
                                ? "Thử tạo lại vận đơn"
                                : "Tạo vận đơn"}
                          </button>
                        ) : null}
                        {order.shipment?.externalId ? (
                          <button
                            disabled={shipmentBusy}
                            onClick={() => void runShipment("sync")}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] border border-vnx-primary px-3 py-2 text-sm font-bold text-vnx-primary hover:bg-[#edf7dc] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`h-4 w-4 ${shipmentBusy ? "animate-spin" : ""}`}
                            />
                            Đồng bộ trạng thái
                          </button>
                        ) : null}
                        {order.shipment?.provider === "GHN" &&
                        order.shipment.externalId ? (
                          <>
                            <select
                              aria-label="Khổ in vận đơn GHN"
                              value={printSize}
                              onChange={(event) =>
                                setPrintSize(
                                  event.target.value as
                                    "A5" | "80x80" | "52x70",
                                )
                              }
                              className="h-9 rounded-[2px] border border-slate-300 bg-white px-2 text-sm"
                            >
                              <option value="A5">Khổ A5</option>
                              <option value="80x80">80 × 80 mm</option>
                              <option value="52x70">52 × 70 mm</option>
                            </select>
                            <button
                              disabled={printingLabel}
                              onClick={() => void printGhnLabel()}
                              className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] border border-vnx-primary px-3 py-2 text-sm font-bold text-vnx-primary hover:bg-[#edf7dc] disabled:cursor-wait disabled:opacity-50"
                            >
                              <Printer
                                className={`h-4 w-4 ${printingLabel ? "animate-pulse" : ""}`}
                              />
                              {printingLabel ? "Đang lấy phiếu…" : "In vận đơn"}
                            </button>
                          </>
                        ) : null}
                        {order.shipment?.trackingUrl ? (
                          <a
                            href={order.shipment.trackingUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 rounded-[2px] border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
                          >
                            Theo dõi <ExternalLink className="h-4 w-4" />
                          </a>
                        ) : null}
                        {order.shippingFulfillmentMode === "MANUAL_EXTERNAL" &&
                        (
                          manualShipmentTransitions[
                            order.shipment?.manualStatus || "CREATED"
                          ] ?? []
                        ).length ? (
                          <select
                            aria-label="Cập nhật trạng thái giao thủ công"
                            value=""
                            disabled={shipmentBusy}
                            onChange={(event) => {
                              const status = event.target
                                .value as ManualShipmentUpdate["status"];
                              if (!status) return;
                              if (["FAILED", "CANCELLED"].includes(status)) {
                                setManualStatusNote("");
                                setManualStatusToUpdate(status);
                              } else void updateManualDelivery({ status });
                            }}
                            className="h-9 rounded-[2px] border border-slate-300 bg-white px-2 text-sm"
                          >
                            <option value="">
                              {manualShipmentStatuses[
                                order.shipment?.manualStatus || "CREATED"
                              ] || "Trạng thái"}
                            </option>
                            {(
                              manualShipmentTransitions[
                                order.shipment?.manualStatus || "CREATED"
                              ] ?? []
                            ).map((status) => (
                              <option key={status} value={status}>
                                {manualShipmentStatuses[status]}
                              </option>
                            ))}
                          </select>
                        ) : null}
                      </div>
                      {order.shipmentAttempts?.length ? (
                        <details className="mt-3 rounded-[2px] border border-slate-200 bg-slate-50 p-3">
                          <summary className="cursor-pointer text-sm font-semibold text-slate-700">
                            Lịch sử giao hàng ({order.shipmentAttempts.length}{" "}
                            lần trước)
                          </summary>
                          <ol className="mt-2 space-y-2">
                            {order.shipmentAttempts.map((attempt) => (
                              <li
                                key={attempt.id}
                                className="border-t border-slate-200 pt-2 text-xs text-slate-600"
                              >
                                <strong>
                                  {attempt.attemptNumber}.{" "}
                                  {attempt.provider === "MANUAL"
                                    ? attempt.providerName ||
                                      "Giao ngoài hệ thống"
                                    : attempt.provider}
                                </strong>{" "}
                                ·{" "}
                                {attempt.manualStatus
                                  ? manualShipmentStatuses[
                                      attempt.manualStatus
                                    ] || attempt.manualStatus
                                  : attempt.status}
                                {attempt.externalId ||
                                attempt.manualTrackingCode
                                  ? ` · Mã ${attempt.externalId || attempt.manualTrackingCode}`
                                  : ""}
                                {attempt.provider === "MANUAL"
                                  ? ` · Mã nội bộ ${order.orderCode}-MANUAL-${attempt.attemptNumber}`
                                  : ""}{" "}
                                ·{" "}
                                {new Date(
                                  attempt.attemptCreatedAt,
                                ).toLocaleString("vi-VN")}
                                {attempt.lastError ? (
                                  <p className="mt-1 text-rose-700">
                                    Lỗi: {attempt.lastError}
                                  </p>
                                ) : null}
                                {attempt.manualNote ? (
                                  <p className="mt-1">
                                    Ghi chú: {attempt.manualNote}
                                  </p>
                                ) : null}
                              </li>
                            ))}
                          </ol>
                        </details>
                      ) : null}
                    </div>
                  </section>
                ) : (
                  <section className="min-w-0">
                    <h2 className="font-bold text-slate-900">Vận chuyển</h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Chưa chọn đơn vị vận chuyển cho đơn này.
                    </p>
                  </section>
                )}
              </div>
            </section>
          </div>
          <div className="grid items-start gap-[6px] xl:grid-cols-2">
            <aside
              className={`rounded-[2px] border border-slate-200 bg-white p-4 ${order.requiresShippingConfirmation || manualCarrierSelection ? "" : "xl:col-span-2"}`}
            >
              <h2 className="mb-2 text-base font-bold text-slate-900">
                Thanh toán
              </h2>
              <p className="text-sm text-slate-600">
                Phương thức: <strong>{order.payment?.method || "COD"}</strong>
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Trạng thái:{" "}
                <strong>{order.payment?.status || "PENDING"}</strong>
              </p>
              {order.payment?.note ? (
                <p className="mt-2 rounded-[2px] bg-amber-50 p-2 text-xs leading-5 text-amber-900">
                  {order.payment.note}
                </p>
              ) : null}
              <p className="mt-3 flex justify-between text-sm">
                <span>Tạm tính</span>
                <span>{money(order.subtotal)}</span>
              </p>
              <p className="mt-1.5 flex justify-between text-sm">
                <span>VAT sản phẩm</span>
                <span>{money(order.vatAmount)}</span>
              </p>
              <p className="mt-1.5 flex justify-between text-sm">
                <span>Vận chuyển</span>
                <span>{money(order.shippingFee)}</span>
              </p>
              <p className="mt-2.5 flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold">
                <span>Tổng</span>
                <span>{money(order.totalAmount)}</span>
              </p>
              <p className="mt-3 text-xs leading-5 text-slate-500">
                {order.payment?.method === "VNPAY"
                  ? "Đơn VNPay chỉ được xác nhận sau IPN hợp lệ; hoàn tiền cần đối soát thủ công."
                  : "Khi đánh dấu hoàn tất, hệ thống ghi nhận đã thu COD và trừ lượng tồn đã giữ."}
              </p>
            </aside>
            <div className="min-w-0 space-y-[6px]">
              {pcBuildGroups.length &&
              ((order.status === "PENDING" && order.requiresShippingConfirmation) ||
                (order.status === "CONFIRMED" && !order.shipment?.externalId))
                ? renderPcBuildPackageInputs()
                : null}
              {manualCarrierSelection && !shippingFixOpen ? (
                <section className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-slate-200 bg-white p-4">
                  <div>
                    <h2 className="font-bold text-slate-900">Đơn vị vận chuyển</h2>
                    <p className="mt-1 text-sm text-slate-600">
                      {order.shippingFulfillmentMode === "INTEGRATED"
                        ? `Đang chọn ${order.shippingProvider === "GHN" ? "GHN" : "Ahamove"}${order.shippingServiceId ? ` · ${order.shippingServiceId}` : ""}. `
                        : "Chưa chọn hãng. "}
                      Chưa tạo vận đơn; có thể đổi hãng hoặc rà soát địa chỉ.
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Phí khách đã trả được giữ nguyên.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openShippingConfirmation()}
                    className="h-9 cursor-pointer rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white hover:bg-vnx-primary-hover"
                  >
                    Chọn hãng / địa chỉ
                  </button>
                </section>
              ) : null}
              {order.requiresShippingConfirmation ||
              (manualCarrierSelection && shippingFixOpen) ? (
                <section
                  className={
                    manualCarrierSelection
                      ? "fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-3"
                      : "rounded-[2px] border border-rose-300 bg-rose-50 p-3"
                  }
                  role={
                    manualCarrierSelection
                      ? "dialog"
                      : order.requiresShippingConfirmation
                        ? "status"
                        : undefined
                  }
                  aria-modal={manualCarrierSelection || undefined}
                  aria-label={
                    manualCarrierSelection
                      ? "Chọn hãng / địa chỉ giao"
                      : undefined
                  }
                >
                  <div
                    className={
                      manualCarrierSelection
                        ? "my-auto w-full max-w-2xl rounded-[3px] border border-slate-200 bg-white p-4 shadow-xl"
                        : ""
                    }
                  >
                    {manualCarrierSelection ? (
                      <div className="mb-3 flex items-start justify-between gap-3">
                        <div>
                          <h2 className="font-bold text-slate-900">
                            Chọn hãng / địa chỉ giao
                          </h2>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Phí khách đã trả được giữ nguyên.
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label="Đóng đối chiếu vận chuyển"
                          onClick={() => setShippingFixOpen(false)}
                          className="rounded-[2px] px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
                        >
                          Đóng
                        </button>
                      </div>
                    ) : null}
                    {order.requiresShippingConfirmation ? (
                      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h2 className="font-bold text-rose-900">
                            Khách đang chờ xác nhận phí giao hàng
                          </h2>
                          <p className="mt-1 text-sm leading-5 text-rose-800">
                            Gọi{" "}
                            <a
                              className="font-bold underline"
                              href={`tel:${order.receiverPhone}`}
                            >
                              {order.receiverPhone}
                            </a>
                            , chốt địa chỉ và phí COD. Chưa thể xác nhận đơn
                            hoặc tạo vận đơn.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void openShippingConfirmation()}
                          className="h-9 cursor-pointer rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white hover:bg-vnx-primary-hover"
                        >
                          Cập nhật phí & vận chuyển
                        </button>
                      </div>
                    ) : null}
                    {shippingFixOpen ? (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          void saveShippingConfirmation();
                        }}
                        className={`grid gap-2.5 ${manualCarrierSelection ? "" : "border-t border-rose-200 pt-3 sm:grid-cols-2"}`}
                      >
                        {!manualCarrierSelection ? (
                          <label className="text-xs font-semibold text-slate-700">
                            Số điện thoại đã xác nhận
                            <input
                              required
                              value={shippingPhone}
                              onChange={(event) => {
                                setShippingPhone(event.target.value);
                                setShippingQuotes([]);
                                setSelectedShippingQuote("");
                              }}
                              className="mt-1 block h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3 text-sm font-normal"
                            />
                          </label>
                        ) : null}
                        {addressReviewMode && !manualAddressEntry ? (
                          <div
                            className={
                              manualCarrierSelection ? "" : "sm:col-span-2"
                            }
                          >
                            <VietmapAddressInput
                              key={shippingAddressFormat}
                              format={shippingAddressFormat}
                              initialQuery={order.shippingAddress}
                              onFormatChange={(format) => {
                                setShippingAddressFormat(format);
                                setSelectedShippingAddress(null);
                                setShippingCoordinates(null);
                                setShippingCoordinatesLoading(false);
                                setManualAddressEntry(false);
                                setProvinceCode("");
                                setDistrictCode("");
                                setWardCode("");
                                setDistricts([]);
                                setWards([]);
                                setShippingQuotes([]);
                                setSelectedShippingQuote("");
                              }}
                              onManualEntry={() => {
                                setManualAddressEntry(true);
                                setSelectedShippingAddress(null);
                                setShippingCoordinates(null);
                                setShippingCoordinatesLoading(false);
                                setShippingQuotes([]);
                                setSelectedShippingQuote("");
                              }}
                              onSelect={(address) => {
                                setSelectedShippingAddress(address);
                                setManualAddressEntry(false);
                                setProvinceCode(address?.provinceCode ?? "");
                                setDistrictCode(address?.districtCode ?? "");
                                setWardCode(address?.wardCode ?? "");
                                setShippingProvince(
                                  address?.provinceName ?? "",
                                );
                                setShippingWard(address?.wardName ?? "");
                                setShippingAddressDetail(
                                  address?.addressDetail ?? "",
                                );
                                setDistricts([]);
                                setWards([]);
                                setShippingQuotes([]);
                                setSelectedShippingQuote("");
                              }}
                              onCoordinates={(coordinates) => {
                                setShippingCoordinates(coordinates);
                                setShippingQuotes([]);
                                setSelectedShippingQuote("");
                              }}
                              onCoordinatesLoading={
                                setShippingCoordinatesLoading
                              }
                            />
                            {manualCarrierSelection ? (
                              <p className="mt-1 text-xs text-slate-500">
                                Chọn địa chỉ để lấy tọa độ Ahamove.
                              </p>
                            ) : (
                              <p className="mt-1 text-xs text-slate-600">
                                Chọn địa chỉ đã thống nhất với khách. Nếu
                                VietMap không có, có thể nhập địa giới thủ công.
                              </p>
                            )}
                          </div>
                        ) : null}
                        <div className="rounded-[2px] border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 sm:col-span-2">
                          <strong>Địa chỉ khách:</strong> {order.shippingAddress}
                        </div>
                        {manualAddressEntry ? (
                          <div className="grid gap-3 rounded-[2px] border border-amber-200 bg-amber-50/60 p-3 sm:col-span-2 sm:grid-cols-2">
                            <div className="sm:col-span-2 flex items-center justify-between gap-3">
                              <p className="text-sm font-semibold text-slate-800">
                                Nhập địa chỉ thủ công
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setManualAddressEntry(false);
                                  setProvinceCode("");
                                  setDistrictCode("");
                                  setWardCode("");
                                  setShippingProvince("");
                                  setShippingWard("");
                                  setShippingAddressDetail("");
                                  setShippingQuotes([]);
                                  setSelectedShippingQuote("");
                                }}
                                className="cursor-pointer text-xs font-semibold text-vnx-primary hover:underline"
                              >
                                Quay lại tìm VietMap
                              </button>
                            </div>
                            <AddressAutocomplete
                              label="Tỉnh / Thành phố"
                              value={provinceCode}
                              choices={provinces}
                              placeholder="Nhập để tìm tỉnh / thành phố"
                              loading={addressOptionsLoading}
                              onSelect={(code) => {
                                setAddressOptionsLoading(Boolean(code));
                                setProvinceCode(code);
                                setDistrictCode("");
                                setWardCode("");
                                setDistricts([]);
                                setWards([]);
                                setShippingProvince(
                                  provinces.find((item) => item.id === code)
                                    ?.name ?? "",
                                );
                                setShippingQuotes([]);
                                setSelectedShippingQuote("");
                              }}
                            />
                            {shippingAddressFormat === "LEGACY" && (
                              <AddressAutocomplete
                                key={`shipping-district-${provinceCode}`}
                                label="Quận / Huyện"
                                value={districtCode}
                                choices={districts}
                                placeholder={
                                  provinceCode
                                    ? "Nhập để tìm quận / huyện"
                                    : "Chọn tỉnh / thành phố trước"
                                }
                                disabled={!provinceCode}
                                loading={addressOptionsLoading}
                                onSelect={(code) => {
                                  setAddressOptionsLoading(Boolean(code));
                                  setDistrictCode(code);
                                  setWardCode("");
                                  setWards([]);
                                  setShippingQuotes([]);
                                  setSelectedShippingQuote("");
                                }}
                              />
                            )}
                            <AddressAutocomplete
                              key={`shipping-ward-${provinceCode}-${districtCode}`}
                              label="Phường / Xã / Đặc khu"
                              value={wardCode}
                              choices={wards}
                              placeholder={
                                shippingAddressFormat === "LEGACY"
                                  ? districtCode
                                    ? "Nhập để tìm phường / xã"
                                    : "Chọn quận / huyện trước"
                                  : provinceCode
                                    ? "Nhập để tìm phường / xã"
                                    : "Chọn tỉnh / thành phố trước"
                              }
                              disabled={
                                shippingAddressFormat === "LEGACY"
                                  ? !districtCode
                                  : !provinceCode
                              }
                              loading={addressOptionsLoading}
                              onSelect={(code) => {
                                setWardCode(code);
                                setShippingWard(
                                  wards.find((item) => item.id === code)
                                    ?.name ?? "",
                                );
                                setShippingCoordinates(null);
                                setShippingQuotes([]);
                                setSelectedShippingQuote("");
                              }}
                            />
                          </div>
                        ) : null}
                        {selectedShippingAddress ? (
                          <p className="text-xs text-emerald-700">
                            Đã chọn: {shippingAddressDetail}, {shippingWard}
                            {shippingAddressFormat === "LEGACY" &&
                            selectedShippingAddress.districtName
                              ? `, ${selectedShippingAddress.districtName}`
                              : ""}
                            , {shippingProvince}
                          </p>
                        ) : null}
                        {(!manualCarrierSelection || manualAddressEntry) ? <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                          Địa chỉ cụ thể
                          <input
                            required
                            value={shippingAddressDetail}
                            onChange={(event) => {
                              setShippingAddressDetail(event.target.value);
                              setShippingQuotes([]);
                              setSelectedShippingQuote("");
                            }}
                            className="mt-1 block h-9 w-full rounded-[2px] border border-slate-300 bg-white px-3 text-sm font-normal"
                          />
                        </label> : null}
                        {shippingResolveError ? (
                          <p
                            role="alert"
                            className="rounded-[2px] bg-white p-2 text-sm text-rose-700 sm:col-span-2"
                          >
                            {shippingResolveError}
                          </p>
                        ) : null}
                        {shippingFixOpen &&
                        !shippingQuotes.length &&
                        !quotingShipping &&
                        shippingUnavailable.length ? (
                          <p className="rounded-[2px] border border-rose-300 bg-white p-3 text-sm font-semibold text-rose-800 sm:col-span-2">
                            Chưa hãng nào nhận được địa chỉ này. Hãy rà
                            soát/chọn lại địa chỉ bằng VietMap hoặc nhập lại địa
                            giới bên dưới, rồi đối chiếu lại.
                          </p>
                        ) : null}
                        {shippingQuotes.length ? (
                          <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
                            {shippingQuotes.map((quote) => {
                              const key = `${quote.provider}:${quote.serviceId ?? ""}`;
                              const selected = selectedShippingQuote === key;
                              const difference =
                                quote.fee - Number(order.shippingFee);
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => setSelectedShippingQuote(key)}
                                  className={`rounded-[2px] border p-2.5 text-left ${selected ? "border-vnx-primary bg-blue-50 ring-1 ring-vnx-primary" : "border-slate-200 bg-white hover:border-[#a8b7a1]"}`}
                                >
                                  <span className="flex items-start justify-between gap-3">
                                    <span>
                                      <strong className="block text-sm text-slate-900">
                                        {quote.name}
                                      </strong>
                                      <span className="block text-xs text-slate-500">
                                        {quote.provider}
                                        {quote.serviceId
                                          ? ` · ${quote.serviceId}`
                                          : ""}
                                        {quote.expectedDeliveryTime
                                          ? ` · ${new Date(quote.expectedDeliveryTime).toLocaleString("vi-VN", { dateStyle: "medium", timeStyle: "short" })}`
                                          : ""}
                                      </span>
                                      {manualCarrierSelection ? (
                                        <span className="block text-xs text-slate-600">
                                          {difference > 0
                                            ? `Shop chịu thêm ${money(difference)}`
                                            : difference < 0
                                              ? `Shop tiết kiệm ${money(Math.abs(difference))}`
                                              : "Phí bằng số khách đã trả"}
                                        </span>
                                      ) : null}
                                    </span>
                                    <strong className="shrink-0 text-vnx-primary">
                                      {money(quote.fee)}
                                    </strong>
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                        {shippingUnavailable.length ? (
                          <div className="space-y-1 rounded-[2px] border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 sm:col-span-2">
                            {shippingUnavailable.map((message) => (
                              <p key={message}>{message}</p>
                            ))}
                          </div>
                        ) : null}
                        {shippingUnavailable.some((message) => message.includes("chưa có đủ thông số đóng gói")) && missingShippingProductItems.length ? (
                          <div className="space-y-2 rounded-[2px] border border-rose-200 bg-rose-50 p-3 sm:col-span-2">
                            <p className="text-sm font-semibold text-rose-900">Bổ sung thông số cho sản phẩm thiếu dữ liệu</p>
                            {missingShippingProductItems.map((item) => (
                              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] bg-white p-2">
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-slate-800">{item.productSnapshot.productName ?? "Sản phẩm"}</p>
                                  <p className="text-xs text-slate-500">{item.productSnapshot.sku ? `SKU ${item.productSnapshot.sku} · ` : ""}{item.quantity} sản phẩm</p>
                                </div>
                                <button type="button" onClick={() => openShippingDimensions(item)} className="h-8 cursor-pointer rounded-[2px] border border-vnx-primary px-2.5 text-xs font-semibold text-vnx-primary hover:bg-[#edf7dc]">Bổ sung thông số</button>
                              </div>
                            ))}
                          </div>
                        ) : null}
                        {shippingQuotes.length && !manualCarrierSelection ? (
                          <p className="rounded-[2px] bg-emerald-50 p-2 text-xs text-emerald-800 sm:col-span-2">
                            Chọn hãng phù hợp. Hệ thống sẽ kiểm tra lại phí của
                            hãng đã chọn trước khi lưu.
                          </p>
                        ) : null}
                        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-2">
                          {quotingShipping ? (
                            <span
                              role="status"
                              className="mr-auto text-xs text-slate-500"
                            >
                              Đang tự động đối chiếu các hãng…
                            </span>
                          ) : null}
                          {manualAddressEntry && !shippingQuotes.length && !quotingShipping ? (
                            <button
                              type="button"
                              onClick={() => void quoteShipping()}
                              className="mr-auto h-9 cursor-pointer rounded-[2px] border border-vnx-primary px-3 text-sm font-semibold text-vnx-primary"
                            >
                              Tính lại phí
                            </button>
                          ) : null}
                          {!manualCarrierSelection ? (
                            <button
                              type="button"
                              onClick={() => setShippingFixOpen(false)}
                              className="h-9 cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 text-sm font-semibold"
                            >
                              Đóng
                            </button>
                          ) : null}
                          {manualCarrierSelection ? (
                            <>
                              <button
                                type="button"
                                disabled={Boolean(selectedShippingQuote) || quotingShipping}
                                onClick={() => {
                                  setManualAddressEntry(false);
                                  setAddressReviewMode(true);
                                }}
                                className="h-9 cursor-pointer rounded-[2px] border border-vnx-primary px-3 text-sm font-semibold text-vnx-primary disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Rà soát địa chỉ
                              </button>
                              <button
                                type="submit"
                                disabled={saving || quotingShipping || !selectedShippingQuote}
                                className="h-9 cursor-pointer rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {saving ? "Đang lưu…" : "Chọn hãng này"}
                              </button>
                            </>
                          ) : (
                            <button
                              type="submit"
                              disabled={saving || quotingShipping || !selectedShippingQuote}
                              className="h-9 cursor-pointer rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {saving
                                ? "Đang lưu…"
                                : "Lưu phí & địa chỉ"}
                            </button>
                          )}
                        </div>
                      </form>
                    ) : null}
                  </div>
                </section>
              ) : null}
            </div>
          </div>
        </div>
        <div className="space-y-[6px]">
          <section className="min-h-[320px] rounded-[2px] border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-base font-bold text-slate-900">
              Sản phẩm
            </h2>
            <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto pr-2">
              {order.items?.map((item) => {
                const snapshot = item.productSnapshot || {};
                const productName = snapshot.productName || "Sản phẩm";
                const imageKey =
                  typeof snapshot.imageKey === "string"
                    ? snapshot.imageKey
                    : null;
                const reserved = activeReservedQuantity(item);
                const remaining = Math.max(0, item.quantity - reserved);
                const orderOnRequest =
                  item.variant?.inventoryMode === "ORDER_ON_REQUEST";
                const availableInventory = orderOnRequest
                  ? (item.variant?.inventories ?? []).reduce((sum, inventory) => sum + Math.max(0, inventory.quantity - inventory.reservedQuantity), 0)
                  : 0;
                const availableForOrder = Math.min(remaining, availableInventory);
                const quantityToImport = remaining - availableForOrder;
                return (
                  <article key={item.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-[2px] border border-slate-200 bg-white">
                          {imageKey ? (
                            <Image
                              src={getMediaUrl(imageKey)}
                              alt={productName}
                              fill
                              unoptimized
                              sizes="80px"
                              className="object-contain p-1"
                            />
                          ) : (
                            <span className="grid h-full place-items-center text-slate-300">
                              <ImageIcon
                                className="h-6 w-6"
                                aria-hidden="true"
                              />
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3
                            className="truncate text-sm font-semibold text-slate-900"
                            title={productName}
                          >
                            {productName}
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-500">
                            SKU: {snapshot.sku || "—"}
                          </p>
                          <p className="mt-1 text-sm text-slate-600">
                            SL {item.quantity} × {money(item.unitPrice)}
                          </p>
                        </div>
                      </div>
                      <strong className="shrink-0 text-sm">
                        {money(item.subtotal)}
                      </strong>
                    </div>
                    {reserved > 0 ? (
                      <p className="mt-1.5 text-xs text-slate-500">
                        Đã giữ cho đơn: {reserved}/{item.quantity} đơn vị
                      </p>
                    ) : null}
                    {orderOnRequest &&
                    order.status === "CONFIRMED" &&
                    !order.shipment?.externalId ? (
                      <div className="mt-2 rounded-[2px] border border-amber-200 bg-amber-50/70 p-2.5">
                        <p className="text-xs font-semibold text-amber-900">
                          {remaining > 0
                            ? availableForOrder > 0
                              ? `Chưa giữ cho đơn này ${remaining} sản phẩm. Kho có ${availableForOrder} sản phẩm sẵn; hệ thống sẽ dùng hàng này trước${quantityToImport > 0 ? ` và chỉ nhập thêm ${quantityToImport} sản phẩm` : ", không cần nhập thêm"}.`
                              : `Chưa giữ cho đơn này ${remaining} sản phẩm. Hiện chưa có hàng sẵn, cần nhập thêm khi chuẩn bị đơn.`
                            : "Đã chuẩn bị đủ và giữ riêng cho đơn."}
                        </p>
                        {remaining > 0 ? (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="text-xs text-slate-600">
                              Chuẩn bị đủ {remaining} sản phẩm; ưu tiên giữ hàng có sẵn, chỉ nhập thêm phần còn thiếu.
                            </span>
                            <button
                              type="button"
                              disabled={receivingStockItemId !== ""}
                              onClick={() =>
                                void receiveStockForOrder(item.id, remaining)
                              }
                              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] bg-vnx-primary px-3 text-xs font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {receivingStockItemId === item.id ? (
                                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <PackageCheck className="h-3.5 w-3.5" />
                              )}
                              {receivingStockItemId === item.id
                                ? "Đang nhận..."
                                : "Chuẩn bị hàng cho đơn"}
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>
          <section className="self-start rounded-[2px] border border-slate-200 bg-white p-4">
            <div className="mb-3 flex items-center gap-2">
              <Clock3 className="h-4 w-4 text-vnx-primary" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Dòng thời gian đơn hàng
                </h2>
                <p className="text-xs text-slate-500">
                  Sự kiện đơn, thanh toán, vận chuyển và email xác nhận.
                </p>
              </div>
            </div>
            {order.events?.length ? (
              <ol className="relative space-y-0 border-l border-slate-200 pl-4">
                {order.events.map((event) => (
                  <li key={event.id} className="relative pb-3 last:pb-0">
                    <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full border-2 border-white bg-vnx-primary ring-1 ring-blue-200" />
                    <p className="text-xs font-semibold text-slate-800">
                      {event.message}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {new Date(event.createdAt).toLocaleString("vi-VN")} ·{" "}
                      {event.actor?.fullName ||
                        event.actor?.email ||
                        (event.source === "SYSTEM" ? "Hệ thống" : event.source)}
                    </p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-xs text-slate-500">
                Chưa có sự kiện được ghi nhận.
              </p>
            )}
          </section>
        </div>
      </div>
      {error ? (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {reconcileMessage ? (
        <p
          role="status"
          className="rounded border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900"
        >
          {reconcileMessage}
        </p>
      ) : null}
      {stockReceivedMessage ? (
        <p
          role="status"
          className="rounded-[2px] border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
        >
          {stockReceivedMessage}
        </p>
      ) : null}
      {ahamoveReturnedAfterFailure ? (
        <div
          role="status"
          className="rounded-[2px] border border-amber-300 bg-amber-50 p-3 text-sm leading-5 text-amber-950"
        >
          <p className="font-bold">
            Hàng đã được Ahamove hoàn về điểm lấy — cần Admin quyết định
          </p>
          <p className="mt-1">
            Kiểm tra hàng thực tế trước khi xử lý. Có thể xác nhận với khách để
            tạo chuyến giao lại, hoặc hủy đơn để giải phóng tồn kho đang giữ.
            Lịch sử chuyến cũ được giữ trong dòng thời gian.
          </p>
          {order.payment?.method === "VNPAY" &&
          order.payment.status === "PAID" ? (
            <p className="mt-1 font-semibold">
              Đơn VNPay đã thanh toán: cần hoàn tiền theo quy trình trước khi có
              thể hủy đơn.
            </p>
          ) : null}
        </div>
      ) : null}
      {ahamoveAutoCancelledWhileShipping ? (
        <div
          role="status"
          className="rounded-[2px] border border-amber-300 bg-amber-50 p-3 text-sm leading-5 text-amber-950"
        >
          <p className="font-bold">
            Ahamove tự hủy vì không có tài xế nhận đơn
          </p>
          <p className="mt-1">
            Chuyến chưa được nhận; đơn bán vẫn đang giao và tồn kho vẫn được
            giữ. Xác nhận khách vẫn muốn nhận hàng rồi tạo chuyến Ahamove mới,
            hoặc hủy đơn để giải phóng tồn kho.
          </p>
          {order.payment?.method === "VNPAY" &&
          order.payment.status === "PAID" ? (
            <p className="mt-1 font-semibold">
              Đơn VNPay đã thanh toán: cần hoàn tiền theo quy trình trước khi có
              thể hủy đơn.
            </p>
          ) : null}
        </div>
      ) : null}

      {manualStatusToUpdate ? (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/45 p-4"
          role="presentation"
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="manual-status-title"
            onSubmit={(event) => {
              event.preventDefault();
              void saveManualStatus();
            }}
            className="w-full max-w-md rounded-[2px] bg-white p-5 shadow-2xl"
          >
            <h2
              id="manual-status-title"
              className="text-lg font-bold text-slate-900"
            >
              {manualShipmentStatuses[manualStatusToUpdate] ||
                "Cập nhật lần giao"}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Ghi lý do để lưu rõ sự việc vào dòng thời gian và nhật ký quản
              trị.
            </p>
            <label className="mt-4 block text-sm font-semibold text-slate-700">
              Lý do{" "}
              <textarea
                required
                minLength={3}
                maxLength={1000}
                rows={3}
                value={manualStatusNote}
                onChange={(event) => setManualStatusNote(event.target.value)}
                className="mt-1 block w-full rounded-[2px] border border-slate-300 px-3 py-2 text-sm font-normal"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setManualStatusToUpdate(null)}
                disabled={shipmentBusy}
                className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-semibold"
              >
                Để sau
              </button>
              <button
                type="submit"
                disabled={shipmentBusy || manualStatusNote.trim().length < 3}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {shipmentBusy ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : null}
                Lưu trạng thái
              </button>
            </div>
          </form>
        </div>
      ) : null}
      {manualShipmentOpen && order ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/45 p-4"
          role="presentation"
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="manual-shipment-title"
            onSubmit={(event) => {
              event.preventDefault();
              void createManualDelivery();
            }}
            className="my-auto w-full max-w-xl rounded-[2px] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="manual-shipment-title"
                  className="text-lg font-bold text-slate-900"
                >
                  Ghi nhận giao ngoài hệ thống
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Đơn {order.orderCode}. Phí khách đã trả và tổng tiền không
                  thay đổi.
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setManualShipmentOpen(false)}
                className="rounded-[2px] px-2 py-1 text-slate-500 hover:bg-slate-100"
              >
                ×
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
                Đơn vị giao hàng
                <input
                  autoFocus
                  required
                  minLength={2}
                  maxLength={160}
                  value={manualProviderName}
                  onChange={(event) =>
                    setManualProviderName(event.target.value)
                  }
                  placeholder="Ví dụ: Nhà xe, đơn vị giao nội bộ"
                  className="mt-1 block h-10 w-full rounded-[2px] border border-slate-300 px-3 font-normal"
                />
              </label>
              <label className="text-sm font-semibold text-slate-700">
                Mã vận chuyển (nếu có)
                <input
                  maxLength={160}
                  value={manualTrackingCode}
                  onChange={(event) =>
                    setManualTrackingCode(event.target.value)
                  }
                  className="mt-1 block h-10 w-full rounded-[2px] border border-slate-300 px-3 font-normal"
                />
              </label>
              <label className="text-sm font-semibold text-slate-700">
                Phí thực tế (nếu có, ₫)
                <input
                  type="text"
                  inputMode="numeric"
                  value={manualShippingFee ? new Intl.NumberFormat("vi-VN").format(Number(manualShippingFee)) : ""}
                  onChange={(event) => setManualShippingFee(event.target.value.replace(/\D/g, ""))}
                  placeholder="0"
                  className="mt-1 block h-10 w-full rounded-[2px] border border-slate-300 px-3 font-normal"
                />
              </label>
              <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
                Link tra cứu (HTTPS)
                <input
                  type="url"
                  maxLength={1000}
                  value={manualTrackingUrl}
                  onChange={(event) => setManualTrackingUrl(event.target.value)}
                  placeholder="https://…"
                  className="mt-1 block h-10 w-full rounded-[2px] border border-slate-300 px-3 font-normal"
                />
              </label>
              <label className="text-sm font-semibold text-slate-700">
                Trạng thái ban đầu
                <input
                  readOnly
                  value="Đã tạo yêu cầu giao"
                  className="mt-1 block h-10 w-full rounded-[2px] border border-slate-300 bg-slate-50 px-3 font-normal"
                />
              </label>
              <label className="text-sm font-semibold text-slate-700">
                Ghi chú
                <textarea
                  maxLength={1000}
                  rows={2}
                  value={manualShipmentNote}
                  onChange={(event) =>
                    setManualShipmentNote(event.target.value)
                  }
                  className="mt-1 block w-full rounded-[2px] border border-slate-300 px-3 py-2 font-normal"
                />
              </label>
            </div>
            <p className="mt-3 rounded-[2px] bg-amber-50 p-3 text-xs leading-5 text-amber-900">
              Phí thực tế chỉ để Admin đối chiếu; hệ thống giữ nguyên phí khách
              đã trả. Khi lưu, đơn chuyển sang “Đang giao”.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setManualShipmentOpen(false)}
                disabled={shipmentBusy}
                className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-semibold text-slate-700"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={shipmentBusy || manualProviderName.trim().length < 2}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {shipmentBusy ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <Truck className="h-4 w-4" />
                )}
                Lưu lần giao
              </button>
            </div>
          </form>
        </div>
      ) : null}
      {confirmOrderOpen && order ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-4"
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-order-title"
            className="w-full max-w-lg rounded-[2px] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[2px] bg-blue-50 text-vnx-primary">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="confirm-order-title"
                  className="text-lg font-bold text-slate-900"
                >
                  Xác nhận đơn hàng {order.orderCode}?
                </h2>
                <p className="mt-1 text-sm leading-5 text-slate-600">
                  Kiểm tra nhanh thông tin trước khi chuyển đơn sang trạng thái
                  Đã xác nhận.
                </p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-[2px] border border-slate-200 bg-slate-50 p-3 text-sm">
              <div>
                <p className="text-xs text-slate-500">Sản phẩm</p>
                <p className="mt-0.5 font-semibold text-slate-800">
                  {order.items?.reduce((sum, item) => sum + item.quantity, 0) ??
                    0}{" "}
                  sản phẩm
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Tổng giá trị</p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {money(order.totalAmount)}
                </p>
              </div>
              <div className="col-span-2 border-t border-slate-200 pt-2">
                <p className="text-xs text-slate-500">Người nhận</p>
                <p className="mt-0.5 font-semibold text-slate-800">
                  {order.receiverName} · {order.receiverPhone}
                </p>
              </div>
          <div className="col-span-2">
                <p className="text-xs text-slate-500">Thanh toán</p>
                <p className="mt-0.5 font-semibold text-slate-800">
                  {order.payment?.method === "VNPAY"
                    ? `VNPay · ${order.payment.status === "PAID" ? "Đã thanh toán" : "Chưa thanh toán"}`
                    : "COD · Thanh toán khi nhận hàng"}
                </p>
              </div>
            </div>
            <p className="mt-3 text-sm leading-5 text-slate-600">
              Sau khi xác nhận, bạn có thể chuẩn bị hàng và bắt đầu giao ở bước
              tiếp theo. Thao tác này chưa tạo vận đơn.
            </p>
            {pcBuildGroups.length ? (
              <p className="mt-2 text-sm leading-5 text-blue-800">
                Nhập kích thước kiện PC ở bước cập nhật phí và vận chuyển sau khi xác nhận đơn.
              </p>
            ) : null}
            {order.items?.some(
              (item) => item.variant?.inventoryMode === "ORDER_ON_REQUEST",
            ) ? (
              <p className="mt-3 rounded-[2px] border border-amber-200 bg-amber-50 p-3 text-sm leading-5 text-amber-900">
                Đơn có sản phẩm đặt theo yêu cầu; sau khi xác nhận, Admin có thể
                nhập và giữ hàng cho từng mặt hàng ngay trong đơn.
              </p>
            ) : null}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOrderOpen(false)}
                disabled={saving}
                className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Kiểm tra lại
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmOrderOpen(false);
                  void setStatus("CONFIRMED");
                }}
                disabled={saving}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60"
              >
                {saving ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Xác nhận đơn
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {cancelOrderOpen && order ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-4"
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-order-title"
            className="w-full max-w-lg rounded-[2px] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[2px] bg-rose-50 text-rose-700">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="cancel-order-title"
                  className="text-lg font-bold text-slate-900"
                >
                  Hủy đơn hàng {order.orderCode}?
                </h2>
                <p className="mt-1 text-sm leading-5 text-slate-600">
                  Đơn gồm{" "}
                  {order.items?.reduce((sum, item) => sum + item.quantity, 0) ??
                    0}{" "}
                  sản phẩm, tổng giá trị {money(order.totalAmount)}.
                </p>
              </div>
            </div>
            <div className="mt-4 rounded-[2px] border border-rose-100 bg-rose-50 p-3 text-sm leading-5 text-rose-900">
              <p>
                Đơn sẽ chuyển sang trạng thái <strong>Đã hủy</strong>; phần tồn
                kho đang giữ sẽ được giải phóng để có thể bán lại.
              </p>
              {cancellationNotice?.type === "REQUEST_CARRIER_CANCEL" ? (
                <p className="mt-1.5">
                  Hệ thống cũng sẽ gửi yêu cầu hủy vận đơn đến{" "}
                  {cancellationNotice.provider === "GHN" ? "GHN" : "Ahamove"}.
                </p>
              ) : null}
              {cancellationNotice?.type === "CARRIER_ALREADY_CANCELLED" ? (
                <p className="mt-1.5">
                  Vận đơn đã được {cancellationNotice.provider === "GHN" ? "GHN" : "Ahamove"} hủy; hệ thống sẽ không gửi lại yêu cầu.
                </p>
              ) : null}
              {cancellationNotice?.type === "MANUAL_EXTERNAL" ? (
                <p className="mt-1.5">
                  Đơn giao bên ngoài hệ thống; nếu hàng đã bàn giao, Admin cần liên hệ đơn vị giao hàng để dừng chuyến.
                </p>
              ) : null}
              {ahamoveReturnedAfterFailure ? (
                <p className="mt-1.5">
                  Hàng đã được hoàn về. Xác nhận đã kiểm tra và chỉ hủy sau khi
                  thống nhất với khách; lượng kho đang giữ sẽ được giải phóng.
                </p>
              ) : null}
            </div>
            <label
              htmlFor="cancel-order-note"
              className="mt-4 block text-sm font-semibold text-slate-700"
            >
              Lý do hủy{" "}
              <span className="font-normal text-slate-500">
                (không bắt buộc, khách hàng sẽ nhìn thấy)
              </span>
            </label>
            <textarea
              id="cancel-order-note"
              value={cancelNote}
              onChange={(event) => setCancelNote(event.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Ví dụ: Khách yêu cầu hủy đơn…"
              className="mt-1.5 w-full resize-y rounded-[2px] border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]"
            />
            <div className="mt-1 text-right text-xs text-slate-400">
              {cancelNote.length}/500
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelOrderOpen(false)}
                disabled={saving}
                className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Giữ đơn
              </button>
              <button
                type="button"
                onClick={() => {
                  setCancelOrderOpen(false);
                  void setStatus("CANCELLED", cancelNote.trim() || undefined);
                }}
                disabled={saving}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] bg-rose-700 px-3 text-sm font-bold text-white hover:bg-rose-800 disabled:cursor-wait disabled:opacity-60"
              >
                {saving ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                Xác nhận hủy đơn
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {retryShipmentOpen && order ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-4"
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="retry-shipment-title"
            className="w-full max-w-lg rounded-[2px] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[2px] bg-blue-50 text-vnx-primary">
                <Truck className="h-5 w-5" />
              </span>
              <div>
                <h2
                  id="retry-shipment-title"
                  className="text-lg font-bold text-slate-900"
                >
                  {ahamoveAutoCancelledNoDriver
                    ? "Tạo chuyến Ahamove thay thế?"
                    : "Tạo chuyến Ahamove giao lại?"}
                </h2>
                <p className="mt-1 text-sm leading-5 text-slate-600">
                  {ahamoveAutoCancelledNoDriver
                    ? "Chuyến cũ bị hệ thống Ahamove tự hủy vì không tìm được tài xế. Chuyến mới sẽ dùng thông tin người nhận và địa chỉ hiện lưu trên đơn."
                    : "Chuyến mới sẽ dùng thông tin người nhận và địa chỉ đã lưu trên đơn."}
                </p>
              </div>
            </div>
            <div className="mt-4 rounded-[2px] border border-slate-200 bg-slate-50 p-3 text-sm">
              <p className="font-semibold text-slate-800">
                {order.receiverName} · {order.receiverPhone}
              </p>
              <p className="mt-1 text-slate-600">{order.shippingAddress}</p>
            </div>
            <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm leading-5 text-slate-700">
              <input
                type="checkbox"
                checked={retryCustomerConfirmed}
                onChange={(event) =>
                  setRetryCustomerConfirmed(event.target.checked)
                }
                className="mt-1 accent-blue-700"
              />
              <span>
                Tôi đã xác nhận với khách rằng thông tin trên vẫn chính xác,
                khách đồng ý nhận hàng và sẵn sàng nghe máy.
              </span>
            </label>
            <p className="mt-3 text-xs leading-5 text-slate-500">
              {ahamoveAutoCancelledNoDriver
                ? "Mã vận đơn cũ và lý do tự hủy vẫn được lưu trong dòng thời gian. Hệ thống chưa hỗ trợ đổi địa chỉ tại bước tạo chuyến mới."
                : "Chuyến giao cũ và lý do thất bại vẫn được lưu trong dòng thời gian. Hệ thống chưa hỗ trợ sửa địa chỉ tại bước tạo chuyến lại."}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRetryShipmentOpen(false)}
                disabled={shipmentBusy}
                className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Để sau
              </button>
              <button
                type="button"
                onClick={() => void retryAhamoveDelivery()}
                disabled={!retryCustomerConfirmed || shipmentBusy}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {shipmentBusy ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <Truck className="h-4 w-4" />
                )}
                Xác nhận tạo chuyến
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {shippingDimensionsItem ? (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4" role="presentation">
          <div role="dialog" aria-modal="true" aria-labelledby="shipping-dimensions-title" className="w-full max-w-lg rounded-[2px] bg-white p-5 shadow-2xl">
            <h2 id="shipping-dimensions-title" className="text-lg font-bold text-slate-900">Thông số đóng gói sản phẩm</h2>
            <p className="mt-1 text-sm text-slate-600">{shippingDimensionsItem.productSnapshot.productName ?? "Sản phẩm"}{shippingDimensionsItem.productSnapshot.sku ? ` · SKU ${shippingDimensionsItem.productSnapshot.sku}` : ""}</p>
            <p className="mt-2 rounded-[2px] bg-blue-50 p-2 text-xs leading-5 text-blue-900">Thông số được lưu cho phiên bản sản phẩm và đơn này để báo phí, tạo vận đơn.</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {([ ["weightGrams", "Khối lượng (g)"], ["lengthCm", "Dài (cm)"], ["widthCm", "Rộng (cm)"], ["heightCm", "Cao (cm)"] ] as const).map(([key, label]) => (
                <label key={key} className="text-xs font-semibold text-slate-700">{label}<input type="number" min={1} max={key === "weightGrams" ? 50000 : 200} step={1} value={shippingDimensionsDraft[key]} onChange={(event) => setShippingDimensionsDraft((current) => ({ ...current, [key]: event.target.value }))} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3 text-sm font-normal" /></label>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={saving} onClick={() => setShippingDimensionsItem(null)} className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50">Hủy</button>
              <button type="button" disabled={saving} onClick={() => void saveShippingDimensions()} className="h-9 cursor-pointer rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Đang lưu…" : "Lưu thông số & báo phí lại"}</button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
