'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { browserApi } from '@/lib/http/browser-api';
import { getMediaUrl, type ApiProduct, type ApiVariant, type ProductListResponse } from '@/lib/api/products';
import { useCartStore, type CartProduct } from '@/store/use-cart-store';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { toast } from '@/components/shared/toast';
import { formatPrice } from '@/lib/catalog-card-product';
import { checkPcCompatibility, type CompatibilityCheck, type PcPartKey, type PcPartSelection } from '@/lib/pc-builder-compatibility';
import { MAX_PC_BUILDER_DRAFTS, parsePcBuilderDrafts, PC_BUILDER_DRAFTS_KEY, type PcBuilderDraft } from '@/lib/pc-builder-drafts';
import { Breadcrumb } from '@/components/shared/breadcrumb';
import { PageContainer } from '@/components/shared/page-container';
import { Carousel, CarouselContent, CarouselItem, type CarouselApi } from '@/components/ui/carousel';
import { createUuid } from '@/lib/utils/uuid';
import { getPcBuildGroups, getPcBuildPresets, type PcBuildCategory, type PcBuildGroup, type PcBuildPreset } from '@/lib/api/pc-builds';
import { ArrowDown, Bookmark, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircuitBoard, ClipboardList, Computer, Cpu, Fan, FileDown, FolderOpen, Gpu, HardDrive, Keyboard, LoaderCircle, MemoryStick, Monitor, Pencil, Plus, Power, Search, ShoppingCart, Trash2, X, CreditCard, PanelsTopLeft } from 'lucide-react';

const PARTS: { key: PcPartKey; type: string; title: string; short: string; hint: string; image: string; required: boolean; icon: typeof Cpu; iconTone: string; iconTile: string }[] = [
  { key: 'cpu', type: 'cpu', title: 'Bộ xử lý (CPU)', short: 'CPU', hint: 'Chọn CPU làm nền tảng cho cấu hình của bạn.', image: '/cate/cpu.png', required: true, icon: Cpu, iconTone: 'text-blue-700', iconTile: 'from-blue-100 to-sky-50 ring-blue-200/70' },
  { key: 'mainboard', type: 'mainboard', title: 'Bo mạch chủ', short: 'Mainboard', hint: 'Cần tương thích với socket CPU và chuẩn RAM.', image: '/cate/main.png', required: true, icon: CircuitBoard, iconTone: 'text-cyan-700', iconTile: 'from-cyan-100 to-teal-50 ring-cyan-200/70' },
  { key: 'ram', type: 'ram', title: 'Bộ nhớ RAM', short: 'RAM', hint: 'Đối chiếu thế hệ RAM với khả năng hỗ trợ của mainboard.', image: '/cate/ram.png', required: true, icon: MemoryStick, iconTone: 'text-violet-700', iconTile: 'from-violet-100 to-fuchsia-50 ring-violet-200/70' },
  { key: 'ssd', type: 'ssd', title: 'Ổ lưu trữ', short: 'SSD', hint: 'Chọn dung lượng và chuẩn kết nối phù hợp nhu cầu.', image: '/cate/ocung.jpg', required: true, icon: HardDrive, iconTone: 'text-indigo-700', iconTile: 'from-indigo-100 to-blue-50 ring-indigo-200/70' },
  { key: 'hdd', type: 'hdd', title: 'Ổ cứng HDD', short: 'HDD', hint: 'Thêm HDD để tăng dung lượng lưu trữ dữ liệu.', image: '/cate/ocung.jpg', required: false, icon: HardDrive, iconTone: 'text-indigo-700', iconTile: 'from-indigo-100 to-blue-50 ring-indigo-200/70' },
  { key: 'case', type: 'case', title: 'Thùng máy (Case)', short: 'Case', hint: 'Kiểm tra kích thước mainboard và không gian lắp linh kiện.', image: '/cate/case.jpg', required: true, icon: Computer, iconTone: 'text-slate-700', iconTile: 'from-slate-200 to-slate-50 ring-slate-300/70' },
  { key: 'psu', type: 'nguon-may-tinh', title: 'Nguồn máy tính', short: 'Nguồn', hint: 'Chọn công suất phù hợp với CPU và card đồ họa.', image: '/cate/nguon.jpg', required: true, icon: Power, iconTone: 'text-amber-700', iconTile: 'from-amber-100 to-orange-50 ring-amber-200/70' },
  { key: 'gpu', type: 'vga', title: 'Card đồ họa (VGA)', short: 'VGA', hint: 'Thêm VGA nếu bạn cần chơi game, thiết kế hoặc xử lý đồ họa.', image: '/cate/card.png', required: false, icon: Gpu, iconTone: 'text-fuchsia-700', iconTile: 'from-fuchsia-100 to-pink-50 ring-fuchsia-200/70' },
  { key: 'cooler', type: 'tan-nhiet-cpu', title: 'Tản nhiệt CPU', short: 'Tản nhiệt', hint: 'Có thể nâng cấp tản nhiệt theo nhu cầu làm mát.', image: '/cate/tannhiet.png', required: false, icon: Fan, iconTone: 'text-teal-700', iconTile: 'from-teal-100 to-emerald-50 ring-teal-200/70' },
  { key: 'monitor', type: 'man-hinh', title: 'Màn hình', short: 'Màn hình', hint: 'Chọn màn hình phù hợp nhu cầu làm việc hoặc giải trí.', image: '/cate/manhinh.jpg', required: false, icon: Monitor, iconTone: 'text-sky-700', iconTile: 'from-sky-100 to-cyan-50 ring-sky-200/70' },
  { key: 'keyboardMouse', type: 'keyboard-mouse', title: 'Bàn phím và chuột', short: 'Phím + chuột', hint: 'Chọn bộ bàn phím và chuột để hoàn thiện góc máy.', image: '/cate/banphim.jpg', required: false, icon: Keyboard, iconTone: 'text-violet-700', iconTile: 'from-violet-100 to-fuchsia-50 ring-violet-200/70' },
  { key: 'windows', type: 'ban-quyen-phan-mem', title: 'Bản quyền Windows', short: 'Windows', hint: 'Chọn giấy phép Windows chính hãng cho máy tính.', image: '/cate/key.jpg', required: false, icon: PanelsTopLeft, iconTone: 'text-blue-700', iconTile: 'from-blue-100 to-sky-50 ring-blue-200/70' },
];
const REQUIRED_PARTS = PARTS.filter((part) => part.required);
const OPTIONAL_PARTS = PARTS.filter((part) => !part.required);
const PRESET_PRIMARY_PARTS: PcPartKey[] = ['cpu', 'gpu', 'ram', 'ssd'];
const UNASSIGNED_BUDGET_RANGE_ID = '__unassigned__';

function PresetPartSummary({ items }: { items: PcBuildPreset['items'] }) {
  const [expanded, setExpanded] = useState(false);
  const validItems = items.filter((item) => item.valid);
  const primaryItems = PRESET_PRIMARY_PARTS.flatMap((key) => validItems.filter((item) => item.partKey.toLowerCase() === key));
  const extraItems = validItems.filter((item) => !PRESET_PRIMARY_PARTS.includes(item.partKey.toLowerCase() as PcPartKey));
  const renderItem = (item: PcBuildPreset['items'][number]) => {
    const part = PARTS.find((candidate) => candidate.key === item.partKey.toLowerCase());
    const PartIcon = part?.icon ?? Computer;
    return <span key={item.partKey} title={`${item.productName} · ${item.variantLabel}`} className="flex min-w-0 items-center gap-1.5 rounded-[2px] bg-slate-100 px-2 py-1 text-xs text-slate-600"><PartIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0"/><span className="min-w-0 truncate">{item.displayName || item.productName}</span></span>;
  };

  return <div className="mt-2 grid grid-cols-1 gap-1">{primaryItems.map(renderItem)}{extraItems.length > 0 && (expanded ? <>{extraItems.map(renderItem)}<button type="button" onClick={() => setExpanded(false)} className="col-span-full justify-self-start px-1 py-0.5 text-xs font-semibold text-vnx-primary hover:underline">Thu gọn</button></> : <div className="relative col-span-full h-7 overflow-hidden"> <div aria-hidden="true" className="flex gap-1 blur-[1.5px] opacity-60">{extraItems.map(renderItem)}</div><button type="button" aria-expanded={false} onClick={() => setExpanded(true)} className="absolute inset-0 rounded-[2px] bg-white/65 text-xs font-semibold text-vnx-primary">Xem thêm ({extraItems.length})</button></div>)}</div>;
}

