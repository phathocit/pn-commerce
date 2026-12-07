"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getAdminProducts, AdminProduct, AdminProductListResponse } from "@/lib/api/admin";
import { Plus, Edit, Eye, Image as ImageIcon } from "lucide-react";
import Image from "next/image";
import { getMediaUrl } from "@/lib/api/products";
import { ErrorRetryCard } from "@/components/shared/error-retry-card";
import { AdminPageHeading, AdminPagination, AdminSearchToolbar } from "../components/admin-list-controls";
import { AdminScrollArea } from "../components/admin-scroll-area";
import { AdminTableLoadingRows } from "@/components/shared/route-skeletons";

const PAGE_SIZE = 20;
const conditionLabels: Record<string, string> = { NEW: "Hàng mới", REFURBISHED: "Tân trang", USED: "Đã qua sử dụng" };
const conditionTones: Record<string, string> = {
  NEW: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REFURBISHED: "bg-amber-50 text-amber-800 ring-amber-200",
  USED: "bg-sky-50 text-sky-700 ring-sky-200",
};
const productStatusLabels: Record<string, string> = { PUBLISHED: "Đã xuất bản", DRAFT: "Bản nháp", ARCHIVED: "Đã lưu trữ" };
const productStatusTones: Record<string, string> = {
  PUBLISHED: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  DRAFT: "bg-amber-100 text-amber-800 ring-amber-200",
  ARCHIVED: "bg-slate-100 text-slate-600 ring-slate-200",
};

function getVariantName(variant: NonNullable<AdminProduct["variants"]>[number]) {
  const options = (variant.optionValues ?? []).map(({ value }) => `${value.option.name}: ${value.value}`).join(" · ");
  return options || variant.sku || (variant.isDefault ? "Phiên bản mặc định" : "Chưa đặt tên phiên bản");
}

