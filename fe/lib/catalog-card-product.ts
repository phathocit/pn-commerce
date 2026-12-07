import type { ApiProductSpecification, ApiVariant } from "@/lib/api/products";

/** Minimal public catalog shape consumed by product cards and quick view. */
export type CatalogCardProduct = {
  id: string | number;
  variantId?: string;
  variantLabel?: string;
  matchingVariantCount?: number;
  availabilityLabel?: string;
  name: string;
  slug: string;
  brand?: string;
  category?: string;
  productTypeId?: string;
  productTypeName?: string;
  productSpecifications?: ApiProductSpecification[];
  specifications?: ApiProductSpecification[];
  price: number;
  comparePrice?: number | null;
  promotionEndsAt?: string | null;
  shortDescription?: string | null;
  images: string[];
  pricingMode?: "FIXED" | "CONTACT";
  variants?: ApiVariant[];
  reviewSummary?: { averageRating: number; total: number };
  soldQuantity?: number;
};

type DisplayVariant = Pick<ApiVariant, "id" | "price" | "comparePrice" | "isDefault">;

export function getDisplayVariant<T extends DisplayVariant>(variants?: T[], preferredVariantId?: string) {
  const preferredVariant = variants?.find((variant) => variant.id === preferredVariantId);
  if (preferredVariant) return preferredVariant;
  const discounted = variants?.filter((variant) => variant.price != null && variant.comparePrice != null && Number(variant.comparePrice) > Number(variant.price)) ?? [];
  const bestDiscount = discounted.length ? discounted.reduce((best, variant) => {
    const bestRate = (Number(best.comparePrice) - Number(best.price)) / Number(best.comparePrice);
    const rate = (Number(variant.comparePrice) - Number(variant.price)) / Number(variant.comparePrice);
    return rate > bestRate ? variant : best;
  }) : undefined;
  return bestDiscount ?? variants?.find((variant) => variant.isDefault) ?? variants?.[0];
}

export function formatPrice(price: number) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
  }).format(price);
}
