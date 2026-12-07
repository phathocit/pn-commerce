import { apiFetch, withApiTrailingSlash } from "./client";
import type { JSONContent } from "@tiptap/core";

export type ApiVariantOptionValue = {
  value: {
    value: string;
    option: {
      name: string;
    };
  };
};

export type ApiVariant = {
  id: string;
  sku: string | null;
  pricingMode: "FIXED" | "CONTACT";
  availableQuantity?: number | null;
  price: string | number | null; // Public endpoints return the effective price; admin endpoints return the regular price.
  comparePrice?: string | number | null;
  promotionEndsAt?: string | null;
  discountType?: "PERCENTAGE" | "FIXED" | null;
  discountValue?: string | number | null;
  salePrice?: string | number | null;
  inventoryMode: "TRACKED" | "ORDER_ON_REQUEST";
  isDefault: boolean;
  status: string;
  condition: string;
  conditionNote?: string | null;
  inventories?: { quantity: number; reservedQuantity?: number }[];
  optionValues?: ApiVariantOptionValue[];
  specifications?: ApiProductSpecification[];
  mainPost?: {
    id: string;
    title: string;
    excerpt?: string | null;
    content: JSONContent | null;
    featuredImageKey?: string | null;
    featuredImageAlt?: string | null;
    relatedFrom?: { relatedPost: { id: string; title: string; slug: string | null; excerpt?: string | null; featuredImageKey?: string | null } }[];
  } | null;
};

export function getAvailableQuantity(variant?: Pick<ApiVariant, "availableQuantity" | "inventories"> | null) {
  if (variant?.availableQuantity != null) return variant.availableQuantity;
  return variant?.inventories?.reduce((sum, inventory) => sum + Math.max(0, inventory.quantity - (inventory.reservedQuantity ?? 0)), 0) ?? 0;
}

export type ApiProductSpecification = {
  id: string;
  valueText?: string | null;
  valueNumber?: string | number | null;
  valueBoolean?: boolean | null;
  definition: {
    id: string;
    key: string;
    label: string;
    dataType?: "TEXT" | "NUMBER" | "BOOLEAN" | "SELECT";
    unit?: string | null;
    group?: {
      id: string;
      name: string;
      sortOrder: number;
    } | null;
  };
  selectOption?: {
    id: string;
    value: string;
    label: string;
  } | null;
  optionValues?: {
    specificationOption: {
      id: string;
      value: string;
      label: string;
    };
  }[];
};

export type ApiProductOption = {
  id: string;
  name: string;
  sortOrder: number;
  values: {
    id: string;
    value: string;
    sortOrder: number;
  }[];
};

export type ApiProductIntroPost = {
  id: string;
  title: string;
  excerpt?: string | null;
  content: JSONContent | null;
  featuredImageKey?: string | null;
  featuredImageAlt?: string | null;
  relatedFrom?: { relatedPost: { id: string; title: string; slug: string | null; excerpt?: string | null; featuredImageKey?: string | null } }[];
};

export type ApiProduct = {
  id: string;
  matchingVariantIds?: string[];
  featuredVariantId?: string;
  name: string;
  slug: string;
  status: string;
  publishedAt?: string | null;
  description?: string | null;
  shortDescription?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  vatRate?: number;
  brand?: { id: string; name: string; slug: string } | null;
  productType?: { id: string; name: string; slug: string } | null;
  categories: { category: { id: string; name: string; slug: string } }[];
  images: { id: string; storageKey: string; alt?: string | null; sortOrder: number }[];
  variants: ApiVariant[];
  options?: ApiProductOption[];
  specifications?: ApiProductSpecification[];
  relatedProducts?: ApiRelatedProduct[];
  mainPost?: ApiProductIntroPost | null;
  introPosts?: ApiProductIntroPost[];
  reviewSummary?: { averageRating: number; total: number };
  soldQuantity?: number;
};

export type ApiRelatedProduct = {
  id: string;
  name: string;
  slug: string;
  brand?: { id: string; name: string; slug?: string | null } | null;
  productType?: { id: string; name: string; slug: string } | null;
  images: { id: string; storageKey: string; alt?: string | null; sortOrder: number }[];
  variants: Pick<ApiVariant, "id" | "sku" | "pricingMode" | "price" | "comparePrice" | "isDefault">[];
};

export type ApiFacetOption = {
  id: string;
  value: string;
  label: string;
  count: number;
};

export type ApiFacetSpecification = {
  id: string;
  key: string;
  label: string;
  dataType: string;
  unit?: string | null;
  options: ApiFacetOption[];
};

export type ApiFacets = {
  categories: {
    id: string;
    name: string;
    slug: string;
    count: number;
    imageStorageKey?: string | null;
    imageAlt?: string | null;
    parentId?: string | null;
  }[];
  brands: { id: string; name: string; slug: string; count: number }[];
  productTypes: { id: string; name: string; slug: string; count: number }[];
  activeProductType?: string | null;
  requiresProductTypeSelection?: boolean;
  priceRange: { min: number; max: number };
  specifications: ApiFacetSpecification[];
};

