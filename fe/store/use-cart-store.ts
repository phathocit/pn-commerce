import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  addPersistentCartItem,
  prepareBuyNowCartItem,
  clearPersistentCart,
  getPersistentCart,
  importLocalCart,
  removePersistentCartItem,
  setPersistentCartQuantity,
  setPersistentCartSelection,
  setPersistentCartSelectionAll,
  type PersistentCartResponse,
  type CartResolvedItem,
} from "@/lib/api/cart";
import { useAuthStore } from "@/features/auth/stores/auth.store";
import { toast } from "@/components/shared/toast";
import { createUuid } from "@/lib/utils/uuid";
import { ApiError } from "@/lib/http/api-error";

export interface CartProduct {
  id: string; // productId
  variantId: string; // variantId (unique key in cart)
  name: string; // productName snapshot
  slug: string; // productSlug snapshot
  imageUrl?: string | null;
  price: number | null; // null = CONTACT, number = FIXED price in VND
  sku?: string | null;
  variantName?: string | null;
}

export interface CartItem {
  lineId: string;
  product: CartProduct;
  quantity: number;
  selected?: boolean;
  pcBuild?: { id: string; name: string };
}

interface CartState {
  items: CartItem[];
  hydrated: boolean;
  isOpen: boolean;

  // Verification state (not persisted across reload so it always re-checks fresh DB data)
  verifiedItems: Record<string, CartResolvedItem>;
  isVerifying: boolean;
  verificationError: string | null;
  sequenceLock: Record<string, number>;
  redisSyncInitialized: boolean;
  localImportId: string;
  syncStatus: "waiting" | "syncing" | "ready" | "error";
  syncError: string | null;

  // Actions
  setHydrated: (hydrated: boolean) => void;
  setIsOpen: (isOpen: boolean) => void;
  syncWithServer: () => Promise<void>;
  addItem: (
    product: CartProduct,
    quantity?: number,
    options?: { skipValidation?: boolean; pcBuild?: { id: string; name: string } },
  ) => Promise<{ success: boolean; message?: string; code?: string }>;
  prepareBuyNow: (product: CartProduct) => Promise<{ success: boolean; message?: string; code?: string }>;
  updateQuantity: (
    lineId: string,
    quantity: number,
  ) => Promise<{ success: boolean; message?: string }>;
  removeItem: (lineId: string) => Promise<{ success: boolean; message?: string }>;
  removeSelectedItems: () => Promise<void>;
  clearCart: () => void;
  refreshCart: () => Promise<void>;
  getCartTotal: () => number;
  getCartCount: () => number;
  toggleSelectItem: (lineId: string, selected: boolean) => void;
  toggleSelectAll: (selected: boolean) => void;
}

const STORAGE_NAME = "pntech-cart-storage";
const CURRENT_VERSION = 3;

let activeSyncPromise: Promise<void> | null = null;
let syncAgainRequested = false;
let cartMutationQueue: Promise<unknown> = Promise.resolve();
let cartSelectionRevision = 0;
const cartSelectionRevisions = new Map<string, number>();

function serializeCartMutation<T>(mutation: () => Promise<T>): Promise<T> {
  const result = cartMutationQueue.then(mutation, mutation);
  cartMutationQueue = result.then(() => undefined, () => undefined);
  return result;
}

function ownerSignature() {
  const auth = useAuthStore.getState();
  if (auth.status === "authenticated") return `user:${auth.user?.id ?? "unknown"}`;
  return auth.status;
}

