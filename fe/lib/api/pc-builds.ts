import { browserApi } from "@/lib/http/browser-api";
import type { ProductListResponse } from "@/lib/api/products";

export type PcBuildCategory = string;
export type PcBuildBudgetRange = { id: string; groupId: string; name: string; minBudget: number | string; maxBudget: number | string; status: "ACTIVE" | "INACTIVE"; sortOrder: number };
export type PcBuildGroup = { id: string; name: string; requiresBudget: boolean; status: "ACTIVE" | "INACTIVE"; sortOrder: number; budgetRanges?: PcBuildBudgetRange[]; _count?: { presets: number } };
export type PcBuildPartKey = "CPU" | "MAINBOARD" | "RAM" | "SSD" | "CASE" | "PSU" | "GPU" | "COOLER";
export type PcBuildCatalogPartKey = PcBuildPartKey | "HDD" | "MONITOR" | "KEYBOARD_MOUSE" | "WINDOWS";
export type PcBuildPart = { partKey: PcBuildPartKey; variantId: string; displayName: string | null; productName: string; productSlug: string; sku: string | null; variantLabel: string; price: number | null; availableQuantity: number | null; inventoryMode: "TRACKED" | "ORDER_ON_REQUEST"; valid: boolean };
export type PcBuildPreset = { id: string; categoryId: string; category: PcBuildGroup; budgetRangeId: string | null; budgetRange: PcBuildBudgetRange | null; name: string; description: string | null; imageStorageKey: string | null; minBudget: number | null; maxBudget: number | null; totalPrice: number; usable: boolean; items: PcBuildPart[] };
export type AdminPcBuildPreset = { id: string; categoryId: string; category: PcBuildGroup; budgetRangeId: string | null; budgetRange: PcBuildBudgetRange | null; name: string; description: string | null; imageStorageKey: string | null; minBudget: string | number | null; maxBudget: string | number | null; status: "ACTIVE" | "INACTIVE"; sortOrder: number; items: Array<{ id: string; partKey: PcBuildPartKey; variantId: string; displayName: string | null; variant: { id: string; sku: string | null; price: string | number | null; product: { name: string; slug: string; status: string; productType: { slug: string } | null }; optionValues: { value: { value: string; option: { name: string } } }[] } }> };
export type PcBuildVariant = { id: string; sku: string | null; price: string | number; product: { name: string; slug: string }; optionValues: { value: { value: string; option: { name: string } } }[] };
export type PcBuildPresetInput = { categoryId: string; budgetRangeId?: string | null; name: string; description?: string | null; imageStorageKey?: string | null; minBudget?: number | null; maxBudget?: number | null; status: "ACTIVE" | "INACTIVE"; sortOrder: number; items: { partKey: PcBuildPartKey; variantId: string; displayName: string }[] };
export type PcBuildGroupInput = Pick<PcBuildGroup, "name" | "status" | "sortOrder">;
export type PcBuildBudgetRangeInput = Pick<PcBuildBudgetRange, "name" | "minBudget" | "maxBudget" | "status" | "sortOrder">;

const PRESET_CACHE_PREFIX = "pc-build-presets:";
const PRESET_CACHE_TTL = 5 * 60 * 1000;
const presetCache = new Map<string, { expiresAt: number; data: PcBuildPreset[] }>();
const presetRequests = new Map<string, Promise<PcBuildPreset[]>>();

function invalidatePcBuildPresetCache() {
  presetCache.clear();
  if (typeof window === "undefined") return;
  try {
    for (let index = window.localStorage.length - 1; index >= 0; index--) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(PRESET_CACHE_PREFIX)) window.localStorage.removeItem(key);
    }
  } catch { /* Storage can be unavailable in restricted browser contexts. */ }
}

