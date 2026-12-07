"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Search, X } from "lucide-react";
import { getAdminProducts, type AdminRelatedProduct } from "@/lib/api/admin";
import { getMediaUrl } from "@/lib/api/products";

export function ProductRelatedProductsField({
  productId,
  value,
  onChange,
}: {
  productId?: string;
  value: AdminRelatedProduct[];
  onChange: (products: AdminRelatedProduct[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AdminRelatedProduct[]>([]);
  const [resultQuery, setResultQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const normalized = query.trim();
    if (normalized.length < 2) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setError("");
      const params = new URLSearchParams({ q: normalized, page: "1", limit: "10" });
      getAdminProducts(params)
        .then((result) => {
          if (active) {
            setResults(result.items.filter((item) => item.id !== productId));
            setResultQuery(normalized);
          }
        })
        .catch(() => {
          if (active) {
            setError("Không thể tìm sản phẩm lúc này.");
            setResultQuery(normalized);
          }
        });
    }, 400);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, productId]);

  const selectedIds = new Set(value.map(({ id }) => id));

  return (
    <section className="rounded-[2px] border border-slate-200 bg-white p-4 shadow-sm">
      <div className="border-b border-slate-200 pb-3">
        <h3 className="text-lg font-bold text-slate-800">Sản phẩm liên quan</h3>
        <p className="mt-1 text-sm text-slate-500">Chọn tối đa 6 sản phẩm để gợi ý bên cạnh bài viết ở trang chi tiết.</p>
      </div>

      <label htmlFor="related-product-search" className="sr-only">Tìm sản phẩm liên quan</label>
      <div className="relative mt-4">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id="related-product-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Nhập tên hoặc mã sản phẩm để tìm"
          className="h-10 w-full rounded-[2px] border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]"
        />
      </div>

      {value.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 rounded-[2px] border border-slate-200">
          {value.map((product) => (
            <li key={product.id} className="flex items-center gap-3 p-2.5">
              {product.images?.[0]?.storageKey ? (
                <Image src={getMediaUrl(product.images[0].storageKey)} alt="" width={44} height={44} unoptimized className="h-11 w-11 shrink-0 rounded-[2px] border border-slate-200 bg-white object-contain p-1" />
              ) : <span className="h-11 w-11 shrink-0 rounded-[2px] bg-slate-100" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-800">{product.name}</span>
                <span className="block truncate text-xs text-slate-500">{product.slug}</span>
              </span>
              <button type="button" onClick={() => onChange(value.filter((item) => item.id !== product.id))} aria-label={`Bỏ ${product.name} khỏi danh sách liên quan`} className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-[2px] text-slate-500 hover:bg-red-50 hover:text-red-600">
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-2 max-h-64 overflow-y-auto rounded-[2px] border border-slate-200">
        {query.trim().length < 2 ? (
          <p className="p-3 text-sm text-slate-500">Nhập ít nhất 2 ký tự để tìm.</p>
        ) : resultQuery !== query.trim() ? (
          <p className="p-3 text-sm text-slate-500">Đang tìm sản phẩm…</p>
        ) : error ? (
          <p role="alert" className="p-3 text-sm text-red-600">{error}</p>
        ) : results.filter(({ id }) => !selectedIds.has(id)).length === 0 ? (
          <p className="p-3 text-sm text-slate-500">Không có sản phẩm phù hợp.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {results.filter(({ id }) => !selectedIds.has(id)).map((product) => (
              <li key={product.id}>
                <button
                  type="button"
                  disabled={value.length >= 6}
                  onClick={() => onChange([...value, product])}
                  className="flex w-full cursor-pointer items-center gap-3 p-2.5 text-left hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {product.images?.[0]?.storageKey ? (
                    <Image src={getMediaUrl(product.images[0].storageKey)} alt="" width={44} height={44} unoptimized className="h-11 w-11 shrink-0 rounded-[2px] border border-slate-200 bg-white object-contain p-1" />
                  ) : <span className="h-11 w-11 shrink-0 rounded-[2px] bg-slate-100" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-800">{product.name}</span>
                    <span className="block truncate text-xs text-slate-500">{product.slug}</span>
                  </span>
                  <span className="text-xs font-semibold text-vnx-primary">Chọn</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="mt-2 text-right text-xs text-slate-500">{value.length}/6 đã chọn</p>
    </section>
  );
}
