import { browserApi } from "@/lib/http/browser-api";

export type InventoryOption = { variantId: string; sku: string; productName: string; warehouseId: string; warehouseName: string; quantity: number; reservedQuantity: number; available: number };
export type StockMovement = { id: string; type: string; quantity: number; note: string | null; createdAt: string; referenceType?: string | null; referenceId?: string | null; quantityBefore: number | null; quantityAfter: number | null; reservedBefore: number | null; reservedAfter: number | null; variant: { sku: string; product: { name: string } }; warehouse: { name: string } | null; createdBy: { fullName: string | null; email: string } | null };
export type StockMovementResponse = { data: StockMovement[]; meta: { page: number; limit: number; total: number; totalPages: number } };
export type InventoryBalance = { variantId: string; sku: string | null; productName: string; quantity: number; reservedQuantity: number; available: number; warehouseSummary: string; inventoryMode: "TRACKED" | "ORDER_ON_REQUEST" };
export type InventoryBalanceResponse = { data: InventoryBalance[]; meta: { page: number; limit: number; total: number; totalPages: number; lowStockThreshold: number; summary: { variants: number; outOfStock: number; lowStock: number; availableUnits: number } } };
export function getInventoryBalances(params: { page?: number; q?: string; filter?: string } = {}) {
  const query = new URLSearchParams(); if (params.page) query.set("page", String(params.page)); if (params.q) query.set("q", params.q); if (params.filter) query.set("filter", params.filter);
  return browserApi<InventoryBalanceResponse>(`/admin/inventory/balances?${query}`, { cache: "no-store", preserveMeta: true });
}
export function getInventoryOptions(q = "") { return browserApi<InventoryOption[]>(`/admin/inventory/variants?q=${encodeURIComponent(q)}`, { cache: "no-store" }); }
export function getStockMovements(params: { page?: number; q?: string; type?: string } = {}) {
  const query = new URLSearchParams(); if (params.page) query.set("page", String(params.page)); if (params.q) query.set("q", params.q); if (params.type) query.set("type", params.type);
  return browserApi<StockMovementResponse>(`/admin/inventory/movements?${query}`, { cache: "no-store", preserveMeta: true });
}
export function createStockMovement(body: { variantId: string; warehouseId: string; type: string; quantity: number; direction?: "IN" | "OUT"; note: string }) {
  return browserApi<StockMovement>("/admin/inventory/movements", { method: "POST", body: JSON.stringify(body), cache: "no-store" });
}
