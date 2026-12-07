"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Edit, Image as ImageIcon, Package } from "lucide-react";
import { getAdminProduct, type AdminProduct } from "@/lib/api/admin";
import { getMediaUrl } from "@/lib/api/products";
import { AdminPageSkeleton } from "@/components/shared/route-skeletons";

const conditionLabels: Record<string, string> = { NEW: "Hàng mới", REFURBISHED: "Tân trang", USED: "Đã qua sử dụng" };
const statusLabels: Record<string, string> = { PUBLISHED: "Đã xuất bản", DRAFT: "Bản nháp" };
const formatPrice = (value: string | number | null | undefined) => value == null ? "Liên hệ" : new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(Number(value));
const specificationValue = (item: NonNullable<AdminProduct["specifications"]>[number]) => {
  const value = item.selectOption?.label ?? item.selectOption?.value ?? item.valueText ?? item.valueNumber ?? (item.valueBoolean == null ? "" : item.valueBoolean ? "Có" : "Không");
  return value === "" ? "—" : `${value}${item.definition?.unit ? ` ${item.definition.unit}` : ""}`;
};

export default function AdminProductViewPage() {
  const { id } = useParams<{ id: string }>();
  const [product, setProduct] = useState<AdminProduct | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getAdminProduct(id).then((value) => { if (active) setProduct(value); }).catch((reason: Error) => { if (active) setError(reason.message || "Không thể tải chi tiết sản phẩm."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  if (loading) return <AdminPageSkeleton kind="detail" />;
  if (error || !product) return <section className="w-full rounded-[2px] border border-red-200 bg-white p-6 text-sm text-red-700">{error || "Không tìm thấy sản phẩm."}<div className="mt-4"><Link href="/admin/products" className="font-semibold text-vnx-primary hover:underline">Quay lại danh sách</Link></div></section>;

  const images = [...(product.images ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const variants = product.variants ?? [];
  const available = variants.reduce((sum, variant) => sum + (variant.inventoryMode === "TRACKED" ? (variant.inventories ?? []).reduce((n, row) => n + Math.max(0, row.quantity - row.reservedQuantity), 0) : 0), 0);
  const categories = product.categories?.map((item) => item.category.name) ?? [];
  const specifications = product.specifications ?? [];
  const introPosts = product.introPosts ?? (product.mainPost ? [product.mainPost] : []);
  const relatedProducts = product.relatedProducts ?? [];

  return (
    <section className="flex w-full flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><Link href="/admin/products" className="mb-2 inline-flex cursor-pointer items-center gap-1 text-sm text-slate-500 hover:text-vnx-primary"><ArrowLeft className="h-4 w-4"/>Danh sách sản phẩm</Link><div className="flex flex-wrap items-center gap-3"><h1 className="text-2xl font-bold text-slate-900">{product.name}</h1><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${product.status === "PUBLISHED" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{statusLabels[product.status] ?? product.status}</span></div><p className="mt-1 text-sm text-slate-500">/{product.slug}/</p></div>
        <Link href={`/admin/products/${product.id}`} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover"><Edit className="h-4 w-4"/>Chỉnh sửa</Link>
      </header>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
        <div className="space-y-5">
          <section className="rounded-[2px] border border-slate-200 bg-white p-5">
            <h2 className="mb-4 font-bold text-slate-900">Hình ảnh sản phẩm</h2>
            {images.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{images.map((image) => <div key={image.id} className="relative aspect-square overflow-hidden rounded-[2px] border border-slate-200 bg-white"><Image src={getMediaUrl(image.storageKey)} alt={image.alt || product.name} fill unoptimized className="object-contain p-2" /></div>)}</div> : <div className="flex items-center gap-2 text-sm text-slate-500"><ImageIcon className="h-5 w-5"/>Chưa có hình ảnh.</div>}
          </section>
          <section className="rounded-[2px] border border-slate-200 bg-white p-5">
            <div className="mb-4 flex items-center gap-2"><Package className="h-5 w-5 text-vnx-primary"/><h2 className="font-bold text-slate-900">Phiên bản và tồn kho</h2></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[880px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">SKU / Phiên bản</th><th className="px-3 py-2">Giá</th><th className="px-3 py-2">Tình trạng</th><th className="px-3 py-2">Tồn</th><th className="px-3 py-2">Đã giữ</th><th className="px-3 py-2">Khả dụng</th><th className="px-3 py-2">Đóng gói</th><th className="px-3 py-2">Trạng thái</th></tr></thead><tbody className="divide-y divide-slate-100">{variants.map((variant) => { const quantity = (variant.inventories ?? []).reduce((n, row) => n + row.quantity, 0); const reserved = (variant.inventories ?? []).reduce((n, row) => n + row.reservedQuantity, 0); const options = variant.optionValues?.map((entry) => `${entry.value.option.name}: ${entry.value.value}`).join(" · "); const variantSpecs = variant.specifications?.map((item) => `${item.definition?.label ?? item.definition?.key}: ${specificationValue(item)}`).join(" · "); const dimensions = [variant.shippingLengthCm, variant.shippingWidthCm, variant.shippingHeightCm].every((value) => value != null) ? `${variant.shippingLengthCm} × ${variant.shippingWidthCm} × ${variant.shippingHeightCm} cm` : null; return <tr key={variant.id}><td className="px-3 py-3"><div className="font-semibold text-slate-900">{variant.sku || "Phiên bản mặc định"}</div>{options && <div className="mt-1 text-xs text-slate-500">{options}</div>}{variantSpecs && <div className="mt-1 text-xs text-slate-500">{variantSpecs}</div>}{variant.conditionNote && <div className="mt-1 text-xs text-amber-700">{variant.conditionNote}</div>}</td><td className="px-3 py-3">{variant.pricingMode === "CONTACT" ? "Liên hệ" : formatPrice(variant.price)}</td><td className="px-3 py-3">{conditionLabels[variant.condition] ?? variant.condition}</td><td className="px-3 py-3">{variant.inventoryMode === "TRACKED" ? quantity : "Theo yêu cầu"}</td><td className="px-3 py-3">{variant.inventoryMode === "TRACKED" ? reserved : "—"}</td><td className="px-3 py-3 font-semibold">{variant.inventoryMode === "TRACKED" ? Math.max(0, quantity - reserved) : "—"}</td><td className="px-3 py-3 text-xs text-slate-600">{variant.shippingWeightGrams ? `${variant.shippingWeightGrams} g` : "—"}{dimensions && <div className="mt-1">{dimensions}</div>}</td><td className="px-3 py-3">{variant.status === "ACTIVE" ? "Đang bán" : "Ngừng bán"}</td></tr>; })}</tbody></table></div>
            {!variants.length && <p className="py-4 text-sm text-slate-500">Chưa có phiên bản sản phẩm.</p>}
          </section>
          <section className="rounded-[2px] border border-slate-200 bg-white p-5">
            <h2 className="mb-4 font-bold text-slate-900">Thông số kỹ thuật</h2>
            {specifications.length ? <dl className="grid gap-x-6 sm:grid-cols-2">{specifications.map((item) => <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3 border-b border-slate-100 py-2.5 text-sm"><dt className="text-slate-500">{item.definition?.label ?? item.definition?.key ?? "Thông số"}</dt><dd className="font-medium text-slate-900">{specificationValue(item)}</dd></div>)}</dl> : <p className="text-sm text-slate-500">Chưa có thông số cấp sản phẩm.</p>}
          </section>
          {product.description && <section className="rounded-[2px] border border-slate-200 bg-white p-5"><h2 className="mb-3 font-bold text-slate-900">Mô tả bổ sung</h2><div className="whitespace-pre-wrap text-sm leading-7 text-slate-700">{product.description}</div></section>}
        </div>
        <aside className="space-y-5">
          <section className="h-fit rounded-[2px] border border-slate-200 bg-white p-5">
            <h2 className="mb-4 font-bold text-slate-900">Thông tin tổng quan</h2>
            <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-3 text-sm"><dt className="text-slate-500">Thương hiệu</dt><dd className="text-slate-900">{product.brand?.name || "—"}</dd><dt className="text-slate-500">Loại sản phẩm</dt><dd className="text-slate-900">{product.productType?.name || "—"}</dd><dt className="text-slate-500">Danh mục</dt><dd className="text-slate-900">{categories.join(", ") || "—"}</dd><dt className="text-slate-500">Số phiên bản</dt><dd className="text-slate-900">{variants.length}</dd><dt className="text-slate-500">Tồn khả dụng</dt><dd className="font-semibold text-slate-900">{available}</dd><dt className="text-slate-500">Thuế VAT</dt><dd className="text-slate-900">{product.vatRate}%</dd></dl>
            {product.shortDescription && <div className="mt-4 border-t border-slate-100 pt-4"><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Mô tả ngắn</h3><p className="whitespace-pre-line text-sm leading-6 text-slate-800">{product.shortDescription}</p></div>}
          </section>
          <section className="rounded-[2px] border border-slate-200 bg-white p-5"><h2 className="mb-3 font-bold text-slate-900">Bài giới thiệu sản phẩm <span className="ml-1 text-xs font-medium text-slate-500">({introPosts.length})</span></h2>{introPosts.length ? <ul className="space-y-2">{introPosts.map((post) => <li key={post.id}><Link href={`/admin/posts/${post.id}`} className="block rounded-[2px] border border-slate-100 p-3 text-sm font-semibold text-slate-800 hover:border-[#a8b7a1] hover:bg-[#edf7dc]">{post.title}<span className={`mt-1 block text-xs font-medium ${post.status === "PUBLISHED" ? "text-emerald-700" : "text-amber-700"}`}>{post.status === "PUBLISHED" ? "Đã xuất bản" : "Bản nháp"}</span></Link></li>)}</ul> : <p className="text-sm text-slate-500">Chưa liên kết bài giới thiệu.</p>}</section>
          <section className="rounded-[2px] border border-slate-200 bg-white p-5"><h2 className="mb-3 font-bold text-slate-900">SEO</h2><dl className="space-y-3 text-sm"><div><dt className="text-slate-500">SEO title</dt><dd className="mt-1 font-medium text-slate-900">{product.seoTitle || "Chưa nhập"}</dd></div><div><dt className="text-slate-500">SEO description</dt><dd className="mt-1 whitespace-pre-line text-slate-700">{product.seoDescription || "Chưa nhập"}</dd></div></dl></section>
          {relatedProducts.length > 0 && <section className="rounded-[2px] border border-slate-200 bg-white p-5"><h2 className="mb-3 font-bold text-slate-900">Sản phẩm liên quan <span className="ml-1 text-xs font-medium text-slate-500">({relatedProducts.length})</span></h2><ul className="space-y-2">{relatedProducts.map((item) => <li key={item.id}><Link href={`/admin/products/${item.id}/view`} className="block rounded-[2px] border border-slate-100 p-3 text-sm font-semibold text-slate-800 hover:border-[#a8b7a1] hover:bg-[#edf7dc]">{item.name}<span className="mt-1 block truncate text-xs font-normal text-slate-500">/{item.slug}/</span></Link></li>)}</ul></section>}
        </aside>
      </div>
    </section>
  );
}
