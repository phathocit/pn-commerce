"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { ApiProduct } from "@/lib/api/products";
import { getMediaUrl } from "@/lib/api/products";
import Image from "next/image";
import { RichContent } from "@/features/posts/components/rich-content";

interface ProductDescriptionProps {
  product: ApiProduct;
}

export function ProductDescription({ product }: ProductDescriptionProps) {
  const brandName = product.brand?.name;
  const [expanded, setExpanded] = useState(false);

  return (
    <article id="bai-viet" className="bg-white p-6 shadow-[0_12px_35px_rgba(15,23,42,0.06)] sm:p-8">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-black text-[#202822] sm:text-2xl">
          {product.mainPost ? product.mainPost.title : "Thông tin chi tiết sản phẩm"}
        </h2>
      </div>

      <div className={`relative mt-6 overflow-hidden transition-[max-height] duration-300 ${expanded ? "max-h-none" : "max-h-[900px]"}`}>
      <div id="product-description-content" className="prose prose-slate max-w-none text-base leading-8 text-slate-600">
        {product.mainPost ? (
          <>
            {product.mainPost.excerpt && <p className="lead font-medium text-slate-700">{product.mainPost.excerpt}</p>}
            {product.mainPost.featuredImageKey && <div className="relative mb-8 aspect-[16/8] overflow-hidden rounded-xl bg-slate-100"><Image src={getMediaUrl(product.mainPost.featuredImageKey)} alt={product.mainPost.featuredImageAlt || product.mainPost.title} fill sizes="(max-width: 1024px) 100vw, 800px" className="object-contain" /></div>}
            <RichContent content={product.mainPost.content} />
            {(product.mainPost.relatedFrom ?? []).length > 0 && <section className="mt-10 border-t border-slate-200 pt-6"><h3 className="text-lg font-black text-slate-900">Bài viết hữu ích</h3><div className="mt-4 grid gap-3 sm:grid-cols-2">{product.mainPost.relatedFrom?.map(({ relatedPost }) => relatedPost.slug && <a key={relatedPost.id} href={`/bai-viet/${relatedPost.slug}/`} className="group rounded-lg border border-slate-200 p-4 transition hover:border-[#a8b7a1] hover:bg-[#edf7dc]"><span className="font-semibold text-slate-900 group-hover:text-[#34483c]">{relatedPost.title}</span>{relatedPost.excerpt && <span className="mt-1 block line-clamp-2 text-sm text-slate-500">{relatedPost.excerpt}</span>}</a>)}</div></section>}
          </>
        ) : product.description ? (
          <div className="whitespace-pre-line text-slate-700 leading-relaxed">
            {product.description}
          </div>
        ) : (
          <p>
            {product.name}
            {brandName ? ` chính hãng ${brandName}` : ""} là sản phẩm công nghệ được giới thiệu trên danh mục PNTECH. Vui lòng xem thông tin cấu hình, tình trạng hàng và giá bán trên trang sản phẩm trước khi đặt hàng.
          </p>
        )}

        <div className="mt-8 border-t border-slate-100 pt-6">
          <h3 className="text-lg font-black text-slate-900">
            Cam kết chất lượng tại PNTECH
          </h3>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-600">
            <li>Cam kết hàng chính hãng 100%, xuất xứ rõ ràng.</li>
            <li>Hỗ trợ kỹ thuật chuyên sâu và tư vấn cấu hình tối ưu.</li>
            <li>Chính sách bảo hành minh bạch theo tiêu chuẩn nhà sản xuất.</li>
            <li>Đầy đủ hóa đơn VAT và hợp đồng cho khách hàng doanh nghiệp.</li>
          </ul>
        </div>
      </div>
      {!expanded && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-white via-white/75 to-transparent" />}
      </div>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="product-description-content"
        onClick={() => setExpanded((current) => !current)}
        className="mx-auto mt-4 flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-vnx-primary-hover hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary focus-visible:ring-offset-2"
      >
        {expanded ? "Thu gọn" : "Xem thêm"}
        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${expanded ? "rotate-180" : "motion-safe:animate-bounce"}`} aria-hidden="true" />
      </button>
    </article>
  );
}