function getCachedPresets(key: string) {
  const memory = presetCache.get(key);
  if (memory && memory.expiresAt > Date.now()) return memory.data;
  presetCache.delete(key);
  if (typeof window === "undefined") return null;
  try {
    const cached = window.localStorage.getItem(`${PRESET_CACHE_PREFIX}${key}`);
    if (!cached) return null;
    const value = JSON.parse(cached) as { expiresAt: number; data: PcBuildPreset[] };
    if (value.expiresAt <= Date.now() || !Array.isArray(value.data)) {
      window.localStorage.removeItem(`${PRESET_CACHE_PREFIX}${key}`);
      return null;
    }
    presetCache.set(key, value);
    return value.data;
  } catch { return null; }
}

export const getPcBuildGroups = () => browserApi<PcBuildGroup[]>("/pc-builds/groups", { skipAuth: true, cache: "no-store" });
export const getPcBuildProducts = (partKey: PcBuildCatalogPartKey, params: URLSearchParams) =>
  browserApi<ProductListResponse>(`/pc-builds/products?${new URLSearchParams({ ...Object.fromEntries(params), partKey })}`, { skipAuth: true, preserveMeta: true, cache: "no-store" });
export function getPcBuildPresets(categoryId?: PcBuildCategory) {
  const key = categoryId ?? "all";
  const cached = getCachedPresets(key);
  if (cached) return Promise.resolve(cached);
  const pending = presetRequests.get(key);
  if (pending) return pending;
  const request = browserApi<PcBuildPreset[]>(`/pc-builds${categoryId ? `?categoryId=${encodeURIComponent(categoryId)}` : ""}`, { skipAuth: true, cache: "no-store" }).then((data) => {
    const value = { expiresAt: Date.now() + PRESET_CACHE_TTL, data };
    presetCache.set(key, value);
    try { window.localStorage.setItem(`${PRESET_CACHE_PREFIX}${key}`, JSON.stringify(value)); } catch { /* In-memory cache still works for this session. */ }
    return data;
  }).finally(() => presetRequests.delete(key));
  presetRequests.set(key, request);
  return request;
}
export const getAdminPcBuildGroups = () => browserApi<PcBuildGroup[]>("/admin/pc-builds/groups");
export const createPcBuildGroup = async (data: PcBuildGroupInput) => { const result = await browserApi<PcBuildGroup>("/admin/pc-builds/groups", { method: "POST", body: JSON.stringify(data) }); invalidatePcBuildPresetCache(); return result; };
export const updatePcBuildGroup = async (id: string, data: PcBuildGroupInput) => { const result = await browserApi<PcBuildGroup>(`/admin/pc-builds/groups/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(data) }); invalidatePcBuildPresetCache(); return result; };
export const createPcBuildBudgetRange = (groupId: string, data: PcBuildBudgetRangeInput) => browserApi<PcBuildBudgetRange>(`/admin/pc-builds/groups/${encodeURIComponent(groupId)}/budget-ranges`, { method: "POST", body: JSON.stringify(data) });
export const updatePcBuildBudgetRange = async (id: string, data: PcBuildBudgetRangeInput) => { const result = await browserApi<PcBuildBudgetRange>(`/admin/pc-builds/budget-ranges/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(data) }); invalidatePcBuildPresetCache(); return result; };
export const getAdminPcBuildPresets = () => browserApi<AdminPcBuildPreset[]>("/admin/pc-builds");
export const searchPcBuildVariants = (partKey: PcBuildPartKey, q: string) => browserApi<PcBuildVariant[]>(`/admin/pc-builds/variants?partKey=${partKey}&q=${encodeURIComponent(q)}`);
export const createPcBuildPreset = async (data: PcBuildPresetInput) => { const result = await browserApi<AdminPcBuildPreset>("/admin/pc-builds", { method: "POST", body: JSON.stringify(data) }); invalidatePcBuildPresetCache(); return result; };
export const updatePcBuildPreset = async (id: string, data: PcBuildPresetInput) => { const result = await browserApi<AdminPcBuildPreset>(`/admin/pc-builds/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(data) }); invalidatePcBuildPresetCache(); return result; };
