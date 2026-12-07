"use client";

import { Fragment, useState, useRef, useEffect, useMemo, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Image from "next/image";
import { useCartStore } from "@/store/use-cart-store";
import { AuthNavButton } from "@/features/auth/components/auth-nav-button";
import { PntechWordmark } from "@/components/shared/pntech-wordmark";
import type { NavigationCategory } from "@/lib/api/categories";
import { getMediaUrl, getProductSearchSuggestions, type ProductSearchSuggestion } from "@/lib/api/products";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useProductComparison } from "@/lib/hooks/use-product-comparison";
import {
  LayoutGrid,
  ChevronDown,
  Menu,
  Search,
  ShoppingCart,
  ArrowLeftRight,
  Cpu,
  FolderTree,
  ChevronRight,
  X,
  History,
} from "lucide-react";
import { useAuthStore } from "@/features/auth/stores/auth.store";
import {
  markCustomerHistoryUnsynced,
  clearRecentHistory,
  readRecentHistory,
  recentHistoryStorageKey,
  removeRecentHistory,
  rememberRecentHistory,
  storeCustomerHistory,
  syncCustomerHistory,
} from "@/lib/recent-history";
import { recordCustomerSearch, removeCustomerSearch } from "@/lib/api/customer-history";

function normalizeSearchText(value: string) {
  return Array.from(value.toLocaleLowerCase("vi").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d"));
}

function highlightMatchingText(text: string, query: string): ReactNode {
  const characters = Array.from(text);
  const normalizedCharacters: string[] = [];
  const originalCharacterIndexes: number[] = [];

  characters.forEach((character, index) => {
    const normalized = normalizeSearchText(character);
    for (const normalizedCharacter of normalized) {
      normalizedCharacters.push(normalizedCharacter);
      originalCharacterIndexes.push(index);
    }
  });

  const normalizedText = normalizedCharacters.join("");
  const matched = characters.map(() => false);
  const terms = normalizeSearchText(query).join("").split(/\s+/).filter(Boolean);

  for (const term of terms) {
    let fromIndex = 0;
    while (fromIndex < normalizedText.length) {
      const matchIndex = normalizedText.indexOf(term, fromIndex);
      if (matchIndex === -1) break;
      for (let index = matchIndex; index < matchIndex + term.length; index += 1) {
        const originalIndex = originalCharacterIndexes[index];
        if (originalIndex !== undefined) matched[originalIndex] = true;
      }
      fromIndex = matchIndex + term.length;
    }
  }

  const segments: ReactNode[] = [];
  let start = 0;
  while (start < characters.length) {
    const isMatch = matched[start];
    let end = start + 1;
    while (end < characters.length && matched[end] === isMatch) end += 1;
    const segment = characters.slice(start, end).join("");
    segments.push(isMatch
      ? <strong key={start} className="font-bold text-slate-950">{segment}</strong>
      : <Fragment key={start}>{segment}</Fragment>);
    start = end;
  }

  return segments;
}

function ProductSearchBox({ id, className, inputClassName, placeholder, compact = false }: {
  id: string;
  className: string;
  inputClassName: string;
  placeholder: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<ProductSearchSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [suggestionError, setSuggestionError] = useState(false);
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const authStatus = useAuthStore((state) => state.status);
  const userId = useAuthStore((state) => state.user?.id);
  const recentSearchesKey = recentHistoryStorageKey("vnx-recent-searches-v1", userId);
  const rootRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function closeSuggestions() {
    setFocused(false);
    setActiveIndex(-1);
  }

  useEffect(() => {
    const normalized = query.trim();
    const controller = new AbortController();
    const resetTimer = window.setTimeout(() => {
      setActiveIndex(-1);
      setSuggestions([]);
      setSuggestionError(false);
      if (normalized.length < 2) setLoading(false);
      else setLoading(true);
    }, 0);
    if (normalized.length < 2) return () => window.clearTimeout(resetTimer);
    const timer = setTimeout(async () => {
      try {
        const result = await getProductSearchSuggestions(normalized, controller.signal);
        setSuggestions(result.data ?? []);
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions([]);
          setSuggestionError(true);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(resetTimer);
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  useEffect(() => {
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setFocused(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, []);

  const showSuggestions = focused && query.trim().length >= 2;
  const showRecentSearches = focused && query.trim().length === 0;
  const currency = useMemo(() => new Intl.NumberFormat("vi-VN"), []);

  useEffect(() => {
    if (authStatus === "loading") return;
    if (authStatus === "authenticated" && userId) {
      void syncCustomerHistory(userId)
        .then((history) => setRecentSearches(history.searches))
        .catch(() => setRecentSearches(readRecentHistory(recentSearchesKey)));
    } else {
      setRecentSearches(readRecentHistory(recentSearchesKey));
    }
  }, [authStatus, recentSearchesKey, userId]);

  async function saveSearchHistory(value: string) {
    if (authStatus === "loading" || !value.trim()) return;
    if (authStatus === "authenticated" && userId) {
      try {
        const history = await recordCustomerSearch(value);
        storeCustomerHistory(userId, history);
        setRecentSearches(history.searches);
        return;
      } catch {
        markCustomerHistoryUnsynced(userId);
      }
    }
    setRecentSearches(rememberRecentHistory(recentSearchesKey, value, 8));
  }

  async function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!showSuggestions || suggestions.length === 0) {
      if (event.key === "Escape") closeSuggestions();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
    } else if (event.key === "Escape") {
      closeSuggestions();
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      closeSuggestions();
      await saveSearchHistory(query);
      router.push(`/${encodeURIComponent(suggestions[activeIndex].slug)}/`);
    }
  }

  return (
    <form ref={rootRef} className={`relative ${className}`} onSubmit={async (event) => {
      event.preventDefault();
      closeSuggestions();
      await saveSearchHistory(query);
      router.push(query.trim() ? `/san-pham/?q=${encodeURIComponent(query.trim())}#product-catalog` : "/san-pham/");
    }} role="search">
      <label className="sr-only" htmlFor={id}>Tìm kiếm sản phẩm</label>
      <div className={`group/search relative w-full transition duration-200 ${compact ? "" : "drop-shadow-[0_5px_18px_rgba(15,23,42,0.22)] focus-within:drop-shadow-[0_8px_26px_rgba(63,89,74,0.28)]"}`}>
        <div className={`relative bg-white ${compact ? "h-10 rounded border border-slate-200 transition-colors duration-200 group-focus-within/search:border-vnx-primary" : "h-12 rounded-[4px]"}`}>
        {!compact && (
          <span className="pointer-events-none absolute left-3 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-[4px] bg-[#e8ece3] text-vnx-primary transition-colors duration-200 group-focus-within/search:bg-vnx-primary group-focus-within/search:text-white">
            <Search aria-hidden="true" className="h-4 w-4" />
          </span>
        )}
        <input
          ref={inputRef}
          autoComplete="off"
          className={inputClassName}
          id={id}
          name="q"
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => {
            setFocused(true);
            if (authStatus !== "loading") setRecentSearches(readRecentHistory(recentSearchesKey));
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          value={query}
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-controls={showSuggestions ? `${id}-suggestions` : showRecentSearches ? `${id}-recent-searches` : undefined}
          aria-expanded={showSuggestions || showRecentSearches}
          aria-activedescendant={showSuggestions && activeIndex >= 0 ? `${id}-suggestion-${activeIndex}` : undefined}
        />
        <button aria-label="Tìm kiếm" className={`absolute right-1 top-1/2 inline-flex -translate-y-1/2 cursor-pointer items-center justify-center bg-vnx-primary font-bold text-white transition duration-200 hover:bg-vnx-primary-hover ${compact ? "h-8 w-8 rounded" : "h-10 gap-2 rounded-[4px] px-3 text-sm shadow-md sm:px-4"}`} type="submit">
          {compact ? <Search aria-hidden="true" className="h-4 w-4" /> : <span>Tìm kiếm</span>}
        </button>
        </div>
      </div>
      <div
        id={`${id}-suggestions`}
        role="listbox"
        aria-label="Gợi ý sản phẩm"
        aria-hidden={!showSuggestions}
        inert={!showSuggestions}
        data-open={showSuggestions}
        className={`dropdown-curtain absolute left-0 right-0 top-full z-[70] mt-2 max-h-[min(65vh,440px)] origin-top overflow-y-auto overscroll-contain rounded-[4px] border border-slate-200 bg-white text-slate-800 shadow-xl ${showSuggestions ? "" : "pointer-events-none"}`}
      >
          {showSuggestions ? (loading ? (
            <p className="px-4 py-3 text-sm text-slate-500">Đang tìm sản phẩm...</p>
          ) : suggestionError ? (
            <p className="px-4 py-3 text-sm text-rose-600">Chưa tải được gợi ý. Nhấn Enter để tìm trên trang sản phẩm.</p>
          ) : suggestions.length > 0 ? (
            <>
              {suggestions.map((product, index) => {
                const price = product.pricingMode === "FIXED" && product.price ? `${currency.format(Number(product.price))} ₫` : "Liên hệ";
                return (
                  <Link
                    key={product.id}
                    id={`${id}-suggestion-${index}`}
                    href={`/${encodeURIComponent(product.slug)}/`}
                    role="option"
                    aria-selected={index === activeIndex}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={async (event) => {
                      event.preventDefault();
                      closeSuggestions();
                      await saveSearchHistory(query);
                      router.push(`/${encodeURIComponent(product.slug)}/`);
                    }}
                    className={`flex min-h-[68px] items-center gap-3 border-b border-slate-100 px-3 py-2 last:border-b-0 hover:bg-[#f1f0e8] ${index === activeIndex ? "bg-[#f1f0e8]" : ""}`}
                  >
                    <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[4px] border border-slate-100 bg-white">
                      {product.imageStorageKey ? <Image src={getMediaUrl(product.imageStorageKey)} alt={product.imageAlt || product.name} fill sizes="48px" className="object-contain p-1" /> : <span className="grid h-full place-items-center text-slate-300"><Search className="h-4 w-4" /></span>}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block text-sm font-medium leading-5">{highlightMatchingText(product.name, query.trim())}</span>
                      <span className="mt-0.5 block truncate text-xs text-slate-500">{product.brandName || "PNTECH"}</span>
                    </span>
                    <span className="shrink-0 text-right text-xs font-semibold text-vnx-primary">{price}</span>
                  </Link>
                );
              })}
              <button type="submit" className="w-full cursor-pointer bg-slate-50 px-4 py-2.5 text-left text-sm font-semibold text-vnx-primary hover:bg-[#f1f0e8]">
                Xem tất cả kết quả cho “{query.trim()}”
              </button>
            </>
          ) : (
            <p className="px-4 py-3 text-sm text-slate-500">Không tìm thấy sản phẩm phù hợp</p>
          )) : null}
      </div>
      <div
        id={`${id}-recent-searches`}
        aria-hidden={!showRecentSearches}
        inert={!showRecentSearches}
        data-open={showRecentSearches}
        className={`dropdown-curtain absolute left-0 right-0 top-full z-[70] mt-2 origin-top overflow-hidden rounded-[4px] border border-slate-200 bg-white text-slate-800 shadow-xl ${showRecentSearches ? "" : "pointer-events-none"}`}
      >
          {showRecentSearches ? <>
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              <History aria-hidden="true" className="h-4 w-4 text-vnx-primary" /> Tìm kiếm gần đây
            </span>
            {recentSearches.length > 0 ? (
              <button
                type="button"
                onClick={async () => {
                  if (authStatus === "authenticated" && userId) {
                    try {
                      const history = await removeCustomerSearch();
                      storeCustomerHistory(userId, history);
                      setRecentSearches(history.searches);
                    } catch {
                      return;
                    }
                  } else {
                    setRecentSearches([]);
                    clearRecentHistory(recentSearchesKey);
                  }
                }}
                className="cursor-pointer text-xs font-semibold text-vnx-primary hover:underline"
              >
                Xóa tất cả
              </button>
            ) : null}
          </div>
          {recentSearches.length > 0 ? recentSearches.map((term) => (
            <div key={term} className="flex items-center border-b border-slate-100 last:border-b-0 hover:bg-[#f1f0e8]">
              <button
                type="button"
                onClick={async () => {
                  closeSuggestions();
                  await saveSearchHistory(term);
                  router.push(`/san-pham/?q=${encodeURIComponent(term)}#product-catalog`);
                }}
                className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 px-4 py-2 text-left text-sm text-slate-700"
              >
                <Search aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="truncate">{term}</span>
              </button>
              <button
                type="button"
                aria-label={`Xóa tìm kiếm ${term}`}
                onClick={async () => {
                  if (authStatus === "authenticated" && userId) {
                    try {
                      const history = await removeCustomerSearch(term);
                      storeCustomerHistory(userId, history);
                      setRecentSearches(history.searches);
                    } catch {
                      return;
                    }
                  } else {
                    setRecentSearches(removeRecentHistory(recentSearchesKey, term));
                  }
                }}
                className="mr-2 grid h-8 w-8 cursor-pointer place-items-center rounded-[4px] text-slate-400 hover:bg-white hover:text-rose-600"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          )) : (
            <p className="px-4 py-3 text-sm text-slate-500">Từ khóa đã tìm sẽ xuất hiện ở đây.</p>
          )}
          </> : null}
      </div>
    </form>
  );
}

const SEARCH_PLACEHOLDERS = [
  "Nhập từ khoá để tìm kiếm",
];

type CategoryNode = NavigationCategory & { children: CategoryNode[] };

function buildCategoryTree(categories: NavigationCategory[]): CategoryNode[] {
  const nodes = new Map<string, CategoryNode>();
  categories.forEach((category) => nodes.set(category.id, { ...category, children: [] }));
  const roots: CategoryNode[] = [];

  nodes.forEach((node) => {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else if (!node.parentId) roots.push(node);
  });

  const sortTree = (items: CategoryNode[]) => {
    items.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "vi"));
    items.forEach((item) => sortTree(item.children));
  };
  sortTree(roots);
  return roots;
}

function CategoryMenuItem({
  category,
  onNavigate,
  nested = false,
}: {
  category: CategoryNode;
  onNavigate: () => void;
  nested?: boolean;
}) {
  const hasChildren = category.children.length > 0;
  const [isSubmenuOpen, setIsSubmenuOpen] = useState(false);

  return (
    <div
      className={hasChildren ? "group/category hover-dropdown-wrap relative" : "relative"}
      onMouseEnter={hasChildren ? () => setIsSubmenuOpen(true) : undefined}
      onMouseLeave={hasChildren ? () => setIsSubmenuOpen(false) : undefined}
      onFocusCapture={hasChildren ? () => setIsSubmenuOpen(true) : undefined}
      onBlurCapture={hasChildren ? (event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsSubmenuOpen(false);
      } : undefined}
    >
      <Link
        className={nested
          ? "flex items-center gap-3 px-5 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-vnx-primary"
          : "group/item flex items-center gap-3 border-l-2 border-transparent px-5 py-3 text-sm font-medium text-slate-600 transition-all hover:border-vnx-primary hover:bg-slate-100 hover:pl-6 hover:text-vnx-primary"}
        href={`/san-pham/?category=${encodeURIComponent(category.slug)}`}
        onClick={onNavigate}
      >
        {category.imageStorageKey ? (
          <Image
            alt={category.imageAlt || category.name}
            className="h-5 w-5 shrink-0 rounded object-contain"
            height={20}
            src={getMediaUrl(category.imageStorageKey)}
            width={20}
          />
        ) : !nested ? (
          <FolderTree className="h-4 w-4 shrink-0 text-slate-400 group-hover/item:text-vnx-primary" />
        ) : null}
        <span className="flex-1 text-left">{category.name}</span>
        {hasChildren && <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover/category:translate-x-1" />}
      </Link>
      {hasChildren && (
        <div
          data-hover-dropdown="true"
          className="category-submenu-panel pointer-events-none absolute left-full top-0 z-50 hidden w-[250px] xl:block"
          style={{
            opacity: isSubmenuOpen ? 1 : 0,
            visibility: isSubmenuOpen ? "visible" : "hidden",
            pointerEvents: isSubmenuOpen ? "auto" : "none",
            transform: isSubmenuOpen ? "translateX(0)" : "translateX(-5px)",
            transition: isSubmenuOpen
              ? "opacity 150ms ease, transform 180ms ease, visibility 0s"
              : "opacity 150ms ease, transform 180ms ease, visibility 0s linear 180ms",
          }}
        >
          <div className="absolute -left-4 top-0 h-full w-4 bg-transparent" />
          <div className="ml-1 rounded-[4px] border border-slate-200 bg-white py-2 shadow-xl">
            {category.children.map((child) => (
              <CategoryMenuItem key={child.id} category={child} onNavigate={onNavigate} nested />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function SiteHeader({ categories = [] }: { categories?: NavigationCategory[] }) {
  const pathname = usePathname();
  const [isCategoryOpen, setIsCategoryOpen] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const categoryRef = useRef<HTMLDivElement>(null);
  const mobileNavButtonRef = useRef<HTMLButtonElement>(null);
  const mobileNavPanelRef = useRef<HTMLDivElement>(null);
  const categoryTree = buildCategoryTree(categories);

  const setIsOpen = useCartStore((state) => state.setIsOpen);
  const items = useCartStore((state) => state.items);
  const [compareProducts] = useProductComparison();
  const mounted = useHydrated();

  const cartCount = mounted
    ? items.reduce((acc, item) => acc + item.quantity, 0)
    : 0;

  const [placeholderText, setPlaceholderText] = useState("");
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [charIndex, setCharIndex] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const currentPhrase = SEARCH_PLACEHOLDERS[phraseIndex];
    let timer: NodeJS.Timeout;

    if (isDeleting) {
      if (charIndex > 0) {
        timer = setTimeout(() => {
          setPlaceholderText(currentPhrase.substring(0, charIndex - 1));
          setCharIndex(charIndex - 1);
        }, 30);
      } else {
        timer = setTimeout(() => {
          setIsDeleting(false);
          setPhraseIndex((prev) => (prev + 1) % SEARCH_PLACEHOLDERS.length);
        }, 0);
      }
    } else {
      if (charIndex < currentPhrase.length) {
        timer = setTimeout(() => {
          setPlaceholderText(currentPhrase.substring(0, charIndex + 1));
          setCharIndex(charIndex + 1);
        }, 70);
      } else {
        timer = setTimeout(() => setIsDeleting(true), 2500);
      }
    }

    return () => clearTimeout(timer);
  }, [charIndex, isDeleting, phraseIndex]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        categoryRef.current &&
        !categoryRef.current.contains(event.target as Node)
      ) {
        setIsCategoryOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  useEffect(() => {
    if (!isMobileNavOpen) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (
        mobileNavButtonRef.current?.contains(target) ||
        mobileNavPanelRef.current?.contains(target)
      ) return;
      setIsMobileNavOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsMobileNavOpen(false);
        mobileNavButtonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMobileNavOpen]);

  return (
    <>
      <div className="flex min-h-9 items-center justify-center gap-2 bg-[#edf7dc] px-3 text-[10px] font-medium text-[#293c33] sm:min-h-10 sm:gap-2.5 sm:text-[11px]">
        <span className="text-[9px] font-black tracking-[0.12em] text-[#3f594a]">PNTECH</span>
        <span aria-hidden="true" className="text-[#82927d]">·</span>
        <span className="text-center">Chọn thiết bị phù hợp, tối ưu ngân sách và nâng tầm trải nghiệm công nghệ mỗi ngày.</span>
      </div>
      <header className="sticky top-0 z-50 shadow-[0_5px_20px_rgba(35,48,39,0.12)]">
        <div className="bg-vnx-primary text-white">
          <div className="mx-auto flex max-w-[1320px] items-center gap-3 px-4 py-3 sm:px-6 lg:gap-8 lg:px-0">
            <Link
              aria-label="PNTECH - Trang chủ"
              className="relative flex shrink-0 cursor-pointer items-center gap-2 border-l-[3px] border-[#a8e63b] pl-2"
              href="/"
            >
              <PntechWordmark className="text-[32px] font-black leading-none tracking-[-0.065em] text-white sm:text-[36px] lg:text-[40px]" />
            </Link>

            <ProductSearchBox
              id="site-search-desktop"
              className="mx-auto hidden w-full max-w-[620px] md:flex"
              inputClassName="h-12 w-full rounded-[4px] border-0 bg-transparent pl-14 pr-[118px] text-sm text-slate-800 shadow-none outline-none placeholder:text-slate-400 focus:ring-0"
              placeholder={placeholderText || "Nhập từ khoá để tìm kiếm"}
            />

            <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3 md:ml-0">
              <AuthNavButton />

              <button
                aria-label="Xem giỏ hàng"
                onClick={() => setIsOpen(true)}
              className="relative flex h-9 items-center gap-1.5 rounded-[4px] bg-white px-2 text-sm font-bold text-vnx-primary transition hover:bg-[#e8ece3] cursor-pointer shadow-xs sm:h-10 sm:gap-2 sm:px-3"
              >
                <ShoppingCart className="h-4 w-4 sm:h-5 sm:w-5" />
                <span className="hidden lg:inline">Giỏ hàng</span>
                {cartCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-[4px] border-2 border-vnx-primary bg-vnx-blue-bright px-1 text-xs font-bold leading-none text-white">
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        <nav
          aria-label="Điều hướng chính"
          className="relative border-b border-slate-200 bg-white"
        >
          <div className="mx-auto flex min-h-12 max-w-[1320px] items-center justify-start gap-2 px-4 text-sm font-bold text-slate-600 sm:px-6 xl:h-14 xl:justify-between xl:gap-7 xl:px-0">
            <div className="hidden h-full flex-1 items-center justify-center gap-4 xl:flex 2xl:gap-7">
              <div
                ref={categoryRef}
                className="relative hidden h-14 shrink-0 items-center xl:flex"
              >
                <button
                  type="button"
                  aria-label="Danh mục sản phẩm"
                  title="Danh mục sản phẩm"
                  aria-expanded={isCategoryOpen}
                  aria-controls="product-category-menu"
                  className={`group/btn relative flex h-9 w-auto cursor-pointer list-none items-center justify-center gap-2 rounded-[4px] border-0 bg-transparent px-3 transition-colors hover:bg-[#e8ece3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary/40 focus-visible:ring-offset-2 ${isCategoryOpen ? "font-bold text-[#65a30d]" : "text-vnx-primary"}`}
                  onClick={() => setIsCategoryOpen(!isCategoryOpen)}
                >
                  <LayoutGrid className="h-[18px] w-[18px]" aria-hidden="true" />
                  <span>Danh mục</span>
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${isCategoryOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>

                <div
                  id="product-category-menu"
                  aria-hidden={!isCategoryOpen}
                  inert={!isCategoryOpen}
                  data-open={isCategoryOpen}
                  className={`category-menu-panel absolute left-0 top-full z-50 w-[min(260px,calc(100vw-2rem))] origin-top rounded-b-[4px] bg-white shadow-[0_20px_40px_rgba(15,23,42,0.15)] border-x border-b ${isCategoryOpen ? "border-slate-200" : "pointer-events-none border-transparent"}`}
                  style={{
                    opacity: isCategoryOpen ? 1 : 0,
                    visibility: isCategoryOpen ? "visible" : "hidden",
                    transform: isCategoryOpen ? "translateY(0) scaleY(1)" : "translateY(-6px) scaleY(.98)",
                    pointerEvents: isCategoryOpen ? "auto" : "none",
                    transition: isCategoryOpen
                      ? "opacity 160ms ease, transform 180ms ease, visibility 0s"
                      : "opacity 160ms ease, transform 180ms ease, visibility 0s linear 180ms",
                  }}
                >
                  <div className="flex flex-col py-2">
                    <Link
                      className="block border-b border-slate-100 px-5 py-3 text-sm font-bold text-vnx-primary hover:bg-slate-50"
                      href="/san-pham/"
                      onClick={() => setIsCategoryOpen(false)}
                    >
                      Tất cả sản phẩm
                    </Link>
                    {categoryTree.map((category) => (
                      <CategoryMenuItem
                        key={category.id}
                        category={category}
                        onNavigate={() => setIsCategoryOpen(false)}
                      />
                    ))}
                    {categoryTree.length === 0 && (
                      <p className="px-5 py-3 text-sm text-slate-500">
                        Danh mục đang được cập nhật.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            <Link
              aria-current={pathname.startsWith("/san-pham") ? "page" : undefined}
              className={`flex h-full items-center shrink-0 transition-colors hover:text-vnx-primary ${pathname.startsWith("/san-pham") ? "text-[#65a30d] font-bold" : ""}`}
              href="/san-pham"
            >
              SẢN PHẨM
            </Link>
            <Link
              aria-current={pathname.startsWith("/bai-viet") ? "page" : undefined}
              className={`flex h-full items-center shrink-0 transition-colors hover:text-vnx-primary ${pathname.startsWith("/bai-viet") ? "text-[#65a30d] font-bold" : ""}`}
              href="/bai-viet"
            >
              BÀI VIẾT
            </Link>
            <Link
              aria-current={pathname.startsWith("/ve-chung-toi") ? "page" : undefined}
              className={`flex h-full items-center shrink-0 transition-colors hover:text-vnx-primary ${pathname.startsWith("/ve-chung-toi") ? "text-[#65a30d] font-bold" : ""}`}
              href="/ve-chung-toi"
            >
              VỀ CHÚNG TÔI
            </Link>
            <Link
              aria-current={pathname.startsWith("/tra-cuu-don") ? "page" : undefined}
              className={`flex h-full items-center shrink-0 gap-1.5 transition-colors hover:text-vnx-primary ${pathname.startsWith("/tra-cuu-don") ? "text-[#65a30d] font-bold" : ""}`}
              href="/tra-cuu-don/"
            >
              <Search className="h-4 w-4" />
              TRA CỨU ĐƠN
            </Link>
            <Link
              aria-current={pathname.startsWith("/lap-rap-pc") ? "page" : undefined}
              className={`flex h-full items-center shrink-0 gap-1.5 ${pathname.startsWith("/lap-rap-pc") ? "font-bold" : ""}`}
              href="/lap-rap-pc/"
            >
              <Cpu className={`h-4 w-4 ${pathname.startsWith("/lap-rap-pc") ? "text-[#65a30d]" : "text-vnx-primary"}`} aria-hidden="true" />
              <span className={pathname.startsWith("/lap-rap-pc") ? "text-[#65a30d]" : "animate-gradient bg-[linear-gradient(90deg,#293c33,#3f594a,#82927d,#b65d43,#3f594a)] bg-[length:300%_100%] bg-clip-text text-transparent"}>XÂY DỰNG PC</span>
            </Link>
            <button
              type="button"
              aria-label={`Mở danh sách so sánh, ${compareProducts.length} sản phẩm`}
              aria-haspopup="dialog"
              onClick={() => window.dispatchEvent(new Event("vnx-open-product-comparison"))}
              className="flex h-full shrink-0 cursor-pointer items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary/40"
            >
              <ArrowLeftRight className="h-4 w-4 text-[#a84f38]" aria-hidden="true" />
              <span className="animate-gradient bg-[linear-gradient(90deg,#754733,#b65d43,#cb8e64,#3f594a,#b65d43)] bg-[length:300%_100%] bg-clip-text text-transparent">
                SO SÁNH ({compareProducts.length})
              </span>
            </button>
            </div>
            <div className="order-1 flex w-full min-w-0 items-center gap-2 px-0 py-2 xl:hidden">
              <button
                ref={mobileNavButtonRef}
                type="button"
                aria-label={isMobileNavOpen ? "Đóng danh mục" : "Mở danh mục"}
                aria-expanded={isMobileNavOpen}
                aria-controls="mobile-primary-navigation"
                onClick={() => setIsMobileNavOpen((open) => !open)}
                className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded border border-slate-200 p-0 text-slate-700 transition-colors duration-200 hover:border-vnx-primary hover:text-vnx-primary"
              >
                {isMobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
              <ProductSearchBox
                id="site-search-mobile"
                className="flex min-w-0 flex-1"
                inputClassName="h-10 w-full rounded bg-transparent pl-3 pr-12 text-sm text-slate-800 shadow-none outline-none placeholder:text-slate-400 focus:ring-0"
                placeholder={placeholderText || "Nhập từ khoá để tìm kiếm"}
                compact
              />
            </div>
          </div>
          <div
            ref={mobileNavPanelRef}
            id="mobile-primary-navigation"
            aria-hidden={!isMobileNavOpen}
            inert={!isMobileNavOpen}
            data-open={isMobileNavOpen}
            className={`dropdown-curtain absolute inset-x-0 top-full z-[60] origin-top xl:hidden ${isMobileNavOpen ? "" : "pointer-events-none"}`}
          >
            <div className="border-t border-slate-200 bg-white px-4 py-2 shadow-lg sm:px-6">
              <div className="mx-auto grid max-w-[1440px]">
                <Link onClick={() => setIsMobileNavOpen(false)} aria-current={pathname.startsWith("/san-pham") ? "page" : undefined} className={`border-b border-slate-100 py-3 text-xs font-semibold hover:text-vnx-primary ${pathname.startsWith("/san-pham") ? "font-bold text-[#65a30d]" : "text-slate-700"}`} href="/san-pham">SẢN PHẨM</Link>

                <Link onClick={() => setIsMobileNavOpen(false)} aria-current={pathname.startsWith("/bai-viet") ? "page" : undefined} className={`border-b border-slate-100 py-3 text-xs font-semibold hover:text-vnx-primary ${pathname.startsWith("/bai-viet") ? "font-bold text-[#65a30d]" : "text-slate-700"}`} href="/bai-viet">BÀI VIẾT</Link>
                <Link onClick={() => setIsMobileNavOpen(false)} aria-current={pathname.startsWith("/ve-chung-toi") ? "page" : undefined} className={`py-3 text-xs font-semibold hover:text-vnx-primary ${pathname.startsWith("/ve-chung-toi") ? "font-bold text-[#65a30d]" : "text-slate-700"}`} href="/ve-chung-toi">VỀ CHÚNG TÔI</Link>
                <Link onClick={() => setIsMobileNavOpen(false)} aria-current={pathname.startsWith("/tra-cuu-don") ? "page" : undefined} className={`border-t border-slate-100 py-3 text-xs hover:text-vnx-primary ${pathname.startsWith("/tra-cuu-don") ? "font-bold text-[#65a30d]" : "font-semibold text-slate-700"}`} href="/tra-cuu-don/">TRA CỨU ĐƠN</Link>
                <Link onClick={() => setIsMobileNavOpen(false)} aria-current={pathname.startsWith("/lap-rap-pc") ? "page" : undefined} className="flex items-center gap-2 border-t border-slate-100 py-3 text-xs font-semibold" href="/lap-rap-pc/"><Cpu className={`h-4 w-4 ${pathname.startsWith("/lap-rap-pc") ? "text-[#65a30d]" : "text-vnx-primary"}`} aria-hidden="true" /><span className={pathname.startsWith("/lap-rap-pc") ? "font-bold text-[#65a30d]" : "animate-gradient bg-[linear-gradient(90deg,#293c33,#3f594a,#82927d,#b65d43,#3f594a)] bg-[length:300%_100%] bg-clip-text text-transparent"}>XÂY DỰNG PC</span></Link>
                <button type="button" aria-haspopup="dialog" aria-label={`Mở danh sách so sánh, ${compareProducts.length} sản phẩm`} onClick={() => { setIsMobileNavOpen(false); window.dispatchEvent(new Event("vnx-open-product-comparison")); }} className="flex w-full cursor-pointer items-center gap-2 border-t border-slate-100 py-3 text-left text-xs font-semibold text-slate-700 transition-colors hover:text-vnx-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vnx-primary/40">
                  <ArrowLeftRight className="h-4 w-4 text-[#a84f38]" aria-hidden="true" />
                  <span className="animate-gradient bg-[linear-gradient(90deg,#754733,#b65d43,#cb8e64,#3f594a,#b65d43)] bg-[length:300%_100%] bg-clip-text text-transparent">SO SÁNH SẢN PHẨM</span>
                  <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-[4px] bg-[#f3e4dc] px-1 text-xs font-bold leading-none text-[#a84f38]">{compareProducts.length}</span>
                </button>
              </div>
            </div>
          </div>
        </nav>
      </header>
    </>
  );
}
