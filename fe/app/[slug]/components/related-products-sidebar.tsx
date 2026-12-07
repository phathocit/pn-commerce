import Image from "next/image";
import Link from "next/link";
import { getMediaUrl, type ApiRelatedProduct } from "@/lib/api/products";
import { getDisplayVariant } from "@/lib/catalog-card-product";

export function RelatedProductsSidebar({ products, productName, cameraDisplayNote }: { products: ApiRelatedProduct[]; productName: string; cameraDisplayNote?: string }) {
  if (!products.length) return null;

  return (
    <aside className="h-fit rounded-[2px] border border-slate-200 bg-white p-4 sm:p-5 lg:sticky lg:top-32">
      <h2 className="border-b border-slate-200 pb-4 text-xl font-black text-[#202822] sm:text-2xl">
        Gợi ý mua kèm
      </h2>
      <p className="border-b border-slate-100 py-3 text-sm leading-5 text-slate-600">
        Các sản phẩm có thể kết hợp với <span className="font-semibold text-slate-800">{productName}</span>. Không bắt buộc mua kèm.
      </p>
      {cameraDisplayNote && (
        <p className="border-b border-amber-100 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
          {cameraDisplayNote}
        </p>
      )}
      <ul className="space-y-2 py-3">
        {products.map((product) => {
          const variant = getDisplayVariant(product.variants);
          const image = product.images[0];
          const price = variant?.pricingMode === "FIXED" && variant.price != null ? Number(variant.price) : null;
          const comparePrice = variant?.comparePrice != null ? Number(variant.comparePrice) : null;

          return (
            <li key={product.id}>
              <Link href={`/${product.slug}`} className="group flex gap-3 rounded-[4px] border border-slate-100 p-2.5 transition-colors hover:border-[#dbe3d4] hover:bg-[#edf7dc]/40">
                <span className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[2px] border border-slate-100 bg-white">
                  {image ? <Image src={getMediaUrl(image.storageKey)} alt={image.alt || product.name} fill sizes="72px" className="object-contain p-1" /> : null}
                </span>
                <span className="min-w-0 self-center">
                  {product.brand?.name && <span className="block truncate text-xs font-semibold uppercase tracking-wide text-vnx-primary">{product.brand.name}</span>}
                  <span className="mt-1 block line-clamp-2 text-sm font-bold leading-5 text-slate-800 group-hover:text-vnx-primary">{product.name}</span>
                  <span className="mt-1 block text-sm font-black text-red-600">{price == null ? "Liên hệ" : `${new Intl.NumberFormat("vi-VN").format(price)} ₫`}</span>
                  {comparePrice != null && price != null && comparePrice > price && <del className="block text-xs text-slate-400">{new Intl.NumberFormat("vi-VN").format(comparePrice)} ₫</del>}
                  <span className="mt-1 block text-xs font-semibold text-vnx-primary group-hover:underline">Xem chi tiết →</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
