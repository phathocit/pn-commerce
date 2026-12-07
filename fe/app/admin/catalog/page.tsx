"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Award, Box, List } from "lucide-react";
import { CategoriesManager } from "../categories/categories-manager";
import { BrandsManager } from "../brands/brands-manager";
import { ProductTypesManager } from "../product-types/product-types-manager";

const tabs = [
  { id: "categories", label: "Danh mục", icon: List },
  { id: "brands", label: "Thương hiệu", icon: Award },
  { id: "product-types", label: "Loại sản phẩm", icon: Box },
] as const;

type CatalogTab = (typeof tabs)[number]["id"];

function CatalogTabs() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requested = searchParams.get("tab");
  const activeTab: CatalogTab = tabs.some((tab) => tab.id === requested) ? requested as CatalogTab : "categories";

  function selectTab(tab: CatalogTab) {
    router.replace(`/admin/catalog?tab=${tab}`, { scroll: false });
  }

  return (
    <section className="flex h-full min-h-0 w-full flex-col gap-3">
      <nav aria-label="Quản lý danh mục và phân loại" className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => selectTab(id)}
            className={`inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-2 border-b-2 px-4 text-sm font-semibold transition-colors ${activeTab === id ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"}`}
          >
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </nav>
      <div className="min-h-0 flex-1">
        {activeTab === "categories" ? <CategoriesManager /> : activeTab === "brands" ? <BrandsManager /> : <ProductTypesManager />}
      </div>
    </section>
  );
}

export default function AdminCatalogPage() {
  return <Suspense fallback={<div className="p-5 text-sm text-slate-500">Đang mở danh mục…</div>}><CatalogTabs /></Suspense>;
}
