import "server-only";
import { unstable_cache } from "next/cache";
import { apiFetch } from "./client";
import { resolveProductOrRedirect, type ProductListQuery, type ProductListResponse, type ProductResolution } from "./products";

export function getCachedPublicApi<T>(path: string, revalidate = 60): Promise<T> {
  return unstable_cache(
    (apiPath: string) => apiFetch<T>(apiPath, { revalidate: 0 }),
    ["pntech-public-api-v2", String(revalidate)],
    { revalidate },
  )(path);
}

export function getCachedProducts(query: ProductListQuery = {}): Promise<ProductListResponse> {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  });
  return getCachedPublicApi<ProductListResponse>(`/catalog/products?${params.toString()}`, 30);
}

class ProductResolutionFailure extends Error {
  constructor(readonly resolution: Extract<ProductResolution, { kind: "ERROR" }>) {
    super(resolution.error);
  }
}

export async function getCachedProductResolution(slug: string): Promise<ProductResolution> {
  const getResolution = unstable_cache(async (productSlug: string) => {
    const resolution = await resolveProductOrRedirect(productSlug);
    if (resolution.kind === "ERROR") throw new ProductResolutionFailure(resolution);
    return resolution;
  }, ["pntech-public-product-v2"], { revalidate: 30 });

  try {
    return await getResolution(slug);
  } catch (error) {
    if (error instanceof ProductResolutionFailure) return error.resolution;
    return { kind: "ERROR", error: error instanceof Error ? error.message : "Không thể kết nối đến máy chủ", status: 500 };
  }
}
