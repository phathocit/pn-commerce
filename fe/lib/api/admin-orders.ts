import { browserApi } from "@/lib/http/browser-api";

export type OrderStatus =
  "PENDING" | "CONFIRMED" | "SHIPPING" | "COMPLETED" | "CANCELLED";
export type AdminCarrierAddress = {
  receiverName: string;
  receiverPhone: string;
  addressFormat: "CURRENT" | "LEGACY";
  provinceCode: string;
  provinceName: string;
  districtCode: string | null;
  districtName: string | null;
  wardCode: string;
  wardName: string;
  addressDetail: string;
  fullAddress: string;
  latitude: number | null;
  longitude: number | null;
};
export type PcBuildPackageInput = {
  pcBuildId: string;
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
};
export type OrderShipment = {
  id?: string;
  provider: "GHN" | "AHAMOVE" | "MANUAL";
  serviceId: string | null;
  environment: string;
  status: string;
  subStatus?: string | null;
  deliveryStatus?: string | null;
  deliveryFailureComment?: string | null;
  deliveryFailedAt?: string | null;
  cancelByUser?: boolean | null;
  cancelComment?: string | null;
  externalId: string | null;
  trackingUrl: string | null;
  shippingFee: string | number | null;
  quotedShippingFee?: string | number | null;
  reconciledShippingFee?: string | number | null;
  feeReconciledAt?: string | null;
  feeReconciledById?: string | null;
  feeReconciliationNote?: string | null;
  providerName?: string | null;
  manualNote?: string | null;
  attemptNumber?: number;
  manualStatus?: string | null;
  manualTrackingCode?: string | null;
  manualTrackingUrl?: string | null;
  manualShippingFee?: string | number | null;
  adminAddressSnapshot?: AdminCarrierAddress | null;
  lastSyncedAt: string | null;
  lastError: string | null;
};
export type AdminShipmentOperations = {
  provider: "GHN" | "AHAMOVE";
  detail: {
    status?: string;
    order_status?: string;
    cod_amount?: number | string;
    codCollected?: boolean;
    codTransferred?: boolean;
    total_fee?: number | string;
    note?: string;
    [key: string]: unknown;
  };
  fees: Record<string, number> | null;
  feesError?: string | null;
  codAmount?: number | null;
  trackingUrl?: string | null;
};
export type AdminOrder = {
  id: string;
  orderCode: string;
  status: OrderStatus;
  receiverName: string;
  receiverPhone: string;
  receiverEmail: string;
  totalAmount: string | number;
  createdAt: string;
  user: { id: string; fullName: string; email: string } | null;
  payment: {
    method: string;
    status: string;
    amount: string | number;
    note?: string | null;
  } | null;
  confirmationEmail?: {
    status: "PENDING" | "SENDING" | "SENT" | "FAILED" | "SKIPPED";
    attempts: number;
    lastError?: string | null;
  } | null;
  _count?: { items: number };
  items?: Array<{
    id: string;
    variantId: string;
    quantity: number;
    unitPrice: string | number;
    subtotal: string | number;
    productSnapshot: {
      productName?: string;
      pcBuild?: { id: string; name: string };
      imageKey?: string | null;
      sku?: string | null;
      variantOptions?: Array<{ name: string; value: string }>;
      shippingWeightGrams?: number | null;
      shippingLengthCm?: number | null;
      shippingWidthCm?: number | null;
      shippingHeightCm?: number | null;
    };
    variant?: {
      inventoryMode: "TRACKED" | "ORDER_ON_REQUEST";
      shippingWeightGrams: number | null;
      shippingLengthCm: number | null;
      shippingWidthCm: number | null;
      shippingHeightCm: number | null;
      inventories?: { quantity: number; reservedQuantity: number }[];
    };
    inventoryReservations?: Array<{
      id: string;
      quantity: number;
      releasedAt: string | null;
      consumedAt: string | null;
    }>;
  }>;
  shippingProvince: string;
  shippingWard: string;
  shippingAddressDetail: string;
  shippingAddressFormat?: "CURRENT" | "LEGACY";
  shippingProvinceCode?: string;
  shippingDistrictCode?: string | null;
  shippingDistrict?: string | null;
  shippingWardCode?: string;
  shippingLatitude?: number | null;
  shippingLongitude?: number | null;
  shippingAddress: string;
  note: string | null;
  subtotal: string | number;
  vatAmount: string | number;
  shippingFee: string | number;
  requiresShippingConfirmation?: boolean;
  invoiceRequested?: boolean;
  invoiceBuyerType?: "PERSONAL" | "BUSINESS" | null;
  invoiceUsesShippingInfo?: boolean;
  invoiceName?: string | null;
  invoiceTaxCode?: string | null;
  invoiceAddress?: string | null;
  invoiceEmail?: string | null;
  invoiceRepresentative?: string | null;
  shippingProvider?: "GHN" | "AHAMOVE" | "MANUAL" | null;
  shippingServiceId?: string | null;
  shippingFulfillmentMode?:
    "INTEGRATED" | "PENDING_PROVIDER" | "MANUAL_EXTERNAL";
  pcBuildShippingPackages?: PcBuildPackageInput[] | null;
  shipment?: OrderShipment | null;
  shipmentAttempts?: Array<
    OrderShipment & {
      id: string;
      attemptNumber: number;
      attemptCreatedAt: string;
      archivedAt: string;
    }
  >;
  events?: Array<{
    id: string;
    type: string;
    source: string;
    message: string;
    metadata?: Record<string, unknown> | null;
    createdAt: string;
    actor?: { id: string; fullName: string | null; email: string } | null;
  }>;
};
export type AdminShipmentStatusSummary = {
  provider: string;
  status: string;
  subStatus: string | null;
  deliveryStatus: string | null;
  manualStatus?: string | null;
  count: number;
};
export type AdminOrderListResponse = {
  data: AdminOrder[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    summary: Record<OrderStatus, number>;
    shipmentSummary: AdminShipmentStatusSummary[];
  };
};

