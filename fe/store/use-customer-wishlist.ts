import { create } from "zustand";
import {
  getCustomerWishlist,
  removeCustomerWishlist,
  saveCustomerWishlist,
  type CustomerWishlistEntry,
} from "@/lib/api/customer-wishlist";
import { useAuthStore } from "@/features/auth/stores/auth.store";

type WishlistState = {
  userId: string | null;
  entries: CustomerWishlistEntry[];
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  pendingProductIds: string[];
  load: (userId: string) => Promise<void>;
  toggle: (userId: string, productId: string, variantId?: string) => Promise<{ success: boolean; saved?: boolean; updated?: boolean; error?: string }>;
  remove: (userId: string, productId: string) => Promise<{ success: boolean; error?: string }>;
  clear: () => void;
};

let sessionGeneration = 0;
let loadRequest: { userId: string; generation: number; promise: Promise<void> } | null = null;

function isCurrentSession(userId: string, generation: number) {
  return sessionGeneration === generation
    && useAuthStore.getState().status === "authenticated"
    && useAuthStore.getState().user?.id === userId;
}

function mergeProduct(entries: CustomerWishlistEntry[], productId: string, response: CustomerWishlistEntry[]) {
  const updated = response.find((entry) => entry.productId === productId);
  return [
    ...entries.filter((entry) => entry.productId !== productId),
    ...(updated ? [updated] : []),
  ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export const useCustomerWishlist = create<WishlistState>((set, get) => ({
  userId: null,
  entries: [],
  status: "idle",
  error: null,
  pendingProductIds: [],

  load: async (userId) => {
    if (useAuthStore.getState().status !== "authenticated" || useAuthStore.getState().user?.id !== userId) return;
    if (get().userId === userId && get().status === "ready") return;
    if (loadRequest?.userId === userId && loadRequest.generation === sessionGeneration) return loadRequest.promise;
    if (get().userId !== userId) sessionGeneration += 1;
    const generation = sessionGeneration;
    set({ userId, entries: [], status: "loading", error: null, pendingProductIds: [] });
    const promise = getCustomerWishlist()
      .then((entries) => {
        if (isCurrentSession(userId, generation) && get().userId === userId) set({ entries, status: "ready", error: null });
      })
      .catch((cause: unknown) => {
        if (isCurrentSession(userId, generation) && get().userId === userId) set({ status: "error", error: cause instanceof Error ? cause.message : "Không tải được danh sách yêu thích." });
      })
      .finally(() => {
        if (loadRequest?.generation === generation) {
          loadRequest = null;
        }
      });
    loadRequest = { userId, generation, promise };
    return promise;
  },

  toggle: async (userId, productId, variantId) => {
    if (get().userId !== userId || get().status !== "ready") await get().load(userId);
    if (get().status !== "ready") return { success: false, error: get().error || "Không tải được danh sách yêu thích." };
    const generation = sessionGeneration;
    if (!isCurrentSession(userId, generation) || get().userId !== userId) return { success: false };
    if (get().pendingProductIds.includes(productId)) return { success: false };

    const existing = get().entries.find((entry) => entry.productId === productId);
    const shouldRemove = Boolean(existing && (!variantId || existing.variantId === variantId));
    set((state) => ({ pendingProductIds: [...state.pendingProductIds, productId], error: null }));
    try {
      const entries = shouldRemove
        ? await removeCustomerWishlist(productId)
        : await saveCustomerWishlist(productId, variantId);
      if (!isCurrentSession(userId, generation) || get().userId !== userId) return { success: false };
      set((state) => ({ entries: mergeProduct(state.entries, productId, entries), status: "ready" }));
      return { success: true, saved: !shouldRemove, updated: Boolean(existing && !shouldRemove) };
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : "Không cập nhật được danh sách yêu thích.";
      const current = isCurrentSession(userId, generation) && get().userId === userId;
      if (current) set({ error });
      return { success: false, ...(current ? { error } : {}) };
    } finally {
      if (isCurrentSession(userId, generation) && get().userId === userId) set((state) => ({ pendingProductIds: state.pendingProductIds.filter((id) => id !== productId) }));
    }
  },

  remove: async (userId, productId) => {
    if (get().userId !== userId || get().status !== "ready") await get().load(userId);
    if (get().status !== "ready") return { success: false, error: get().error || "Không tải được danh sách yêu thích." };
    const generation = sessionGeneration;
    if (!isCurrentSession(userId, generation) || get().userId !== userId) return { success: false };
    if (get().pendingProductIds.includes(productId)) return { success: false };
    set((state) => ({ pendingProductIds: [...state.pendingProductIds, productId], error: null }));
    try {
      const entries = await removeCustomerWishlist(productId);
      if (!isCurrentSession(userId, generation) || get().userId !== userId) return { success: false };
      set((state) => ({ entries: mergeProduct(state.entries, productId, entries), status: "ready" }));
      return { success: true };
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : "Không cập nhật được danh sách yêu thích.";
      const current = isCurrentSession(userId, generation) && get().userId === userId;
      if (current) set({ error });
      return { success: false, ...(current ? { error } : {}) };
    } finally {
      if (isCurrentSession(userId, generation) && get().userId === userId) set((state) => ({ pendingProductIds: state.pendingProductIds.filter((id) => id !== productId) }));
    }
  },

  clear: () => {
    sessionGeneration += 1;
    loadRequest = null;
    set({ userId: null, entries: [], status: "idle", error: null, pendingProductIds: [] });
  },
}));