function applyServerCart(
  response: PersistentCartResponse,
  set: (partial: Partial<CartState>) => void,
) {
  const verifiedItems: Record<string, CartResolvedItem> = {};
  const items: CartItem[] = response.items.map((item) => {
    const { quantity, selected, ...verified } = item;
    verifiedItems[item.variantId] = verified;
    return {
      lineId: item.lineId,
      quantity,
      selected,
      pcBuild: item.pcBuild,
      product: {
        id: item.productId ?? item.variantId,
        variantId: item.variantId,
        name: item.productName,
        slug: item.productSlug ?? "",
        imageUrl: item.imageUrl,
        price: item.price,
        sku: item.sku,
        variantName: item.variantName,
      },
    };
  });
  set({ items, verifiedItems });
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      hydrated: false,
      isOpen: false,
      verifiedItems: {},
      isVerifying: false,
      verificationError: null,
      sequenceLock: {},
      redisSyncInitialized: false,
      localImportId: "",
      syncStatus: "waiting",
      syncError: null,

      setHydrated: (hydrated) => set({ hydrated }),
      setIsOpen: (isOpen) => set({ isOpen }),

      syncWithServer: async () => {
        syncAgainRequested = true;
        if (activeSyncPromise) return activeSyncPromise;

        activeSyncPromise = (async () => {
          while (syncAgainRequested) {
            syncAgainRequested = false;
            const startOwner = ownerSignature();
            const authStatus = useAuthStore.getState().status;
            if (authStatus !== "anonymous" && authStatus !== "authenticated") {
              set({ syncStatus: "waiting" });
              return;
            }

            set({ syncStatus: "syncing", syncError: null });
            try {
              let response = await getPersistentCart();
              if (!get().redisSyncInitialized) {
                let migrationId = get().localImportId;
                if (!migrationId) {
                  migrationId = createUuid();
                  set({ localImportId: migrationId });
                }
                const localItems = get().items.map((item) => ({
                  variantId: item.product.variantId,
                  quantity: item.quantity,
                  selected: item.selected !== false,
                }));
                if (localItems.length > 0) {
                  response = await importLocalCart(migrationId, localItems);
                }
                set({ redisSyncInitialized: true });
              }
              applyServerCart(response, set);
              set({ syncStatus: "ready", syncError: null });
            } catch (error) {
              set({
                syncStatus: "error",
                syncError:
                  error instanceof Error
                    ? error.message
                    : "Không thể đồng bộ giỏ hàng với máy chủ",
              });
            }

            if (ownerSignature() !== startOwner) syncAgainRequested = true;
          }
        })().finally(() => {
          activeSyncPromise = null;
        });

        return activeSyncPromise;
      },

      addItem: async (product, quantity = 1, options = {}) => {
        const qty = Math.max(1, Math.floor(quantity));
        void options;
        if (product.price == null || !Number.isFinite(product.price) || product.price <= 0) {
          const message = "Giá sản phẩm chưa hợp lệ. Vui lòng tải lại trang.";
          toast.error(message);
          return { success: false, message };
        }
        const expectedUnitPrice = product.price;
        await get().syncWithServer();
        if (get().syncStatus !== "ready") {
          const message = get().syncError || "Giỏ hàng chưa đồng bộ được. Vui lòng thử lại.";
          toast.error(message);
          return { success: false, message };
        }
        try {
          await serializeCartMutation(async () => {
            const response = await addPersistentCartItem(product.variantId, qty, expectedUnitPrice, options.pcBuild);
            applyServerCart(response, set);
            set({ isOpen: false, syncStatus: "ready", syncError: null });
          });
          return { success: true };
        } catch (error) {
          if (error instanceof ApiError && error.code === "ORDER_PRICE_CHANGED") {
            await get().refreshCart();
            const message = "Ưu đãi vừa kết thúc hoặc giá đã thay đổi. Giỏ hàng đã cập nhật; vui lòng kiểm tra giá mới.";
            toast.error(message);
            return { success: false, message, code: error.code };
          }
          if (error instanceof ApiError && error.code === "PRODUCT_OUT_OF_STOCK") {
            const message = error.details.find((detail) => detail.field === "quantity")?.message ?? error.message;
            toast.error(message);
            return { success: false, message, code: error.code };
          }
          const message = error instanceof Error ? error.message : "Không thể thêm sản phẩm vào giỏ hàng";
          toast.error(message);
          return { success: false, message };
        }
      },

      prepareBuyNow: async (product) => {
        if (product.price == null || !Number.isFinite(product.price) || product.price <= 0) {
          const message = "Giá sản phẩm chưa hợp lệ. Vui lòng tải lại trang.";
          toast.error(message);
          return { success: false, message };
        }
        const expectedUnitPrice = product.price;
        await get().syncWithServer();
        if (get().syncStatus !== "ready") {
          const message = get().syncError || "Giỏ hàng chưa đồng bộ được. Vui lòng thử lại.";
          toast.error(message);
          return { success: false, message };
        }

        try {
          await serializeCartMutation(async () => {
            const response = await prepareBuyNowCartItem(product.id, product.variantId, expectedUnitPrice);
            const selectedItem = response.items.find(
              (item) =>
                item.productId === product.id &&
                item.variantId === product.variantId &&
                item.selected,
            );
            if (!selectedItem) {
              throw new Error("Không thể chọn đúng phiên bản trong giỏ hàng. Vui lòng thử lại.");
            }
            applyServerCart(response, set);
            set({ isOpen: false, syncStatus: "ready", syncError: null });
          });

          return { success: true };
        } catch (error) {
          await get().syncWithServer();
          if (error instanceof ApiError && error.code === "ORDER_PRICE_CHANGED") {
            const message = "Ưu đãi vừa kết thúc hoặc giá đã thay đổi. Giỏ hàng đã cập nhật; vui lòng kiểm tra giá mới.";
            toast.error(message);
            return { success: false, message, code: error.code };
          }
          const message = error instanceof Error ? error.message : "Không thể chuẩn bị sản phẩm trong giỏ hàng";
          toast.error(message);
          return { success: false, message };
        }
      },

      updateQuantity: async (lineId, quantity) => {
        const qty = Math.floor(quantity);
        if (qty <= 0) {
          return get().removeItem(lineId);
        }

        // Sequence lock to prevent out-of-order race conditions on rapid clicks
        const currentSeq = (get().sequenceLock[lineId] ?? 0) + 1;
        set((state) => ({
          sequenceLock: {
            ...state.sequenceLock,
            [lineId]: currentSeq,
          },
        }));

        await get().syncWithServer();
        if (get().syncStatus !== "ready") {
          return { success: false, message: get().syncError || "Giỏ hàng chưa đồng bộ được" };
        }
        try {
          await serializeCartMutation(async () => {
            const response = await setPersistentCartQuantity(lineId, qty);
            if (get().sequenceLock[lineId] !== currentSeq) return;
            applyServerCart(response, set);
            set({ syncStatus: "ready", syncError: null });
          });
          if (get().sequenceLock[lineId] !== currentSeq) {
            return { success: false, message: "Yêu cầu đã được thay thế" };
          }
          return { success: true };
        } catch (error) {
          return {
            success: false,
            message: error instanceof Error ? error.message : "Không thể cập nhật số lượng",
          };
        }
      },

      removeItem: async (lineId) => {
        await get().syncWithServer();
        if (get().syncStatus !== "ready") return { success: false, message: get().syncError || "Giỏ hàng chưa đồng bộ được" };
        try {
          await serializeCartMutation(async () => {
            const response = await removePersistentCartItem(lineId);
            applyServerCart(response, set);
            set({ syncStatus: "ready", syncError: null });
          });
          return { success: true };
        } catch (error) {
          const message = error instanceof Error ? error.message : "Không thể xóa sản phẩm";
          set({ syncStatus: "error", syncError: message });
          return { success: false, message };
        }
      },

      removeSelectedItems: async () => {
        await get().syncWithServer();
        if (get().syncStatus !== "ready") return;
        const selectedVariantIds = get().items
          .filter((item) => item.selected !== false)
          .map((item) => item.lineId);
        if (selectedVariantIds.length === 0) return;
        try {
          await serializeCartMutation(async () => {
            for (const lineId of selectedVariantIds) {
              const response = await removePersistentCartItem(lineId);
              applyServerCart(response, set);
            }
            set({ syncStatus: "ready", syncError: null });
          });
        } catch (error) {
          set({ syncStatus: "error", syncError: error instanceof Error ? error.message : "Không thể xóa sản phẩm đã chọn" });
        }
      },

      clearCart: async () => {
        await get().syncWithServer();
        if (get().syncStatus !== "ready") return;
        try {
          await serializeCartMutation(async () => {
            const response = await clearPersistentCart();
            applyServerCart(response, set);
            set({ syncStatus: "ready", syncError: null, verificationError: null });
          });
        } catch (error) {
          set({ syncStatus: "error", syncError: error instanceof Error ? error.message : "Không thể xóa giỏ hàng" });
        }
      },

      refreshCart: async () => {
        set({ isVerifying: true, verificationError: null });
        await get().syncWithServer();
        set({ isVerifying: false });
      },

      getCartTotal: () => {
        const { items, verifiedItems } = get();
        return items
          .filter((item) => {
            if (item.selected === false) return false;
            const verified = verifiedItems[item.product.variantId];
            // If verified, must be purchasable and have fixed price
            if (verified) {
              return verified.purchasable && verified.price !== null && verified.price > 0;
            }
            // If not yet verified (e.g. initial offline state), only count if price is positive
            return item.product.price !== null && item.product.price > 0;
          })
          .reduce((total, item) => {
            const verified = verifiedItems[item.product.variantId];
            const price = verified?.price ?? item.product.price ?? 0;
            return total + price * item.quantity;
          }, 0);
      },

      getCartCount: () => {
        const { items } = get();
        return items.reduce((count, item) => count + item.quantity, 0);
      },

      toggleSelectItem: async (lineId, selected) => {
        const revision = ++cartSelectionRevision;
        cartSelectionRevisions.set(lineId, revision);
        const previous = get().items.find((item) => item.lineId === lineId)?.selected !== false;
        set((state) => ({ items: state.items.map((item) => item.lineId === lineId ? { ...item, selected } : item) }));
        if (get().syncStatus !== "ready") {
          await get().syncWithServer();
          if (get().syncStatus !== "ready") {
            if (cartSelectionRevisions.get(lineId) === revision) set((state) => ({ items: state.items.map((item) => item.lineId === lineId ? { ...item, selected: previous } : item) }));
            return;
          }
          set((state) => ({ items: state.items.map((item) => item.lineId === lineId ? { ...item, selected } : item) }));
        }
        try {
          await serializeCartMutation(async () => {
            await setPersistentCartSelection(lineId, selected);
            set({ syncStatus: "ready", syncError: null });
          });
        } catch (error) {
          if (cartSelectionRevisions.get(lineId) === revision) {
            set((state) => ({
              items: state.items.map((item) => item.lineId === lineId ? { ...item, selected: previous } : item),
              syncStatus: "error",
              syncError: error instanceof Error ? error.message : "Không thể cập nhật lựa chọn",
            }));
            await get().syncWithServer();
          }
        }
      },

      toggleSelectAll: async (selected) => {
        const revision = ++cartSelectionRevision;
        const previous = get().items.map((item) => ({ lineId: item.lineId, selected: item.selected !== false }));
        previous.forEach((item) => cartSelectionRevisions.set(item.lineId, revision));
        set((state) => ({ items: state.items.map((item) => ({ ...item, selected })) }));
        if (get().syncStatus !== "ready") {
          await get().syncWithServer();
          if (get().syncStatus !== "ready") {
            set((state) => ({ items: state.items.map((item) => cartSelectionRevisions.get(item.lineId) === revision ? { ...item, selected: previous.find((entry) => entry.lineId === item.lineId)?.selected ?? item.selected } : item) }));
            return;
          }
          set((state) => ({ items: state.items.map((item) => ({ ...item, selected })) }));
        }
        try {
          await serializeCartMutation(async () => {
            const response = await setPersistentCartSelectionAll(selected);
            if (revision === cartSelectionRevision) applyServerCart(response, set);
            set({ syncStatus: "ready", syncError: null });
          });
        } catch (error) {
          set((state) => ({
            items: state.items.map((item) => cartSelectionRevisions.get(item.lineId) === revision ? { ...item, selected: previous.find((entry) => entry.lineId === item.lineId)?.selected ?? item.selected } : item),
            ...(revision === cartSelectionRevision ? { syncStatus: "error" as const, syncError: error instanceof Error ? error.message : "Không thể cập nhật lựa chọn" } : {}),
          }));
          if (revision === cartSelectionRevision) await get().syncWithServer();
        }
      },
    }),
    {
      name: STORAGE_NAME,
      version: CURRENT_VERSION,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        items: state.items.map((item) => ({
          lineId: item.lineId,
          quantity: item.quantity,
          selected: item.selected ?? true,
          pcBuild: item.pcBuild,
          product: {
            id: item.product.id,
            variantId: item.product.variantId,
            name: item.product.name,
            slug: item.product.slug,
            imageUrl: item.product.imageUrl ?? null,
            price: item.product.price ?? null,
            sku: item.product.sku ?? null,
            variantName: item.product.variantName ?? null,
          },
        })),
        redisSyncInitialized: state.redisSyncInitialized,
        localImportId: state.localImportId,
      }),
      migrate: (persistedState: unknown, version: number) => {
        if (version < 2) {
          // Reset safely if previous schema is incompatible
          return { items: [] };
        }
        const previousState =
          typeof persistedState === "object" && persistedState !== null
            ? (persistedState as Record<string, unknown>)
            : {};
        return {
          ...previousState,
          redisSyncInitialized: false,
          localImportId: "",
        };
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.setHydrated(true);
        }
      },
    },
  ),
);

// Cross-tab synchronization via storage event
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_NAME) {
      try {
        const store = useCartStore.getState();
        const raw = e.newValue ? JSON.parse(e.newValue) : null;
        if (raw?.state?.items && Array.isArray(raw.state.items)) {
          store.syncWithServer().catch(() => {});
        }
      } catch {}
    }
  });
}
