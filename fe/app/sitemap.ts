import type { MetadataRoute } from "next";
import { apiFetch } from "@/lib/api/client";
import { getProducts } from "@/lib/api/products";
import { absoluteSiteUrl } from "@/lib/site-url";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = absoluteSiteUrl("/").replace(/\/$/, "");
  let articleEntries: MetadataRoute.Sitemap = [];
  let productEntries: MetadataRoute.Sitemap = [];
  try {
    const firstPage = await getProducts({ page: 1, limit: 100, sort: "newest" });
    const products = firstPage.data ?? [];
    const totalPages = Math.max(1, firstPage.meta?.totalPages ?? 1);
    const remainingPages = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, index) =>
        getProducts({ page: index + 2, limit: 100, sort: "newest" }),
      ),
    );
    productEntries = [...products, ...remainingPages.flatMap((page) => page.data ?? [])]
      .map((product) => ({
        url: absoluteSiteUrl(`/${product.slug}/`),
        changeFrequency: "weekly" as const,
        priority: 0.8,
      }));
  } catch {
    // Keep the rest of the sitemap available if the product API is temporarily unavailable.
  }
  try {
    const response = await apiFetch<{ data: { slug: string; updatedAt: string }[] }>("/posts/sitemap", { cache: "no-store", revalidate: 0 });
    const articles = response.data ?? [];
    articleEntries = articles.map((post) => ({ url: absoluteSiteUrl(`/bai-viet/${post.slug}/`), lastModified: post.updatedAt, changeFrequency: "monthly", priority: 0.65 }));
  } catch {
    // Keep the static product and top-level sitemap usable while the API is unavailable.
  }
  return [
    { url: siteUrl, changeFrequency: "weekly", priority: 1 },
    { url: absoluteSiteUrl("/san-pham/"), changeFrequency: "daily", priority: 0.9 },
    { url: absoluteSiteUrl("/ve-chung-toi/"), changeFrequency: "monthly", priority: 0.6 },
    { url: absoluteSiteUrl("/lap-rap-pc/"), changeFrequency: "weekly", priority: 0.7 },
    ...productEntries,
    { url: absoluteSiteUrl("/bai-viet/"), changeFrequency: "weekly", priority: 0.7 },
    ...articleEntries,
  ];
}
