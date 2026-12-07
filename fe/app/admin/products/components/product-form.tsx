"use client";

import { useEffect, useRef, useState, FormEvent } from "react";
import { AdminPageSkeleton } from "@/components/shared/route-skeletons";
import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Image as ImageIcon,
  Upload,
  ArrowUp,
  ArrowDown,
  Star,
  Loader2,
  Crop,
} from "lucide-react";
import { getMediaUrl } from "@/lib/api/products";
import {
  createProduct,
  updateProduct,
  uploadStorageImages,
  getAdminProduct,
  getAdminCategories,
  getAdminBrands,
  getAdminProductTypes,
  getProductTypeSpecifications,
  AdminCategory,
  AdminBrand,
  AdminProductType,
  AdminProduct,
  AdminRelatedProduct,
  AdminSpecificationGroup,
  CreateProductPayload,
} from "@/lib/api/admin";
import { ProductIntroPostsField } from "@/features/posts/components/product-main-post-field";
import { ProductRelatedProductsField } from "./product-related-products-field";
import { ApiError, type ApiErrorDetail } from "@/lib/http/api-error";
import { ImageCropDialog } from "@/features/posts/components/image-crop-dialog";

const productFieldLabels: Record<string, string> = {
  name: "Tên sản phẩm",
  slug: "Đường dẫn (slug)",
  status: "Trạng thái",
  brandId: "Thương hiệu",
  productTypeId: "Loại sản phẩm",
  categoryIds: "Danh mục",
  images: "Hình ảnh",
  options: "Tùy chọn phiên bản",
  specifications: "Thông số kỹ thuật",
  variants: "Phiên bản",
  sku: "SKU",
  pricingMode: "Kiểu giá",
  price: "Giá bán",
  condition: "Tình trạng",
  conditionNote: "Ghi chú tình trạng",
  inventoryMode: "Quản lý tồn kho",
  quantity: "Số lượng tồn",
  reservedQuantity: "Số lượng giữ chỗ",
  shippingWeightGrams: "Khối lượng đóng gói (g)",
  shippingLengthCm: "Chiều dài đóng gói (cm)",
  shippingWidthCm: "Chiều rộng đóng gói (cm)",
  shippingHeightCm: "Chiều cao đóng gói (cm)",
  optionValues: "Giá trị tùy chọn",
  optionName: "Tên tùy chọn",
  value: "Giá trị",
  specificationDefinitionId: "Nhóm thông số",
  specificationOptionId: "Giá trị thông số",
  url: "Đường dẫn ảnh",
  alt: "Văn bản thay thế ảnh",
};
const formatVndInput = (value: number | null) => value == null ? "" : new Intl.NumberFormat("vi-VN").format(value);

function formatProductErrorField(field?: string) {
  if (!field) return "Thông tin sản phẩm";
  const parts = field.split(".");
  if (parts[0] === "variants" && /^\d+$/.test(parts[1] ?? "")) {
    const variantNumber = Number(parts[1]) + 1;
    const detail = parts.slice(2).map((part) => productFieldLabels[part] ?? part).join(" · ");
    return detail ? `Phiên bản ${variantNumber} · ${detail}` : `Phiên bản ${variantNumber}`;
  }
  return parts.map((part) => productFieldLabels[part] ?? (/^\d+$/.test(part) ? `mục ${Number(part) + 1}` : part)).join(" · ");
}

function formatProductErrorMessage(detail: ApiErrorDetail) {
  if (detail.code === "invalid_type") return "Thiếu dữ liệu hoặc sai kiểu dữ liệu.";
  if (detail.code === "too_small") return "Giá trị thấp hơn mức tối thiểu cho phép.";
  if (detail.code === "too_big") return "Giá trị vượt quá mức tối đa cho phép.";
  if (detail.code === "invalid_format") return "Định dạng không hợp lệ.";
  if (detail.code === "invalid_value") return "Giá trị không hợp lệ.";
  return detail.message;
}

function getProductStepForError(field?: string) {
  if (field?.startsWith("images")) return 2;
  if (field?.startsWith("options") || field?.startsWith("specifications")) return 3;
  if (field?.startsWith("variants") || field?.includes("discount") || ["price", "quantity", "reservedQuantity"].includes(field ?? "")) return 4;
  if (["status", "seoTitle", "seoDescription"].includes(field ?? "")) return 5;
  return 1;
}

interface VariantFormState {
  id?: string;
  sku: string;
  pricingMode: "FIXED" | "CONTACT";
  price: number | null;
  condition: "NEW" | "REFURBISHED" | "USED";
  conditionNote: string;
  inventoryMode: "TRACKED" | "ORDER_ON_REQUEST";
  isDefault: boolean;
  status: "ACTIVE" | "INACTIVE";
  quantity: number;
  reservedQuantity: number;
  shippingWeightGrams: number | null;
  shippingLengthCm: number | null;
  shippingWidthCm: number | null;
  shippingHeightCm: number | null;
  optionValues: { optionName: string; value: string }[];
  specifications: {
    specificationDefinitionId: string;
    valueText?: string;
    specificationOptionId?: string;
  }[];
}

interface OptionFormState {
  name: string;
  specificationDefinitionId?: string;
  valuesString: string; // Comma separated e.g. "8GB, 16GB"
  valueMappings: Record<string, { specificationOptionId?: string; specificationValueNumber?: string | number }>;
}

interface ImageFormState {
  id?: string;
  url: string; // Used for local preview URL or existing storageKey
  storageKey?: string; // Real MinIO key
  alt: string;
  status: "existing" | "waiting" | "uploading" | "success" | "error";
  file?: File;
  errorMessage?: string;
  deleted?: boolean;
}