export default function AdminProductsPage() {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [facets, setFacets] = useState<AdminProductListResponse["facets"]>({ categoryTotal: 0, categories: [], brandTotal: 0, brands: [], statusTotal: 0, statuses: [], conditionTotal: 0, conditions: [] });
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [condition, setCondition] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [page, setPage] = useState(1);
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 450);
    return () => window.clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (status) params.set("status", status);
    if (condition) params.set("condition", condition);
    if (categoryId) params.set("categoryId", categoryId);
    if (brandId) params.set("brandId", brandId);
    getAdminProducts(params).then((result) => {
      if (active) {
        setProducts(result.items);
        setTotal(result.total);
        setPages(Math.max(1, result.totalPages));
        setFacets(result.facets);
        setError(null);
      }
    }).catch((err) => { if (active) setError(err.message || "Không thể tải danh sách sản phẩm"); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload, page, debouncedQuery, status, condition, categoryId, brandId]);
  const rows = products;
  if (error) return <div className="w-full"><ErrorRetryCard title="Không thể tải sản phẩm" message={error} backHref="/admin" backLabel="Về tổng quan Admin" /></div>;
  return <section className="flex h-full min-h-0 w-full flex-col gap-4">
    <AdminPageHeading title="Quản lý sản phẩm" description="Tìm kiếm, lọc trạng thái và cập nhật danh mục sản phẩm." action={<Link href="/admin/products/new" className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover"><Plus className="h-4 w-4"/>Thêm sản phẩm</Link>} />
    <AdminSearchToolbar value={query} onChange={(value) => { setQuery(value); setPage(1); }} placeholder="Tìm tên, slug hoặc thương hiệu" onRefresh={() => { setLoading(true); setReload((n) => n + 1); }} refreshing={loading} summary={`${total} sản phẩm phù hợp`} filters={<>
      <select aria-label="Lọc theo danh mục" value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setPage(1); setLoading(true); }} className="h-10 min-w-[160px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Tất cả danh mục ({facets.categoryTotal})</option>{facets.categories.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.count})</option>)}</select>
      <select aria-label="Lọc theo thương hiệu" value={brandId} onChange={(event) => { setBrandId(event.target.value); setPage(1); setLoading(true); }} className="h-10 min-w-[150px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Tất cả thương hiệu ({facets.brandTotal})</option>{facets.brands.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.count})</option>)}</select>
      <select aria-label="Lọc theo trạng thái xuất bản" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); setLoading(true); }} className="h-10 min-w-[155px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Tất cả trạng thái ({facets.statusTotal})</option>{facets.statuses.map((item) => <option key={item.value} value={item.value}>{productStatusLabels[item.value] ?? item.value} ({item.count})</option>)}</select>
      <select aria-label="Lọc theo tình trạng sản phẩm" value={condition} onChange={(event) => { setCondition(event.target.value); setPage(1); setLoading(true); }} className="h-10 min-w-[160px] rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Tất cả tình trạng ({facets.conditionTotal})</option>{facets.conditions.map((item) => <option key={item.value} value={item.value}>{conditionLabels[item.value] ?? item.value} ({item.count})</option>)}</select>
    </>} />
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[2px] border border-slate-200 bg-white shadow-sm"><AdminScrollArea><div className="overflow-x-auto"><table className="w-full min-w-[1120px] table-fixed text-left text-sm"><thead className="sticky top-0 z-[1] border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-600"><tr><th className="w-[6%] px-3 py-3"><span className="sr-only">Ảnh</span></th><th className="w-[18%] px-3 py-3">Tên sản phẩm</th><th className="w-[12%] px-3 py-3">Danh mục</th><th className="w-[8%] px-3 py-3">Thương hiệu</th><th className="w-[18%] px-3 py-3">Phiên bản</th><th className="w-[9%] px-3 py-3">Tồn kho khả dụng</th><th className="w-[11%] px-3 py-3">Tình trạng hàng</th><th className="w-[9%] px-3 py-3">Trạng thái</th><th className="w-[9%] px-3 py-3 text-right">Thao tác</th></tr></thead><tbody className="divide-y divide-slate-100">{loading ? <AdminTableLoadingRows columns={9} rows={5} /> : rows.length === 0 ? <tr><td colSpan={9} className="px-5 py-10 text-center text-slate-500">Không có sản phẩm phù hợp.</td></tr> : rows.map((p) => { const cover = [...(p.images ?? [])].sort((a, b) => a.sortOrder - b.sortOrder)[0]; const variants = p.variants ?? []; const tracked = variants.filter((v) => v.inventoryMode === "TRACKED" && v.status === "ACTIVE"); const available = tracked.reduce((sum, v) => sum + (v.inventories ?? []).reduce((n, row) => n + Math.max(0, row.quantity - row.reservedQuantity), 0), 0); const hasOnRequest = variants.some((v) => v.inventoryMode === "ORDER_ON_REQUEST" && v.status === "ACTIVE"); const activeVariants = variants.filter((v) => v.status === "ACTIVE"); const conditions = [...new Set(activeVariants.map((v) => v.condition))]; const categoryNames = (p.categories ?? []).map(({ category }) => category.name); const variantNames = variants.map(getVariantName); const shownVariantNames = variantNames.slice(0, 2); const remainingVariantNames = variantNames.slice(2); return <tr key={p.id} className="hover:bg-slate-50"><td className="px-2 py-2.5">{cover?.storageKey ? <Image src={getMediaUrl(cover.storageKey)} alt={cover.alt || p.name} width={72} height={72} unoptimized className="h-[72px] w-[72px] rounded-[2px] border border-slate-200 bg-white object-contain p-1" /> : <div aria-label={`Chưa có ảnh: ${p.name}`} className="grid h-[72px] w-[72px] place-items-center rounded-[2px] border border-dashed border-slate-200 bg-slate-50 text-slate-300"><ImageIcon aria-hidden="true" className="h-6 w-6" /></div>}</td><td className="px-3 py-3 font-medium"><Link href={`/admin/products/${p.id}/view`} className="line-clamp-2 break-words text-slate-900 hover:text-vnx-primary hover:underline">{p.name}</Link><div className="mt-1 truncate text-xs font-normal text-slate-500">{p.slug}</div></td><td className="px-3 py-3"><div className="flex w-full flex-wrap gap-1">{categoryNames.length ? categoryNames.map((name) => <span key={name} className="rounded-[2px] bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">{name}</span>) : <span className="text-slate-400">Chưa phân loại</span>}</div></td><td className="break-words px-3 py-3 text-slate-600">{p.brand?.name || "—"}</td><td className="px-3 py-3"><div className="w-full min-w-0"><div className="mb-1.5 text-xs font-bold text-slate-700">{variants.length ? `${variants.length} phiên bản` : "Chưa có phiên bản"}</div>{shownVariantNames.length ? <div className="flex flex-col items-start gap-1">{shownVariantNames.map((name, index) => <span key={`${name}-${index}`} title={name} className="max-w-full truncate rounded-[2px] bg-slate-100 px-2 py-1 text-xs text-slate-700">{name}</span>)}{remainingVariantNames.length > 0 && <details className="text-xs"><summary className="cursor-pointer font-semibold text-vnx-primary">Xem thêm {remainingVariantNames.length} phiên bản</summary><div className="mt-1 flex flex-col gap-1">{remainingVariantNames.map((name, index) => <span key={`${name}-${index}`} className="max-w-full truncate rounded-[2px] bg-slate-100 px-2 py-1 text-slate-700">{name}</span>)}</div></details>}</div> : <span className="text-xs text-slate-400">—</span>}</div></td><td className="px-3 py-3"><span className={`font-semibold ${available === 0 && !hasOnRequest ? "text-red-700" : "text-slate-800"}`}>{tracked.length ? available : hasOnRequest ? "Theo yêu cầu" : "—"}</span>{hasOnRequest && tracked.length > 0 && <div className="mt-0.5 text-xs text-slate-500">Có phiên bản đặt theo yêu cầu</div>}</td><td className="px-3 py-3"><div className="flex flex-wrap gap-1">{conditions.length ? conditions.map((condition) => <span key={condition} className={`rounded-[2px] px-2 py-1 text-xs font-semibold ring-1 ring-inset ${conditionTones[condition] ?? "bg-slate-100 text-slate-700 ring-slate-200"}`}>{conditionLabels[condition] ?? condition}</span>) : <span className="text-slate-400">—</span>}</div></td><td className="px-3 py-3"><span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${productStatusTones[p.status] ?? "bg-slate-100 text-slate-700 ring-slate-200"}`}>{productStatusLabels[p.status] ?? p.status}</span></td><td className="px-2 py-3"><div className="flex justify-end gap-2"><Link href={`/admin/products/${p.id}/view`} className="inline-flex cursor-pointer text-slate-600 hover:text-vnx-primary" title="Xem chi tiết" aria-label={`Xem chi tiết ${p.name}`}><Eye className="h-4 w-4"/></Link><Link href={`/admin/products/${p.id}`} className="inline-flex cursor-pointer text-vnx-primary hover:text-vnx-primary" title="Chỉnh sửa" aria-label={`Chỉnh sửa ${p.name}`}><Edit className="h-4 w-4"/></Link></div></td></tr>; })}</tbody></table></div></AdminScrollArea><AdminPagination page={page} pages={pages} total={total} label="sản phẩm" onPageChange={(nextPage) => { setPage(nextPage); setLoading(true); }}/></div>
  </section>;
}
