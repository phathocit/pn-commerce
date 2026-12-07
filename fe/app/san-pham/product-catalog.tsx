"use client";

import { ProductCard } from "@/components/shared/product-card";
import dynamic from "next/dynamic";
import { useMemo, useRef, useState, useTransition, useEffect } from "react";
import { createPortal } from "react-dom";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import {
  Filter,
  RotateCcw,
  X,
  Tag,
  ChevronDown,
  Search,
  ArrowDownWideNarrow,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { ApiFacets, getProducts } from "@/lib/api/products";
import type { CatalogCardProduct } from "@/lib/catalog-card-product";
import { useProductComparison } from "@/lib/hooks/use-product-comparison";

const QuickViewModal = dynamic(
  () => import("@/components/shared/quick-view-modal").then((module) => module.QuickViewModal),
  { ssr: false },
);

function formatPrice(value: number) {
  return new Intl.NumberFormat("vi-VN").format(value) + "₫";
}

function formatPriceInput(value: string | number) {
  const digits = String(value).replace(/\D/g, "");
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

interface ProductCatalogProps {
  initialProducts: CatalogCardProduct[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  facets?: ApiFacets;
  shuffleSeed: string;
  landingPhrase?: string;
}

export function ProductCatalog({
  initialProducts,
  meta,
  facets,
  shuffleSeed,
  landingPhrase,
}: ProductCatalogProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [quickViewProduct, setQuickViewProduct] = useState<CatalogCardProduct | null>(null);
  const [quickViewBuyNow, setQuickViewBuyNow] = useState(false);
  const [compareProducts, setCompareProducts] = useProductComparison();

  const toggleCompare = (product: CatalogCardProduct) => {
    const selected = compareProducts.some((item) => String(item.id) === String(product.id));
    const next = selected
      ? compareProducts.filter((item) => String(item.id) !== String(product.id))
      : compareProducts.length < 3 && (!compareProducts.length || compareProducts[0].productTypeId === product.productTypeId)
        ? [...compareProducts, product]
        : compareProducts;
    setCompareProducts(next);
  };

  // Active filters derived from URL
  const activeCategory = searchParams.get("category") || "";
  const activeSearch = searchParams.get("q")?.trim() || "";
  const activeBrands = useMemo(() => [...new Set((searchParams.get("brand") || "").split(",").filter(Boolean))], [searchParams]);
  const activeProductType = searchParams.get("productType") || "";
  const activeMinPrice = searchParams.get("minPrice")
    ? Number(searchParams.get("minPrice"))
    : 0;
  const dynamicMaxPrice = Math.max(1, facets?.priceRange?.max ?? 0);
  const activeMaxPrice = searchParams.get("maxPrice")
    ? Number(searchParams.get("maxPrice"))
    : dynamicMaxPrice;
  const priceSliderMax = Math.max(dynamicMaxPrice, activeMaxPrice);
  const activeSort = searchParams.get("sort") || "default";
  const urlQuery = searchParams.toString();
  const [storedDraft, setStoredDraft] = useState({ source: urlQuery, value: urlQuery });
  const draftQuery = storedDraft.source === urlQuery ? storedDraft.value : urlQuery;
  const setDraftQuery = (value: string) => setStoredDraft({ source: urlQuery, value });
  const draftParams = useMemo(() => new URLSearchParams(draftQuery), [draftQuery]);

  const draftCategory = draftParams.get("category") || "";
  const draftBrands = useMemo(() => [...new Set((draftParams.get("brand") || "").split(",").filter(Boolean))], [draftParams]);
  const draftProductType = draftParams.get("productType") || "";
  const activeFacetScope = `${activeCategory}|${activeProductType}`;
  const draftFacetScope = `${draftCategory}|${draftProductType}`;
  const draftMinPrice = draftParams.get("minPrice") ? Number(draftParams.get("minPrice")) : 0;
  const draftMaxPrice = draftParams.get("maxPrice") ? Number(draftParams.get("maxPrice")) : priceSliderMax;

  // Active specification filters: spec_<key> -> string[]
  const activeSpecFilters = useMemo(() => {
    const map: Record<string, string[]> = {};
    searchParams.forEach((value, key) => {
      if (key.startsWith("spec_") && value) {
        const specKey = key.replace(/^spec_/, "");
        map[specKey] = value
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean);
      }
    });
    return map;
  }, [searchParams]);
  const activeSpecRanges = useMemo(() => {
    const map: Record<string, [string, string]> = {};
    searchParams.forEach((value, key) => {
      if (key.startsWith("specRange_")) {
        const [min = "", max = ""] = value.split(",");
        map[key.slice("specRange_".length)] = [min, max];
      }
    });
    return map;
  }, [searchParams]);

  const draftSpecFilters = useMemo(() => {
    const map: Record<string, string[]> = {};
    draftParams.forEach((value, key) => {
      if (key.startsWith("spec_") && value) map[key.slice(5)] = value.split(",").map((v) => v.trim()).filter(Boolean);
    });
    return map;
  }, [draftParams]);
  const draftSpecRanges = useMemo(() => {
    const map: Record<string, [string, string]> = {};
    draftParams.forEach((value, key) => {
      if (key.startsWith("specRange_")) {
        const [min = "", max = ""] = value.split(",");
        map[key.slice("specRange_".length)] = [min, max];
      }
    });
    return map;
  }, [draftParams]);

  const localPriceRange = [draftMinPrice, draftMaxPrice];
  const priceInputValues: [string, string] = [
    formatPriceInput(draftMinPrice),
    formatPriceInput(draftMaxPrice),
  ];

  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState<boolean>(false);
  const [isMobileSortSelectOpen, setIsMobileSortSelectOpen] = useState(false);
  const [previewState, setPreviewState] = useState<{ query: string; count: number | null; facetScope: string; facets?: ApiFacets }>({ query: urlQuery, count: meta.total, facetScope: activeFacetScope, facets });
  const previewFacetScope = useRef(activeFacetScope);
  const isPreviewLoading = draftQuery !== urlQuery && previewState.query !== draftQuery;
  const filterFacets = draftQuery === urlQuery
    ? facets
    : previewState.facetScope === draftFacetScope
      ? previewState.facets ?? facets
      : facets
        ? { ...facets, specifications: [], requiresProductTypeSelection: true }
        : facets;
  const previewCount = draftQuery === urlQuery
    ? meta.total
    : previewState.query === draftQuery
      ? previewState.count
      : meta.total;
  const applyDraftLabel = isPreviewLoading
    ? "Đang đếm sản phẩm..."
    : previewCount == null
      ? "Áp dụng bộ lọc"
      : `Xem ${previewCount} sản phẩm`;
  const mounted = useHydrated();

  useEffect(() => {
    if (draftQuery === urlQuery) {
      previewFacetScope.current = activeFacetScope;
      return;
    }
    const controller = new AbortController();
    const includeFacets = draftFacetScope !== previewFacetScope.current;
    const timer = window.setTimeout(() => {
      const query = Object.fromEntries(new URLSearchParams(draftQuery).entries());
      getProducts({ ...query, countOnly: true, ...(includeFacets ? { includeFacets: true } : {}) }, controller.signal)
        .then((result) => {
          if (includeFacets) previewFacetScope.current = draftFacetScope;
          setPreviewState((current) => ({
            query: draftQuery,
            count: result.meta.total,
            facetScope: includeFacets ? draftFacetScope : current.facetScope,
            facets: includeFacets ? result.facets : current.facets,
          }));
        })
        .catch((error) => {
          if (!controller.signal.aborted) {
            console.error("Không thể đếm kết quả bộ lọc", error);
            setPreviewState((current) => ({ ...current, query: draftQuery, count: null }));
          }
        });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [draftQuery, urlQuery, draftFacetScope, activeFacetScope]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsMobileDrawerOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (isMobileDrawerOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isMobileDrawerOpen]);

  const draftSpecCount = useMemo(() => {
    return Object.values(draftSpecFilters).reduce(
      (acc, vals) => acc + vals.length,
      0
    );
  }, [draftSpecFilters]);

  const draftTotalCount = useMemo(() => {
    let count = 0;
    if (draftCategory) count++;
    if (draftProductType) count++;
    count += draftBrands.length;
    if (
      draftMinPrice > 0 ||
      (draftMaxPrice < priceSliderMax && draftMaxPrice > 0)
    ) {
      count++;
    }
    count += draftSpecCount + Object.keys(draftSpecRanges).length;
    return count;
  }, [
    draftCategory,
    draftProductType,
    draftBrands,
    draftMinPrice,
    draftMaxPrice,
    priceSliderMax,
    draftSpecCount,
    draftSpecRanges,
  ]);

  // URL query helper
  const updateUrl = (modifier: (params: URLSearchParams) => void) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    if (!nextParams.has("shuffleSeed")) nextParams.set("shuffleSeed", shuffleSeed);
    modifier(nextParams);
    nextParams.delete("page"); // Reset pagination on any filter modification
    const queryString = nextParams.toString();
    startTransition(() => {
      router.push(queryString ? `${pathname}?${queryString}` : pathname, {
        scroll: false,
      });
    });
  };

  const updateDraft = (modifier: (params: URLSearchParams) => void) => {
    const nextParams = new URLSearchParams(draftQuery);
    if (!nextParams.has("shuffleSeed")) nextParams.set("shuffleSeed", shuffleSeed);
    modifier(nextParams);
    nextParams.delete("page");
    nextParams.delete("inStock");
    setDraftQuery(nextParams.toString());
  };

  const applyDraftFilters = () => {
    const nextParams = new URLSearchParams(draftQuery);
    if (!nextParams.has("shuffleSeed")) nextParams.set("shuffleSeed", shuffleSeed);
    nextParams.delete("page");
    nextParams.delete("inStock");
    const queryString = nextParams.toString();
    startTransition(() => router.push(queryString ? `${pathname}?${queryString}` : pathname, { scroll: false }));
    setIsMobileDrawerOpen(false);
  };

  const resetDraftFilters = () => {
    setDraftQuery(new URLSearchParams({ shuffleSeed }).toString());
  };

  const handlePageChange = (newPage: number) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    if (!nextParams.has("shuffleSeed")) nextParams.set("shuffleSeed", shuffleSeed);
    if (newPage > 1) {
      nextParams.set("page", String(newPage));
    } else {
      nextParams.delete("page");
    }
    startTransition(() => {
      router.push(`${pathname}?${nextParams.toString()}`, { scroll: false });
    });
  };

  const handleSortChange = (newSort: string) => {
    updateUrl((params) => {
      if (newSort === "default") {
        params.delete("sort");
      } else {
        params.set("sort", newSort);
      }
    });
  };

  const clearSpecParams = (params: URLSearchParams) => {
    const keys = Array.from(params.keys());
    keys.forEach((k) => {
      if (k.startsWith("spec_") || k.startsWith("specRange_")) {
        params.delete(k);
      }
    });
  };

  const toggleCategory = (slug: string) => {
    updateDraft((params) => {
      clearSpecParams(params);
      params.delete("productType");
      if (!slug || params.get("category") === slug) {
        params.delete("category");
      } else {
        params.set("category", slug);
      }
    });
  };

  const toggleBrand = (slug: string) => {
    updateDraft((params) => {
      const brands = (params.get("brand") || "").split(",").filter(Boolean);
      const nextBrands = brands.includes(slug)
        ? brands.filter((brand) => brand !== slug)
        : [...brands, slug];
      if (nextBrands.length) params.set("brand", nextBrands.join(","));
      else params.delete("brand");
    });
  };

  const toggleProductType = (slug: string) => {
    updateDraft((params) => {
      clearSpecParams(params);
      if (!slug || params.get("productType") === slug) {
        params.delete("productType");
      } else {
        params.set("productType", slug);
      }
    });
  };

  const applyPriceRange = (range: number[]) => {
    updateDraft((params) => {
      if (range[0] > 0) {
        params.set("minPrice", String(range[0]));
      } else {
        params.delete("minPrice");
      }
      if (range[1] < priceSliderMax) {
        params.set("maxPrice", String(range[1]));
      } else {
        params.delete("maxPrice");
      }
    });
  };

  const setPriceRangeDraft = (range: number[]) => {
    applyPriceRange(range);
  };

  const updatePriceInput = (index: 0 | 1, input: HTMLInputElement) => {
    const raw = input.value;
    const digitsBeforeCaret = raw.slice(0, input.selectionStart ?? raw.length).replace(/\D/g, "").length;
    const digits = raw.replace(/\D/g, "");
    const enteredValue = Number(digits) || 0;
    const value = index === 0
      ? Math.max(0, Math.min(enteredValue, localPriceRange[1]))
      : Math.min(priceSliderMax, Math.max(enteredValue, localPriceRange[0]));
    const formatted = digits ? formatPriceInput(value) : "";
    const nextRange = index === 0
      ? [value, localPriceRange[1]]
      : [localPriceRange[0], value];

    applyPriceRange(nextRange);
    requestAnimationFrame(() => {
      let position = 0;
      let digitCount = 0;
      while (position < formatted.length && digitCount < digitsBeforeCaret) {
        if (/\d/.test(formatted[position])) digitCount += 1;
        position += 1;
      }
      input.setSelectionRange(position, position);
    });
  };

  const toggleSpecOption = (key: string, value: string) => {
    updateDraft((params) => {
      const paramKey = `spec_${key}`;
      const current = params.get(paramKey);
      let values = current
        ? current
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      if (values.includes(value)) {
        values = values.filter((v) => v !== value);
      } else {
        values.push(value);
      }
      if (values.length > 0) {
        params.set(paramKey, values.join(","));
      } else {
        params.delete(paramKey);
      }
    });
  };

  const updateSpecRange = (key: string, index: 0 | 1, value: string) => {
    updateDraft((params) => {
      const paramKey = `specRange_${key}`;
      const [min = "", max = ""] = (params.get(paramKey) || ",").split(",");
      const next = index === 0 ? [value, max] : [min, value];
      if (next.every((part) => !part)) params.delete(paramKey);
      else params.set(paramKey, next.join(","));
      params.delete(`spec_${key}`);
    });
  };

  const removeSingleFilter = (key: string, valueToRemove?: string) => {
    updateUrl((params) => {
      if (key === "category") {
        params.delete("category");
        params.delete("productType");
        clearSpecParams(params);
      } else if (key === "productType") {
        params.delete("productType");
        clearSpecParams(params);
      } else if (key === "brand" && valueToRemove) {
        const brands = (params.get("brand") || "").split(",").filter((brand) => brand && brand !== valueToRemove);
        if (brands.length) params.set("brand", brands.join(","));
        else params.delete("brand");
      } else if (key.startsWith("specRange_")) {
        params.delete(key);
      } else if (key.startsWith("spec_") && valueToRemove) {
        const current = params.get(key);
        if (current) {
          const values = current
            .split(",")
            .map((s) => s.trim())
            .filter((v) => v !== valueToRemove);
          if (values.length > 0) {
            params.set(key, values.join(","));
          } else {
            params.delete(key);
          }
        }
      } else {
        params.delete(key);
      }
    });
  };

  const removePriceRange = () => {
    updateUrl((params) => { params.delete("minPrice"); params.delete("maxPrice"); });
    setPriceRangeDraft([0, priceSliderMax]);
  };

  const resetFilters = () => {
    setDraftQuery("");
    setPriceRangeDraft([0, priceSliderMax]);
    startTransition(() => {
      router.push(pathname, { scroll: false });
    });
  };

  // Check if any filter is active
  const hasActiveFilters = useMemo(() => {
    return (
      !!activeCategory ||
      !!activeSearch ||
      activeBrands.length > 0 ||
      !!activeProductType ||
      activeMinPrice > 0 ||
      (activeMaxPrice < priceSliderMax && activeMaxPrice > 0) ||
      Object.keys(activeSpecFilters).length > 0 ||
      Array.from(searchParams.keys()).some((key) => key.startsWith("specRange_"))
    );
  }, [
    activeCategory,
    activeSearch,
    activeBrands,
    activeProductType,
    activeMinPrice,
    activeMaxPrice,
    activeSpecFilters,
    priceSliderMax,
    searchParams,
  ]);

  const pageCount = meta.totalPages || 1;
  const currentPage = meta.page || 1;
  const activeCategoryFacet = facets?.categories?.find(
    (category) => category.slug === activeCategory,
  );
  const activeCategoryParent = activeCategoryFacet?.parentId
    ? facets?.categories?.find((category) => category.id === activeCategoryFacet.parentId)
    : undefined;
  const activeCategoryLabel = activeCategoryFacet
    ? activeCategoryParent
      ? `${activeCategoryParent.name} / ${activeCategoryFacet.name}`
      : activeCategoryFacet.name
    : activeCategory;

  // Generate pagination items
  const paginationItems: (number | "ellipsis")[] = [];
  if (pageCount <= 5) {
    for (let i = 1; i <= pageCount; i++) {
      paginationItems.push(i);
    }
  } else {
    if (currentPage <= 3) {
      paginationItems.push(1, 2, 3, 4, "ellipsis", pageCount);
    } else if (currentPage >= pageCount - 2) {
      paginationItems.push(
        1,
        "ellipsis",
        pageCount - 3,
        pageCount - 2,
        pageCount - 1,
        pageCount,
      );
    } else {
      paginationItems.push(
        1,
        "ellipsis",
        currentPage - 1,
        currentPage,
        currentPage + 1,
        "ellipsis",
        pageCount,
      );
    }
  }

  return (
    <section className="product-catalog-bleed mt-8" id="catalog">
      {/* Header bar: count & sort */}
      <div className="mb-6 grid grid-cols-2 items-center gap-x-2 gap-y-3 border-b border-slate-200 pb-4 lg:flex lg:justify-between lg:gap-4">
        <div className="col-span-2 min-w-0 lg:col-span-1">
          <h1 className={landingPhrase ? "text-lg font-bold uppercase tracking-tight text-slate-800 sm:text-xl lg:text-2xl" : "sr-only"}>
            {landingPhrase ? `${landingPhrase} chính hãng tại PNTECH` : "Sản phẩm công nghệ"}
          </h1>
          <p className={`${landingPhrase ? "mt-1 " : ""}text-sm text-slate-500`}>
            {landingPhrase
              ? <>Khám phá {landingPhrase} với thông tin giá bán, tình trạng hàng và thông số để chọn sản phẩm phù hợp. Có </>
              : activeSearch ? <>Kết quả tìm kiếm cho <strong className="font-semibold text-slate-700">“{activeSearch}”</strong>: </> : <>Tìm thấy{" "}</>}
            <span className="font-bold text-slate-800">{meta.total}</span> sản
            phẩm {isPending && <span className="text-blue-600">(đang lọc...)</span>}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsMobileDrawerOpen(true)}
          className="inline-flex h-10 w-full min-w-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-800 shadow-2xs transition hover:border-vnx-primary hover:bg-slate-50 lg:hidden"
        >
          <Filter className="h-4 w-4 shrink-0 text-vnx-primary" />
          <span className="truncate">Bộ lọc{draftTotalCount > 0 ? ` (${draftTotalCount})` : ""}</span>
        </button>

        <div className="col-span-1 w-full min-w-0 lg:w-auto">
          <Select open={isMobileSortSelectOpen} onOpenChange={setIsMobileSortSelectOpen} value={activeSort} onValueChange={handleSortChange}>
            <SelectTrigger
              aria-label="Sắp xếp sản phẩm"
              className="h-10 w-full min-w-0 cursor-pointer justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-800 shadow-sm transition hover:border-vnx-primary hover:bg-slate-50 focus-visible:ring-vnx-primary/30 lg:w-auto lg:min-w-[190px] lg:rounded-lg lg:px-3 lg:text-sm"
            >
              <ArrowDownWideNarrow aria-hidden="true" className="h-4 w-4 shrink-0 text-vnx-primary lg:h-5 lg:w-5" />
              <SelectValue className="min-w-0 flex-1 truncate text-left" />
            </SelectTrigger>
            <SelectContent
              position="popper"
              align="start"
              sideOffset={2}
              style={{ backgroundColor: "#fff" }}
              className="w-[var(--radix-select-trigger-width)] min-w-[var(--radix-select-trigger-width)] rounded-[2px] border-slate-200 bg-white p-0.5 shadow-[0_12px_30px_rgba(15,23,42,0.16)] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
            >
              <SelectItem className="rounded-sm data-[state=checked]:bg-blue-50 data-[state=checked]:font-semibold data-[state=checked]:text-vnx-primary" value="default">Mới nhất / Mặc định</SelectItem>
              <SelectItem className="rounded-sm data-[state=checked]:bg-blue-50 data-[state=checked]:font-semibold data-[state=checked]:text-vnx-primary" value="newest">Mới nhất</SelectItem>
              <SelectItem className="rounded-sm data-[state=checked]:bg-blue-50 data-[state=checked]:font-semibold data-[state=checked]:text-vnx-primary" value="price-asc">Giá: Thấp đến cao</SelectItem>
              <SelectItem className="rounded-sm data-[state=checked]:bg-blue-50 data-[state=checked]:font-semibold data-[state=checked]:text-vnx-primary" value="price-desc">Giá: Cao đến thấp</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* HYBRID LAYOUT: Left Sidebar + Right Grid */}
      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)] 2xl:gap-5">
        {/* Left Sidebar: category and type filters first, followed by refinements */}
        <aside
          aria-label="Bộ lọc sản phẩm"
          className="hidden self-start flex-col overflow-hidden rounded-xl border border-slate-200 bg-white px-2 py-3 shadow-xs lg:sticky lg:top-[120px] lg:flex lg:max-h-[calc(100vh-140px)] 2xl:px-2 2xl:py-4"
        >
          <div className="mb-3 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-vnx-navy flex items-center gap-2">
              <Filter className="h-4 w-4 text-vnx-primary" /> Bộ lọc sản phẩm
            </h3>
            <p className="mt-1.5 text-xs leading-4 text-slate-500">
              Chọn bộ lọc, rồi nhấn nút bên dưới để xem kết quả.
            </p>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto pr-1 scrollbar-none">
            <SidebarFilterContent
              facets={filterFacets}
              activeCategory={draftCategory}
              activeBrands={draftBrands}
              activeProductType={draftProductType}
              activeSpecFilters={draftSpecFilters}
              activeSpecRanges={draftSpecRanges}
              activeMinPrice={draftMinPrice}
              activeMaxPrice={draftMaxPrice}
              priceSliderMax={priceSliderMax}
              localPriceRange={localPriceRange}
              priceInputValues={priceInputValues}
              setLocalPriceRange={setPriceRangeDraft}
              updatePriceInput={updatePriceInput}
              toggleCategory={toggleCategory}
              toggleBrand={toggleBrand}
              toggleProductType={toggleProductType}
              toggleSpecOption={toggleSpecOption}
              updateSpecRange={updateSpecRange}
              applyPriceRange={applyPriceRange}
              includeCategoryAndType={true}
            />
          </div>
          <p className="shrink-0 border-t border-slate-100 px-2 py-2 text-center text-xs font-medium text-slate-500">
            Cuộn danh sách để xem thêm bộ lọc
            <ChevronDown aria-hidden="true" className="mx-auto mt-0.5 h-3.5 w-3.5 text-slate-400" />
          </p>
          <div className="shrink-0 border-t border-slate-200 pt-3">
            <button type="button" onClick={applyDraftFilters} className="w-full cursor-pointer rounded bg-vnx-primary py-2.5 text-xs font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-60" disabled={isPreviewLoading}>
              {applyDraftLabel}
            </button>
          </div>
        </aside>

        {/* Right Main Column (Chips Bar + Product Grid + Pagination) */}
        <div className="w-full min-w-0">
          {/* Active Filter Chips Bar */}
          {draftQuery !== urlQuery && (
            <p className="mb-3 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800">
              Bộ lọc mới chưa áp dụng. Danh sách bên dưới vẫn theo bộ lọc hiện tại.
            </p>
          )}

          {hasActiveFilters && (
            <div className="mb-6 flex flex-wrap items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <span className="text-xs font-bold text-slate-600 uppercase tracking-wider mr-1 flex items-center gap-1">
                <Tag className="h-3.5 w-3.5 text-vnx-primary" /> Đang lọc:
              </span>

              {activeSearch && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-100 px-2.5 py-1 text-xs font-semibold text-vnx-primary">
                  Từ khóa: “{activeSearch}”
                  <button
                    type="button"
                    onClick={() => removeSingleFilter("q")}
                    className="cursor-pointer transition hover:text-red-600"
                    aria-label="Xóa từ khóa tìm kiếm"
                    title="Xóa từ khóa tìm kiếm"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {activeCategory && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-blue-100 text-vnx-primary border border-blue-200">
                  Danh mục:{" "}
                  {activeCategoryLabel}
                  <button
                    type="button"
                    onClick={() => removeSingleFilter("category")}
                    className="hover:text-red-600 transition cursor-pointer"
                    aria-label="Xóa lọc danh mục"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {activeProductType && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-blue-100 text-vnx-primary border border-blue-200">
                  Loại:{" "}
                  {facets?.productTypes?.find(
                    (pt) =>
                      pt.slug === activeProductType || pt.id === activeProductType,
                  )?.name || activeProductType}
                  <button
                    type="button"
                    onClick={() => removeSingleFilter("productType")}
                    className="hover:text-red-600 transition cursor-pointer"
                    aria-label="Xóa lọc loại sản phẩm"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {activeBrands.map((brandSlug) => (
                <span key={brandSlug} className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-blue-100 text-vnx-primary border border-blue-200">
                  Thương hiệu: {facets?.brands?.find((brand) => brand.slug === brandSlug)?.name || brandSlug}
                  <button
                    type="button"
                    onClick={() => removeSingleFilter("brand", brandSlug)}
                    className="hover:text-red-600 transition cursor-pointer"
                    aria-label={`Xóa lọc thương hiệu ${brandSlug}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}

              {(activeMinPrice > 0 ||
                (activeMaxPrice < priceSliderMax && activeMaxPrice > 0)) && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                  Giá: {formatPrice(activeMinPrice)} - {formatPrice(activeMaxPrice)}
                  <button
                    type="button"
                    onClick={removePriceRange}
                    className="hover:text-red-600 transition cursor-pointer"
                    aria-label="Xóa lọc giá"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {Object.entries(activeSpecFilters).map(([key, values]) => {
                const specMeta = facets?.specifications?.find((s) => s.key === key);
                const label = specMeta?.label || key;
                return values.map((val) => (
                  <span
                    key={`${key}-${val}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200"
                  >
                    {label}: {val}
                    <button
                      type="button"
                      onClick={() => removeSingleFilter(`spec_${key}`, val)}
                      className="hover:text-red-600 transition cursor-pointer"
                      aria-label={`Xóa lọc ${label} ${val}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ));
              })}

              {Object.entries(activeSpecRanges).map(([key, [min, max]]) => {
                const label = facets?.specifications?.find((spec) => spec.key === key)?.label || key;
                return <span key={key} className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                  {label}: {min || "—"} – {max || "—"}
                  <button type="button" onClick={() => removeSingleFilter(`specRange_${key}`)} className="cursor-pointer hover:text-red-600" aria-label={`Xóa lọc ${label}`}><X className="h-3 w-3" /></button>
                </span>;
              })}

              <button
                type="button"
                onClick={resetFilters}
                className="ml-auto inline-flex items-center gap-1 text-xs font-bold text-red-600 hover:text-red-800 hover:underline px-2 py-1 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Xóa tất cả
              </button>
            </div>
          )}

          {/* Product Cards Grid: 2 cols on mobile, 2 on sm, 2 on md, 3 on lg (spacious alongside 260px sidebar), 4 on xl */}
          {initialProducts.length > 0 ? (
            <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
              {initialProducts.map((product) => (
                <ProductCard
                  product={product}
                  key={product.slug}
                  onCompare={() => toggleCompare(product)}
                  isCompared={compareProducts.some((item) => String(item.id) === String(product.id))}
                  compareDisabled={
                    !compareProducts.some((item) => String(item.id) === String(product.id)) &&
                    (compareProducts.length >= 3 || (!!compareProducts.length && compareProducts[0].productTypeId !== product.productTypeId))
                  }
                  onQuickView={(item, buyNowOnSelect) => {
                    setQuickViewProduct(item);
                    setQuickViewBuyNow(!!buyNowOnSelect);
                  }}
                />
              ))}
            </div>
          ) : (
            /* Safe Empty State */
            <div className="grid min-h-[420px] place-items-center rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
              <div className="max-w-md mx-auto space-y-4">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-blue-50 text-vnx-primary">
                  <RotateCcw className="h-8 w-8" />
                </div>
                <div>
                  <h3 className="text-xl font-extrabold tracking-tight text-vnx-navy">
                    Không tìm thấy sản phẩm phù hợp
                  </h3>
                  <p className="mt-2 text-sm text-slate-500 leading-relaxed">
                    Không có sản phẩm nào khớp với các tiêu chí lọc hiện tại. Vui
                    lòng thử nới lỏng các điều kiện lọc hoặc đặt lại bộ lọc.
                  </p>
                </div>
                <div className="pt-2">
                  <button
                    className="inline-flex h-10 items-center justify-center gap-2 rounded bg-vnx-primary px-6 text-sm font-bold text-white shadow transition hover:bg-vnx-primary-hover cursor-pointer"
                    onClick={resetFilters}
                    type="button"
                  >
                    <RotateCcw className="h-4 w-4" /> Đặt lại tất cả bộ lọc
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Pagination */}
          {pageCount > 1 && (
            <Pagination className="mt-12">
              <PaginationContent className="gap-2">
                <PaginationItem>
                  <PaginationPrevious
                    className="rounded border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:!border-vnx-primary hover:!bg-[#edf7dc] hover:!text-vnx-primary cursor-pointer"
                    href="#catalog"
                    onClick={(e) => {
                      e.preventDefault();
                      handlePageChange(Math.max(1, currentPage - 1));
                    }}
                  />
                </PaginationItem>

                {paginationItems.map((item, index) => {
                  if (item === "ellipsis") {
                    return (
                      <PaginationItem key={`ellipsis-${index}`}>
                        <PaginationEllipsis />
                      </PaginationItem>
                    );
                  }
                  const number = item as number;
                  return (
                    <PaginationItem key={number}>
                      <PaginationLink
                        className={
                          number === currentPage
                            ? "rounded border-vnx-primary bg-vnx-primary text-white font-bold"
                            : "rounded border border-slate-200 bg-white text-slate-600 transition hover:!border-vnx-primary hover:!bg-[#edf7dc] hover:!text-vnx-primary cursor-pointer"
                        }
                        href="#catalog"
                        onClick={(e) => {
                          e.preventDefault();
                          handlePageChange(number);
                        }}
                      >
                        {number}
                      </PaginationLink>
                    </PaginationItem>
                  );
                })}

                <PaginationItem>
                  <PaginationNext
                    className="rounded border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:!border-vnx-primary hover:!bg-[#edf7dc] hover:!text-vnx-primary cursor-pointer"
                    href="#catalog"
                    onClick={(e) => {
                      e.preventDefault();
                      handlePageChange(Math.min(pageCount, currentPage + 1));
                    }}
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          )}
        </div>
      </div>

      {/* MOBILE FILTER DRAWER */}
      {mounted &&
        createPortal(
          <div aria-hidden={!isMobileDrawerOpen} className={`fixed inset-0 z-[9999] lg:hidden ${isMobileDrawerOpen ? "" : "pointer-events-none"}`}>
            {/* Backdrop */}
            <div
              className={`fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity duration-300 ${isMobileDrawerOpen ? "opacity-100" : "pointer-events-none opacity-0"}`}
              onClick={() => setIsMobileDrawerOpen(false)}
              aria-hidden="true"
            />
            {/* Drawer Panel */}
            <div
              role="dialog"
              aria-modal={isMobileDrawerOpen}
              inert={!isMobileDrawerOpen}
              className={`fixed inset-y-0 left-0 z-[10000] flex h-full w-[85vw] max-w-[340px] flex-col bg-white shadow-2xl transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${isMobileDrawerOpen ? "translate-x-0" : "-translate-x-full"}`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Drawer Header */}
              <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 shrink-0">
                <div>
                  <div className="flex items-center gap-2">
                    <Filter className="h-4 w-4 text-vnx-primary" />
                    <h3 className="text-base font-bold text-vnx-navy">
                      Bộ lọc sản phẩm
                    </h3>
                    {draftTotalCount > 0 && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
                        {draftTotalCount}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs leading-4 text-slate-500">
                    Chọn bộ lọc, rồi nhấn nút bên dưới để xem kết quả.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileDrawerOpen(false)}
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {draftCategory !== activeCategory && (
                <p className="mx-4 mt-3 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs leading-5 text-blue-800">
                  Đổi danh mục sẽ xóa loại sản phẩm và thông số của danh mục trước. Nhấn nút bên dưới để cập nhật kết quả.
                </p>
              )}

              {/* Drawer Active Chips */}
              {draftTotalCount > 0 && (
                <div className="border-b border-slate-100 bg-slate-50/80 px-4 py-2.5 flex items-center justify-between gap-2 shrink-0">
                  <span className="text-xs font-bold text-slate-600">
                    Đang chọn ({draftTotalCount})
                  </span>
                  <button
                    type="button"
                    onClick={resetDraftFilters}
                    className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
                  >
                    Xóa tất cả
                  </button>
                </div>
              )}

              {/* Drawer Body (All filters available on mobile) */}
              <div className="flex-1 min-h-0 overflow-y-auto px-3 py-4 scrollbar-none">
                <SidebarFilterContent
                  facets={filterFacets}
                  activeCategory={draftCategory}
                  activeBrands={draftBrands}
                  activeProductType={draftProductType}
                  activeSpecFilters={draftSpecFilters}
                  activeSpecRanges={draftSpecRanges}
                  activeMinPrice={draftMinPrice}
                  activeMaxPrice={draftMaxPrice}
                  priceSliderMax={priceSliderMax}
                  localPriceRange={localPriceRange}
                  priceInputValues={priceInputValues}
                  setLocalPriceRange={setPriceRangeDraft}
                  updatePriceInput={updatePriceInput}
                  toggleCategory={toggleCategory}
                  toggleBrand={toggleBrand}
                  toggleProductType={toggleProductType}
                  toggleSpecOption={toggleSpecOption}
                  updateSpecRange={updateSpecRange}
                  applyPriceRange={applyPriceRange}
                  includeCategoryAndType={true}
                />
              </div>

              <p className="shrink-0 border-t border-slate-100 px-3 py-2 text-center text-xs font-medium text-slate-500">
                Cuộn danh sách để xem thêm bộ lọc
                <ChevronDown aria-hidden="true" className="mx-auto mt-0.5 h-3.5 w-3.5 text-slate-400" />
              </p>

              {/* Drawer Footer */}
              <div className="border-t border-slate-200 bg-slate-50 p-4 flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={resetDraftFilters}
                  className="flex-1 rounded border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  Đặt lại
                </button>
                <button
                  type="button"
                  onClick={applyDraftFilters}
                  className="flex-1 rounded bg-vnx-primary py-2.5 text-xs font-bold text-white shadow hover:bg-vnx-primary-hover transition cursor-pointer"
                >
                  {applyDraftLabel}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Quick View Modal */}
      {quickViewProduct && (
        <QuickViewModal
          key={`${quickViewProduct.id}-${quickViewBuyNow}`}
          product={quickViewProduct}
          isOpen
          buyNowOnSelect={quickViewBuyNow}
          isCompared={compareProducts.some((item) => String(item.id) === String(quickViewProduct.id))}
          compareDisabled={
            !compareProducts.some((item) => String(item.id) === String(quickViewProduct.id)) &&
            (compareProducts.length >= 3 || (!!compareProducts.length && compareProducts[0].productTypeId !== quickViewProduct.productTypeId))
          }
          onCompare={toggleCompare}
          onClose={() => { setQuickViewProduct(null); setQuickViewBuyNow(false); }}
        />
      )}

    </section>
  );
}

// ----------------------------------------------------
// Sidebar / Drawer Filter Content Component
// ----------------------------------------------------
function SidebarFilterContent({
  facets,
  activeCategory,
  activeBrands,
  activeProductType,
  activeSpecFilters,
  activeSpecRanges,
  activeMinPrice,
  activeMaxPrice,
  priceSliderMax,
  localPriceRange,
  priceInputValues,
  setLocalPriceRange,
  updatePriceInput,
  toggleCategory,
  toggleBrand,
  toggleProductType,
  toggleSpecOption,
  updateSpecRange,
  applyPriceRange,
  includeCategoryAndType = false,
}: {
  facets?: ApiFacets;
  activeCategory: string;
  activeBrands: string[];
  activeProductType: string;
  activeSpecFilters: Record<string, string[]>;
  activeSpecRanges: Record<string, [string, string]>;
  activeMinPrice: number;
  activeMaxPrice: number;
  priceSliderMax: number;
  localPriceRange: number[];
  priceInputValues: [string, string];
  setLocalPriceRange: (range: number[]) => void;
  updatePriceInput: (index: 0 | 1, input: HTMLInputElement) => void;
  toggleCategory: (slug: string) => void;
  toggleBrand: (slug: string) => void;
  toggleProductType: (slug: string) => void;
  toggleSpecOption: (key: string, value: string) => void;
  updateSpecRange: (key: string, index: 0 | 1, value: string) => void;
  applyPriceRange: (range: number[]) => void;
  includeCategoryAndType?: boolean;
}) {
  return (
    <div className="space-y-6">
      {/* 1. Danh mục: searchable hierarchy, shared by desktop and mobile */}
      {includeCategoryAndType && facets?.categories && facets.categories.length > 0 && (
        <FilterGroup
          title="Danh mục"
          defaultOpen={true}
          forceOpen={!!activeCategory}
        >
          <CategoryFilterTree
            items={facets.categories}
            activeCategory={activeCategory}
            onSelect={toggleCategory}
          />
        </FilterGroup>
      )}

      {/* 2. Loại sản phẩm */}
      {includeCategoryAndType && facets?.productTypes && facets.productTypes.length > 1 && (
        <FilterGroup
          title="Loại sản phẩm"
          defaultOpen={true}
          forceOpen={!!activeProductType}
        >
          {facets.requiresProductTypeSelection && !activeProductType && (
            <div className="mb-2 rounded bg-blue-50/80 p-2 text-xs text-blue-700 border border-blue-100 flex items-center gap-1.5 font-medium">
              <Tag className="h-3.5 w-3.5 shrink-0" />
              <span>Vui lòng chọn loại sản phẩm</span>
            </div>
          )}
          <SearchableTypeList
            items={facets.productTypes}
            activeProductType={activeProductType}
            onSelect={toggleProductType}
          />
        </FilterGroup>
      )}

      {/* 3. Thương hiệu (Mở sẵn, có Xem thêm/Thu gọn nếu >5) */}
      {facets?.brands && facets.brands.length > 0 && (
        <FilterGroup
          title="Thương hiệu"
          defaultOpen={true}
          forceOpen={activeBrands.length > 0}
        >
          <ExpandableFilterList
            items={facets.brands}
            isChecked={(b) => activeBrands.includes(b.slug)}
            renderItem={(b) => (
              <FilterCheckbox
                key={b.id}
                label={b.name}
                count={b.count}
                checked={activeBrands.includes(b.slug)}
                onChange={() => toggleBrand(b.slug)}
              />
            )}
          />
        </FilterGroup>
      )}

      {/* 4. Khoảng giá */}
      <div className="border-b border-slate-100 pb-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-normal uppercase tracking-wider text-slate-900">
            Khoảng giá
          </h3>
          {(activeMinPrice > 0 ||
            (activeMaxPrice < priceSliderMax && activeMaxPrice > 0)) && (
            <button
              type="button"
              onClick={() => applyPriceRange([0, priceSliderMax])}
              className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
            >
              Đặt lại
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold text-vnx-navy">
          <div className="relative flex-1">
            <input
              type="text"
              inputMode="numeric"
              value={priceInputValues[0]}
              onChange={(e) => updatePriceInput(0, e.currentTarget)}
              onBlur={() => applyPriceRange(localPriceRange)}
              onKeyDown={(e) => {
                if (e.key === "Enter") applyPriceRange(localPriceRange);
              }}
              className="w-full rounded border border-slate-200 bg-slate-50 py-1.5 pl-2 pr-7 text-center text-xs font-semibold focus:border-vnx-primary focus:bg-white focus:outline-none"
              aria-label="Giá từ (₫)"
            />
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs text-slate-500">₫</span>
          </div>
          <span className="text-slate-400">-</span>
          <div className="relative flex-1">
            <input
              type="text"
              inputMode="numeric"
              value={priceInputValues[1]}
              onChange={(e) => updatePriceInput(1, e.currentTarget)}
              onBlur={() => applyPriceRange(localPriceRange)}
              onKeyDown={(e) => {
                if (e.key === "Enter") applyPriceRange(localPriceRange);
              }}
              className="w-full rounded border border-slate-200 bg-slate-50 py-1.5 pl-2 pr-7 text-center text-xs font-semibold focus:border-vnx-primary focus:bg-white focus:outline-none"
              aria-label="Giá đến (₫)"
            />
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs text-slate-500">₫</span>
          </div>
        </div>
        <Slider
          aria-label="Khoảng giá"
          className="mt-4"
          max={priceSliderMax}
          min={0}
          step={Math.max(1, Math.floor(priceSliderMax / 400))}
          value={localPriceRange}
          onValueChange={(val) => setLocalPriceRange(val)}
          onValueCommit={(val) => applyPriceRange(val)}
        />
        <div className="mt-2 flex justify-between text-xs font-semibold text-slate-400">
          <span>0₫</span>
          <span>{formatPrice(priceSliderMax)}</span>
        </div>
      </div>

      {/* Dynamic Specifications */}
      {facets?.requiresProductTypeSelection && !activeProductType ? (
        <div className="rounded-lg bg-blue-50/70 p-3.5 border border-blue-100 text-center">
          <Tag className="h-4 w-4 text-vnx-primary mx-auto mb-1.5" />
          <p className="text-xs font-bold text-slate-800">
            Thông số kỹ thuật
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Vui lòng chọn loại sản phẩm ở thanh trên để xem bộ lọc thông số kỹ thuật.
          </p>
          {includeCategoryAndType && facets?.productTypes && facets.productTypes.length > 0 && (
                <div className="mt-2.5 grid grid-cols-1 gap-1.5">
              {facets.productTypes.map((pt) => (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() => toggleProductType(pt.slug || pt.id)}
                  title={`${pt.name} (${pt.count})`}
                  aria-label={`Lọc theo ${pt.name}, ${pt.count} sản phẩm`}
                  className="flex min-h-9 min-w-0 w-full cursor-pointer items-center justify-between gap-2 rounded border border-blue-200 bg-white px-2.5 py-1.5 text-left font-semibold text-vnx-primary transition hover:bg-[#edf7dc]"
                >
                  <span className="min-w-0 flex-1 whitespace-normal break-words text-xs leading-4">{pt.name}</span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-xs leading-4 text-slate-600">{pt.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        facets?.specifications &&
        facets.specifications.length > 0 &&
        facets.specifications.map((spec, specIndex) => {
          const activeVals = activeSpecFilters[spec.key] || [];
          const rangeValue = activeSpecRanges[spec.key] || ["", ""];
          const isRangeFilter = spec.dataType === "NUMBER" && ["size", "refresh_rate"].includes(spec.key);
          if (isRangeFilter) {
            const hasRange = Boolean(rangeValue[0] || rangeValue[1]);
            return <FilterGroup
              key={spec.id}
              title={`${spec.label}${spec.unit ? ` (${spec.unit})` : ""}`}
              defaultOpen={specIndex < 2 || hasRange}
              forceOpen={hasRange}
              badge={hasRange ? <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 text-xs font-bold text-emerald-800">1</span> : null}
            >
              <div className="grid grid-cols-2 gap-2">
                {([0, 1] as const).map((index) => <label key={index} className="text-xs font-medium text-slate-500">
                  {index === 0 ? "Từ" : "Đến"}
                  <input type="number" inputMode="decimal" min="0" step="any" value={rangeValue[index]} onChange={(event) => updateSpecRange(spec.key, index, event.currentTarget.value)} className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 outline-none focus:border-vnx-primary" />
                </label>)}
              </div>
            </FilterGroup>;
          }
          const visibleOptions = spec.options?.filter(
            (opt) => opt.count > 0 || activeVals.includes(opt.value),
          );
          if (!visibleOptions || visibleOptions.length === 0) return null;

          const hasActive = activeVals.length > 0;
          // Mở sẵn 2 nhóm đầu theo sortOrder từ API; các nhóm còn lại thu gọn; nhóm đang có lựa chọn luôn mở
          const isInitialOpen = specIndex < 2 || hasActive;

          return (
            <FilterGroup
              key={spec.id}
              title={`${spec.label}${spec.unit ? ` (${spec.unit})` : ""}`}
              defaultOpen={isInitialOpen}
              forceOpen={hasActive}
              badge={
                hasActive ? (
                  <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 text-xs font-bold text-emerald-800">
                    {activeVals.length}
                  </span>
                ) : null
              }
            >
              <ExpandableFilterList
                items={visibleOptions}
                listClassName="grid grid-cols-2 gap-1.5"
                isChecked={(opt) => activeVals.includes(opt.value)}
                renderItem={(opt) => (
                  <FilterCheckbox
                    key={opt.id}
                    label={`${opt.label || opt.value}${spec.unit && !(opt.label || opt.value).toLocaleLowerCase().endsWith(spec.unit.toLocaleLowerCase()) ? spec.unit : ""}`}
                    count={opt.count}
                    checked={activeVals.includes(opt.value)}
                    onChange={() => toggleSpecOption(spec.key, opt.value)}
                    compact
                  />
                )}
              />
            </FilterGroup>
          );
        })
      )}
    </div>
  );
}

// ----------------------------------------------------
// Filter UI Components: Group, Checkbox, Expandable List
// ----------------------------------------------------
function FilterSearchInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="mb-2 flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-slate-400 transition focus-within:border-vnx-primary focus-within:bg-white focus-within:ring-2 focus-within:ring-[#dce8ce]">
      <Search aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent text-xs text-slate-800 outline-none placeholder:text-xs placeholder:text-slate-400"
      />
    </label>
  );
}

function CategoryFilterTree({
  items,
  activeCategory,
  onSelect,
}: {
  items: ApiFacets["categories"];
  activeCategory: string;
  onSelect: (slug: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const itemById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const visibleItems = useMemo(
    () => items.filter((item) => item.count > 0 || item.slug === activeCategory),
    [items, activeCategory],
  );
  const visibleIds = useMemo(
    () => new Set(visibleItems.map((item) => item.id)),
    [visibleItems],
  );
  const normalizedSearch = search.trim().toLocaleLowerCase("vi");

  const categoryPath = (item: ApiFacets["categories"][number]) => {
    const parent = item.parentId ? itemById.get(item.parentId) : undefined;
    return parent ? `${parent.name} / ${item.name}` : item.name;
  };

  const matchingItems = normalizedSearch
    ? visibleItems.filter((item) =>
        categoryPath(item).toLocaleLowerCase("vi").includes(normalizedSearch),
      )
    : [];
  const roots = visibleItems
    .filter((item) => !item.parentId || !itemById.has(item.parentId))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));

  const renderCategory = (
    item: ApiFacets["categories"][number],
    nested = false,
    label = item.name,
  ) => (
    <FilterCheckbox
      key={item.id}
      label={label}
      count={item.count}
      checked={activeCategory === item.slug}
      onChange={() => onSelect(item.slug)}
      className={nested ? "pl-3" : undefined}
    />
  );

  return (
    <div>
      <FilterSearchInput
        value={search}
        onChange={setSearch}
        placeholder="Tìm danh mục..."
      />
      <button
        type="button"
        onClick={() => onSelect("")}
        aria-pressed={!activeCategory}
        className={`mb-1 flex w-full items-center justify-between rounded-md px-2 py-2 text-left text-xs transition ${
          !activeCategory
            ? "bg-blue-50 font-bold text-vnx-primary"
            : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
        }`}
      >
        <span className="text-xs">Tất cả danh mục</span>
        {!activeCategory && <span className="text-xs">Đang chọn</span>}
      </button>

      {normalizedSearch ? (
        <div className="space-y-1">
          {matchingItems.length > 0 ? (
            matchingItems.map((item) =>
              renderCategory(item, Boolean(item.parentId), categoryPath(item)),
            )
          ) : (
            <p className="px-1 py-2 text-xs text-slate-500">
              Không tìm thấy danh mục phù hợp.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-1">
          {roots.map((root) => {
            const children = visibleItems
              .filter((item) => item.parentId === root.id && visibleIds.has(item.id))
              .sort((a, b) => a.name.localeCompare(b.name, "vi"));
            const expanded =
              expandedIds.has(root.id) ||
              children.some((child) => child.slug === activeCategory);
            return (
              <div key={root.id}>
                <div className="flex items-center gap-1">
                  <div className="min-w-0 flex-1">
                    {renderCategory(root)}
                  </div>
                  {children.length > 0 && (
                    <button
                      type="button"
                      aria-label={`${expanded ? "Thu gọn" : "Mở rộng"} danh mục ${root.name}`}
                      aria-expanded={expanded}
                      onClick={() =>
                        setExpandedIds((current) => {
                          const next = new Set(current);
                          if (next.has(root.id)) next.delete(root.id);
                          else next.add(root.id);
                          return next;
                        })
                      }
                      className="grid h-7 w-7 shrink-0 place-items-center rounded text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`}
                      />
                    </button>
                  )}
                  {children.length === 0 && <span aria-hidden="true" className="h-7 w-7 shrink-0" />}
                </div>
                {expanded && children.length > 0 && (
                  <div className="ml-3 border-l border-slate-200 pl-1">
                    {children.map((child) => renderCategory(child, true))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SearchableTypeList({
  items,
  activeProductType,
  onSelect,
}: {
  items: ApiFacets["productTypes"];
  activeProductType: string;
  onSelect: (slug: string) => void;
}) {
  const [search, setSearch] = useState("");
  const filteredItems = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("vi");
    return query
      ? items.filter((item) => item.name.toLocaleLowerCase("vi").includes(query))
      : items;
  }, [items, search]);

  return (
    <div>
      <FilterSearchInput
        value={search}
        onChange={setSearch}
        placeholder="Tìm loại sản phẩm..."
      />
      {activeProductType && (
        <button
          type="button"
          onClick={() => onSelect("")}
          className="mb-1 text-xs font-semibold text-vnx-primary hover:underline"
        >
          Xóa loại đang chọn
        </button>
      )}
      {filteredItems.length > 0 ? (
        <ExpandableFilterList
          items={filteredItems}
          limit={6}
          isChecked={(item) =>
            activeProductType === item.slug || activeProductType === item.id
          }
          renderItem={(item) => (
            <FilterCheckbox
              key={item.id}
              label={item.name}
              count={item.count}
              checked={activeProductType === item.slug || activeProductType === item.id}
              onChange={() => onSelect(item.slug || item.id)}
            />
          )}
        />
      ) : (
        <p className="px-1 py-2 text-xs text-slate-500">
          Không tìm thấy loại sản phẩm phù hợp.
        </p>
      )}
    </div>
  );
}

function FilterGroup({
  title,
  children,
  defaultOpen = false,
  forceOpen = false,
  badge,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  forceOpen?: boolean;
  badge?: React.ReactNode;
}) {
  const [localOpen, setLocalOpen] = useState(defaultOpen || forceOpen);
  const isOpen = forceOpen || localOpen;

  return (
    <div className="border-b border-slate-100 pb-5 last:border-0 last:pb-0">
      <button
        type="button"
        onClick={() => setLocalOpen(!isOpen)}
        className="mb-3 flex w-full cursor-pointer items-center justify-between text-left text-xs font-bold uppercase tracking-wider text-slate-900 focus-visible:outline-none"
      >
        <span className="flex items-center gap-2 text-xs">
          <span className="text-xs">{title}</span>
          {badge}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>
      {isOpen && <div>{children}</div>}
    </div>
  );
}

function FilterCheckbox({
  label,
  count,
  checked,
  onChange,
  className,
  compact = false,
}: {
  label: string;
  count: number;
  checked: boolean;
  onChange: () => void;
  className?: string;
  compact?: boolean;
}) {
  const id = `filter-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <label
      className={`group flex min-w-0 cursor-pointer items-center justify-between gap-2 rounded p-1.5 -ml-1.5 transition hover:bg-slate-50 ${className || ""}`}
      htmlFor={id}
    >
      <div className={`flex min-w-0 flex-1 items-center ${compact ? "gap-1.5" : "gap-2.5"}`}>
        <Checkbox
          checked={checked}
          id={id}
          onCheckedChange={onChange}
          className="h-4 w-4 shrink-0 rounded border-slate-500 bg-white data-[state=checked]:border-vnx-primary data-[state=checked]:bg-vnx-primary focus-visible:ring-2 focus-visible:ring-vnx-primary focus-visible:ring-offset-1"
        />
        <span
          className={`${compact ? "line-clamp-2 break-words text-xs leading-4" : "text-xs"} font-medium transition-colors ${
            checked
              ? "text-vnx-primary font-bold"
              : "text-slate-600 group-hover:text-slate-900"
          }`}
        >
          {label}
        </span>
      </div>
      <span
        className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${compact ? "h-5 min-w-[24px] px-1 text-xs" : "h-5 min-w-[20px] px-1.5 text-xs"} ${
          checked ? "bg-blue-100 text-vnx-primary" : "bg-slate-100 text-slate-500"
        }`}
      >
        {compact ? `(${count})` : count}
      </span>
    </label>
  );
}

function ExpandableFilterList<T>({
  items,
  limit = 5,
  listClassName = "space-y-1",
  isChecked,
  renderItem,
}: {
  items: T[];
  limit?: number;
  listClassName?: string;
  isChecked: (item: T) => boolean;
  renderItem: (item: T, index: number) => React.ReactNode;
}) {
  const [isExpanded, setIsExpanded] = useState(false);

  // If items <= limit, show all directly without button
  if (items.length <= limit) {
    return (
      <div className={listClassName}>
        {items.map((item, idx) => renderItem(item, idx))}
      </div>
    );
  }

  // When collapsed: show first `limit` items, PLUS any checked item that is beyond `limit`
  const visibleItems = isExpanded
    ? items
    : items.filter((item, idx) => idx < limit || isChecked(item));

  // Count how many items remain hidden
  const hiddenCount = items.length - visibleItems.length;

  return (
    <div className={listClassName}>
      {visibleItems.map((item, idx) => renderItem(item, idx))}
      {items.length > limit && (
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="col-span-full mt-1 flex items-center gap-1 pt-0.5 text-xs leading-4 font-semibold text-vnx-primary hover:text-vnx-primary hover:underline cursor-pointer"
        >
          {isExpanded ? (
            <>Thu gọn</>
          ) : (
            <>Xem thêm {hiddenCount > 0 ? `(+${hiddenCount})` : ""}</>
          )}
        </button>
      )}
    </div>
  );
}