export function ProductForm({ productId }: { productId?: string }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const [activeStep, setActiveStep] = useState(1);
  const [savedProductId, setSavedProductId] = useState(productId);
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(!!productId);
  const [error, setError] = useState<string | null>(null);
  const [serverValidationErrors, setServerValidationErrors] = useState<ApiErrorDetail[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [brands, setBrands] = useState<AdminBrand[]>([]);
  const [productTypes, setProductTypes] = useState<AdminProductType[]>([]);
  const [availableSpecs, setAvailableSpecs] = useState<AdminSpecificationGroup[]>([]);

  // Basic Info
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [shortDescription, setShortDescription] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<"DRAFT" | "PUBLISHED">("DRAFT");
  const [wasPublished, setWasPublished] = useState(false);
  const [vatRate, setVatRate] = useState(10);
  const [brandId, setBrandId] = useState("");
  const [productTypeId, setProductTypeId] = useState("");
  const [introPosts, setIntroPosts] = useState<NonNullable<AdminProduct['introPosts']>>([]);
  const [relatedProducts, setRelatedProducts] = useState<AdminRelatedProduct[]>([]);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);

  // SEO
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");

  // Specifications (Product Level)
  const [productSpecs, setProductSpecs] = useState<
    { specificationDefinitionId: string; valueText?: string; specificationOptionId?: string }[]
  >([]);

  // Images
  const [images, setImages] = useState<ImageFormState[]>([]);
  const [productCropFile, setProductCropFile] = useState<File | null>(null);
  const [productCropIndex, setProductCropIndex] = useState<number | null>(null);
  const [pendingProductFiles, setPendingProductFiles] = useState<File[]>([]);
  const imageObjectUrls = useRef(new Set<string>());

  useEffect(() => {
    const urls = imageObjectUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  // Options
  const [options, setOptions] = useState<OptionFormState[]>([]);

  // Variants
  const [variants, setVariants] = useState<VariantFormState[]>([
    {
      sku: "",
      pricingMode: "FIXED",
      price: 0,
      condition: "NEW",
      conditionNote: "",
      inventoryMode: "ORDER_ON_REQUEST",
      isDefault: true,
      status: "ACTIVE",
      quantity: 0,
      reservedQuantity: 0,
      shippingWeightGrams: null,
      shippingLengthCm: null,
      shippingWidthCm: null,
      shippingHeightCm: null,
      optionValues: [],
      specifications: [],
    },
  ]);

  // Load Metadata & Product (if Edit mode)
  useEffect(() => {
    Promise.all([
      getAdminCategories(),
      getAdminBrands(),
      getAdminProductTypes(),
    ])
      .then(([cats, brs, pts]) => {
        setCategories(cats);
        setBrands(brs);
        setProductTypes(pts);
      })
      .catch((err) => console.error("Error loading master data:", err));

    if (productId) {
      getAdminProduct(productId)
        .then((p) => {
          setName(p.name || "");
          setSlug(p.slug || "");
          setShortDescription(p.shortDescription || "");
          setDescription(p.description || "");
          setStatus((p.status as "DRAFT" | "PUBLISHED") || "DRAFT");
          setWasPublished(p.status === "PUBLISHED");
          setVatRate(p.vatRate ?? 10);
          setBrandId(p.brandId || "");
          setProductTypeId(p.productTypeId || "");
          setIntroPosts(p.introPosts ?? (p.mainPost ? [p.mainPost] : []));
          setRelatedProducts(p.relatedProducts ?? []);
          setCategoryIds(p.categories?.map((c) => c.category.id) || []);
          setSeoTitle(p.seoTitle || "");
          setSeoDescription(p.seoDescription || "");

          if (p.images && p.images.length > 0) {
            setImages(
              p.images.map((img) => ({
                id: img.id,
                url: img.storageKey,
                storageKey: img.storageKey,
                alt: img.alt || "",
                status: "existing",
              })),
            );
          } else {
            setImages([]);
          }

          if (p.options && p.options.length > 0) {
            setOptions(
              p.options.map((opt) => {
                const mappings: Record<string, { specificationOptionId?: string; specificationValueNumber?: string | number }> = {};
                opt.values.forEach(v => {
                  if (v.specificationOptionId || v.specificationValueNumber != null) {
                    mappings[v.value] = {
                      specificationOptionId: v.specificationOptionId || undefined,
                      specificationValueNumber: v.specificationValueNumber ?? undefined,
                    };
                  }
                });
                return {
                  name: opt.name,
                  specificationDefinitionId: opt.specificationDefinitionId || undefined,
                  valuesString: opt.values.map((v) => v.value).join(", "),
                  valueMappings: mappings,
                };
              }),
            );
          } else {
            setOptions([]);
          }

          if (p.specifications && p.specifications.length > 0) {
            setProductSpecs(
              p.specifications.map((s) => ({
                specificationDefinitionId: s.definition?.id || s.specificationDefinitionId,
                specificationOptionId: s.selectOption?.id || s.specificationOptionId || undefined,
                valueText: s.valueText || undefined,
              })),
            );
          } else {
            setProductSpecs([]);
          }

          if (p.variants && p.variants.length > 0) {
            setVariants(
              p.variants.map((v) => ({
                id: v.id,
                sku: v.sku || "",
                pricingMode: v.pricingMode,
                price: v.price != null ? Number(v.price) : null,
                condition: v.condition,
                conditionNote: v.conditionNote || "",
                inventoryMode: v.inventoryMode,
                isDefault: v.isDefault,
                status: (v.status as "ACTIVE" | "INACTIVE") || "ACTIVE",
                quantity: v.inventories?.[0]?.quantity ?? 0,
                reservedQuantity: v.inventories?.[0]?.reservedQuantity ?? 0,
                shippingWeightGrams: v.shippingWeightGrams ?? null,
                shippingLengthCm: v.shippingLengthCm ?? null,
                shippingWidthCm: v.shippingWidthCm ?? null,
                shippingHeightCm: v.shippingHeightCm ?? null,
                optionValues:
                  v.optionValues?.map((ov) => ({
                    optionName: ov.value.option.name,
                    value: ov.value.value,
                  })) || [],
                specifications: (v.specifications || []).map((vs) => ({
                  specificationDefinitionId: vs.definition?.id || vs.specificationDefinitionId,
                  specificationOptionId: vs.selectOption?.id || vs.specificationOptionId || undefined,
                  valueText: vs.valueText || (vs.valueNumber != null ? String(vs.valueNumber) : undefined),
                })),
              })),
            );
          }
          setFetching(false);
        })
        .catch((err) => {
          console.error("Error loading product:", err);
          setLoadError("Không thể tải thông tin sản phẩm: " + (err instanceof Error ? err.message : "Lỗi không xác định"));
          setFetching(false);
        });
    }
  }, [productId]);

  // Load available specifications when productTypeId changes
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
    if (productTypeId) {
      getProductTypeSpecifications(productTypeId)
        .then((groups) => { if (active) setAvailableSpecs(groups || []); })
        .catch((err) => console.error("Error loading specifications:", err));
    } else {
      setAvailableSpecs([]);
    }
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [productTypeId]);

  // Helper: auto generate slug from name
  function handleNameChange(val: string) {
    setName(val);
    if (!productId && !slug) {
      const generatedSlug = val
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/[^a-z0-9\s-]/g, "")
        .trim()
        .replace(/\s+/g, "-");
      setSlug(generatedSlug);
    }
  }

  // Categories multi-select toggle
  function toggleCategory(catId: string) {
    setCategoryIds((prev) =>
      prev.includes(catId)
        ? prev.filter((id) => id !== catId)
        : [...prev, catId],
    );
  }

  // Image helpers
  function addImage() {
    setImages((prev) => [
      ...prev,
      {
        url: "",
        storageKey: "",
        alt: "",
        status: "existing",
      }
    ]);
  }

  function updateImage(
    index: number,
    field: keyof ImageFormState,
    value: string | number,
  ) {
    setImages((prev) =>
      prev.map((img, i) => {
        if (i === index) {
          const updated = { ...img, [field]: value };
          if (field === 'url') updated.storageKey = String(value);
          return updated;
        }
        return img;
      }),
    );
  }

  function removeImage(index: number) {
    setImages((prev) =>
      prev.map((img, i) => {
        if (i === index) {
          return { ...img, deleted: true };
        }
        return img;
      })
    );
  }

  function undoRemoveImage(index: number) {
    setImages((prev) =>
      prev.map((img, i) => {
        if (i === index) {
          return { ...img, deleted: false };
        }
        return img;
      })
    );
  }

  function moveImage(index: number, direction: "up" | "down") {
    setImages((prev) => {
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIndex];
      copy[targetIndex] = temp;
      return copy;
    });
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const selected = Array.from(files);
    if (e.target) e.target.value = "";
    setPendingProductFiles(selected.slice(1));
    setProductCropIndex(null);
    setProductCropFile(selected[0]);
  }

  async function editProductImage(index: number) {
    const image = images[index];
    if (!image) return;
    try {
      if (image.file) { setProductCropIndex(index); setProductCropFile(image.file); return; }
      const response = await fetch(getMediaUrl(image.storageKey || image.url));
      if (!response.ok) throw new Error("Không tải được ảnh hiện tại để chỉnh sửa.");
      const blob = await response.blob();
      const type = blob.type.startsWith("image/") ? blob.type : "image/jpeg";
      setProductCropIndex(index);
      setProductCropFile(new File([blob], image.url.split("/").pop() || "product-image.jpg", { type }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể mở ảnh để chỉnh sửa.");
    }
  }

  async function saveProductCrop(file: File) {
    const uploadedResults = await uploadStorageImages(file, "products");
    const uploaded = uploadedResults[0];
    if (!uploaded?.objectKey) throw new Error("Máy chủ không trả về thông tin ảnh.");
    const url = URL.createObjectURL(file);
    imageObjectUrls.current.add(url);
    const image: ImageFormState = { url, storageKey: uploaded.objectKey, alt: file.name.replace(/-edited\.[^.]+$/, "").replace(/\.[^/.]+$/, "").replace(/[-_]/g, " "), status: "success", file };
    if (productCropIndex === null) setImages((current) => [...current, image]);
    else setImages((current) => current.map((item, index) => index === productCropIndex ? { ...image, alt: item.alt } : item));
    setProductCropFile(null);
    setProductCropIndex(null);
    const [next, ...rest] = pendingProductFiles;
    setPendingProductFiles(rest);
    if (next) setProductCropFile(next);
  }

  function cancelProductCrop() {
    setProductCropIndex(null);
    setProductCropFile(null);
    const [next, ...rest] = pendingProductFiles;
    setPendingProductFiles(rest);
    if (next) setProductCropFile(next);
  }

  async function retryUpload(imgUrl: string) {
    const imgToRetry = images.find((i) => i.url === imgUrl);
    if (!imgToRetry || !imgToRetry.file) return;

    setImages((prev) =>
      prev.map((p) => (p.url === imgUrl ? { ...p, status: "uploading", errorMessage: undefined } : p))
    );

    try {
      const uploadedResults = await uploadStorageImages(imgToRetry.file as File, "products");
      const uploaded = uploadedResults[0];
      if (!uploaded?.objectKey) throw new Error("Upload failed");

      setImages((prev) =>
        prev.map((p) =>
          p.url === imgUrl
            ? { ...p, status: "success", storageKey: uploaded.objectKey }
            : p
        )
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Lỗi tải ảnh";
      setImages((prev) =>
        prev.map((p) =>
          p.url === imgUrl ? { ...p, status: "error", errorMessage: message } : p
        )
      );
    }
  }

  // Options helpers
  function addOption() {
    setOptions((prev) => [...prev, { name: "", valuesString: "", valueMappings: {} }]);
  }

  function updateOption<K extends keyof OptionFormState>(
    index: number,
    field: K,
    value: OptionFormState[K],
  ) {
    setOptions((prev) =>
      prev.map((opt, i) => {
        if (i !== index) return opt;
        if (field === "specificationDefinitionId" && !value) {
          return { ...opt, specificationDefinitionId: undefined, valueMappings: {} };
        }
        return { ...opt, [field]: value };
      }),
    );
  }

  function updateOptionMapping(
    index: number,
    valStr: string,
    field: "specificationOptionId" | "specificationValueNumber",
    value: string | number | undefined
  ) {
    setOptions((prev) =>
      prev.map((opt, i) => {
        if (i !== index) return opt;
        return {
          ...opt,
          valueMappings: {
            ...opt.valueMappings,
            [valStr]: {
              ...(opt.valueMappings[valStr] || {}),
              [field]: value,
            }
          }
        };
      })
    );
  }

  function removeOption(index: number) {
    const removedName = options[index]?.name;
    setOptions((prev) => prev.filter((_, i) => i !== index));
    // Also remove from variants
    if (removedName) {
      setVariants((prev) =>
        prev.map((v) => ({
          ...v,
          optionValues: v.optionValues.filter(
            (ov) => ov.optionName !== removedName,
          ),
        })),
      );
    }
  }

  // Parsed options for variant selector and payload
  const parsedOptions = options
    .map((opt) => ({
      name: opt.name.trim(),
      specificationDefinitionId: opt.specificationDefinitionId,
      values: opt.valuesString
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      valueMappings: opt.valueMappings,
    }))
    .filter((opt) => opt.name && opt.values.length > 0);

  // Variant helpers
  function addVariant() {
    const defaultOptionValues = parsedOptions.map((opt) => ({
      optionName: opt.name,
      value: opt.values[0] || "",
    }));

    setVariants((prev) => [
      ...prev,
      {
        sku: "",
        pricingMode: "FIXED",
        price: 0,
        condition: "NEW",
        conditionNote: "",
        inventoryMode: "ORDER_ON_REQUEST",
        isDefault: prev.length === 0,
        status: "ACTIVE",
        quantity: 0,
        reservedQuantity: 0,
        shippingWeightGrams: null,
        shippingLengthCm: null,
        shippingWidthCm: null,
        shippingHeightCm: null,
        optionValues: defaultOptionValues,
        specifications: [],
      },
    ]);
  }

  function updateVariantSpecification(
    variantIndex: number,
    defId: string,
    optionId?: string,
    valueText?: string,
  ) {
    setVariants((prev) =>
      prev.map((v, i) => {
        if (i !== variantIndex) return v;
        const currentSpecs = v.specifications || [];
        const filtered = currentSpecs.filter(
          (s) => s.specificationDefinitionId !== defId,
        );
        if (optionId || valueText) {
          filtered.push({
            specificationDefinitionId: defId,
            specificationOptionId: optionId || undefined,
            valueText: valueText || undefined,
          });
        }
        return { ...v, specifications: filtered };
      }),
    );
  }

  function updateProductSpecification(
    defId: string,
    optionId?: string,
    valueText?: string,
  ) {
    setProductSpecs((prev) => {
      const filtered = prev.filter(
        (s) => s.specificationDefinitionId !== defId,
      );
      if (optionId || valueText) {
        filtered.push({
          specificationDefinitionId: defId,
          specificationOptionId: optionId || undefined,
          valueText: valueText || undefined,
        });
      }
      return filtered;
    });
  }

  function updateVariant<K extends keyof VariantFormState>(
    index: number,
    field: K,
    value: VariantFormState[K],
  ) {
    setVariants((prev) =>
      prev.map((v, i) => {
        if (i !== index) {
          if (field === "isDefault" && value === true) {
            return { ...v, isDefault: false };
          }
          return v;
        }

        if (field === "pricingMode") {
          return {
            ...v,
            pricingMode: value as VariantFormState["pricingMode"],
            price: value === "CONTACT" ? null : (v.price ?? 0),
          };
        }

        return { ...v, [field]: value };
      }),
    );
  }

  function updateVariantOptionValue(
    variantIndex: number,
    optionName: string,
    val: string,
  ) {
    setVariants((prev) =>
      prev.map((v, i) => {
        if (i !== variantIndex) return v;
        const exists = v.optionValues.some(
          (ov) => ov.optionName === optionName,
        );
        const updated = exists
          ? v.optionValues.map((ov) =>
              ov.optionName === optionName ? { ...ov, value: val } : ov,
            )
          : [...v.optionValues, { optionName, value: val }];
        return { ...v, optionValues: updated };
      }),
    );
  }

  function removeVariant(index: number) {
    if (variants.length <= 1) return;
    const isRemovingDefault = variants[index]?.isDefault;
    setVariants((prev) => {
      const filtered = prev.filter((_, i) => i !== index);
      if (isRemovingDefault && filtered.length > 0) {
        filtered[0].isDefault = true;
      }
      return filtered;
    });
  }

  // Client-side Publish Guard validation
  function validateForm(): boolean {
    const errors: Record<string, string> = {};

    if (!name.trim()) errors.name = "Tên sản phẩm không được để trống";
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanSlug) {
      errors.slug = "Slug không được để trống";
    } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
      errors.slug = "Slug chỉ được chứa chữ thường không dấu, số và dấu '-'";
    }

    if (variants.length === 0) {
      errors.variants = "Sản phẩm phải có ít nhất 1 phiên bản (Variant)";
    }

    const readyImageCount = images.filter((image) => !image.deleted && (image.status === "existing" || image.status === "success")).length;
    if (status === "PUBLISHED" && !wasPublished && (readyImageCount < 3 || readyImageCount > 6)) {
      errors.images = `Sản phẩm mới cần từ 3 đến 6 ảnh để xuất bản (hiện có ${readyImageCount} ảnh).`;
    }

    const defaultCount = variants.filter((v) => v.isDefault).length;
    if (defaultCount !== 1) {
      errors.defaultVariant = "Phải chọn đúng 1 phiên bản mặc định";
    }

    // Check variants validity
    variants.forEach((v, idx) => {
      if (status === "PUBLISHED") {
        if (v.pricingMode === "FIXED") {
          if (v.price == null || Number(v.price) <= 0) {
            errors[`variant_${idx}_price`] = "Giá FIXED bắt buộc phải > 0";
          }
        } else if (v.pricingMode === "CONTACT") {
          if (v.price != null && Number(v.price) > 0) {
            errors[`variant_${idx}_price`] =
              "Giá CONTACT bắt buộc không có giá (null)";
          }
        }

        if (v.inventoryMode === "TRACKED") {
          if (v.quantity < 0) {
            errors[`variant_${idx}_quantity`] =
              "Số lượng tồn kho không được âm";
          }
          if (v.reservedQuantity < 0) {
            errors[`variant_${idx}_reserved`] =
              "Số lượng đặt trước không được âm";
          }
          if (v.reservedQuantity > v.quantity) {
            errors[`variant_${idx}_reserved`] =
              "Số lượng đặt trước không được vượt quá tồn kho";
          }
        }
      }
    });

    // Check duplicate option combinations
    if (parsedOptions.length > 0 && variants.length > 1) {
      const signatures = new Set<string>();
      variants.forEach((v, idx) => {
        const sig = parsedOptions
          .map((opt) => {
            const ov = v.optionValues.find((o) => o.optionName === opt.name);
            return `${opt.name}:${ov?.value || ""}`;
          })
          .sort()
          .join("|");
        if (signatures.has(sig)) {
          errors[`variant_${idx}_options`] =
            "Tổ hợp tùy chọn bị trùng với phiên bản khác";
        }
        signatures.add(sig);
      });
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    if (submitter?.dataset.productAction !== "save" && activeStep < 5) {
      goToStep(activeStep + 1);
      return;
    }
    setError(null);
    setServerValidationErrors([]);

    if (images.some((img) => !img.deleted && (img.status === "uploading" || img.status === "waiting" || img.status === "error"))) {
      setError("Vui lòng đợi ảnh tải lên hoàn tất và xử lý các ảnh bị lỗi trước khi lưu.");
      goToStep(2);
      return;
    }

    if (!validateForm()) {
      setError("Vui lòng kiểm tra và sửa các lỗi bên dưới trước khi lưu");
      const readyImageCount = images.filter((image) => !image.deleted && (image.status === "existing" || image.status === "success")).length;
      const needsImageCount = status === "PUBLISHED" && !wasPublished && (readyImageCount < 3 || readyImageCount > 6);
      const firstInvalidStep = needsImageCount ? 2 : !name.trim() || !slug.trim() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim().toLowerCase()) ? 1 : 4;
      goToStep(firstInvalidStep);
      return;
    }

    setLoading(true);

    const payload: CreateProductPayload = {
      name: name.trim(),
      slug: slug.trim().toLowerCase(),
      description: description.trim() || null,
      shortDescription: shortDescription.trim() || null,
      status,
      vatRate,
      brandId: brandId || null,
      productTypeId: productTypeId || null,
      categoryIds,
      relatedProductIds: relatedProducts.map(({ id }) => id),
      seoTitle: seoTitle.trim() || null,
      seoDescription: seoDescription.trim() || null,
      images: images
        .filter((img) => !img.deleted && img.storageKey && img.storageKey.trim())
        .map((img, idx) => ({
          id: img.id,
          url: img.storageKey!.trim(),
          alt: img.alt?.trim() || null,
          sortOrder: idx,
        })),
      options: parsedOptions.map((opt) => ({
        name: opt.name,
        specificationDefinitionId: opt.specificationDefinitionId || undefined,
        values: opt.values.map(valStr => {
           const mapped = opt.specificationDefinitionId ? opt.valueMappings?.[valStr] : undefined;
           if (mapped && (mapped.specificationOptionId || mapped.specificationValueNumber != null)) {
             return {
               value: valStr,
               ...mapped
             };
           }
           return valStr;
        }),
      })),
      specifications: productSpecs
        .filter((s) => !linkedDefinitionIds.has(s.specificationDefinitionId) && (s.specificationOptionId || s.valueText))
        .map((s) => ({
          specificationDefinitionId: s.specificationDefinitionId,
          specificationOptionId: s.specificationOptionId || null,
          valueText: s.valueText || null,
        })),
      variants: variants.map((v) => {
        const optionValues = parsedOptions
          .map((opt) => {
            const existingOv = v.optionValues.find(
              (ov) =>
                ov.optionName.trim().toLowerCase() ===
                opt.name.trim().toLowerCase(),
            );
            return {
              optionName: opt.name,
              value: existingOv?.value || opt.values[0] || "",
            };
          })
          .filter((ov) => ov.optionName && ov.value);

        return {
          id: v.id,
          sku: v.sku.trim() || null,
          pricingMode: v.pricingMode,
          price:
            v.pricingMode === "FIXED" && v.price != null && Number(v.price) > 0
              ? Number(v.price)
              : null,
          condition: v.condition,
          conditionNote: v.conditionNote.trim() || null,
          inventoryMode: v.inventoryMode,
          isDefault: v.isDefault,
          status: v.status,
          quantity: Number(v.quantity) || 0,
          reservedQuantity: Number(v.reservedQuantity) || 0,
          shippingWeightGrams: v.shippingWeightGrams ? Number(v.shippingWeightGrams) : null,
          shippingLengthCm: v.shippingLengthCm ? Number(v.shippingLengthCm) : null,
          shippingWidthCm: v.shippingWidthCm ? Number(v.shippingWidthCm) : null,
          shippingHeightCm: v.shippingHeightCm ? Number(v.shippingHeightCm) : null,
          optionValues,
          specifications: (v.specifications || [])
            .filter((s) => !linkedDefinitionIds.has(s.specificationDefinitionId) && (s.specificationOptionId || s.valueText))
            .map((s) => ({
              specificationDefinitionId: s.specificationDefinitionId,
              specificationOptionId: s.specificationOptionId || null,
              valueText: s.valueText || null,
              valueNumber: s.valueText && !isNaN(Number(s.valueText)) ? Number(s.valueText) : null,
            })),
        };
      }),
    };

    try {
      if (savedProductId) {
        await updateProduct(savedProductId, payload);
      } else {
        const created = await createProduct(payload);
        setSavedProductId(created.id);
        setIntroPosts(created.introPosts ?? []);
      }
      if (!savedProductId) setActiveStep(5);
      else router.push("/admin/products");
    } catch (err: unknown) {
      console.error("Save error:", err);
      if (err instanceof ApiError) {
        setServerValidationErrors(err.details);
        if (err.details[0]?.field) goToStep(getProductStepForError(err.details[0].field));
      }
      setError(err instanceof Error ? err.message : "Lỗi khi lưu sản phẩm. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  if (loadError) {
    return (
      <div className="bg-white rounded-lg p-8 shadow-sm border border-slate-200 text-center max-w-2xl mx-auto mt-8">
        <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
        <h3 className="text-xl font-bold text-slate-800 mb-2">Lỗi tải dữ liệu</h3>
        <p className="text-slate-600 mb-6">{loadError}</p>
        <div className="flex justify-center gap-4">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-6 py-2 bg-vnx-primary text-white rounded font-medium hover:bg-vnx-primary-hover"
          >
            Thử lại
          </button>
          <button
            type="button"
            onClick={() => router.push("/admin/products")}
            className="px-6 py-2 border border-slate-300 text-slate-700 rounded font-medium hover:bg-slate-50"
          >
            Quay lại danh sách
          </button>
        </div>
      </div>
    );
  }

  if (fetching) {
    return <AdminPageSkeleton kind="form" />;
  }

  const linkedDefinitionIds = new Set(options.map(o => o.specificationDefinitionId).filter(Boolean));
  const activeImages = images.filter((image) => !image.deleted && (image.status === "existing" || image.status === "success")).length;
  const basicsComplete = Boolean(name.trim() && slug.trim() && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim().toLowerCase()));
  const variantsComplete = variants.length > 0 && variants.filter((variant) => variant.isDefault).length === 1;
  const steps = [
    { number: 1, label: "Thông tin", summary: "Tên, URL, danh mục và mô tả", state: basicsComplete ? "Đã đủ thông tin bắt buộc" : "Cần tên và URL hợp lệ", complete: basicsComplete, required: true },
    { number: 2, label: "Hình ảnh", summary: "Ảnh đại diện và thư viện ảnh", state: activeImages ? `${activeImages} ảnh đã sẵn sàng` : "Có thể bỏ qua", complete: activeImages > 0, required: false },
    { number: 3, label: "Tùy chọn & thông số", summary: "Thuộc tính dùng để phân biệt phiên bản", state: options.length ? `${options.length} nhóm tùy chọn` : "Có thể bỏ qua nếu sản phẩm không có biến thể", complete: options.length > 0, required: false },
    { number: 4, label: "Phiên bản", summary: "Giá, kho, tình trạng và đóng gói", state: variantsComplete ? `${variants.length} phiên bản · đã chọn bản mặc định` : "Cần ít nhất một phiên bản mặc định", complete: variantsComplete, required: true },
    { number: 5, label: "SEO & xuất bản", summary: "Thông tin tìm kiếm và trạng thái hiển thị", state: `${seoTitle.trim() || seoDescription.trim() ? "Thông tin SEO đã nhập" : "SEO có thể bỏ qua"} · ${status === "PUBLISHED" ? "Sẽ xuất bản sau khi hợp lệ" : "Đang lưu dưới dạng bản nháp"}`, complete: true, required: false },
  ];
  const completedRequiredSteps = steps.filter((step) => step.required && step.complete).length;

  function goToStep(step: number) {
    setActiveStep(Math.min(steps.length, Math.max(1, step)));
    window.setTimeout(() => formRef.current?.parentElement?.parentElement?.scrollTo({ top: 0, behavior: "smooth" }), 0);
  }

  return (
    <>
    <form ref={formRef} data-product-form noValidate onSubmit={handleSubmit} className="w-full min-w-0 space-y-4 pb-8">
      <div className="sticky top-0 z-30 -mx-1 space-y-2 border-b border-slate-200 bg-white/95 px-1 pb-2 pt-1 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-600">Bước {activeStep}/5 <span className="ml-2 font-normal text-slate-500">Mục bắt buộc hoàn tất: {completedRequiredSteps}/2</span></p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => router.back()} className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">Hủy</button>
            <button ref={saveButtonRef} type="submit" data-product-action="save" disabled={loading} className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60">{loading ? <><Loader2 className="h-4 w-4 animate-spin" /> Đang lưu…</> : <><CheckCircle2 className="h-4 w-4" /> {savedProductId ? "Cập nhật" : "Lưu sản phẩm"}</>}</button>
          </div>
        </div>
        <nav aria-label="Các bước nhập sản phẩm" className="flex gap-1 overflow-x-auto pb-0.5">
          {steps.map((step) => <button key={step.number} type="button" aria-current={activeStep === step.number ? "step" : undefined} title={`${step.summary} — ${step.state}`} onClick={() => goToStep(step.number)} className={`inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-2 rounded-[2px] border px-3 py-1.5 text-left text-xs font-semibold transition-colors ${activeStep === step.number ? "border-vnx-primary bg-blue-50 text-vnx-primary" : "border-slate-200 bg-white text-slate-600 hover:border-[#a8b7a1] hover:bg-[#edf7dc] hover:text-vnx-primary"}`}><span className={`grid h-5 w-5 place-items-center rounded-full text-xs ${step.complete ? "bg-emerald-100 text-emerald-700" : step.required ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-500"}`}>{step.complete ? "✓" : step.number}</span>{step.label}</button>)}
        </nav>
      </div>
      {savedProductId && activeStep === 5 && <ProductIntroPostsField productId={savedProductId} productName={name} productSlug={slug} productStatus={status} initialPosts={introPosts} />}
      {error && (
        <div className="bg-red-50 border-l-4 border-red-500 p-4 text-red-700 flex items-start gap-3 rounded-r-md">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">{serverValidationErrors.length ? "Không thể lưu sản phẩm" : "Lỗi xác thực / Xuất bản"}</p>
            <p className="text-sm">{error}</p>
            {serverValidationErrors.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {serverValidationErrors.map((detail, index) => (
                  <li key={`${detail.field ?? "product"}-${index}`}>
                    <strong>{formatProductErrorField(detail.field)}:</strong> {formatProductErrorMessage(detail)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <div className="rounded-[2px] border border-blue-100 bg-blue-50/70 px-4 py-3">
        <p className="text-sm font-bold text-slate-900">Bước {steps[activeStep - 1].number}: {steps[activeStep - 1].label}</p>
        <p className="mt-0.5 text-xs text-slate-600">{steps[activeStep - 1].summary}. {steps[activeStep - 1].state}.</p>
      </div>

      {/* 1. THÔNG TIN CƠ BẢN */}
      <div id="product-basic" hidden={activeStep !== 1} className="scroll-mt-28 bg-white p-4 rounded-[2px] shadow-sm border border-slate-200 space-y-3">
        <h3 className="text-lg font-bold text-slate-800 border-b pb-3">
          1. Thông tin cơ bản
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Tên sản phẩm <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              className="w-full p-2.5 border rounded-md focus:ring-2 focus:ring-vnx-primary outline-none"
              placeholder="VD: RAM TeamGroup Elite 8GB DDR4"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
            />
            {fieldErrors.name && (
              <p className="text-xs text-red-600 mt-1">{fieldErrors.name}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Slug (Đường dẫn URL) <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              className="w-full p-2.5 border rounded-md focus:ring-2 focus:ring-vnx-primary outline-none"
              placeholder="vd: ram-teamgroup-elite-8gb-ddr4"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
            />
            <p className="text-xs text-slate-400 mt-1">
              URL xem sản phẩm:{" "}
              <code className="text-vnx-primary">/{slug || "slug"}/</code>
            </p>
            {fieldErrors.slug && (
              <p className="text-xs text-red-600 mt-1">{fieldErrors.slug}</p>
            )}
          </div>
        </div>

        <div>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-700">Mô tả ngắn<textarea rows={3} className="mt-1 w-full rounded-[2px] border border-slate-300 p-2.5 text-sm font-normal focus:border-vnx-primary focus:outline-none focus:ring-1 focus:ring-vnx-primary" placeholder="Tóm tắt tính năng chính, thông số nổi bật..." value={shortDescription} onChange={(e) => setShortDescription(e.target.value)} /></label>
            <label className="block text-sm font-semibold text-slate-700">Mô tả bổ sung<textarea rows={3} className="mt-1 w-full rounded-[2px] border border-slate-300 p-2.5 text-sm font-normal focus:border-vnx-primary focus:outline-none focus:ring-1 focus:ring-vnx-primary" placeholder="Thông tin bổ sung về sản phẩm..." value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Thương hiệu
            </label>
            <select
              className="w-full p-2.5 border rounded-md bg-white outline-none"
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
            >
              <option value="">-- Chưa chọn thương hiệu --</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Loại sản phẩm (Product Type)
            </label>
            <select
              className="w-full p-2.5 border rounded-md bg-white outline-none"
              value={productTypeId}
              onChange={(e) => setProductTypeId(e.target.value)}
            >
              <option value="">-- Chưa chọn loại sản phẩm --</option>
              {productTypes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="product-vat-rate" className="block text-sm font-semibold text-slate-700 mb-1">Thuế VAT</label>
            <select id="product-vat-rate" className="w-full rounded-md border bg-white p-2.5 outline-none" value={vatRate} onChange={(event) => setVatRate(Number(event.target.value))}>
              {[0, 5, 8, 10].map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
            </select>
            <p className="mt-1 text-xs text-amber-700">Đang dùng mức 10% tạm thời; cần rà soát trước production.</p>
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1">
            Danh mục sản phẩm (Hỗ trợ nhiều danh mục)
          </label>
          <div className="mt-2 flex flex-wrap gap-2 max-h-48 overflow-y-auto p-3 border rounded-md bg-slate-50">
            {categories.map((c) => {
              const isSelected = categoryIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleCategory(c.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition border ${
                    isSelected
                      ? "bg-vnx-primary text-white border-vnx-primary shadow-sm"
                      : "bg-white text-slate-700 border-slate-300 hover:border-slate-400"
                  }`}
                >
                  {isSelected ? "✓ " : "+ "}
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. HÌNH ẢNH & THƯ VIỆN ẢNH */}
      <div id="product-images" hidden={activeStep !== 2} className="scroll-mt-28 bg-white p-4 rounded-[2px] shadow-sm border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
          <div>
            <h3 className="text-lg font-bold text-slate-800">
              2. Hình ảnh sản phẩm
            </h3>
            <p className="text-xs text-slate-500">
              Ảnh đầu tiên sẽ là ảnh đại diện. Kéo thả hoặc dùng mũi tên để đổi thứ tự. JPG, PNG và WebP được lưu thành WebP.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-vnx-primary rounded hover:bg-vnx-primary-hover cursor-pointer shadow-sm transition">
              <Upload className="h-4 w-4" />
              Tải ảnh lên
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleFileUpload}
              />
            </label>
            <button
              type="button"
              onClick={addImage}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-vnx-primary border border-vnx-primary rounded hover:bg-[#edf7dc] transition"
            >
              <Plus className="h-4 w-4" /> Thêm link thủ công
            </button>
          </div>
        </div>

        <div className="flex items-center text-xs text-slate-500 font-medium">
          Đã xong: {images.filter(i => !i.deleted && (i.status === 'success' || i.status === 'existing')).length} / {images.filter(i => !i.deleted).length}
        </div>
        <p className="text-xs text-slate-600">Sản phẩm mới cần 3–6 ảnh để xuất bản.{fieldErrors.images && <span className="ml-1 font-semibold text-red-700">{fieldErrors.images}</span>}</p>

        {images.filter(i => !i.deleted).length === 0 ? (
          <div className="p-8 text-center border-2 border-dashed border-slate-200 rounded-lg text-slate-400 text-sm">
            <ImageIcon className="mx-auto h-8 w-8 text-slate-300 mb-2" />
            <p className="font-medium text-slate-600">Chưa có ảnh nào</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {images.map((img, idx) => {
              if (img.deleted) return null;
              const previewSrc = img.file ? img.url : getMediaUrl(img.storageKey || img.url);
              const isPrimary = idx === images.findIndex(i => !i.deleted);
              const isError = img.status === 'error';
              const isUploading = img.status === 'uploading' || img.status === 'waiting';

              return (
                <div
                  key={idx}
                  className={`relative flex flex-col gap-2 p-2 border rounded-xl transition ${
                    isPrimary
                      ? "bg-blue-50/40 border-blue-300 ring-2 ring-blue-500/20"
                      : "bg-white border-slate-200"
                  }`}
                >
                  {isPrimary && (
                    <div className="absolute -top-2 -left-2 z-10 bg-vnx-primary text-white text-xs font-bold px-2 py-0.5 rounded shadow-sm flex items-center gap-1">
                      <Star className="h-3 w-3 fill-current" /> Ảnh chính
                    </div>
                  )}

                  <div className="relative aspect-square w-full bg-slate-100 rounded-lg overflow-hidden flex flex-col items-center justify-center border border-slate-100">
                    {previewSrc ? (
                      <Image
                        src={previewSrc}
                        alt={img.alt || "preview"}
                        fill
                        unoptimized
                        className={`object-cover ${isUploading ? 'opacity-50 blur-sm' : ''} ${isError ? 'opacity-30 grayscale' : ''}`}
                      />
                    ) : (
                      <ImageIcon className="h-8 w-8 text-slate-300" />
                    )}

                    {isUploading && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-vnx-primary font-medium text-xs bg-white/60 backdrop-blur-sm">
                        <Loader2 className="h-6 w-6 animate-spin mb-1" />
                        Đang tải...
                      </div>
                    )}

                    {isError && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-red-600 text-center p-2 bg-white/80 backdrop-blur-sm">
                        <AlertCircle className="h-6 w-6 mb-1" />
                        <span className="text-xs font-bold">Không tải được ảnh</span>
                        <p className="text-xs line-clamp-2 mt-1 leading-tight">{img.errorMessage}</p>
                        <button
                          type="button"
                          onClick={() => retryUpload(img.url)}
                          className="mt-2 text-xs bg-red-100 hover:bg-red-200 text-red-700 px-2 py-1 rounded"
                        >
                          Thử lại
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 flex-1 flex flex-col">
                    <input
                      type="text"
                      className="w-full px-2 py-1.5 text-xs border rounded bg-slate-50 focus:bg-white transition"
                      placeholder="Alt text (SEO)"
                      value={img.alt}
                      onChange={(e) => updateImage(idx, "alt", e.target.value)}
                    />
                    
                    <details className="text-xs text-slate-500">
                      <summary className="cursor-pointer hover:text-slate-700">Chi tiết URL</summary>
                      <input
                        type="text"
                        className="w-full mt-1 px-2 py-1 border rounded bg-slate-50"
                        value={img.storageKey || img.url}
                        onChange={(e) => updateImage(idx, "url", e.target.value)}
                        placeholder="StorageKey"
                      />
                    </details>
                  </div>

                  <div className="flex items-center justify-between mt-auto pt-2 border-t border-slate-100">
                    <div className="flex gap-1">
                      <button type="button" aria-label="Chỉnh sửa ảnh" title="Cắt hoặc xoay ảnh" disabled={isUploading || !previewSrc} onClick={() => void editProductImage(idx)} className="p-1.5 text-slate-400 hover:text-vnx-primary hover:bg-[#edf7dc] rounded disabled:opacity-30"><Crop className="h-3.5 w-3.5" /></button>
                      <button
                        type="button"
                        onClick={() => moveImage(idx, "up")}
                        disabled={isPrimary}
                        className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveImage(idx, "down")}
                        disabled={idx === images.length - 1}
                        className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeImage(idx)}
                      className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded"
                      title="Xóa ảnh"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        
        {/* Undo queue */}
        {images.some(i => i.deleted) && (
          <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded text-xs flex flex-wrap gap-2 items-center">
            <span className="text-amber-800 font-medium">Đã xóa {images.filter(i => i.deleted).length} ảnh (sẽ bị xóa thật khi Lưu):</span>
            {images.map((img, idx) => {
              if (!img.deleted) return null;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => undoRemoveImage(idx)}
                  className="px-2 py-1 bg-white border border-amber-300 text-amber-700 hover:bg-amber-100 rounded shadow-sm"
                >
                  Hoàn tác {img.alt || img.storageKey || 'Ảnh'}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* 3. TÙY CHỌN SẢN PHẨM (OPTIONS) */}
      <div id="product-options" hidden={activeStep !== 3} className="scroll-mt-28 bg-white p-4 rounded-[2px] shadow-sm border border-slate-200 space-y-3">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <h3 className="text-lg font-bold text-slate-800">
              3. Nhóm tùy chọn (Options)
            </h3>
            <p className="text-xs text-slate-500">
              Ví dụ: &quot;Dung Lượng&quot; với các giá trị &quot;8GB,
              16GB&quot; để gán vào các phiên bản tương ứng.
            </p>
          </div>
          <button
            type="button"
            onClick={addOption}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-vnx-primary border border-vnx-primary rounded hover:bg-[#edf7dc]"
          >
            <Plus className="h-4 w-4" /> Thêm tùy chọn
          </button>
        </div>

        {options.length === 0 ? (
          <p className="text-sm text-slate-500 italic">
            Sản phẩm đơn (1 cấu hình) không cần tạo tùy chọn. Nếu sản phẩm có
            nhiều phiên bản (như RAM TeamGroup 8GB/16GB), hãy thêm tùy chọn tại
            đây.
          </p>
        ) : (
          <div className="space-y-4">
            {options.map((opt, idx) => {
              const selectedDef = availableSpecs.flatMap(g => g.definitions || []).find(d => d.id === opt.specificationDefinitionId);
              const isSelect = selectedDef?.dataType === 'SELECT';
              const isNumber = selectedDef?.dataType === 'NUMBER';
              const parsedVals = opt.valuesString.split(",").map((s) => s.trim()).filter(Boolean);

              return (
                <div
                  key={idx}
                  className="flex flex-col gap-3 p-4 border border-slate-200 rounded-lg bg-slate-50"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-1/4">
                      <label className="block text-xs font-semibold mb-1 text-slate-600">Tên Tùy Chọn</label>
                      <input
                        type="text"
                        className="w-full p-2 text-sm border rounded bg-white"
                        placeholder="VD: Dung Lượng"
                        value={opt.name}
                        onChange={(e) => updateOption(idx, "name", e.target.value)}
                      />
                    </div>
                    <div className="flex-1">
                      <label className="block text-xs font-semibold mb-1 text-slate-600">Các Giá Trị (cách nhau bởi dấu phẩy)</label>
                      <input
                        type="text"
                        className="w-full p-2 text-sm border rounded bg-white"
                        placeholder="VD: 8GB, 16GB"
                        value={opt.valuesString}
                        onChange={(e) =>
                          updateOption(idx, "valuesString", e.target.value)
                        }
                      />
                    </div>
                    <div className="w-1/4">
                      <label className="block text-xs font-semibold mb-1 text-vnx-primary">Liên kết Thông Số</label>
                      <select
                        className="w-full p-2 text-sm border rounded bg-white border-blue-200"
                        value={opt.specificationDefinitionId || ""}
                        onChange={(e) => updateOption(idx, "specificationDefinitionId", e.target.value || undefined)}
                      >
                        <option value="">-- Không liên kết --</option>
                        {availableSpecs.map(g => (
                          <optgroup key={g.id} label={g.name}>
                            {g.definitions?.filter(d => d.dataType === 'SELECT' || d.dataType === 'NUMBER').map(d => (
                              <option key={d.id} value={d.id}>{d.label}</option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeOption(idx)}
                      className="p-2 mt-6 text-red-500 hover:text-red-700 hover:bg-red-50 rounded shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  
                  {/* MAPPING UI */}
                  {selectedDef && parsedVals.length > 0 && (
                    <div className="pl-4 pt-3 mt-2 border-t border-slate-200 border-dashed">
                      <p className="text-xs font-medium text-slate-700 mb-2">
                        Ánh xạ giá trị cho: <span className="text-vnx-primary font-bold">{selectedDef.label}</span>
                      </p>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                        {parsedVals.map(val => (
                          <div key={val} className="flex items-center gap-2 bg-white border rounded p-2 text-sm">
                            <span className="w-1/3 truncate font-semibold text-slate-600" title={val}>{val}:</span>
                            {isSelect && (
                              <select 
                                className="flex-1 p-1 text-xs border rounded"
                                value={opt.valueMappings?.[val]?.specificationOptionId || ""}
                                onChange={(e) => updateOptionMapping(idx, val, "specificationOptionId", e.target.value || undefined)}
                              >
                                <option value="">- Chọn -</option>
                                {selectedDef.options?.map(o => (
                                  <option key={o.id} value={o.id}>{o.label || o.value}</option>
                                ))}
                              </select>
                            )}
                            {isNumber && (
                              <input 
                                type="number" 
                                className="flex-1 p-1 text-xs border rounded"
                                placeholder={`Nhập số... (${selectedDef.unit || ''})`}
                                value={opt.valueMappings?.[val]?.specificationValueNumber ?? ""}
                                onChange={(e) => updateOptionMapping(idx, val, "specificationValueNumber", e.target.value)}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3.1 THÔNG SỐ KỸ THUẬT CHUNG SẢN PHẨM */}
      {availableSpecs.length > 0 && (
        <div id="product-specs" hidden={activeStep !== 3} className="scroll-mt-28 bg-white p-4 rounded-[2px] shadow-sm border border-slate-200 space-y-3">
          <div className="border-b pb-3">
            <h3 className="text-lg font-bold text-slate-800">
              Thông số kỹ thuật chung (Sản phẩm)
            </h3>
            <p className="text-xs text-slate-500">
              Các thông số kỹ thuật dùng chung cho toàn bộ sản phẩm (không phụ thuộc vào từng phiên bản).
            </p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {availableSpecs.flatMap((g) => g.definitions || []).map((def) => {
              const currentVal = productSpecs.find(
                (s) => s.specificationDefinitionId === def.id,
              );
              const isLinked = linkedDefinitionIds.has(def.id);
              return (
                <div key={def.id} className={isLinked ? "opacity-60 pointer-events-none relative" : ""}>
                  <label className="text-xs font-semibold text-slate-700 block mb-1 pr-24">
                    {def.label} {def.unit && `(${def.unit})`}
                  </label>
                  {isLinked && <span className="absolute top-0 right-0 text-xs text-vnx-primary bg-blue-50 px-1 py-0.5 rounded border border-blue-100">Từ Option</span>}
                  {def.dataType === "SELECT" ? (
                    <select
                      className="w-full p-2 text-xs border rounded bg-white"
                      value={currentVal?.specificationOptionId || ""}
                      onChange={(e) =>
                        updateProductSpecification(
                          def.id,
                          e.target.value || undefined,
                          undefined,
                        )
                      }
                    >
                      <option value="">-- Không chọn --</option>
                      {def.options?.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label || opt.value}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      className="w-full p-2 text-xs border rounded bg-white"
                      placeholder={`Nhập ${def.label.toLowerCase()}`}
                      value={currentVal?.valueText || ""}
                      onChange={(e) =>
                        updateProductSpecification(
                          def.id,
                          undefined,
                          e.target.value,
                        )
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. PHIÊN BẢN (VARIANTS) */}
      <div id="product-variants" hidden={activeStep !== 4} className="scroll-mt-28 bg-white p-4 rounded-[2px] shadow-sm border border-slate-200 space-y-3">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <h3 className="text-lg font-bold text-slate-800">
              4. Danh sách phiên bản (Variants)
            </h3>
            <p className="text-xs text-slate-500">
              Mỗi sản phẩm phải có ít nhất 1 phiên bản và đúng 1 phiên bản mặc
              định.
            </p>
          </div>
          <button
            type="button"
            onClick={addVariant}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-vnx-primary border border-vnx-primary rounded hover:bg-[#edf7dc]"
          >
            <Plus className="h-4 w-4" /> Thêm phiên bản
          </button>
        </div>

        {fieldErrors.variants && (
          <p className="text-xs text-red-600 font-bold">
            {fieldErrors.variants}
          </p>
        )}
        {fieldErrors.defaultVariant && (
          <p className="text-xs text-red-600 font-bold">
            {fieldErrors.defaultVariant}
          </p>
        )}

        <div className="space-y-5">
          {variants.map((v, idx) => (
            <div
              key={idx}
              className={`p-4 border rounded-lg transition ${
                v.isDefault
                  ? "border-blue-500 bg-blue-50/20"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex items-center justify-between pb-3 border-b mb-3">
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="defaultVariant"
                      checked={v.isDefault}
                      onChange={() => updateVariant(idx, "isDefault", true)}
                      className="h-4 w-4 text-vnx-primary focus:ring-vnx-primary"
                    />
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Phiên bản #{idx + 1} {v.isDefault && "(Mặc định)"}
                    </span>
                  </label>
                </div>

                {variants.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeVariant(idx)}
                    className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded"
                    title="Xóa phiên bản"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Tùy chọn cho Variant nếu có parsedOptions */}
              {parsedOptions.length > 0 && (
                <div className="mb-4 p-3 bg-slate-50 border rounded-md">
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-2">
                    Tổ hợp tùy chọn
                  </label>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {parsedOptions.map((opt) => {
                      const selectedVal =
                        v.optionValues.find((ov) => ov.optionName === opt.name)
                          ?.value ||
                        opt.values[0] ||
                        "";
                      return (
                        <div key={opt.name}>
                          <span className="text-xs text-slate-600 block mb-1">
                            {opt.name}:
                          </span>
                          <select
                            className="w-full p-2 text-xs border rounded bg-white"
                            value={selectedVal}
                            onChange={(e) =>
                              updateVariantOptionValue(
                                idx,
                                opt.name,
                                e.target.value,
                              )
                            }
                          >
                            {opt.values.map((val) => (
                              <option key={val} value={val}>
                                {val}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                  {fieldErrors[`variant_${idx}_options`] && (
                    <p className="text-xs text-red-600 mt-1.5 font-bold">
                      {fieldErrors[`variant_${idx}_options`]}
                    </p>
                  )}
                </div>
              )}

              {/* Thông số kỹ thuật của Variant */}
              {availableSpecs.length > 0 && (
                <div className="mb-4 p-3 bg-blue-50/40 border border-blue-100 rounded-md">
                  <label className="block text-xs font-bold text-blue-900 uppercase mb-2">
                    Thông số kỹ thuật biến thể
                  </label>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {availableSpecs.flatMap((g) => g.definitions || []).map((def) => {
                      const currentVal = v.specifications?.find(
                        (s) => s.specificationDefinitionId === def.id,
                      );
                      const isLinked = linkedDefinitionIds.has(def.id);
                      return (
                        <div key={def.id} className={isLinked ? "opacity-60 pointer-events-none relative" : ""}>
                          <span className="text-xs text-slate-700 font-medium block mb-1 pr-14">
                            {def.label} {def.unit && `(${def.unit})`}:
                          </span>
                          {isLinked && <span className="absolute top-0 right-0 text-xs text-vnx-primary bg-blue-50 px-1 py-0.5 rounded border border-blue-100 mt-0.5">Auto</span>}
                          {def.dataType === "SELECT" ? (
                            <select
                              className="w-full p-2 text-xs border rounded bg-white"
                              value={currentVal?.specificationOptionId || ""}
                              onChange={(e) =>
                                updateVariantSpecification(
                                  idx,
                                  def.id,
                                  e.target.value || undefined,
                                  undefined,
                                )
                              }
                            >
                              <option value="">-- Chưa chọn --</option>
                              {def.options?.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label || opt.value}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              className="w-full p-2 text-xs border rounded bg-white"
                              placeholder={`Nhập ${def.label.toLowerCase()}`}
                              value={currentVal?.valueText || ""}
                              onChange={(e) =>
                                updateVariantSpecification(
                                  idx,
                                  def.id,
                                  undefined,
                                  e.target.value,
                                )
                              }
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Cấu hình giá, kho, SKU, condition */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chế độ giá <span className="text-red-500">*</span>
                  </label>
                  <select
                    className="w-full p-2 text-sm border rounded bg-white"
                    value={v.pricingMode}
                    onChange={(e) =>
                      updateVariant(idx, "pricingMode", e.target.value as VariantFormState["pricingMode"])
                    }
                  >
                    <option value="FIXED">FIXED (Giá cố định)</option>
                    <option value="CONTACT">CONTACT (Liên hệ)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Giá (VND){" "}
                    {v.pricingMode === "FIXED" && (
                      <span className="text-red-500">*</span>
                    )}
                  </label>
                  {v.pricingMode === "FIXED" ? (
                    <div className="relative"><input
                      type="text"
                      inputMode="numeric"
                      min="1"
                      className="w-full p-2 pr-9 text-sm border rounded bg-white font-semibold text-slate-900"
                      placeholder="110.000"
                      value={formatVndInput(v.price)}
                      onChange={(e) => updateVariant(idx, "price", e.target.value.replace(/\D/g, "") ? Number(e.target.value.replace(/\D/g, "")) : null)}
                    /><span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-500">₫</span></div>
                  ) : (
                    <div className="p-2 text-xs border rounded bg-slate-100 text-slate-500 font-medium">
                      Liên hệ (price = null)
                    </div>
                  )}
                  {fieldErrors[`variant_${idx}_price`] && (
                    <p className="text-xs text-red-600 mt-1">
                      {fieldErrors[`variant_${idx}_price`]}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chế độ kho
                  </label>
                  <select
                    className="w-full p-2 text-sm border rounded bg-white"
                    value={v.inventoryMode}
                    onChange={(e) =>
                      updateVariant(idx, "inventoryMode", e.target.value as VariantFormState["inventoryMode"])
                    }
                  >
                    <option value="ORDER_ON_REQUEST">
                      ORDER_ON_REQUEST (Theo yêu cầu)
                    </option>
                    <option value="TRACKED">TRACKED (Theo dõi tồn kho)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mã SKU
                  </label>
                  <input
                    type="text"
                    className="w-full p-2 text-sm border rounded bg-white"
                    placeholder="Không bắt buộc"
                    value={v.sku}
                    onChange={(e) => updateVariant(idx, "sku", e.target.value)}
                  />
                </div>
              </div>

              {/* Tồn kho chi tiết & tình trạng */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 mt-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tồn kho (Quantity)
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={!!v.id}
                    className="w-full p-2 text-sm border rounded bg-white disabled:bg-slate-100 disabled:text-slate-500"
                    value={v.quantity}
                    onChange={(e) =>
                      updateVariant(idx, "quantity", Number(e.target.value))
                    }
                  />
                  {v.id && <p className="mt-1 text-xs leading-4 text-slate-500">Tồn kho hiện tại chỉ xem ở đây. Dùng mục Kho hàng để ghi nhận nhập, xuất hoặc điều chỉnh kèm lý do.</p>}
                  {fieldErrors[`variant_${idx}_quantity`] && (
                    <p className="text-xs text-red-600 mt-1">
                      {fieldErrors[`variant_${idx}_quantity`]}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Đặt trước (Reserved)
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled
                    className="w-full p-2 text-sm border rounded bg-slate-100 text-slate-500"
                    value={v.reservedQuantity}
                    onChange={(e) =>
                      updateVariant(
                        idx,
                        "reservedQuantity",
                        Number(e.target.value),
                      )
                    }
                  />
                  <p className="mt-1 text-xs leading-4 text-slate-500">Được cập nhật tự động theo các đơn hàng.</p>
                  {fieldErrors[`variant_${idx}_reserved`] && (
                    <p className="text-xs text-red-600 mt-1">
                      {fieldErrors[`variant_${idx}_reserved`]}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tình trạng
                  </label>
                  <select
                    className="w-full p-2 text-sm border rounded bg-white"
                    value={v.condition}
                    onChange={(e) =>
                      updateVariant(idx, "condition", e.target.value as VariantFormState["condition"])
                    }
                  >
                    <option value="NEW">NEW (Mới 100%)</option>
                    <option value="REFURBISHED">REFURBISHED (Tân trang)</option>
                    <option value="USED">USED (Đã qua sử dụng)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ghi chú tình trạng
                  </label>
                  <input
                    type="text"
                    className="w-full p-2 text-sm border rounded bg-white"
                    placeholder="VD: Full box, bảo hành hãng..."
                    value={v.conditionNote}
                    onChange={(e) =>
                      updateVariant(idx, "conditionNote", e.target.value)
                    }
                  />
                </div>
              </div>
              <div className="mt-4 rounded-[2px] border border-slate-200 bg-slate-50 p-3">
                <p className="mb-2 text-xs font-bold text-slate-800">Thông số đóng gói · bắt buộc để báo phí GHN / Ahamove</p>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {([
                    ["shippingWeightGrams", "Khối lượng (g)", 50000],
                    ["shippingLengthCm", "Dài (cm)", 200],
                    ["shippingWidthCm", "Rộng (cm)", 200],
                    ["shippingHeightCm", "Cao (cm)", 200],
                  ] as const).map(([field, label, max]) => <label key={field} className="text-xs font-semibold text-slate-700">{label}<input type="number" min="1" max={max} value={v[field] ?? ""} onChange={(event) => updateVariant(idx, field, event.target.value === "" ? null : Number(event.target.value))} placeholder="Chưa nhập" className="mt-1 w-full rounded-[2px] border border-slate-300 bg-white p-2 text-sm font-normal" /></label>)}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5. CẤU HÌNH SEO */}
      <div id="product-seo" hidden={activeStep !== 5} className="scroll-mt-28 bg-white p-4 rounded-[2px] shadow-sm border border-slate-200 space-y-3">
        <h3 className="text-lg font-bold text-slate-800 border-b pb-3">
          5. Cấu hình SEO & Canonical
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              SEO Title
            </label>
            <input
              type="text"
              className="w-full p-2.5 border rounded-md"
              placeholder="Tiêu đề trang khi tìm kiếm trên Google"
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              SEO Description
            </label>
            <textarea
              rows={2}
              className="w-full p-2.5 border rounded-md"
              placeholder="Mô tả tóm tắt xuất hiện trên công cụ tìm kiếm"
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div hidden={activeStep !== 5}>
        <ProductRelatedProductsField productId={productId} value={relatedProducts} onChange={setRelatedProducts} />
      </div>

      {/* 6. TRẠNG THÁI & XUẤT BẢN */}
      <div id="product-publish" hidden={activeStep !== 5} className="scroll-mt-28 bg-white p-4 rounded-[2px] shadow-sm border border-slate-200 space-y-3">
        <h3 className="text-lg font-bold text-slate-800 border-b pb-3">
          6. Trạng thái xuất bản
        </h3>
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1">
            Trạng thái (Status)
          </label>
          <select
            className="w-full p-2.5 border rounded-md bg-white font-semibold"
            value={status}
            onChange={(e) => setStatus(e.target.value as "DRAFT" | "PUBLISHED")}
          >
            <option value="DRAFT">
              DRAFT (Bản nháp - Có thể lưu khi chưa đầy đủ)
            </option>
            <option value="PUBLISHED">
              PUBLISHED (Xuất bản - Yêu cầu thỏa mãn Publish Guard)
            </option>
          </select>
          <div className="mt-2 text-xs text-slate-500 bg-slate-50 p-3 rounded border">
            <p className="font-bold text-slate-700">Quy tắc Publish Guard:</p>
            <ul className="list-disc pl-4 mt-1 space-y-0.5">
              <li>Slug hợp lệ, không xung đột đường dẫn hệ thống.</li>
              <li>Có ít nhất 1 phiên bản và đúng 1 phiên bản mặc định.</li>
              <li>
                Phiên bản FIXED bắt buộc giá &gt; 0; phiên bản CONTACT được phép
                không có giá.
              </li>
              <li>
                TRACKED: Tồn kho &ge; 0, Đặt trước &ge; 0 và Đặt trước &le; Tồn
                kho.
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-3">
        <button type="button" disabled={activeStep === 1} onClick={() => goToStep(activeStep - 1)} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">Quay lại</button>
        <button type="button" disabled={loading} onClick={(event) => {
          event.preventDefault();
          if (activeStep < steps.length) goToStep(activeStep + 1);
          else if (formRef.current && saveButtonRef.current) formRef.current.requestSubmit(saveButtonRef.current);
        }} className={`h-10 cursor-pointer rounded-[2px] px-5 text-sm font-bold text-white disabled:cursor-wait disabled:opacity-60 ${activeStep < steps.length ? "bg-vnx-primary hover:bg-vnx-primary-hover" : "inline-flex items-center gap-2 bg-vnx-primary hover:bg-vnx-primary-hover"}`}>
          {activeStep < steps.length ? `Tiếp theo: ${steps[activeStep].label} →` : <>{loading ? <><Loader2 className="h-4 w-4 animate-spin" /> Đang lưu…</> : <><CheckCircle2 className="h-4 w-4" /> {savedProductId ? "Cập nhật sản phẩm" : "Tạo sản phẩm"}</>}</>}
        </button>
      </div>

    </form>
    {productCropFile && <ImageCropDialog file={productCropFile} title={productCropIndex === null ? `Chỉnh ảnh sản phẩm${pendingProductFiles.length ? ` · còn ${pendingProductFiles.length + 1} ảnh` : ""}` : "Chỉnh sửa ảnh sản phẩm"} onCancel={cancelProductCrop} onConfirm={saveProductCrop} />}
    </>
  );
}
