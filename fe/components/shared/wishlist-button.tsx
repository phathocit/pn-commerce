"use client";

import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";
import { Heart, LoaderCircle } from "lucide-react";
import { toast } from "@/components/shared/toast";
import { useAuthStore } from "@/features/auth/stores/auth.store";
import { useCustomerWishlist } from "@/store/use-customer-wishlist";

export function WishlistButton({ productId, productName, variantId, className, showLabel = false, displayLabel, onBeforeLogin }: {
  productId: string;
  productName: string;
  variantId?: string;
  className?: string;
  showLabel?: boolean;
  displayLabel?: string;
  onBeforeLogin?: () => void;
}) {
  const pathname = usePathname();
  const authStatus = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const entry = useCustomerWishlist((state) => state.entries.find((item) => item.productId === productId));
  const pending = useCustomerWishlist((state) => state.pendingProductIds.includes(productId));
  const toggle = useCustomerWishlist((state) => state.toggle);
  const isSaved = Boolean(entry);

  async function handleClick(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (authStatus === "anonymous") {
      onBeforeLogin?.();
      const params = new URLSearchParams(window.location.search);
      params.set("auth", "login");
      window.history.replaceState(null, "", `${pathname}?${params.toString()}`);
      return;
    }
    if (authStatus !== "authenticated" || !user?.id) {
      toast.error("Không thể xác minh tài khoản lúc này. Vui lòng thử lại.");
      return;
    }

    const result = await toggle(user.id, productId, variantId);
    if (!result.success) {
      if (result.error) toast.error(result.error);
      return;
    }
    toast.success(result.saved
      ? result.updated ? "Đã cập nhật phiên bản yêu thích." : "Đã thêm vào danh sách yêu thích."
      : "Đã bỏ khỏi danh sách yêu thích.");
  }

  const label = isSaved && variantId && entry?.variantId !== variantId
    ? "Cập nhật phiên bản yêu thích"
    : isSaved ? "Bỏ khỏi yêu thích" : "Thêm vào yêu thích";

  return <button
    type="button"
    aria-label={`${label}: ${productName}`}
    aria-pressed={isSaved}
    title={label}
    disabled={pending || authStatus === "loading"}
    onClick={handleClick}
    className={`${className ?? "inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[2px] border border-slate-200 bg-white text-slate-500 hover:border-rose-300 hover:text-rose-600 disabled:cursor-wait disabled:opacity-60"} ${isSaved ? "!text-rose-600" : ""}`}
  >
    {pending ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Heart aria-hidden="true" className={`h-4 w-4 ${isSaved ? "fill-current" : ""}`} />}
    {showLabel ? <span className="ml-2">{displayLabel ?? label}</span> : null}
  </button>;
}
