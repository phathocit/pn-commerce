import { Headphones, PackageCheck, RotateCcw, ShieldCheck } from "lucide-react";
import type { ApiProduct } from "@/lib/api/products";
import { ProductActions } from "./product-actions";
import { ProductShortDescription } from "./product-short-description";
import { ServiceNote } from "./service-note";

interface ProductInfoProps {
  product: ApiProduct;
}

export function ProductInfo({ product }: ProductInfoProps) {
  const activeVariants = product.variants?.filter((v) => v.status === "ACTIVE") ?? [];
  const brandName = product.brand?.name;
  const categoryName = product.categories?.[0]?.category?.name;

  return (
    <div className="flex flex-col justify-between lg:py-2">
      <div>
        <p className="text-xs font-black uppercase tracking-[0.15em] text-[#3f594a]">
          {[brandName, categoryName].filter(Boolean).join(" · ")}
        </p>
        <h1 className="mt-2 text-2xl font-black leading-tight tracking-[-0.035em] text-[#202822] sm:text-3xl lg:text-2xl">
          {product.name}
        </h1>

        {product.shortDescription ? <ProductShortDescription text={product.shortDescription} /> : null}

        <ProductActions product={product} variants={activeVariants} />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-1.5 border-t border-slate-200 pt-3 text-sm lg:text-xs">
        <ServiceNote icon={ShieldCheck} label="Bảo hành chính hãng" />
        <ServiceNote icon={PackageCheck} label="Giao hàng toàn quốc" />
        <ServiceNote icon={RotateCcw} label="Đổi mới trong 7 ngày" />
        <ServiceNote icon={Headphones} label="Hỗ trợ kỹ thuật 24/7" />
      </div>
    </div>
  );
}