function PresetCardSkeleton() {
  return <div aria-hidden="true" className="rounded-[4px] border border-[#e2e8df] p-3.5"><div className="aspect-[16/9] animate-pulse rounded-[3px] bg-[#f1f4ee]"/><div className="mt-3 h-4 w-3/4 animate-pulse rounded-[3px] bg-[#f1f4ee]"/><div className="mt-2 h-4 w-1/3 animate-pulse rounded-[3px] bg-[#f1f4ee]"/><div className="mt-3 grid grid-cols-1 gap-1">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-6 animate-pulse rounded-[3px] bg-[#f1f4ee]"/>)}</div><div className="mt-3 h-9 animate-pulse rounded-[4px] bg-[#edf7dc]"/></div>;
}

const SPEC_HIGHLIGHTS: Record<PcPartKey, string[]> = {
  cpu: ['cpu_socket', 'cpu_cores', 'cpu_base_power_w'],
  mainboard: ['mainboard_socket', 'mainboard_memory_type', 'mainboard_form_factor'],
  ram: ['ram_generation', 'ram_capacity_gb', 'ram_speed_mts'],
  ssd: ['ssd_capacity_gb', 'ssd_interface', 'ssd_form_factor'],
  hdd: [],
  case: ['case_motherboard_support', 'case_max_gpu_length_mm', 'case_max_cpu_cooler_height_mm'],
  psu: ['pc_psu_wattage_w', 'pc_psu_form_factor'],
  gpu: ['gpu_length_mm', 'gpu_recommended_psu_w', 'gpu_memory_gb'],
  cooler: ['cooler_socket_support', 'cooler_height_mm', 'cooler_type'],
  monitor: [], keyboardMouse: [], windows: [],
};

function getSpec(product: ApiProduct, variant: ApiVariant, key: string) {
  const spec = [...(variant.specifications ?? []), ...(product.specifications ?? [])].find((item) => item.definition.key === key);
  if (!spec) return null;
  const value = spec.optionValues?.map((item) => item.specificationOption.value).join(', ')
    || spec.selectOption?.value || spec.valueText || spec.valueNumber;
  return value === null || value === undefined || String(value).trim() === '' ? null : `${value}${spec.definition.unit ? ` ${spec.definition.unit}` : ''}`;
}

function checksForPart(checks: CompatibilityCheck[], key: PcPartKey) {
  return checks.filter((check) =>
    check.key.includes(key)
    || (key === 'mainboard' && check.key.includes('cpu-board'))
    || ((key === 'gpu' || key === 'psu') && check.key.includes('gpu-psu'))
    || (key === 'case' && check.key.startsWith('case-'))
    || (key === 'cooler' && check.key.includes('cooler'))
    || (key === 'ram' && check.key.includes('memory')),
  );
}

function getProductMatch(key: PcPartKey, product: ApiProduct, variant: ApiVariant, parts: Partial<Record<PcPartKey, PcPartSelection>>) {
  const checks = checksForPart(checkPcCompatibility({ ...parts, [key]: { product, variant } }), key);
  const errors = checks.filter((check) => check.status === 'error').length;
  const confirmed = checks.filter((check) => check.status === 'ok').length;
  return { suggested: errors === 0 && confirmed > 0, confirmed, errors };
}

function inlineProductSuggestions(key: PcPartKey, products: ApiProduct[], parts: Partial<Record<PcPartKey, PcPartSelection>>) {
  const evaluated = products.flatMap((product) => {
    if (parts[key]?.product.id === product.id) return [];
    const variants = activeVariants(product).filter((variant) => stockLabel(variant).label !== 'Tạm hết hàng');
    const best = variants
      .map((variant) => ({ variant, match: getProductMatch(key, product, variant, parts) }))
      .sort((left, right) => Number(right.match.suggested) - Number(left.match.suggested) || right.match.confirmed - left.match.confirmed)[0];
    return best ? [{ product, variant: best.variant, ...best.match }] : [];
  });
  const matched = evaluated.filter((item) => item.suggested).slice(0, 4).map((item) => ({ ...item, verified: true }));
  if (matched.length) return matched;
  if (evaluated.length && evaluated.every((item) => item.errors === 0 && item.confirmed === 0)) {
    return evaluated.slice(0, 4).map((item) => ({ ...item, verified: false }));
  }
  return [];
}

function activeVariants(product: ApiProduct) {
  return product.variants?.filter((variant) => variant.status === 'ACTIVE') ?? [];
}

function defaultVariant(product: ApiProduct) {
  const variants = activeVariants(product);
  return variants.find((variant) => variant.isDefault) ?? variants[0];
}

function variantLabel(variant: ApiVariant) {
  const options = variant.optionValues?.map((item) => `${item.value.option.name}: ${item.value.value}`).join(' · ');
  return options || variant.sku || 'Phiên bản mặc định';
}

function stockLabel(variant: ApiVariant) {
  if (variant.inventoryMode === 'ORDER_ON_REQUEST') return { label: 'Đặt theo yêu cầu', className: 'bg-amber-50 text-amber-800' };
  const quantity = variant.inventories?.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  return quantity > 0
    ? { label: 'Còn hàng', className: 'bg-emerald-50 text-emerald-700' }
    : { label: 'Tạm hết hàng', className: 'bg-slate-100 text-slate-500' };
}

function priceValue(variant: ApiVariant) {
  if (variant.pricingMode !== 'FIXED' || variant.price === null) return null;
  const price = Number(variant.price);
  return Number.isFinite(price) ? price : null;
}

function imageUrl(product: ApiProduct) {
  const image = product.images?.[0]?.storageKey;
  return image ? getMediaUrl(image) : null;
}

function checkIcon(status: CompatibilityCheck['status']) {
  if (status === 'ok') return <Check size={15} />;
  return <CircleAlert size={15} />;
}

function savedDate(value: string) {
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function PcBuilder() {
  const router = useRouter();
  const addItem = useCartStore((state) => state.addItem);
  const setCartOpen = useCartStore((state) => state.setIsOpen);
  const toggleSelectAll = useCartStore((state) => state.toggleSelectAll);
  const toggleSelectItem = useCartStore((state) => state.toggleSelectItem);
  const authUser = useAuthStore((state) => state.user);
  const [parts, setParts] = useState<Partial<Record<PcPartKey, PcPartSelection>>>({});
  const [activePart, setActivePart] = useState<PcPartKey | null>(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [products, setProducts] = useState<ApiProduct[]>([]);
  const [suggestionProducts, setSuggestionProducts] = useState<Partial<Record<PcPartKey, ApiProduct[]>>>({});
  const [expandedSuggestions, setExpandedSuggestions] = useState<Set<PcPartKey>>(() => new Set());
  const [loadedSuggestionParts, setLoadedSuggestionParts] = useState<Set<PcPartKey>>(() => new Set());
  const suggestionRefs = useRef(new Map<PcPartKey, HTMLElement>());
  const suggestionObserver = useRef<IntersectionObserver | null>(null);
  const requestedSuggestions = useRef(new Set<PcPartKey>());
  const [totalProducts, setTotalProducts] = useState(0);
  const [variantDrafts, setVariantDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [adding, setAdding] = useState(false);
  const [pendingPurchase, setPendingPurchase] = useState<'cart' | 'buy-now' | null>(null);
  const [quoteDialogOpen, setQuoteDialogOpen] = useState(false);
  const [quoteSubmitting, setQuoteSubmitting] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [quoteRequestId, setQuoteRequestId] = useState('');
  const [quoteName, setQuoteName] = useState('');
  const [quoteEmail, setQuoteEmail] = useState('');
  const [quotePhone, setQuotePhone] = useState('');
  const [quoteCompany, setQuoteCompany] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [savedDrafts, setSavedDrafts] = useState<PcBuilderDraft[]>([]);
  const [draftManagerOpen, setDraftManagerOpen] = useState(false);
  const [draftName, setDraftName] = useState('Cấu hình mới');
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [editingDraftName, setEditingDraftName] = useState('');
  const [restoringDraftId, setRestoringDraftId] = useState<string | null>(null);
  const [exportingDraftId, setExportingDraftId] = useState<string | null>(null);
  const [printData, setPrintData] = useState<{ name: string; parts: Partial<Record<PcPartKey, PcPartSelection>> } | null>(null);
  const [presetCategory, setPresetCategory] = useState<PcBuildCategory>('');
  const [selectedBudgetRangeId, setSelectedBudgetRangeId] = useState<string | null>(null);
  const [presetGroups, setPresetGroups] = useState<PcBuildGroup[]>([]);
  const [presetGroupsLoading, setPresetGroupsLoading] = useState(true);
  const [presets, setPresets] = useState<PcBuildPreset[]>([]);
  const [presetsLoading, setPresetsLoading] = useState(true);
  const [presetError, setPresetError] = useState('');
  const [loadingPresetId, setLoadingPresetId] = useState<string | null>(null);
  const optionalPartsRef = useRef<HTMLElement | null>(null);
  const [presetCarouselApi, setPresetCarouselApi] = useState<CarouselApi>();
  const categoryPresets = useMemo(() => presets.filter((preset) => preset.categoryId === presetCategory), [presets, presetCategory]);
  const selectedPresetGroup = presetGroups.find((group) => group.id === presetCategory);
  const budgetRangeOptions = useMemo(() => {
    const ranges = selectedPresetGroup?.budgetRanges ?? [];
    if (!ranges.length && !categoryPresets.some((preset) => preset.budgetRangeId)) return [];
    const options = ranges.map((range) => ({
      id: range.id,
      name: range.name,
      count: categoryPresets.filter((preset) => preset.budgetRangeId === range.id).length,
    }));
    const unassignedCount = categoryPresets.filter((preset) => !ranges.some((range) => range.id === preset.budgetRangeId)).length;
    if (unassignedCount) options.push({
      id: UNASSIGNED_BUDGET_RANGE_ID,
      name: selectedPresetGroup?.requiresBudget ? 'Chưa xếp mức giá' : 'Không gắn khoảng giá',
      count: unassignedCount,
    });
    return options;
  }, [categoryPresets, selectedPresetGroup]);
  const activeBudgetRange = budgetRangeOptions.find((range) => range.id === selectedBudgetRangeId)
    ?? budgetRangeOptions.find((range) => range.count > 0)
    ?? budgetRangeOptions[0];
  const visibleCategoryPresets = useMemo(() => {
    if (!activeBudgetRange) return categoryPresets;
    if (activeBudgetRange.id === UNASSIGNED_BUDGET_RANGE_ID) {
      const ranges = selectedPresetGroup?.budgetRanges ?? [];
      return categoryPresets.filter((preset) => !ranges.some((range) => range.id === preset.budgetRangeId));
    }
    return categoryPresets.filter((preset) => preset.budgetRangeId === activeBudgetRange.id);
  }, [activeBudgetRange, categoryPresets, selectedPresetGroup]);

  const partDefinition = PARTS.find((part) => part.key === activePart);
  const pickerSelection = activePart ? parts[activePart] : undefined;
  const selectedCount = REQUIRED_PARTS.filter((part) => parts[part.key]).length;
  const missingParts = REQUIRED_PARTS.filter((part) => !parts[part.key]);
  const selectedTotal = Object.values(parts).reduce((sum, part) => sum + (priceValue(part.variant) ?? 0), 0);
  const selectedVatAmount = Object.values(parts).reduce((sum, part) => sum + Math.round((priceValue(part.variant) ?? 0) * (part.product.vatRate ?? 10) / 100), 0);
  const contactItems = Object.values(parts).filter((part) => priceValue(part.variant) === null).length;
  const selectedParts = PARTS.filter((part) => parts[part.key]);
  const printParts = printData?.parts ?? parts;
  const printSelectedParts = PARTS.filter((part) => printParts[part.key]);
  const printSubtotal = Object.values(printParts).reduce((sum, part) => sum + (priceValue(part.variant) ?? 0), 0);
  const printVatAmount = Object.values(printParts).reduce((sum, part) => sum + Math.round((priceValue(part.variant) ?? 0) * (part.product.vatRate ?? 10) / 100), 0);
  const printContactItems = Object.values(printParts).filter((part) => priceValue(part.variant) === null).length;
  const checks = useMemo(() => checkPcCompatibility(parts), [parts]);
  const errors = checks.filter((item) => item.status === 'error');
  const warnings = checks.filter((item) => item.status === 'warning');
  const compatibilityConcerns = checks.filter((item) => item.status !== 'ok');
  const requiredReady = missingParts.length === 0;
  const missingOptionalParts = OPTIONAL_PARTS.filter((part) => !parts[part.key]);
  const productSuggestions = useMemo(() => {
    if (!activePart) return [];
    return products.flatMap((product) => {
      const variants = activeVariants(product);
      const manualVariantId = variantDrafts[product.id] ?? (parts[activePart]?.product.id === product.id ? parts[activePart]?.variant.id : undefined);
      const candidates = manualVariantId ? variants.filter((variant) => variant.id === manualVariantId) : variants;
      const best = candidates
        .filter((variant) => stockLabel(variant).label !== 'Tạm hết hàng')
        .map((variant) => ({ variant, match: getProductMatch(activePart, product, variant, parts) }))
        .filter(({ match }) => match.suggested)
        .sort((left, right) => right.match.confirmed - left.match.confirmed)[0];
      return best ? [{ product, variant: best.variant, confirmed: best.match.confirmed }] : [];
    }).sort((left, right) => right.confirmed - left.confirmed).slice(0, 3);
  }, [activePart, parts, products, variantDrafts]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.flatMap((entry) => {
        if (!entry.isIntersecting) return [];
        const key = [...suggestionRefs.current].find(([, element]) => element === entry.target)?.[0];
        if (!key) return [];
        observer.unobserve(entry.target);
        return [key];
      });
      if (visible.length) setLoadedSuggestionParts((current) => new Set([...current, ...visible]));
    }, { rootMargin: '160px 0px' });
    suggestionObserver.current = observer;
    for (const element of suggestionRefs.current.values()) observer.observe(element);
    return () => { observer.disconnect(); suggestionObserver.current = null; };
  }, []);

  useEffect(() => {
    for (const key of loadedSuggestionParts) {
      if (requestedSuggestions.current.has(key)) continue;
      requestedSuggestions.current.add(key);
      const type = PARTS.find((part) => part.key === key)!.type;
      const params = new URLSearchParams({ productType: type, page: '1', limit: '24', sort: 'newest' });
      browserApi<ProductListResponse>(`/catalog/products?${params}`, { skipAuth: true, preserveMeta: true, cache: 'no-store' })
        .then((result) => setSuggestionProducts((current) => ({ ...current, [key]: result.data })))
        .catch(() => setSuggestionProducts((current) => ({ ...current, [key]: [] })));
    }
  }, [loadedSuggestionParts]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      try {
        setSavedDrafts(parsePcBuilderDrafts(window.localStorage.getItem(PC_BUILDER_DRAFTS_KEY)));
      } catch {
        setSavedDrafts([]);
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    getPcBuildGroups().then((groups) => {
      if (!active) return;
      setPresetGroups(groups);
    }).catch((error: Error) => { if (active) setPresetError(error.message || 'Không tải được nhóm cấu hình mẫu.'); })
      .finally(() => { if (active) setPresetGroupsLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setPresetError('');
    getPcBuildPresets()
      .then((items) => { if (active) setPresets(items); })
      .catch((error: Error) => { if (active) setPresetError(error.message || 'Không tải được cấu hình mẫu.'); })
      .finally(() => { if (active) setPresetsLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (presetCategory || presetsLoading || !presetGroups.length) return;
    const counts = new Map(presetGroups.map(({ id }) => [id, 0]));
    for (const preset of presets) counts.set(preset.categoryId, (counts.get(preset.categoryId) ?? 0) + 1);
    setPresetCategory(presetGroups.reduce((best, group) =>
      (counts.get(group.id) ?? 0) > (counts.get(best.id) ?? 0) ? group : best,
    ).id);
  }, [presetCategory, presetGroups, presets, presetsLoading]);

  useEffect(() => { presetCarouselApi?.scrollTo(0); }, [presetCarouselApi, presetCategory, activeBudgetRange?.id]);

  const persistDrafts = useCallback((next: PcBuilderDraft[]) => {
    try {
      window.localStorage.setItem(PC_BUILDER_DRAFTS_KEY, JSON.stringify(next));
      setSavedDrafts(next);
      return true;
    } catch {
      toast.error('Không thể lưu cấu hình trên thiết bị này. Hãy kiểm tra dung lượng lưu trữ của trình duyệt.');
      return false;
    }
  }, []);

  useEffect(() => {
    if (!activePart) return;
    let current = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setLoadError('');
      const params = new URLSearchParams({ productType: PARTS.find((item) => item.key === activePart)!.type, page: String(page), limit: '100' });
      if (query.trim()) params.set('q', query.trim());
      browserApi<ProductListResponse>(`/catalog/products?${params}`, { skipAuth: true, preserveMeta: true, cache: 'no-store' })
        .then((result) => {
          if (!current) return;
          setProducts((existing) => page > 1 ? [...existing, ...result.data] : result.data);
          setTotalProducts(result.meta.total);
        })
        .catch((error: unknown) => {
          if (current) setLoadError(error instanceof Error ? error.message : 'Không tải được danh sách linh kiện.');
        })
        .finally(() => { if (current) setLoading(false); });
    }, 250);
    return () => { current = false; window.clearTimeout(timer); };
  }, [activePart, page, query, retryKey]);

  useEffect(() => {
    if (!activePart) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setActivePart(null); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePart]);

  const openPicker = useCallback((key: PcPartKey) => {
    setProducts([]);
    setTotalProducts(0);
    setLoadError('');
    setPage(1);
    setRetryKey((current) => current + 1);
    setActivePart(key);
  }, []);

  const saveCurrentDraft = () => {
    if (!Object.keys(parts).length) {
      toast.info('Hãy chọn ít nhất một linh kiện trước khi lưu nháp.');
      return;
    }
    if (savedDrafts.length >= MAX_PC_BUILDER_DRAFTS) {
      toast.info('Bạn đã lưu đủ 3 cấu hình. Hãy xóa một cấu hình cũ để lưu thêm.');
      return;
    }
    const name = draftName.trim();
    if (!name) return;
    const draftParts: PcBuilderDraft['parts'] = {};
    for (const [key, selection] of Object.entries(parts) as [PcPartKey, PcPartSelection][]) {
      draftParts[key] = { slug: selection.product.slug, variantId: selection.variant.id };
    }
    const next = [...savedDrafts, {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      savedAt: new Date().toISOString(),
      parts: draftParts,
    }];
    if (persistDrafts(next)) {
      setDraftName(`Cấu hình ${next.length + 1}`);
      toast.success('Đã lưu bản nháp trên thiết bị này.');
    }
  };

  const restoreDraft = async (draft: PcBuilderDraft) => {
    setRestoringDraftId(draft.id);
    const refs = Object.entries(draft.parts) as [PcPartKey, { slug: string; variantId: string }][];
    const restored: Partial<Record<PcPartKey, PcPartSelection>> = {};
    const unavailable: string[] = [];
    await Promise.all(refs.map(async ([key, ref]) => {
      try {
        const response = await browserApi<{ data?: ApiProduct } | ApiProduct>(`/catalog/products/${encodeURIComponent(ref.slug)}`, { skipAuth: true, cache: 'no-store' });
        const product = 'data' in response && response.data ? response.data : response as ApiProduct;
        const variant = activeVariants(product).find((item) => item.id === ref.variantId);
        if (!variant) {
          unavailable.push(PARTS.find((part) => part.key === key)?.short ?? key);
          return;
        }
        restored[key] = { product, variant };
      } catch {
        unavailable.push(PARTS.find((part) => part.key === key)?.short ?? key);
      }
    }));
    setRestoringDraftId(null);
    if (!Object.keys(restored).length) {
      toast.error('Không thể tải các linh kiện trong bản nháp. Sản phẩm có thể đã ngừng kinh doanh.');
      return;
    }
    setParts(restored);
    setDraftManagerOpen(false);
    if (unavailable.length) toast.info(`Đã mở cấu hình; cần chọn lại linh kiện: ${unavailable.join(', ')}. Giá và tồn kho đã được cập nhật.`);
    else toast.success('Đã mở cấu hình với giá và tồn kho mới nhất.');
  };

  const exportDraftPdf = async (draft: PcBuilderDraft) => {
    setExportingDraftId(draft.id);
    const refs = Object.entries(draft.parts) as [PcPartKey, { slug: string; variantId: string }][];
    const restored: Partial<Record<PcPartKey, PcPartSelection>> = {};
    const unavailable: string[] = [];
    await Promise.all(refs.map(async ([key, ref]) => {
      try {
        const response = await browserApi<{ data?: ApiProduct } | ApiProduct>(`/catalog/products/${encodeURIComponent(ref.slug)}`, { skipAuth: true, cache: 'no-store' });
        const product = 'data' in response && response.data ? response.data : response as ApiProduct;
        const variant = activeVariants(product).find((item) => item.id === ref.variantId);
        if (variant) restored[key] = { product, variant };
        else unavailable.push(PARTS.find((part) => part.key === key)?.short ?? key);
      } catch {
        unavailable.push(PARTS.find((part) => part.key === key)?.short ?? key);
      }
    }));
    setExportingDraftId(null);
    if (unavailable.length) {
      toast.error(`Không thể xuất PDF vì linh kiện ${unavailable.join(', ')} không còn khả dụng. Hãy mở cấu hình và cập nhật bản nháp.`);
      return;
    }
    setPrintData({ name: draft.name, parts: restored });
  };

  useEffect(() => {
    if (!printData) return;
    const afterPrint = () => setPrintData(null);
    window.addEventListener('afterprint', afterPrint, { once: true });
    const timer = window.setTimeout(() => window.print(), 100);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', afterPrint);
    };
  }, [printData]);

  const loadPreset = async (preset: PcBuildPreset, buyNow = false) => {
    if (!preset.usable || loadingPresetId) return;
    if (!buyNow && Object.keys(parts).length && !window.confirm('Tải cấu hình mẫu sẽ thay thế các linh kiện đang chọn. Bạn muốn tiếp tục?')) return;
    setLoadingPresetId(preset.id);
    const restored: Partial<Record<PcPartKey, PcPartSelection>> = {};
    const unavailable: string[] = [];
    await Promise.all(preset.items.filter((item) => item.valid).map(async (item) => {
      try {
        const response = await browserApi<{ data?: ApiProduct } | ApiProduct>(`/catalog/products/${encodeURIComponent(item.productSlug)}`, { skipAuth: true, cache: 'no-store' });
        const product = 'data' in response && response.data ? response.data : response as ApiProduct;
        const variant = activeVariants(product).find((candidate) => candidate.id === item.variantId);
        if (variant) restored[item.partKey.toLowerCase() as PcPartKey] = { product, variant };
        else unavailable.push(item.productName);
      } catch { unavailable.push(item.productName); }
    }));
    if (!REQUIRED_PARTS.every((part) => restored[part.key])) {
      setLoadingPresetId(null);
      toast.error(`Không thể tải đủ linh kiện của cấu hình “${preset.name}”. Vui lòng chọn cấu hình khác.`);
      return;
    }
    if (buyNow) {
      if (checkPcCompatibility(restored).some((item) => item.status !== 'ok')) {
        setParts(restored);
        setLoadingPresetId(null);
        setPendingPurchase('buy-now');
        return;
      }
      try { await addBuildToCart(true, restored, { id: createUuid(), name: preset.name }); }
      finally { setLoadingPresetId(null); }
      return;
    }
    setParts(restored);
    setLoadingPresetId(null);
    document.querySelector('[aria-label="Linh kiện trong cấu hình"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (unavailable.length) toast.info(`Đã mở cấu hình; một số linh kiện cần chọn lại: ${unavailable.join(', ')}.`);
    else toast.success(`Đã tải cấu hình “${preset.name}”. Giá và tồn kho được cập nhật mới nhất.`);
  };

  const renameDraft = (draft: PcBuilderDraft) => {
    const name = editingDraftName.trim();
    if (!name) return;
    persistDrafts(savedDrafts.map((item) => item.id === draft.id ? { ...item, name } : item));
    setEditingDraftId(null);
  };

  const selectPart = (key: PcPartKey, product: ApiProduct, variantId?: string) => {
    const variant = activeVariants(product).find((item) => item.id === variantId) ?? defaultVariant(product);
    if (!variant) return;
    setParts((current) => ({ ...current, [key]: { product, variant } }));
    setActivePart(null);
  };

  const addBuildToCart = async (buyNow = false, sourceParts: Partial<Record<PcPartKey, PcPartSelection>> = parts, pcBuild = { id: createUuid(), name: 'Cấu hình PC tự chọn' }) => {
    const selected = PARTS.map((part) => sourceParts[part.key]).filter((part): part is PcPartSelection => Boolean(part));
    if (!REQUIRED_PARTS.every((part) => sourceParts[part.key]) || selected.some((part) => priceValue(part.variant) === null) || adding) return;
    setAdding(true);
    let added = 0;
    try {
      for (const part of selected) {
        const cartProduct: CartProduct = {
          id: part.product.id,
          variantId: part.variant.id,
          name: part.product.name,
          slug: part.product.slug,
          imageUrl: imageUrl(part.product),
          price: priceValue(part.variant),
          sku: part.variant.sku,
          variantName: variantLabel(part.variant),
        };
        const result = await addItem(cartProduct, 1, { pcBuild });
        if (!result.success) break;
        added += 1;
      }
      if (added === selected.length && buyNow) {
        await toggleSelectAll(false);
        const buildLineIds = selected.map((part) => useCartStore.getState().items.find((item) => item.product.variantId === part.variant.id && item.pcBuild?.id === pcBuild.id)?.lineId).filter((lineId): lineId is string => Boolean(lineId));
        for (const lineId of buildLineIds) await toggleSelectItem(lineId, true);
        const cart = useCartStore.getState();
        const selectedIds = cart.items.filter((item) => item.selected !== false).map((item) => item.lineId);
        if (cart.syncStatus !== 'ready' || buildLineIds.length !== selected.length || buildLineIds.some((id) => !selectedIds.includes(id)) || selectedIds.some((id) => !buildLineIds.includes(id))) {
          toast.error('Chưa thể chọn đúng cấu hình để thanh toán. Vui lòng kiểm tra lại giỏ hàng.');
          router.push('/gio-hang/');
        } else {
          router.push('/thanh-toan/');
        }
      } else if (added === selected.length) toast.success(`Đã thêm ${added} linh kiện vào giỏ hàng.`);
      else if (added > 0) toast.error(`Đã thêm ${added}/${selected.length} linh kiện. Hãy kiểm tra giỏ hàng trước khi thanh toán.`);
      if (added && (!buyNow || added < selected.length)) setCartOpen(true);
    } finally {
      setAdding(false);
    }
  };

  const requestBuildPurchase = (buyNow: boolean) => {
    if (!requiredReady || contactItems || adding) return;
    if (compatibilityConcerns.length) {
      setPendingPurchase(buyNow ? 'buy-now' : 'cart');
      return;
    }
    void addBuildToCart(buyNow);
  };

  const openQuoteRequest = () => {
    setQuoteName(authUser?.fullName ?? '');
    setQuoteEmail(authUser?.email ?? '');
    setQuotePhone(authUser?.phone ?? '');
    setQuoteCompany('');
    setQuoteError('');
    setQuoteRequestId('');
    setQuoteDialogOpen(true);
  };

  const submitQuoteRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!requiredReady || !contactItems || quoteSubmitting) return;
    const configuration = selectedParts.map((part) => {
      const selection = parts[part.key]!;
      const price = priceValue(selection.variant);
      return `${part.short}: ${selection.product.name.slice(0, 70)} | ${variantLabel(selection.variant).slice(0, 40)} | SKU ${(selection.variant.sku || '—').slice(0, 32)} | SL 1 | ${price === null ? 'Cần báo giá' : `${formatPrice(price)} chưa VAT`}`;
    });
    const needs = [
      'Yêu cầu báo giá cấu hình PC',
      ...configuration,
      `Tạm tính các linh kiện đã có giá (chưa VAT): ${formatPrice(selectedTotal)}.`,
      `Cần báo giá: ${selectedParts.filter((part) => priceValue(parts[part.key]!.variant) === null).map((part) => part.short).join(', ')}.`,
      `Tương thích: ${compatibilityConcerns.length ? `${compatibilityConcerns.length} điểm cần Admin rà soát.` : 'Không có cảnh báo hiện tại.'}`,
      'Đây là yêu cầu tư vấn, chưa phải đơn hàng; chưa giữ hàng và chưa thanh toán.',
    ].join('\n');
    setQuoteSubmitting(true);
    setQuoteError('');
    try {
      const response = await browserApi<{ accepted: boolean; requestId: string }>('/mail/consultation', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          name: quoteName,
          email: quoteEmail,
          phone: quotePhone,
          company: quoteCompany || undefined,
          serviceSlug: 'other',
          serviceName: 'Báo giá cấu hình PC',
          needs,
        }),
      });
      setQuoteRequestId(response.requestId);
    } catch (error) {
      setQuoteError(error instanceof Error ? error.message : 'Chưa gửi được yêu cầu báo giá. Vui lòng thử lại.');
    } finally {
      setQuoteSubmitting(false);
    }
  };

  const showOptionalParts = () => optionalPartsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const renderProductCard = (product: ApiProduct, recommendedVariant?: ApiVariant) => {
    if (!activePart || !partDefinition) return null;
    const PartIcon = partDefinition.icon;
    const variants = activeVariants(product);
    const initialVariant = defaultVariant(product);
    if (!initialVariant) return null;
    const selectedVariant = variants.find((variant) => variant.id === variantDrafts[product.id])
      ?? (parts[activePart]?.product.id === product.id ? parts[activePart]?.variant : recommendedVariant)
      ?? initialVariant;
    const stock = stockLabel(selectedVariant);
    return <article key={product.id} className={`flex min-w-0 gap-2 rounded-[2px] border bg-white p-2 transition hover:border-vnx-primary sm:gap-3 sm:p-4 ${recommendedVariant ? 'border-blue-300 ring-1 ring-blue-100' : 'border-slate-200'}`}>
      <Link href={`/${product.slug}/`} target="_blank" aria-label={`Xem ${product.name} trong tab mới`} className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[2px] border border-slate-100 bg-slate-50 sm:h-24 sm:w-24">{imageUrl(product) ? <Image src={imageUrl(product)!} alt="" fill unoptimized sizes="96px" className="object-contain p-2" /> : <div className={`grid h-full place-items-center ${partDefinition.iconTone}`}><PartIcon size={26} strokeWidth={1.7} aria-hidden="true" /></div>}</Link>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">{recommendedVariant && <span className="inline-flex items-center gap-1 bg-blue-50 px-1.5 py-0.5 text-xs font-bold text-blue-800"><Check size={11} /> Khớp thông số</span>}</div>
        <Link href={`/${product.slug}/`} target="_blank" className="mt-1 line-clamp-2 text-xs font-bold leading-4 text-slate-900 hover:text-vnx-primary sm:text-sm sm:leading-5">{product.name}</Link>
        <p className="mt-1 truncate text-xs text-slate-500">{product.brand?.name ?? 'PNTECH'}{selectedVariant.sku ? ` · ${selectedVariant.sku}` : ''}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">{SPEC_HIGHLIGHTS[activePart].map((key) => { const value = getSpec(product, selectedVariant, key); return value ? <span key={key} className="max-w-full truncate rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">{value}</span> : null; })}</div>
        {variants.length > 1 && <label className="mt-1.5 block sm:mt-2"><span className="sr-only">Phiên bản của {product.name}</span><select value={selectedVariant.id} onChange={(event) => setVariantDrafts((current) => ({ ...current, [product.id]: event.target.value }))} className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 outline-none focus:border-vnx-primary sm:h-9"><option value={initialVariant.id}>{variantLabel(initialVariant)}</option>{variants.filter((variant) => variant.id !== initialVariant.id).map((variant) => <option key={variant.id} value={variant.id}>{variantLabel(variant)}</option>)}</select></label>}
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 sm:mt-2"><div><p className="text-xs font-black text-red-600 sm:text-sm">{priceValue(selectedVariant) === null ? 'Liên hệ' : formatPrice(priceValue(selectedVariant)!)}</p><span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${stock.className}`}>{stock.label}</span></div><button type="button" disabled={stock.label === 'Tạm hết hàng'} onClick={() => selectPart(activePart, product, selectedVariant.id)} className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-[2px] bg-vnx-primary px-2.5 text-xs font-bold text-white transition hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:bg-slate-300 sm:h-9 sm:gap-1.5 sm:px-3"><Plus size={14} /> Chọn</button></div>
      </div>
    </article>;
  };

  const picker = activePart && partDefinition ? (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px] sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) setActivePart(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="pc-picker-title" className="flex h-[min(88dvh,760px)] w-full max-w-5xl flex-col overflow-hidden rounded-[4px] bg-white shadow-2xl sm:h-[min(86vh,820px)] sm:rounded-[2px]">
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-3 py-3 sm:gap-4 sm:px-7 sm:py-4"><div className="flex min-w-0 items-start gap-2.5 sm:gap-3"><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br ring-1 sm:h-11 sm:w-11 sm:rounded-xl ${partDefinition.iconTile} ${partDefinition.iconTone}`}><partDefinition.icon size={19} strokeWidth={1.8} aria-hidden="true" /></span><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-vnx-primary sm:text-xs sm:tracking-[0.16em]">Chọn linh kiện</p><h2 id="pc-picker-title" className="mt-0.5 text-lg font-bold text-vnx-navy sm:mt-1 sm:text-2xl">{partDefinition.title}</h2><p className="mt-0.5 text-xs text-slate-500 sm:mt-1 sm:text-sm">Xem giá, phiên bản và tình trạng trước khi chọn.</p></div></div><button type="button" onClick={() => setActivePart(null)} aria-label="Đóng danh sách linh kiện" className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-[2px] text-slate-500 hover:bg-slate-100 hover:text-slate-900 sm:h-10 sm:w-10"><X size={18} /></button></header>
        <div className="border-b border-slate-100 px-3 py-2.5 sm:px-7 sm:py-3"><label className="relative block"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} /><input autoFocus aria-label={`Tìm ${partDefinition.title}`} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); setProducts([]); }} placeholder={`Tìm ${partDefinition.short.toLowerCase()} theo tên, thương hiệu hoặc mã sản phẩm`} className="h-10 w-full rounded-[2px] border border-slate-300 bg-white pl-9 pr-3 text-xs outline-none transition focus:border-vnx-primary focus:ring-2 focus:ring-vnx-primary/15 sm:h-11 sm:pl-10 sm:pr-4 sm:text-sm" /></label></div>
        <div className="min-h-0 flex-1 overflow-y-auto bg-slate-50/70 p-3 sm:p-6">
          {pickerSelection && <div className="mb-3 flex min-w-0 items-center gap-2.5 border border-blue-200 bg-blue-50/70 p-2.5">
            <span className="relative h-12 w-12 shrink-0 overflow-hidden border border-blue-100 bg-white">{imageUrl(pickerSelection.product) ? <Image src={imageUrl(pickerSelection.product)!} alt="" fill unoptimized sizes="48px" className="object-contain p-1" /> : <span className={`grid h-full place-items-center ${partDefinition.iconTone}`}><partDefinition.icon size={20} aria-hidden="true" /></span>}</span>
            <div className="min-w-0 flex-1"><span className="text-[10px] font-bold uppercase tracking-wide text-vnx-primary">Đang chọn</span><p className="line-clamp-2 text-xs font-semibold leading-4 text-slate-800 sm:text-sm">{pickerSelection.product.name}</p><p className="truncate text-[11px] text-slate-500">{variantLabel(pickerSelection.variant)} · {pickerSelection.variant.sku || 'Không có SKU'}</p></div>
            <span className="shrink-0 text-xs font-bold text-red-600 sm:text-sm">{priceValue(pickerSelection.variant) === null ? 'Liên hệ' : formatPrice(priceValue(pickerSelection.variant)!)}</span>
          </div>}
          {loadError ? <div role="alert" className="rounded-[2px] border border-red-200 bg-red-50 p-4 text-sm text-red-700">{loadError} <button type="button" onClick={() => setRetryKey((value) => value + 1)} className="ml-2 font-bold underline">Thử lại</button></div> : null}
          {!products.length && loading ? <div aria-busy="true" className="grid gap-3 sm:grid-cols-2">{Array.from({length:4},(_,index)=><div key={index} className="h-36 animate-pulse rounded-[4px] border border-[#e2e8df] bg-[#f1f4ee]" />)}</div> : null}
          {!loading && !loadError && !products.length ? <div className="rounded-[2px] border border-dashed border-slate-300 bg-white px-5 py-12 text-center"><p className="font-bold text-slate-800">Chưa tìm thấy linh kiện phù hợp</p><p className="mt-1 text-sm text-slate-500">Thử từ khóa ngắn hơn hoặc kiểm tra lại tên/mã sản phẩm.</p></div> : null}
          {productSuggestions.length ? <section aria-labelledby="pc-product-suggestions" className="mb-6">
            <div className="mb-3"><h3 id="pc-product-suggestions" className="text-sm font-bold text-vnx-navy">Gợi ý sản phẩm</h3><p className="mt-1 text-xs text-slate-500">Xếp theo thông số phù hợp với cấu hình hiện tại.</p></div>
            <div className="grid gap-3 sm:grid-cols-2">{productSuggestions.map(({ product, variant }) => renderProductCard(product, variant))}</div>
          </section> : <div className="mb-5 border border-dashed border-slate-300 bg-white px-4 py-3 text-xs leading-5 text-slate-600">Chưa đủ linh kiện hoặc thông số để gợi ý sản phẩm tương thích. Danh sách bên dưới vẫn hiển thị đầy đủ sản phẩm để bạn chọn.</div>}
          <section aria-labelledby="pc-product-list-heading">
            <h3 id="pc-product-list-heading" className="mb-3 text-sm font-bold text-vnx-navy">{productSuggestions.length ? 'Tất cả sản phẩm' : 'Danh sách linh kiện'}</h3>
            <div className="grid gap-3 sm:grid-cols-2">{products.filter((product) => !productSuggestions.some((item) => item.product.id === product.id)).map((product) => renderProductCard(product))}</div>
          </section>
          {products.length < totalProducts && <div className="flex justify-center py-5"><button type="button" disabled={loading} onClick={() => setPage((value) => value + 1)} className="h-10 rounded-[2px] border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 hover:border-vnx-primary hover:text-vnx-primary disabled:opacity-50">{loading ? 'Đang tải…' : `Xem thêm (${products.length}/${totalProducts})`}</button></div>}
        </div>
      </section>
    </div>
  ) : null;

  const renderPartCard = (part: (typeof PARTS)[number]) => {
    const selected = parts[part.key];
    const Icon = part.icon;
    const step = part.required
      ? REQUIRED_PARTS.findIndex((item) => item.key === part.key) + 1
      : REQUIRED_PARTS.length + OPTIONAL_PARTS.findIndex((item) => item.key === part.key) + 1;
    const partChecks = checks.filter((check) =>
      check.key.includes(part.key)
      || (part.key === 'mainboard' && check.key.includes('cpu-board'))
      || (part.key === 'gpu' && check.key.includes('gpu-psu'))
      || (part.key === 'psu' && check.key.includes('gpu-psu'))
      || (part.key === 'case' && check.key.startsWith('case-'))
      || (part.key === 'cooler' && check.key.includes('cooler'))
      || (part.key === 'ram' && check.key.includes('memory')),
    );
  const hasError = partChecks.some((check) => check.status === 'error');
  const isNext = part.required && missingParts[0]?.key === part.key;
  const stock = selected ? stockLabel(selected.variant) : null;
  const partSuggestions = inlineProductSuggestions(part.key, suggestionProducts[part.key] ?? [], parts);
  const suggestionsLoading = loadedSuggestionParts.has(part.key) && suggestionProducts[part.key] === undefined;
  const currentImage = selected ? imageUrl(selected.product) ?? part.image : part.image;

    return <article key={part.key} ref={(node) => {
      if (node) {
        suggestionRefs.current.set(part.key, node);
        suggestionObserver.current?.observe(node);
      } else {
        const previous = suggestionRefs.current.get(part.key);
        if (previous) suggestionObserver.current?.unobserve(previous);
        suggestionRefs.current.delete(part.key);
      }
    }} className={`relative grid grid-cols-[72px_minmax(0,1fr)] gap-x-2 gap-y-1.5 rounded-[4px] border border-slate-200 px-3 py-4 shadow-sm transition-colors sm:grid-cols-[88px_minmax(0,1fr)] sm:gap-x-3 sm:gap-y-2 sm:px-4 sm:py-5 md:grid-cols-[88px_minmax(0,1fr)_auto] md:items-center ${hasError ? 'bg-red-50/40' : selected ? 'bg-emerald-50/20' : isNext ? 'bg-blue-50/40' : !part.required ? 'border-blue-200 bg-white' : 'bg-white hover:bg-slate-50'}`}>
      <span aria-label={`${part.required ? 'Linh kiện bắt buộc' : 'Linh kiện tùy chọn'} số ${step}`} className={`pointer-events-none absolute left-0 top-0 z-10 flex h-5 w-7 items-center justify-center text-[10px] font-bold leading-none tabular-nums text-white ${isNext ? 'bg-vnx-primary' : selected ? 'bg-emerald-600' : part.required ? 'bg-slate-500' : 'bg-blue-600'}`}>{String(step).padStart(2, '0')}</span>
      <span className={`relative mt-2 grid h-[72px] w-[72px] place-items-center overflow-hidden border border-slate-200 bg-white sm:h-[88px] sm:w-[88px] ${selected ? 'border-emerald-200' : isNext ? 'border-blue-200' : ''}`}><Image src={currentImage} alt={selected ? selected.product.name : `${part.title} minh họa`} fill unoptimized sizes="(min-width: 768px) 88px, 72px" className="object-contain p-1" /></span>
      <div className="mt-2 flex min-h-[72px] min-w-0 flex-col justify-between sm:min-h-[88px]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><h3 className="min-w-0 flex-1 text-sm font-bold leading-5 text-vnx-navy sm:text-base">{selected ? <Link href={`/${selected.product.slug}/`} target="_blank" className="line-clamp-2 hover:text-vnx-primary">{selected.product.name}</Link> : part.title}</h3><span className={`inline-flex shrink-0 items-center gap-1 px-2 py-0.5 text-xs font-semibold ${selected ? 'bg-emerald-50 text-emerald-700' : hasError ? 'bg-red-50 text-red-700' : isNext ? 'bg-blue-50 text-blue-800' : !part.required ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'}`}>{selected ? <><Check size={14} /> Đã chọn</> : isNext ? 'Chọn tiếp theo' : part.required ? 'Chưa chọn' : 'Nâng cấp tùy chọn'}</span></div>
        {selected && <div className="mt-auto min-w-0 pt-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"><span className="text-slate-500">{variantLabel(selected.variant)}</span><span className="font-bold text-red-600">{priceValue(selected.variant) === null ? 'Liên hệ' : formatPrice(priceValue(selected.variant)!)}</span><span className={`px-1.5 py-0.5 font-semibold ${stock?.className}`}>{stock?.label}</span></div>
        </div>}
        {!selected && (partSuggestions.length > 0 || suggestionsLoading) && <div className="mt-auto grid grid-cols-2 gap-1.5 pt-1">
          <button type="button" aria-expanded={expandedSuggestions.has(part.key)} onClick={() => setExpandedSuggestions((current) => { const next = new Set(current); if (next.has(part.key)) next.delete(part.key); else next.add(part.key); return next; })} className="inline-flex h-9 min-w-0 cursor-pointer items-center justify-center gap-1 rounded border border-blue-200 bg-blue-50/70 px-1.5 text-xs font-semibold text-vnx-primary transition-colors hover:border-vnx-primary hover:bg-[#edf7dc]">
            {suggestionsLoading ? 'Xem gợi ý' : expandedSuggestions.has(part.key) ? 'Ẩn gợi ý' : `Xem gợi ý (${partSuggestions.length})`} <ChevronDown size={14} className={`shrink-0 transition-transform ${expandedSuggestions.has(part.key) ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => openPicker(part.key)} className="inline-flex h-9 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-[2px] bg-vnx-primary px-1.5 text-xs font-bold text-white transition-colors hover:bg-vnx-primary-hover"><Plus size={13} aria-hidden="true" /> Xem thêm</button>
        </div>}
        {!selected && partSuggestions.length === 0 && !suggestionsLoading && <button type="button" aria-label={`Xem thêm ${part.title}`} onClick={() => openPicker(part.key)} className="mt-auto inline-flex h-9 w-[104px] shrink-0 cursor-pointer items-center justify-center gap-1 self-end rounded-[2px] bg-vnx-primary text-xs font-bold text-white shadow-sm transition-colors hover:bg-vnx-primary-hover"><Plus size={14} aria-hidden="true" /> Xem thêm</button>}
      </div>
      {!selected && <>
        {part.key === 'gpu' && <p className="col-span-full border-l-2 border-vnx-primary bg-blue-50 px-3 py-1.5 text-xs leading-5 text-slate-700 sm:text-sm"><strong className="text-vnx-navy">Chơi game, thiết kế 3D hoặc dựng video?</strong> VGA rời giúp tăng khả năng xử lý đồ họa. Xem các lựa chọn phù hợp bên dưới.</p>}
        {part.key === 'cooler' && <p className="col-span-full border-l-2 border-vnx-primary bg-blue-50 px-3 py-1.5 text-xs leading-5 text-slate-700 sm:text-sm"><strong className="text-vnx-navy">Muốn máy mát và êm hơn khi tải nặng?</strong> Chọn tản nhiệt phù hợp với CPU và không gian case.</p>}
        {part.key === 'hdd' && <p className="col-span-full border-l-2 border-vnx-primary bg-blue-50 px-3 py-1.5 text-xs leading-5 text-slate-700 sm:text-sm"><strong className="text-vnx-navy">Cần thêm chỗ lưu trữ?</strong> HDD phù hợp để lưu nhiều tài liệu, ảnh và video với chi phí hợp lý.</p>}
        {part.key === 'monitor' && <p className="col-span-full border-l-2 border-vnx-primary bg-blue-50 px-3 py-1.5 text-xs leading-5 text-slate-700 sm:text-sm"><strong className="text-vnx-navy">Bạn chưa có màn hình?</strong> Chọn màn hình theo nhu cầu làm việc, học tập hoặc giải trí.</p>}
        {part.key === 'keyboardMouse' && <p className="col-span-full border-l-2 border-vnx-primary bg-blue-50 px-3 py-1.5 text-xs leading-5 text-slate-700 sm:text-sm"><strong className="text-vnx-navy">Hoàn thiện góc máy của bạn.</strong> Chọn bàn phím và chuột phù hợp để bắt đầu sử dụng ngay.</p>}
        {part.key === 'windows' && <p className="col-span-full border-l-2 border-vnx-primary bg-blue-50 px-3 py-1.5 text-xs leading-5 text-slate-700 sm:text-sm"><strong className="text-vnx-navy">Cần hệ điều hành bản quyền?</strong> Thêm giấy phép Windows để sử dụng các tính năng và cập nhật chính thức.</p>}
      </>}
      {!selected && expandedSuggestions.has(part.key) && (suggestionsLoading || partSuggestions.length > 0) && <section aria-label={`Sản phẩm gợi ý cho ${part.short}`} aria-busy={suggestionsLoading} className="col-span-full min-w-0">
        <div aria-busy={suggestionsLoading} className="grid grid-cols-2 gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {suggestionsLoading ? Array.from({ length: 4 }, (_, index) => <div key={`suggestion-skeleton-${index}`} aria-hidden="true" className="flex min-w-0 animate-pulse flex-col rounded-[4px] border border-[#e2e8df] bg-white p-2 sm:p-3"><div className="mb-1.5 h-12 rounded-[3px] bg-[#f1f4ee] sm:mb-2 sm:h-16" /><div className="h-9 rounded-[3px] bg-[#f1f4ee] sm:h-10" /><div className="mt-1 h-4 w-4/5 rounded-[3px] bg-[#f1f4ee]" /><div className="mt-0.5 h-5 w-2/3 rounded-[3px] bg-[#f1f4ee]" /><div className="mt-0.5 h-3 w-1/2 rounded-[3px] bg-[#f1f4ee]" /><div className="mt-2 h-8 rounded-[4px] bg-[#edf7dc] sm:h-9" /></div>) : partSuggestions.map(({ product, variant, verified }) => <div key={product.id} className="flex min-w-0 flex-col border border-slate-200 bg-white p-2 sm:p-3">
            <div className="relative mb-1.5 h-12 w-full bg-slate-50 sm:mb-2 sm:h-16">{imageUrl(product) ? <Image src={imageUrl(product)!} alt="" fill unoptimized sizes="(min-width: 1280px) 220px, 50vw" className="object-contain p-1" /> : <span className="grid h-full place-items-center text-slate-400"><Icon size={22} aria-hidden="true" /></span>}</div>
            <Link href={`/${product.slug}/`} target="_blank" title={product.name} className="line-clamp-2 h-9 overflow-hidden break-words text-xs font-semibold leading-[18px] text-slate-800 hover:text-vnx-primary sm:h-10 sm:text-sm sm:leading-5">{product.name}</Link>
            <div className="mt-1 flex flex-1 flex-col gap-0.5"><span className="line-clamp-1 h-4 break-words text-[11px] leading-4 text-slate-500 sm:text-xs" title={variantLabel(variant)}>{variantLabel(variant)}</span><span className="h-5 text-xs font-bold leading-5 text-red-600 sm:text-sm">{priceValue(variant) === null ? 'Liên hệ' : formatPrice(priceValue(variant)!)}</span><span className={`text-[11px] font-semibold sm:text-xs ${verified ? 'text-emerald-700' : 'text-slate-500'}`}>{verified ? 'Khớp thông số' : 'Tham khảo'}</span></div>
            <button type="button" onClick={() => selectPart(part.key, product, variant.id)} aria-label={`Chọn ${product.name}, ${variantLabel(variant)}`} className="mt-2 inline-flex h-8 w-full shrink-0 items-center justify-center gap-1 rounded border border-vnx-primary bg-white px-2 text-xs font-bold text-vnx-primary transition-colors hover:bg-[#edf7dc] sm:h-9"><Plus size={13} aria-hidden="true" /> Chọn</button>
          </div>)}
        </div>
      </section>}
      {hasError && <p className="col-span-full text-xs font-semibold text-red-700">Có điểm chưa tương thích, xem phần kiểm tra cấu hình.</p>}
      {selected ? <div className="col-start-2 flex shrink-0 flex-wrap items-center justify-self-end gap-1.5 sm:gap-2 md:col-start-3 md:row-start-1 md:mt-0.5 md:self-start">
        <button type="button" aria-label={`Thay đổi ${part.title}`} onClick={() => openPicker(part.key)} className="inline-flex h-8 w-24 cursor-pointer items-center justify-center gap-1 rounded-[2px] border border-slate-300 bg-white text-xs font-bold text-slate-700 transition-colors hover:border-vnx-primary hover:bg-[#edf7dc] hover:text-vnx-primary">Thay đổi</button>
        <button type="button" aria-label={`Bỏ chọn ${part.title}`} onClick={() => setParts((current) => { const next = { ...current }; delete next[part.key]; return next; })} className="inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-[2px] border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-600 transition-colors hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900"><X size={13} aria-hidden="true" /> Bỏ chọn</button>
      </div> : null}
    </article>;
  };

  return <main className="pc-builder-root min-h-screen bg-slate-50 pb-24 sm:pb-12">
    <PageContainer className="pt-4"><Breadcrumb items={[{ label: 'Trang chủ', href: '/' }, { label: 'Lắp ráp PC' }]} /></PageContainer>
    <PageContainer className="grid gap-5 py-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6 lg:py-6">
      <div className="lg:col-span-2"><h2 id="pc-presets-heading" className="text-xl font-black leading-tight tracking-tight text-vnx-navy [-webkit-text-stroke:0.3px_currentColor] sm:text-3xl lg:text-4xl">PC cấu hình sẵn từ <span className="text-vnx-primary">PNTECH</span></h2></div>
      <section aria-label="Linh kiện trong cấu hình" className="min-w-0">
        <section aria-labelledby="pc-presets-heading" className="mb-6 rounded-[2px] border border-blue-100 bg-white p-2 shadow-sm sm:p-2">
          {presetGroupsLoading || presetsLoading ? <div role="status" aria-label="Đang tải nhóm cấu hình mẫu" className="mt-2 grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-6">{Array.from({ length: 6 }, (_, index) => <div key={index} aria-hidden="true" className="h-11 animate-pulse border-b-2 border-transparent px-2 py-2"><div className="mx-auto h-4 w-3/4 rounded-sm bg-slate-200" /></div>)}</div> : <div role="tablist" aria-label="Nhóm cấu hình mẫu" className="mt-2 grid grid-cols-2 border-b border-slate-200 sm:grid-cols-3 2xl:grid-cols-6">{presetGroups.map((group) => <button key={group.id} type="button" role="tab" aria-selected={presetCategory === group.id} onClick={() => { setPresetCategory(group.id); setSelectedBudgetRangeId(null); }} className={`-mb-px min-h-11 w-full min-w-0 border-b-2 px-2 py-2 text-center text-sm font-semibold leading-4 whitespace-normal transition-colors ${presetCategory === group.id ? 'border-vnx-primary text-vnx-primary' : 'border-transparent text-slate-500 hover:text-vnx-primary'}`}>{group.name} ({presets.filter((preset) => preset.categoryId === group.id).length})</button>)}</div>}
          {!presetGroupsLoading && budgetRangeOptions.length > 0 && <div className="mt-2 flex gap-2 overflow-x-auto pb-1" aria-label="Lọc cấu hình theo khoảng giá">
            {budgetRangeOptions.map((range) => <button key={range.id} type="button" aria-pressed={activeBudgetRange?.id === range.id} onClick={() => setSelectedBudgetRangeId(range.id)} className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 border px-3 text-xs font-semibold transition-colors ${activeBudgetRange?.id === range.id ? 'border-vnx-primary bg-blue-50 text-vnx-primary' : 'border-slate-200 bg-white text-slate-600 hover:border-vnx-primary hover:text-vnx-primary'}`}>
              {range.name}<span className="text-[11px] opacity-70">({range.count})</span>
            </button>)}
          </div>}

          {presetsLoading ? <div role="status" aria-label="Đang tải cấu hình PC mẫu" className="mt-2 grid gap-3 xl:grid-cols-3 2xl:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <PresetCardSkeleton key={index}/>)}</div> : presetError ? <p role="alert" className="py-5 text-sm text-red-700">{presetError}</p> : visibleCategoryPresets.length ? <Carousel setApi={setPresetCarouselApi} opts={{ align: "start", containScroll: "trimSnaps", slidesToScroll: 1 }} className="mt-2"><div className="relative"><CarouselContent className="-ml-3 items-start py-2 sm:items-stretch">{visibleCategoryPresets.map((preset) => <CarouselItem key={preset.id} className={visibleCategoryPresets.length === 1 ? "basis-full sm:basis-1/2 xl:basis-1/3 2xl:basis-1/4" : categoryPresets.length > 4 ? "basis-1/2 sm:basis-[48%] lg:basis-[32%] 2xl:basis-[24%]" : "basis-1/2 sm:basis-1/2 xl:basis-1/3 2xl:basis-1/4"}><article className="flex h-auto min-h-0 min-w-0 flex-col rounded-[2px] border border-slate-200 p-3.5 sm:h-full sm:min-h-[430px]"><div className="relative mb-3 grid aspect-[16/9] w-full place-items-center overflow-hidden rounded-[2px] bg-slate-50">{preset.imageStorageKey ? <Image src={getMediaUrl(preset.imageStorageKey)} alt={`Ảnh cấu hình ${preset.name}`} fill unoptimized sizes="(min-width: 1280px) 45vw, 100vw" className="object-contain p-2"/> : <Computer aria-hidden="true" className="h-12 w-12 text-slate-300"/>}</div><div className="min-w-0"><h3 className="line-clamp-2 min-h-10 text-sm font-bold leading-5 text-slate-900">{preset.name}</h3><strong className="mt-1 block h-5 text-sm text-red-600">{formatPrice(preset.totalPrice)}</strong></div>{(preset.minBudget != null || preset.maxBudget != null) && <p className="mt-2 line-clamp-2 min-h-8 text-xs text-slate-500">Khoảng giá: {preset.minBudget != null ? formatPrice(preset.minBudget) : '—'} – {preset.maxBudget != null ? formatPrice(preset.maxBudget) : '—'}</p>}<PresetPartSummary items={preset.items}/><div className="mt-2 sm:mt-auto sm:pt-3"><span className={`block text-xs font-medium ${preset.usable ? 'text-emerald-700' : 'text-amber-700'}`}>{preset.usable ? 'Có thể tùy chỉnh và mua' : 'Cấu hình cần được cập nhật'}</span><div className="mt-2 grid grid-cols-2 gap-1.5 sm:gap-2"><button type="button" disabled={!preset.usable || loadingPresetId !== null || adding} onClick={() => void loadPreset(preset)} className="inline-flex h-8 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-[2px] bg-vnx-primary px-1.5 text-xs font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:bg-slate-300 sm:h-9 sm:px-2">{loadingPresetId === preset.id ? <LoaderCircle className="hidden h-3.5 w-3.5 shrink-0 animate-spin sm:block"/> : <Pencil className="hidden h-3.5 w-3.5 shrink-0 sm:block"/>}{loadingPresetId === preset.id ? 'Đang tải…' : 'Tùy chỉnh'}</button><button type="button" disabled={!preset.usable || loadingPresetId !== null || adding} onClick={() => void loadPreset(preset, true)} className="inline-flex h-8 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-[2px] border border-vnx-primary bg-white px-1.5 text-xs font-bold text-vnx-primary hover:bg-[#edf7dc] disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-400 sm:h-9 sm:px-2">{adding && loadingPresetId === preset.id ? <LoaderCircle className="hidden h-3.5 w-3.5 shrink-0 animate-spin sm:block"/> : <CreditCard className="hidden h-3.5 w-3.5 shrink-0 sm:block"/>}Mua ngay</button></div></div></article></CarouselItem>)}</CarouselContent>{visibleCategoryPresets.length > 1 && <p className="mt-2 text-center text-xs font-medium text-slate-500">Vuốt ngang để xem thêm cấu hình</p>}</div></Carousel> : <p className="py-6 text-center text-sm text-slate-500">Chưa có cấu hình trong nhóm “{activeBudgetRange?.name ?? selectedPresetGroup?.name ?? 'này'}”. Bạn có thể tự chọn từng linh kiện bên dưới.</p>}
        </section>
        <div role="separator" aria-label="Chuyển sang tự dựng PC" className="my-6 flex items-center gap-4">
          <span className="h-px flex-1 bg-slate-200" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Hoặc tự dựng PC</span>
          <span className="h-px flex-1 bg-slate-200" />
        </div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><h1 className="text-xl font-black leading-tight tracking-tight text-vnx-navy [-webkit-text-stroke:0.3px_currentColor] sm:text-2xl lg:text-3xl">Xây dựng PC cho riêng bạn</h1></div><div className="flex flex-wrap items-center gap-2"><button type="button" onClick={() => setDraftManagerOpen(true)} className="inline-flex h-9 cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition hover:border-vnx-primary hover:text-vnx-primary sm:text-sm"><FolderOpen size={15} /> Bản nháp ({savedDrafts.length}/{MAX_PC_BUILDER_DRAFTS})</button><button type="button" disabled={!Object.keys(parts).length || savedDrafts.length >= MAX_PC_BUILDER_DRAFTS} onClick={() => { setDraftName(`Cấu hình ${savedDrafts.length + 1}`); setDraftManagerOpen(true); }} className="inline-flex h-9 cursor-pointer items-center gap-1.5 bg-vnx-primary px-3 text-xs font-bold text-white transition hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:bg-slate-300 sm:text-sm"><Bookmark size={15} /> Lưu nháp</button></div></div>
        <div className="mb-3 flex items-center gap-2"><div className="h-1.5 flex-1 bg-slate-200" role="progressbar" aria-label="Tiến độ chọn linh kiện bắt buộc" aria-valuemin={0} aria-valuemax={REQUIRED_PARTS.length} aria-valuenow={selectedCount}><div className="h-full bg-vnx-primary transition-[width] duration-300" style={{ width: `${(selectedCount / REQUIRED_PARTS.length) * 100}%` }} /></div><span className="shrink-0 text-xs font-semibold tabular-nums text-slate-500">{selectedCount}/{REQUIRED_PARTS.length}</span></div>
        <p className="mb-4 text-sm text-slate-600">{missingParts.length ? <>Còn thiếu: <span className="font-semibold text-slate-800">{missingParts.map((part) => part.short).join(', ')}</span></> : <span className="font-semibold text-emerald-700">Đã đủ linh kiện cơ bản</span>}</p>
        <div className="space-y-3">{REQUIRED_PARTS.map(renderPartCard)}</div>

        <section ref={optionalPartsRef} aria-labelledby="optional-parts-heading" className="mt-8 scroll-mt-24">
          <div className="mb-4"><h2 id="optional-parts-heading" className="text-lg font-bold text-vnx-navy">Nâng cấp theo nhu cầu</h2><p className="mt-1 text-sm text-slate-500">Các lựa chọn dưới đây không bắt buộc; chỉ thêm khi phù hợp với cách bạn sử dụng máy.</p></div>
          <div className="space-y-3">{OPTIONAL_PARTS.map(renderPartCard)}</div>
        </section>
      </section>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="overflow-hidden border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-blue-100 bg-blue-50 px-5 py-4"><p className="text-xs font-bold uppercase tracking-[0.14em] text-vnx-primary">Cấu hình của bạn</p></div>
          <div className="space-y-3 p-5">
            {PARTS.filter((part) => parts[part.key]).map((part) => { const selected = parts[part.key]!; return <div key={part.key} className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 text-sm last:border-0 last:pb-0"><div className="min-w-0"><p className="text-xs font-semibold text-slate-500">{part.short}</p><Link href={`/${selected.product.slug}/`} target="_blank" className="mt-0.5 block line-clamp-2 text-xs font-semibold text-slate-800 hover:text-vnx-primary">{selected.product.name}</Link></div><span className="shrink-0 text-xs font-bold text-slate-700">{priceValue(selected.variant) === null ? 'Liên hệ' : formatPrice(priceValue(selected.variant)!)}</span></div>; })}
            {!Object.keys(parts).length && <div className="border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-center"><Cpu className="mx-auto text-slate-400" size={22} /><p className="mt-2 text-sm font-semibold text-slate-700">Cấu hình đang trống</p><p className="mt-1 text-xs text-slate-500">Chọn linh kiện, giá và kiểm tra sẽ cập nhật tại đây.</p></div>}
          </div>
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-4">
            <div className="flex items-center justify-between gap-3"><span className="text-sm font-semibold text-slate-600">Tạm tính linh kiện</span><span className="text-xl font-black text-red-600">{formatPrice(selectedTotal)}</span></div>
            <p className="mt-1 text-xs text-slate-500">Chưa gồm sản phẩm cần liên hệ báo giá.</p>
            {requiredReady && missingOptionalParts.length > 0 && <div className="mt-3 border border-blue-200 bg-blue-50 p-3"><p className="text-xs font-semibold leading-5 text-vnx-navy">Hoàn thiện cấu hình với HDD, VGA, tản nhiệt và phụ kiện nếu bạn cần.</p><button type="button" onClick={showOptionalParts} className="mt-2 inline-flex h-9 w-full items-center justify-center gap-2 border border-vnx-primary bg-white px-3 text-xs font-bold text-vnx-primary transition hover:bg-[#e4f2cd]"><Plus size={14} /> Xem {missingOptionalParts.map((part) => part.short).join(' và ')}</button></div>}
            {contactItems > 0 ? <button type="button" onClick={openQuoteRequest} disabled={!requiredReady || quoteSubmitting} className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 bg-vnx-primary px-4 text-sm font-bold text-white transition hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:bg-slate-300"><ClipboardList size={17} />Yêu cầu báo giá cấu hình</button> : <><button type="button" onClick={() => requestBuildPurchase(false)} disabled={!requiredReady || adding} className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 bg-vnx-primary px-4 text-sm font-bold text-white transition hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:bg-slate-300"><ShoppingCart size={17} />{adding ? 'Đang thêm cấu hình…' : 'Thêm cấu hình vào giỏ'}</button><button type="button" onClick={() => requestBuildPurchase(true)} disabled={!requiredReady || adding} className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 border border-vnx-primary bg-white px-4 text-sm font-bold text-vnx-primary transition hover:bg-[#edf7dc] disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-400"><CreditCard size={17} />Mua ngay</button></>}
            {!requiredReady && <p className="mt-2 text-center text-xs text-slate-500">Chọn đủ {REQUIRED_PARTS.length} linh kiện cơ bản để tiếp tục.</p>}
            {compatibilityConcerns.length > 0 && <p className="mt-2 text-center text-xs font-medium text-amber-800">Có {compatibilityConcerns.length} điểm tương thích cần lưu ý; bạn vẫn có thể tiếp tục sau khi xác nhận.</p>}
            {contactItems > 0 && <p className="mt-2 text-center text-xs text-amber-800">Có {contactItems} linh kiện cần báo giá. Gửi yêu cầu để Admin liên hệ xác nhận giá và tình trạng.</p>}
          </div>
        </div>

        <section aria-labelledby="compatibility-heading" className="mt-4 border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2"><h2 id="compatibility-heading" className="whitespace-nowrap text-sm font-bold text-vnx-navy">Kiểm tra tương thích</h2><span className={`shrink-0 whitespace-nowrap px-2 py-1 text-xs font-bold ${errors.length ? 'bg-amber-50 text-amber-800' : warnings.length ? 'bg-amber-50 text-amber-700' : checks.length ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{compatibilityConcerns.length ? `${compatibilityConcerns.length} điểm cần lưu ý` : checks.length ? 'Đã kiểm tra' : 'Chưa kiểm tra'}</span></div>
          {!checks.length ? <p className="mt-3 text-sm leading-5 text-slate-500">Chọn linh kiện để kiểm tra socket, chuẩn RAM, kích thước và công suất.</p> : <ul className="mt-3 space-y-2.5">{checks.map((check) => <li key={check.key} className={`flex gap-2 text-xs leading-5 ${check.status === 'error' ? 'text-red-700' : check.status === 'warning' ? 'text-amber-700' : 'text-emerald-700'}`}><span className="mt-0.5 shrink-0">{checkIcon(check.status)}</span><span><strong>{check.label}:</strong> {check.detail}</span></li>)}</ul>}
          {parts.cpu && !parts.gpu && <p className="mt-3 bg-amber-50 p-3 text-xs leading-5 text-amber-800">Chưa chọn VGA. Hãy xác minh CPU có đồ họa tích hợp nếu bạn cần xuất hình.</p>}
          {parts.gpu && parts.psu && <p className="mt-3 text-xs leading-4 text-slate-500">Mức nguồn VGA khuyến nghị là hướng dẫn theo nhà sản xuất; chưa thay thế việc kiểm tra toàn bộ cấu hình và đầu cắm.</p>}
        </section>
        <p className="mt-3 text-xs leading-4 text-slate-500">Kết quả phụ thuộc vào thông số sản phẩm hiện có. Mục “Chưa đủ dữ liệu” cần được xác minh trước khi mua.</p>
      </aside>
    </PageContainer>
    {activePart && picker}
    {quoteDialogOpen && <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/55 p-3 sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget && !quoteSubmitting) setQuoteDialogOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="pc-quote-title" className="flex max-h-[min(92dvh,780px)] w-full max-w-5xl flex-col overflow-hidden border border-slate-200 bg-white shadow-2xl">
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6"><div><p className="text-xs font-bold uppercase tracking-wider text-vnx-primary">Lắp ráp PC</p><h2 id="pc-quote-title" className="mt-1 text-xl font-bold text-vnx-navy">Yêu cầu báo giá cấu hình</h2><p className="mt-1 text-sm text-slate-600">Admin sẽ liên hệ để xác nhận giá và tình trạng của {contactItems} linh kiện cần báo giá.</p></div><button type="button" onClick={() => setQuoteDialogOpen(false)} disabled={quoteSubmitting} aria-label="Đóng yêu cầu báo giá" className="grid h-9 w-9 shrink-0 place-items-center border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-50"><X size={18} /></button></header>
        {quoteRequestId ? <div role="status" className="overflow-y-auto p-5 sm:p-6"><div className="border border-emerald-200 bg-emerald-50 p-4"><p className="font-bold text-emerald-900">Đã gửi yêu cầu báo giá</p><p className="mt-1 text-sm leading-5 text-emerald-800">Mã yêu cầu: <strong>{quoteRequestId}</strong>. PNTECH sẽ liên hệ qua số điện thoại hoặc email bạn cung cấp để xác nhận tổng giá cuối cùng.</p></div><p className="mt-4 text-sm leading-6 text-slate-700">Yêu cầu này chưa tạo đơn hàng, chưa giữ hàng và chưa thu tiền. Chỉ đặt hàng sau khi bạn đã xác nhận giá cuối cùng.</p><button type="button" onClick={() => setQuoteDialogOpen(false)} className="mt-5 h-10 w-full bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover">Đã hiểu</button></div> : <form onSubmit={submitQuoteRequest} className="min-h-0 overflow-y-auto">
          <div className="border-b border-slate-100 bg-slate-50 px-4 py-4 sm:px-6">
            <p className="text-sm font-bold text-slate-800">Bước 1/2 · Kiểm tra cấu hình</p>
            <div className="mt-3 flex items-center gap-3 bg-vnx-primary px-4 py-3 text-white">
              <ArrowDown size={24} className="shrink-0 animate-bounce" aria-hidden="true" />
              <p className="text-base font-extrabold leading-6 sm:text-lg">CUỘN XUỐNG ĐỂ ĐIỀN THÔNG TIN</p>
            </div>
            <div className="mt-2 overflow-x-auto border border-slate-200 bg-white">
              <table className="w-full min-w-[720px] table-fixed text-left text-xs">
                <thead className="bg-slate-100 text-xs font-bold uppercase tracking-wide text-slate-600"><tr><th className="w-20 px-3 py-2.5">Linh kiện</th><th className="px-3 py-2.5">Sản phẩm / phiên bản / SKU</th><th className="w-12 px-2 py-2.5 text-center">SL</th><th className="w-28 px-3 py-2.5 text-right">Đơn giá</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{selectedParts.map((part) => { const selection = parts[part.key]!; const price = priceValue(selection.variant); return <tr key={part.key}>
                  <th scope="row" className="px-3 py-2.5 align-top font-semibold text-slate-800">{part.short}</th>
                  <td className="break-words px-3 py-2.5 align-top"><p className="font-semibold leading-5 text-slate-800">{selection.product.name}</p><p className="mt-0.5 leading-4 text-slate-600">{variantLabel(selection.variant)}</p><p className="mt-0.5 text-xs text-slate-500">SKU: {selection.variant.sku || '—'}</p></td>
                  <td className="px-2 py-2.5 text-center align-top tabular-nums text-slate-700">1</td>
                  <td className="px-3 py-2.5 text-right align-top font-bold tabular-nums text-slate-800">{price === null ? <span className="text-amber-800">Chờ báo giá</span> : formatPrice(price)}</td>
                </tr>; })}</tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50"><tr><th scope="row" colSpan={3} className="px-3 py-2 text-right font-semibold text-slate-600">Tạm tính phần đã có giá (chưa VAT)</th><td className="px-3 py-2 text-right font-bold tabular-nums text-slate-900">{formatPrice(selectedTotal)}</td></tr><tr><td colSpan={4} className="px-3 pb-2 text-right text-xs text-slate-500">Còn {contactItems} linh kiện chờ báo giá · Tổng cuối cùng do Admin xác nhận</td></tr></tfoot>
              </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">Đơn giá hiện có chưa VAT. Bảng có thể cuộn ngang trên màn hình nhỏ.</p>
          </div>
          <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6"><h3 className="text-sm font-bold text-slate-800 sm:col-span-2">Bước 2/2 · Thông tin liên hệ</h3><label className="text-sm font-semibold text-slate-700">Họ tên<input autoComplete="name" required minLength={2} maxLength={120} value={quoteName} onChange={(event) => setQuoteName(event.target.value)} className="mt-1.5 h-10 w-full border border-slate-300 px-3 text-sm font-normal outline-none focus:border-vnx-primary" /></label><label className="text-sm font-semibold text-slate-700">Số điện thoại<input autoComplete="tel" required type="tel" pattern="[+0-9()\s.-]{8,25}" title="Nhập số điện thoại gồm 8–25 ký tự số hoặc dấu + ( ) . -" value={quotePhone} onChange={(event) => setQuotePhone(event.target.value)} className="mt-1.5 h-10 w-full border border-slate-300 px-3 text-sm font-normal outline-none focus:border-vnx-primary" /></label><label className="text-sm font-semibold text-slate-700 sm:col-span-2">Email<input autoComplete="email" required type="email" maxLength={254} value={quoteEmail} onChange={(event) => setQuoteEmail(event.target.value)} className="mt-1.5 h-10 w-full border border-slate-300 px-3 text-sm font-normal outline-none focus:border-vnx-primary" /></label><label className="text-sm font-semibold text-slate-700 sm:col-span-2">Công ty <span className="font-normal text-slate-400">(không bắt buộc)</span><input autoComplete="organization" maxLength={160} value={quoteCompany} onChange={(event) => setQuoteCompany(event.target.value)} className="mt-1.5 h-10 w-full border border-slate-300 px-3 text-sm font-normal outline-none focus:border-vnx-primary" /></label>
            {quoteError && <p role="alert" className="sm:col-span-2 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{quoteError}</p>}
            <div className="sm:col-span-2 border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900">Đây chỉ là yêu cầu tư vấn báo giá, chưa phải đơn hàng; PNTECH chưa giữ hàng hoặc thu tiền. Bạn sẽ xác nhận tổng tiền cuối cùng trước khi đặt mua.</div>
            <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end"><button type="button" onClick={() => setQuoteDialogOpen(false)} disabled={quoteSubmitting} className="h-10 border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Quay lại</button><button type="submit" disabled={quoteSubmitting} className="inline-flex h-10 items-center justify-center gap-2 bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:bg-slate-400">{quoteSubmitting ? <><LoaderCircle size={16} className="animate-spin" /> Đang gửi…</> : <><ClipboardList size={16} /> Gửi yêu cầu báo giá</>}</button></div>
          </div>
        </form>}
      </section>
    </div>}
    {pendingPurchase && <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/55 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setPendingPurchase(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="pc-compatibility-confirm-title" className="w-full max-w-lg border border-slate-200 bg-white shadow-2xl">
        <div className="flex gap-3 border-b border-amber-200 bg-amber-50 p-5"><CircleAlert className="mt-0.5 shrink-0 text-amber-700" size={22} /><div><h2 id="pc-compatibility-confirm-title" className="text-lg font-bold text-slate-900">Cấu hình có điểm cần lưu ý</h2><p className="mt-1 text-sm leading-5 text-slate-700">Một số linh kiện chưa khớp thông số hoặc chưa đủ dữ liệu để xác nhận tương thích. Đây là khuyến nghị kỹ thuật; bạn vẫn có thể tiếp tục nếu đã kiểm tra và chấp nhận.</p></div></div>
        <ul className="max-h-56 space-y-3 overflow-y-auto px-5 py-4">{compatibilityConcerns.map((check) => <li key={check.key} className="text-sm leading-5 text-slate-700"><strong className={check.status === 'error' ? 'text-amber-800' : 'text-slate-800'}>{check.label}:</strong> {check.detail}</li>)}</ul>
        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 p-5 sm:flex-row sm:justify-end"><button type="button" onClick={() => setPendingPurchase(null)} className="h-10 border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Quay lại kiểm tra</button><button type="button" onClick={() => { const buyNow = pendingPurchase === 'buy-now'; setPendingPurchase(null); void addBuildToCart(buyNow); }} className="inline-flex h-10 items-center justify-center gap-2 bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover">{pendingPurchase === 'buy-now' ? <><CreditCard size={16} /> Xác nhận và mua ngay</> : <><ShoppingCart size={16} /> Xác nhận và thêm giỏ</>}</button></div>
      </section>
    </div>}
    {draftManagerOpen && <div className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/55 p-3 sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget && !restoringDraftId) setDraftManagerOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="pc-drafts-title" className="flex max-h-[min(88vh,720px)] w-full max-w-2xl flex-col overflow-hidden rounded-md border border-slate-200 bg-white shadow-xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div><p className="text-xs font-bold uppercase tracking-wider text-vnx-primary">Lắp ráp PC</p><h2 id="pc-drafts-title" className="mt-1 text-xl font-bold text-vnx-navy">Cấu hình đã lưu <span className="ml-1 text-sm font-semibold text-slate-400">{savedDrafts.length}/{MAX_PC_BUILDER_DRAFTS}</span></h2><p className="mt-1 text-sm text-slate-500">Bản nháp được lưu trên trình duyệt này. Giá và tồn kho cập nhật khi mở cấu hình hoặc xuất PDF.</p></div>
          <button type="button" onClick={() => setDraftManagerOpen(false)} aria-label="Đóng bản nháp" className="grid h-9 w-9 shrink-0 place-items-center rounded border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800"><X size={18} /></button>
        </header>
        <div className="min-h-0 overflow-y-auto">
          <form onSubmit={(event) => { event.preventDefault(); saveCurrentDraft(); }} className="border-b border-slate-200 px-5 py-4 sm:px-6">
            <label htmlFor="pc-draft-name" className="mb-2 block text-sm font-bold text-slate-800">Lưu cấu hình hiện tại</label>
            <div className="flex flex-col gap-2 sm:flex-row"><input id="pc-draft-name" value={draftName} onChange={(event) => setDraftName(event.target.value)} maxLength={60} placeholder="Ví dụ: PC gaming 1440p" className="h-10 min-w-0 flex-1 rounded border border-slate-300 bg-white px-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-vnx-primary/15" /><button type="submit" disabled={!Object.keys(parts).length || savedDrafts.length >= MAX_PC_BUILDER_DRAFTS || !draftName.trim()} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:bg-slate-300"><Bookmark size={15} /> Lưu nháp</button></div>
            {savedDrafts.length >= MAX_PC_BUILDER_DRAFTS ? <p className="mt-2 text-xs font-medium text-amber-800">Đã đủ 3 bản nháp. Xóa một cấu hình cũ để lưu thêm.</p> : !Object.keys(parts).length ? <p className="mt-2 text-xs text-slate-500">Chọn ít nhất một linh kiện trước khi lưu.</p> : <p className="mt-2 text-xs text-slate-500">Lưu nháp không giữ hàng hoặc giá.</p>}
          </form>
          <div className="px-5 py-4 sm:px-6"><div className="mb-3"><h3 className="text-sm font-bold text-slate-800">Bản nháp của bạn</h3><p className="mt-1 text-xs text-slate-500">Chọn một cấu hình để tiếp tục chỉnh sửa.</p></div>
            {!savedDrafts.length ? <div className="border border-dashed border-slate-300 px-4 py-8 text-center"><FolderOpen className="mx-auto text-slate-400" size={23} /><p className="mt-2 text-sm font-semibold text-slate-700">Chưa có cấu hình nào</p><p className="mt-1 text-xs text-slate-500">Các cấu hình đã lưu sẽ xuất hiện tại đây.</p></div> : <ul className="divide-y divide-slate-200 border-y border-slate-200">{savedDrafts.map((draft) => <li key={draft.id} className="py-3 sm:py-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">{editingDraftId === draft.id ? <div className="flex gap-2"><input autoFocus aria-label="Tên cấu hình" value={editingDraftName} onChange={(event) => setEditingDraftName(event.target.value)} maxLength={60} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); renameDraft(draft); } if (event.key === 'Escape') setEditingDraftId(null); }} className="h-9 min-w-0 flex-1 rounded border border-slate-300 px-3 text-sm outline-none focus:border-vnx-primary" /><button type="button" onClick={() => renameDraft(draft)} aria-label="Lưu tên cấu hình" className="grid h-9 w-9 place-items-center rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100"><Check size={16} /></button><button type="button" onClick={() => setEditingDraftId(null)} aria-label="Hủy đổi tên" className="grid h-9 w-9 place-items-center rounded bg-slate-100 text-slate-600 hover:bg-slate-200"><X size={16} /></button></div> : <><p className="truncate text-sm font-bold text-vnx-navy">{draft.name}</p><p className="mt-1 text-xs text-slate-500">{(Object.keys(draft.parts) as PcPartKey[]).map((key) => PARTS.find((part) => part.key === key)?.short ?? key).join(' · ')} <span className="mx-1 text-slate-300">|</span> Lưu {savedDate(draft.savedAt)}</p></>}</div>
                {editingDraftId !== draft.id && <div className="flex shrink-0 items-center gap-2 border-t border-slate-100 pt-3 sm:border-0 sm:pt-0"><button type="button" disabled={Boolean(restoringDraftId)} onClick={() => { setEditingDraftId(draft.id); setEditingDraftName(draft.name); }} aria-label={`Đổi tên ${draft.name}`} title="Đổi tên" className="grid h-9 w-9 place-items-center rounded border border-slate-200 text-slate-500 hover:border-vnx-primary hover:text-vnx-primary disabled:opacity-50"><Pencil size={14} /></button><button type="button" disabled={Boolean(restoringDraftId)} onClick={() => persistDrafts(savedDrafts.filter((item) => item.id !== draft.id))} aria-label={`Xóa ${draft.name}`} title="Xóa bản nháp" className="grid h-9 w-9 place-items-center rounded border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"><Trash2 size={14} /></button><button type="button" disabled={Boolean(restoringDraftId)} onClick={() => void restoreDraft(draft)} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded bg-vnx-primary px-3 text-xs font-bold text-white hover:bg-vnx-primary-hover disabled:opacity-60 sm:flex-none">{restoringDraftId === draft.id ? <LoaderCircle size={14} className="animate-spin" /> : <FolderOpen size={14} />} Mở cấu hình</button><button type="button" disabled={Boolean(restoringDraftId) || Boolean(exportingDraftId)} onClick={() => void exportDraftPdf(draft)} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded border border-vnx-primary bg-white px-3 text-xs font-bold text-vnx-primary hover:bg-[#edf7dc] disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none">{exportingDraftId === draft.id ? <LoaderCircle size={14} className="animate-spin" /> : <FileDown size={14} />} Xuất PDF</button></div>}
              </div>
            </li>)}</ul>}
          </div>
        </div>
      </section>
    </div>}
    <section className="pc-builder-print hidden" aria-label="Bảng cấu hình PC để in">
      <header className="mb-4 flex items-center justify-between gap-8 border-b-2 border-vnx-primary pb-3">
        <div><Image src="/pntech-logo.svg" alt="PNTECH" width={190} height={44} unoptimized className="h-9 w-auto object-contain object-left" /><p className="mt-2 text-xs text-slate-500">Tư vấn cấu hình và linh kiện máy tính</p></div>
        <div className="text-right"><p className="text-xs font-bold uppercase tracking-[0.14em] text-vnx-primary">Bảng cấu hình</p><h1 className="mt-1 text-2xl font-bold text-slate-900">{printData?.name ?? 'Cấu hình PC hiện tại'}</h1><p className="mt-1 text-sm text-slate-600">{printSelectedParts.length} sản phẩm được chọn</p></div>
      </header>
      <p className="mb-3 text-sm leading-5 text-slate-700">Kính gửi Quý khách, dưới đây là danh sách linh kiện trong cấu hình bạn đã chọn để tiện theo dõi và trao đổi với đội ngũ tư vấn PNTECH.</p>
      <table className="w-full border-collapse text-sm">
        <thead><tr className="bg-slate-100 text-left"><th className="border border-slate-300 px-3 py-2.5">Sản phẩm</th><th className="border border-slate-300 px-3 py-2.5 text-right">Đơn giá (chưa VAT)</th><th className="border border-slate-300 px-3 py-2.5">Bảo hành</th></tr></thead>
        <tbody>{printSelectedParts.map((part) => { const selection = printParts[part.key]!; return <tr key={part.key}>
          <td className="border border-slate-300 px-3 py-2"><p className="font-semibold text-slate-900">{selection.product.name}</p><p className="mt-0.5 text-xs text-slate-600">{variantLabel(selection.variant)} · VAT {selection.product.vatRate ?? 10}%</p></td>
          <td className="border border-slate-300 px-3 py-2 text-right font-semibold tabular-nums">{priceValue(selection.variant) === null ? 'Liên hệ' : formatPrice(priceValue(selection.variant)!)}</td>
          <td className="border border-slate-300 px-3 py-2 text-slate-600">Liên hệ để xác nhận</td>
        </tr>; })}</tbody>
      </table>
      <div className="ml-auto mt-3 w-full max-w-sm space-y-1.5 text-sm">
        <div className="flex justify-between gap-4"><span>Tiền hàng (chưa VAT)</span><span className="font-semibold tabular-nums">{formatPrice(printSubtotal)}</span></div>
        <div className="flex justify-between gap-4"><span>VAT sản phẩm (dự kiến)</span><span className="font-semibold tabular-nums">{formatPrice(printVatAmount)}</span></div>
        <div className="flex justify-between gap-4 border-t border-slate-400 pt-2 text-base font-bold"><span>{printContactItems ? 'Tổng tạm tính (đã gồm VAT)' : 'Tổng linh kiện (đã gồm VAT)'}</span><span className="tabular-nums">{formatPrice(printSubtotal + printVatAmount)}</span></div>
      </div>
    </section>
    <style jsx global>{`
      .pc-builder-root button:not(:disabled),
      .pc-builder-root a[href],
      .pc-builder-root [role="tab"],
      .pc-builder-root select,
      .pc-builder-root input[type="checkbox"],
      .pc-builder-root input[type="radio"],
      .pc-builder-root summary { cursor: pointer; }
      @media print {
        @page { size: A4; margin: 0; }
        html, body { height: auto !important; min-height: 0 !important; margin: 0 !important; overflow: visible !important; }
        body * { visibility: hidden !important; }
        body > :not(.site-container) { display: none !important; }
        .site-container { min-height: 0 !important; margin: 0 !important; padding: 0 !important; background: white !important; }
        .site-container > :not(.pc-builder-root) { display: none !important; }
        .pc-builder-root { min-height: 0 !important; margin: 0 !important; padding: 0 !important; background: white !important; }
        .pc-builder-root > :not(.pc-builder-print):not(style) { display: none !important; }
        .pc-builder-root, .pc-builder-root .pc-builder-print, .pc-builder-root .pc-builder-print * { visibility: visible !important; }
        .pc-builder-print, .pc-builder-print * { visibility: visible !important; }
        .pc-builder-print { display: block !important; position: static !important; width: 100%; padding: 8mm 6mm !important; background: white !important; color: #0f172a !important; }
        .pc-builder-print table { page-break-inside: auto; }
        .pc-builder-print tr { page-break-inside: avoid; page-break-after: auto; }
      }
    `}</style>
  </main>;
}
