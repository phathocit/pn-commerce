"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { ApiProduct } from "@/lib/api/products";
import { useProductVariant } from "./product-page-provider";

interface ProductSpecificationsProps {
  product: ApiProduct;
}

export function ProductSpecifications({ product }: ProductSpecificationsProps) {
  const [showAllOnMobile, setShowAllOnMobile] = useState(false);
  const specs: [string, string][] = [];

  if (product.brand?.name) {
    specs.push(["Thương hiệu", product.brand.name]);
  }

  if (product.categories && product.categories.length > 0) {
    const cats = product.categories.map((c) => c.category.name).join(", ");
    if (cats) specs.push(["Danh mục", cats]);
  }

  if (product.productType?.name) {
    specs.push(["Loại sản phẩm", product.productType.name]);
  }

  const { variantId } = useProductVariant();
  const selectedVariant = product.variants?.find((v) => v.id === variantId) ?? product.variants?.[0];

  if (selectedVariant?.condition) {
    const conditionMap: Record<string, string> = {
      NEW: "Mới 100% chính hãng",
      REFURBISHED: "Refurbished (Đã tân trang)",
      USED: "Đã qua sử dụng",
    };
    specs.push(["Tình trạng", conditionMap[selectedVariant.condition] ?? selectedVariant.condition]);
  }

  if (product.specifications && product.specifications.length > 0) {
    for (const spec of product.specifications) {
      const label = spec.definition.label;
      let val = "";

      if (spec.selectOption?.label) {
        val = spec.selectOption.label;
      } else if (spec.optionValues && spec.optionValues.length > 0) {
        val = spec.optionValues
          .map((ov) => ov.specificationOption.label)
          .filter(Boolean)
          .join(", ");
      } else if (spec.valueText) {
        val = spec.valueText;
      } else if (spec.valueNumber != null) {
        val = `${spec.valueNumber}${spec.definition.unit ? ` ${spec.definition.unit}` : ""}`;
      } else if (spec.valueBoolean != null) {
        val = spec.valueBoolean ? "Có" : "Không";
      }

      if (val) {
        specs.push([label, val]);
      }
    }
  }

  if (selectedVariant?.specifications && selectedVariant.specifications.length > 0) {
    for (const spec of selectedVariant.specifications) {
      const label = spec.definition.label;
      let val = "";

      if (spec.selectOption?.label) {
        val = spec.selectOption.label;
      } else if (spec.optionValues && spec.optionValues.length > 0) {
        val = spec.optionValues
          .map((ov) => ov.specificationOption.label)
          .filter(Boolean)
          .join(", ");
      } else if (spec.valueText) {
        val = spec.valueText;
      } else if (spec.valueNumber != null) {
        val = `${spec.valueNumber}${spec.definition.unit ? ` ${spec.definition.unit}` : ""}`;
      } else if (spec.valueBoolean != null) {
        val = spec.valueBoolean ? "Có" : "Không";
      }

      if (val) {
        specs.push([label, val]);
      }
    }
  }

  return (
    <section className="mt-5 border-t border-slate-200 pt-4">
      <h2 className="text-xl font-black text-[#202822]">Thông số kỹ thuật</h2>

      {specs.length > 0 ? (
        <>
          <dl className="mt-2 grid gap-x-8 sm:grid-cols-2">
            {specs.map(([label, value], index) => (
              <div
                className={`${index >= 6 && !showAllOnMobile ? "hidden sm:grid" : "grid"} grid-cols-[minmax(110px,0.45fr)_minmax(0,1fr)] gap-3 border-b border-slate-100 py-2 text-sm`}
                key={label}
              >
                <dt className="font-bold text-slate-500">{label}</dt>
                <dd className="font-medium text-slate-800 break-words">{value}</dd>
              </div>
            ))}
          </dl>
          {specs.length > 6 && (
            <button
              aria-expanded={showAllOnMobile}
              className="mt-3 flex w-full cursor-pointer items-center justify-center gap-1 py-2 text-sm font-semibold text-[#3f594a] sm:hidden"
              onClick={() => setShowAllOnMobile((show) => !show)}
              type="button"
            >
              {showAllOnMobile ? "Thu gọn" : `Xem thêm ${specs.length - 6} thông số`}
              {showAllOnMobile ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          )}
        </>
      ) : (
        <p className="mt-4 text-sm text-slate-500">
          Thông số kỹ thuật đang được cập nhật. Vui lòng liên hệ để biết thêm chi tiết.
        </p>
      )}

    </section>
  );
}