export type ProductListResponse = {
  data: ApiProduct[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  facets?: ApiFacets;
};

export type ProductListQuery = {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  brand?: string;
  productType?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean | string;
  sort?: string;
  shuffleSeed?: string;
  [key: string]: string | number | boolean | undefined;
};

export type ProductSearchSuggestion = {
  id: string;
  name: string;
  slug: string;
  brandName: string | null;
  imageStorageKey: string | null;
  imageAlt: string | null;
  price: string | null;
  comparePrice?: string | null;
  pricingMode: "FIXED" | "CONTACT";
};

/**
 * Build a public media URL from a storageKey or existing URL.
 * Reads NEXT_PUBLIC_MEDIA_URL env var (defaults to the PNTECH media proxy).
 */
export function getMediaUrl(storageKey: string): string {
  if (!storageKey) return "";
  if (storageKey.startsWith("http://") || storageKey.startsWith("https://")) {
    return storageKey;
  }
  const base =
    (typeof process !== "undefined"
      ? process.env.NEXT_PUBLIC_MEDIA_URL
      : undefined) ?? "/media/pntech";
  const cleanBase = base.replace(/\/+$/, "");
  const cleanKey = storageKey.replace(/^\/+/, "");
  return `${cleanBase}/${cleanKey}`;
}

export async function getProducts(query: ProductListQuery = {}, signal?: AbortSignal) {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  });
  return apiFetch<ProductListResponse>(`/catalog/products?${params.toString()}`, { revalidate: 0, cache: "no-store", signal });
}

export async function getProductSearchSuggestions(query: string, signal?: AbortSignal, page = 1) {
  return apiFetch<{ data: ProductSearchSuggestion[]; meta?: { page: number; hasMore: boolean } }>(
    `/catalog/products/suggestions?q=${encodeURIComponent(query)}&page=${page}`,
    { revalidate: 0, cache: "no-store", signal },
  );
}

export async function getNewestProducts(): Promise<{ data: ApiProduct[] }> {
  return apiFetch<{ data: ApiProduct[] }>("/catalog/products/newest", {
    revalidate: 0,
    cache: "no-store",
  });
}

export async function getSaleProducts(): Promise<{ data: ApiProduct[] }> {
  return apiFetch<{ data: ApiProduct[] }>("/catalog/products/on-sale", {
    revalidate: 0,
    cache: "no-store",
  });
}

export async function getFlashSaleProducts(): Promise<{ data: ApiProduct[] }> {
  return apiFetch<{ data: ApiProduct[] }>("/catalog/products/flash-sale", {
    revalidate: 0,
    cache: "no-store",
  });
}

export async function getBestSellingProducts(): Promise<{ data: ApiProduct[] }> {
  return apiFetch<{ data: ApiProduct[] }>("/catalog/products/best-selling", {
    revalidate: 0,
    cache: "no-store",
  });
}

export async function getProductBySlug(slug: string): Promise<ApiProduct | null> {
  try {
    const res = await apiFetch<{ data?: ApiProduct } | ApiProduct>(`/catalog/products/${slug}`, { revalidate: 0, cache: "no-store" });
    if (!res) return null;
    if ("data" in res && res.data) return res.data;
    return res as ApiProduct;
  } catch {
    return null;
  }
}

export type ProductResolution =
  | { kind: "PRODUCT"; product: ApiProduct }
  | { kind: "REDIRECT"; targetPath: string }
  | { kind: "NOT_FOUND" }
  | { kind: "ERROR"; error: string; status?: number };

export async function resolveProductOrRedirect(slug: string): Promise<ProductResolution> {
  const apiUrl =
    process.env.API_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:3002/api/v1";

  try {
    const res = await fetch(`${apiUrl}${withApiTrailingSlash(`/catalog/products/${slug}`)}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      redirect: "manual",
    });

    if (res.status === 301 || res.status === 302) {
      const location = res.headers.get("location");
      if (location) {
        return { kind: "REDIRECT", targetPath: location };
      }
      try {
        const body = await res.json();
        if (body && typeof body === "object" && "targetPath" in body && typeof body.targetPath === "string") {
          return { kind: "REDIRECT", targetPath: body.targetPath };
        }
      } catch {}
    }

    if (!res.ok) {
      if (res.status === 404) {
        return { kind: "NOT_FOUND" };
      }
      try {
        const body: unknown = await res.json();
        if (isRecord(body) && body.statusCode === 301 && typeof body.targetPath === "string") {
          return { kind: "REDIRECT", targetPath: body.targetPath };
        }
        return {
          kind: "ERROR",
          error: isRecord(body) && typeof body.message === "string" ? body.message : `Lỗi máy chủ (${res.status})`,
          status: res.status,
        };
      } catch {
        return {
          kind: "ERROR",
          error: `Lỗi máy chủ (${res.status})`,
          status: res.status,
        };
      }
    }

    const json = await res.json();
    const product = json?.data ?? json;
    if (product && product.id) {
      return { kind: "PRODUCT", product };
    }
    return { kind: "NOT_FOUND" };
  } catch (err: unknown) {
    return {
      kind: "ERROR",
      error: err instanceof Error ? err.message : "Không thể kết nối đến máy chủ",
      status: 500,
    };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