export function getAdminOrders(
  params: {
    page?: number;
    status?: string;
    q?: string;
    paymentMethod?: string;
    paymentStatus?: string;
    confirmationEmailStatus?: string;
    shippingProvider?: string;
    shippingFulfillmentMode?: string;
    shipmentStatus?: string;
    shipmentState?: string;
    shippingOnly?: boolean;
    dateFrom?: string;
    dateTo?: string;
  } = {},
) {
  const query = new URLSearchParams();
  if (params.page) query.set("page", String(params.page));
  if (params.status) query.set("status", params.status);
  if (params.q) query.set("q", params.q);
  if (params.paymentMethod) query.set("paymentMethod", params.paymentMethod);
  if (params.paymentStatus) query.set("paymentStatus", params.paymentStatus);
  if (params.confirmationEmailStatus)
    query.set("confirmationEmailStatus", params.confirmationEmailStatus);
  if (params.shippingProvider)
    query.set("shippingProvider", params.shippingProvider);
  if (params.shippingFulfillmentMode)
    query.set("shippingFulfillmentMode", params.shippingFulfillmentMode);
  if (params.shipmentStatus) query.set("shipmentStatus", params.shipmentStatus);
  if (params.shipmentState) query.set("shipmentState", params.shipmentState);
  if (params.shippingOnly) query.set("shippingOnly", "true");
  if (params.dateFrom) query.set("dateFrom", params.dateFrom);
  if (params.dateTo) query.set("dateTo", params.dateTo);
  return browserApi<AdminOrderListResponse>(
    `/admin/orders?${query.toString()}`,
    { cache: "no-store", preserveMeta: true },
  );
}
export type ShipmentFeeReconciliationEntry = {
  orderId: string;
  orderCode: string;
  orderStatus: string;
  orderCreatedAt: string;
  customerFee: string | number;
  provider: "GHN" | "AHAMOVE" | "MANUAL";
  providerName: string;
  serviceId: string | null;
  externalId: string | null;
  trackingCode: string | null;
  attemptNumber: number;
  shipmentStatus: string;
  manualStatus: string | null;
  quotedFee: string | number | null;
  reportedFee: string | number | null;
  finalFee: string | number | null;
  feeReconciledAt: string | null;
  feeReconciledById: string | null;
  feeReconciledByName: string | null;
  feeReconciliationNote: string | null;
  attemptCreatedAt: string;
  orderCarrierFeeTotal: string | number | null;
  orderFullyReconciled: boolean;
  orderFeesAvailable: boolean;
  latestAttemptNumber: number;
  orderDifference: string | number | null;
};
export type ShipmentFeeReconciliationResponse = {
  data: ShipmentFeeReconciliationEntry[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    orderCount: number;
    ordersWithCarrierFees: number;
    ordersMissingCarrierFees: number;
    customerFeeTotal: number;
    carrierFeeTotal: number;
    differenceTotal: number;
  };
};
export function getAdminShipmentFeeReconciliation(
  params: {
    page?: number;
    q?: string;
    provider?: string;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
  } = {},
) {
  const query = new URLSearchParams();
  for (const key of [
    "page",
    "q",
    "provider",
    "status",
    "dateFrom",
    "dateTo",
  ] as const) {
    const value = params[key];
    if (value) query.set(key, String(value));
  }
  return browserApi<ShipmentFeeReconciliationResponse>(
    `/admin/orders/shipping-fee-reconciliation?${query}`,
    { cache: "no-store", preserveMeta: true },
  );
}
export function getAdminOrder(id: string) {
  return browserApi<AdminOrder>(`/admin/orders/${encodeURIComponent(id)}`, {
    cache: "no-store",
  });
}
export function updateAdminOrderStatus(
  id: string,
  status: OrderStatus,
  cancelNote?: string,
  pcBuildPackages?: PcBuildPackageInput[],
) {
  return browserApi<AdminOrder>(
    `/admin/orders/${encodeURIComponent(id)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status, cancelNote, pcBuildPackages }),
      cache: "no-store",
    },
  );
}
export type AdminShippingConfirmationInput = {
  receiverPhone: string;
  shippingAddressFormat: "CURRENT" | "LEGACY";
  shippingProvinceCode: string;
  shippingProvince: string;
  shippingDistrictCode?: string | null;
  shippingDistrict?: string | null;
  shippingWardCode: string;
  shippingWard: string;
  shippingAddressDetail: string;
  destinationLatitude?: number;
  destinationLongitude?: number;
  shippingProvider: "GHN" | "AHAMOVE";
  shippingServiceId?: string;
  pcBuildPackages?: PcBuildPackageInput[];
};
export type AdminShippingAddressInput = Omit<
  AdminShippingConfirmationInput,
  "shippingProvider" | "shippingServiceId"
>;
export type AdminShippingQuote = {
  provider: "GHN" | "AHAMOVE";
  serviceId: string | null;
  name: string;
  fee: number;
  expectedDeliveryTime: string | null;
  environment: string;
};
export function quoteAdminShippingConfirmation(
  id: string,
  input: AdminShippingAddressInput,
) {
  return browserApi<{ options: AdminShippingQuote[]; unavailable: string[] }>(
    `/admin/orders/${encodeURIComponent(id)}/shipping-confirmation/quotes`,
    { method: "POST", body: JSON.stringify(input), cache: "no-store" },
  );
}
export function confirmAdminShipping(
  id: string,
  input: AdminShippingConfirmationInput & { shippingFee: number },
) {
  return browserApi<AdminOrder>(
    `/admin/orders/${encodeURIComponent(id)}/shipping-confirmation`,
    { method: "PATCH", body: JSON.stringify(input), cache: "no-store" },
  );
}
export function reconcileAdminVnpayPayment(id: string) {
  return browserApi<{
    reconciled: boolean;
    paymentStatus: string;
    transactionStatus: string;
    transactionNo: string | null;
    message: string;
  }>(`/admin/orders/${encodeURIComponent(id)}/reconcile-payment`, {
    method: "POST",
    cache: "no-store",
  });
}
export function createAdminShipment(id: string) {
  return browserApi<AdminOrder>(
    `/admin/orders/${encodeURIComponent(id)}/shipment`,
    { method: "POST", cache: "no-store" },
  );
}
export type ManualShipmentInput = {
  providerName: string;
  trackingCode?: string;
  trackingUrl?: string;
  shippingFee?: number;
  status?: "CREATED" | "IN_TRANSIT";
  note?: string;
};
export type ManualShipmentUpdate = Partial<ManualShipmentInput> & {
  status?: "CREATED" | "IN_TRANSIT" | "DELIVERED" | "FAILED" | "CANCELLED";
};
export function createAdminManualShipment(
  id: string,
  input: ManualShipmentInput,
) {
  return browserApi<AdminOrder>(
    `/admin/orders/${encodeURIComponent(id)}/shipment/manual`,
    { method: "POST", body: JSON.stringify(input), cache: "no-store" },
  );
}
export function updateAdminManualShipment(
  id: string,
  input: ManualShipmentUpdate,
) {
  return browserApi<AdminOrder>(
    `/admin/orders/${encodeURIComponent(id)}/shipment/manual`,
    { method: "PATCH", body: JSON.stringify(input), cache: "no-store" },
  );
}
export function receiveAdminOrderStock(
  id: string,
  itemId: string,
  quantity: number,
) {
  return browserApi<{
    orderId: string;
    itemId: string;
    addedQuantity: number;
    reusedQuantity: number;
    reservedForOrder: number;
    orderedQuantity: number;
    remainingForOrder: number;
  }>(`/admin/orders/${encodeURIComponent(id)}/receive-stock`, {
    method: "POST",
    body: JSON.stringify({ itemId, quantity }),
    cache: "no-store",
  });
}
export function assignAdminShippingProvider(
  id: string,
  provider: "GHN" | "AHAMOVE",
  serviceId?: string,
  quotedShippingFee?: number,
) {
  return browserApi<AdminOrder>(
    `/admin/orders/${encodeURIComponent(id)}/shipping-provider`,
    {
      method: "PATCH",
      body: JSON.stringify({
        provider,
        ...(serviceId ? { serviceId } : {}),
        ...(quotedShippingFee !== undefined ? { quotedShippingFee } : {}),
      }),
      cache: "no-store",
    },
  );
}
export type ManualShippingAddressInput = {
  receiverName: string;
  receiverPhone: string;
  addressFormat: "CURRENT" | "LEGACY";
  provinceCode: string;
  districtCode?: string | null;
  wardCode: string;
  addressDetail: string;
  latitude?: number | null;
  longitude?: number | null;
  pcBuildPackages?: PcBuildPackageInput[];
};
export function updateAdminManualShippingAddress(
  id: string,
  input: ManualShippingAddressInput,
) {
  return browserApi<AdminOrder>(
    `/admin/orders/${encodeURIComponent(id)}/shipping-address`,
    { method: "PATCH", body: JSON.stringify(input), cache: "no-store" },
  );
}
export function updateAdminOrderItemShippingDimensions(
  id: string,
  input: { itemId: string; weightGrams: number; lengthCm: number; widthCm: number; heightCm: number },
) {
  return browserApi<AdminOrder>(`/admin/orders/${encodeURIComponent(id)}/shipping-item-dimensions`, {
    method: "PATCH",
    body: JSON.stringify(input),
    cache: "no-store",
  });
}
export function updateAdminPcBuildShippingPackages(
  id: string,
  pcBuildPackages: PcBuildPackageInput[],
) {
  return browserApi<AdminOrder>(
    `/admin/orders/${encodeURIComponent(id)}/pc-build-shipping-packages`,
    { method: "PATCH", body: JSON.stringify({ pcBuildPackages }), cache: "no-store" },
  );
}
export function getAdminAhamoveServices() {
  return browserApi<
    Array<{ id: string; name: string; codLimit: number | null }>
  >("/logistics/admin/ahamove/services", { cache: "no-store" });
}
export function syncAdminShipment(id: string) {
  return browserApi<AdminOrder>(
    `/admin/orders/${encodeURIComponent(id)}/shipment/sync`,
    { method: "POST", cache: "no-store" },
  );
}
export function retryAdminAhamoveShipment(id: string) {
  return browserApi<AdminOrder>(
    `/admin/orders/${encodeURIComponent(id)}/shipment/retry-ahamove`,
    { method: "POST", cache: "no-store" },
  );
}
export function getAdminShipmentOperations(id: string) {
  return browserApi<AdminShipmentOperations>(
    `/admin/orders/${encodeURIComponent(id)}/shipment/operations`,
    { cache: "no-store" },
  );
}
export function runAdminShipmentAction(
  id: string,
  action: "cancel" | "return" | "redeliver" | "cod",
  codAmount?: number,
) {
  return browserApi<AdminOrder>(
    `/admin/orders/${encodeURIComponent(id)}/shipment/${action}`,
    {
      method: "POST",
      body: JSON.stringify(codAmount === undefined ? {} : { codAmount }),
      cache: "no-store",
    },
  );
}
export function getAdminShipmentPrintUrl(
  id: string,
  size: "A5" | "80x80" | "52x70",
) {
  return browserApi<{ url: string }>(
    `/admin/orders/${encodeURIComponent(id)}/shipment/print?size=${encodeURIComponent(size)}`,
    { cache: "no-store" },
  );
}
