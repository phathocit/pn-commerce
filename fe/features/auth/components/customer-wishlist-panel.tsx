"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { Heart, LoaderCircle, RefreshCw } from "lucide-react";
import { useAuthStore } from "@/features/auth/stores/auth.store";
import { useCustomerWishlist } from "@/store/use-customer-wishlist";
import { getMediaUrl } from "@/lib/api/products";
import { toast } from "@/components/shared/toast";

export function CustomerWishlistPanel() {
  const userId = useAuthStore((state) => state.user?.id);
  const entries = useCustomerWishlist((state) => state.entries);
  const status = useCustomerWishlist((state) => state.status);
  const error = useCustomerWishlist((state) => state.error);
  const pendingProductIds = useCustomerWishlist((state) => state.pendingProductIds);
  const load = useCustomerWishlist((state) => state.load);
  const remove = useCustomerWishlist((state) => state.remove);

  useEffect(() => {
    if (userId) void load(userId);
  }, [userId, load]);

  async function removeProduct(productId: string, productName: string) {
    if (!userId) return;
    const result = await remove(userId, productId);
    if (result.success) toast.success(`Đã bỏ ${productName} khỏi danh sách yêu thích.`);
    else if (result.error) toast.error(result.error);
  }

  return <div id="account-panel-favorites" role="tabpanel" aria-labelledby="tab-btn-favorites-mobile tab-btn-favorites-desktop">
    <div className="mb-5 border-b border-slate-100 pb-4">
      <h2 className="text-xl font-bold tracking-tight text-vnx-navy">Sản phẩm yêu thích</h2>
      <p className="mt-1 text-xs text-slate-500">Các sản phẩm bạn đã lưu để xem lại sau.</p>
    </div>

    {status === "loading" || status === "idle" ? <div className="grid gap-3 sm:grid-cols-2" aria-label="Đang tải danh sách yêu thích">
      {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-[2px] border border-slate-100 bg-slate-50" />)}
    </div> : null}
    {status === "error" ? <div role="alert" className="rounded-[2px] border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
      <p>{error || "Không tải được danh sách yêu thích."}</p>
      <button type="button" onClick={() => userId && void load(userId)} className="mt-3 inline-flex cursor-pointer items-center gap-2 font-semibold text-vnx-primary hover:underline"><RefreshCw className="h-4 w-4" />Thử tải lại</button>
    </div> : null}
    {status === "ready" && entries.length === 0 ? <div className="rounded-[2px] border border-dashed border-slate-300 px-5 py-12 text-center">
      <Heart aria-hidden="true" className="mx-auto h-8 w-8 text-slate-400" />
      <p className="mt-3 font-semibold text-slate-800">Bạn chưa lưu sản phẩm yêu thích</p>
      <p className="mt-1 text-sm text-slate-500">Chọn biểu tượng trái tim trên sản phẩm để lưu vào đây.</p>
    </div> : null}
    {status === "ready" && entries.length > 0 ? <div className="grid gap-3 sm:grid-cols-2">
      {entries.map((entry) => {
        const image = entry.product.images[0];
        const productAvailable = entry.product.status === "PUBLISHED" && !entry.product.deletedAt;
        const variantAvailable = !entry.variantId || Boolean(entry.variant && entry.variant.status === "ACTIVE" && !entry.variant.deletedAt);
        const optionLabel = entry.variant?.optionValues.map(({ value }) => `${value.option.name}: ${value.value}`).join(" · ");
        const variantLabel = entry.variantId ? optionLabel || entry.variant?.sku || "Phiên bản đã lưu" : "Chưa chọn phiên bản";
        const isBusy = pendingProductIds.includes(entry.productId);

        return <article key={entry.id} className="flex min-w-0 gap-3 rounded-[2px] border border-slate-200 p-3">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden bg-slate-50">
            {image ? <Image src={getMediaUrl(image.storageKey)} alt={image.alt || entry.product.name} fill sizes="80px" className="object-contain p-1" /> : null}
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-xs font-bold uppercase text-vnx-primary">{entry.product.brand?.name || "PNTECH"}</p>
            <p className="mt-1 line-clamp-2 text-sm font-semibold text-slate-900">{entry.product.name}</p>
            <p className="mt-1 truncate text-xs text-slate-600">{variantLabel}</p>
            {!productAvailable || !variantAvailable ? <p className="mt-1 text-xs font-semibold text-amber-700">Sản phẩm hoặc phiên bản hiện không còn khả dụng</p> : null}
            <div className="mt-auto flex items-center justify-between gap-2 pt-2">
              {productAvailable ? <Link href={`/${entry.product.slug}/`} className="cursor-pointer text-xs font-semibold text-vnx-primary hover:underline">Xem sản phẩm</Link> : <span className="text-xs text-slate-500">Không còn kinh doanh</span>}
              <button type="button" aria-label={`Bỏ ${entry.product.name} khỏi yêu thích`} title="Bỏ yêu thích" onClick={() => void removeProduct(entry.productId, entry.product.name)} disabled={isBusy} className="inline-grid h-8 w-8 cursor-pointer place-items-center rounded-[2px] text-rose-600 hover:bg-rose-50 disabled:cursor-wait disabled:opacity-60">
                {isBusy ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Heart aria-hidden="true" className="h-4 w-4 fill-current" />}
              </button>
            </div>
          </div>
        </article>;
      })}
    </div> : null}
  </div>;
}
