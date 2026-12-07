import { browserApi } from "../http/browser-api";

// ----------------------
// Types
// ----------------------
export type AdminCategory = {
  id: string;
  name: string;
  slug: string;
  parentId?: string | null;
  status: string;
  imageStorageKey?: string | null;
  imageAlt?: string | null;
};

export type AdminBrand = {
  id: string;
  name: string;
  slug: string;
  status: string;
};

export type AdminProductType = {
  id: string;
  name: string;
  slug: string;
};

export type AdminRelatedProduct = {
  id: string;
  name: string;
  slug: string;
  status: string;
  images?: { id: string; storageKey: string; alt?: string | null; sortOrder: number }[];
  variants?: { id: string; sku?: string | null; price?: string | number | null; pricingMode: "FIXED" | "CONTACT"; isDefault: boolean }[];
};

export type AdminImageInput = {
  id?: string;
  url: string;
  alt?: string | null;
  sortOrder: number;
};

export type AdminOptionValueInput = {
  value: string;
  specificationOptionId?: string | null;
  specificationValueNumber?: number | string | null;
};

export type AdminOptionInput = {
  name: string;
  specificationDefinitionId?: string | null;
  values: (string | AdminOptionValueInput)[];
};

export type AdminVariantOptionValueInput = {
  optionName: string;
  value: string;
};

export type AdminVariantInput = {
  id?: string;
  sku?: string | null;
  pricingMode: "FIXED" | "CONTACT";
  price?: number | null;
  condition: "NEW" | "REFURBISHED" | "USED";
  conditionNote?: string | null;
  inventoryMode: "TRACKED" | "ORDER_ON_REQUEST";
  isDefault: boolean;
  status: "ACTIVE" | "INACTIVE";
  quantity: number;
  reservedQuantity: number;
  shippingWeightGrams?: number | null;
  shippingLengthCm?: number | null;
  shippingWidthCm?: number | null;
  shippingHeightCm?: number | null;
  optionValues?: AdminVariantOptionValueInput[];
};

export type AdminProduct = {
  id: string;
  name: string;
  slug: string;
  status: string;
  mainPost?: { id: string; title: string; kind: string; status: string; slug?: string | null } | null;
  introPosts?: { id: string; title: string; kind: string; status: string; slug?: string | null }[];
  description?: string | null;
  shortDescription?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  vatRate: number;
  brandId?: string | null;
  productTypeId?: string | null;
  brand?: AdminBrand | null;
  productType?: AdminProductType | null;
  relatedProducts?: AdminRelatedProduct[];
  categories?: { category: AdminCategory }[];
  options?: {
    id: string;
    name: string;
    sortOrder: number;
    specificationDefinitionId?: string | null;
    values: { 
      id: string; 
      value: string; 
      sortOrder: number;
      specificationOptionId?: string | null;
      specificationValueNumber?: number | null;
    }[];
  }[];
  variants?: {
    id: string;
    sku?: string | null;
    pricingMode: "FIXED" | "CONTACT";
    price?: string | number | null;
    discountType?: "PERCENTAGE" | "FIXED" | null;
    discountValue?: string | number | null;
    salePrice?: string | number | null;
    condition: "NEW" | "REFURBISHED" | "USED";
    conditionNote?: string | null;
    inventoryMode: "TRACKED" | "ORDER_ON_REQUEST";
    shippingWeightGrams?: number | null;
    shippingLengthCm?: number | null;
    shippingWidthCm?: number | null;
    shippingHeightCm?: number | null;
    isDefault: boolean;
    status: string;
    inventories?: { quantity: number; reservedQuantity: number }[];
    optionValues?: {
      value: {
        value: string;
        option: {
          name: string;
        };
      };
    }[];
    specifications?: {
      id: string;
      specificationDefinitionId: string;
      valueText?: string | null;
      valueNumber?: number | null;
      specificationOptionId?: string | null;
      selectOption?: { id: string; value: string; label: string } | null;
      definition?: { id: string; key: string; label: string; unit?: string | null; group?: { id: string; name: string } | null } | null;
    }[];
  }[];
  images?: { id: string; storageKey: string; alt?: string | null; sortOrder: number }[];
  specifications?: {
    id: string;
    specificationDefinitionId: string;
    valueText?: string | null;
    valueNumber?: number | null;
    valueBoolean?: boolean | null;
    specificationOptionId?: string | null;
    selectOption?: { id: string; value: string; label: string } | null;
    definition?: { id: string; key: string; label: string; unit?: string | null; group?: { id: string; name: string } | null } | null;
  }[];
};

export type AdminProductListResponse = {
  items: AdminProduct[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  facets: {
    categoryTotal: number;
    categories: { id: string; name: string; count: number }[];
    brandTotal: number;
    brands: { id: string; name: string; count: number }[];
    statusTotal: number;
    statuses: { value: string; count: number }[];
    conditionTotal: number;
    conditions: { value: string; count: number }[];
  };
};

export type AdminNotification = {
  id: string;
  type: "ORDER_CREATED" | "CHAT_MESSAGE" | "SHIPMENT_STATUS" | "PAYMENT_SUCCESS" | "PAYMENT_REVIEW" | "ORDER_ISSUE" | "LOW_STOCK" | "CONSULTATION_REQUEST" | "PRODUCT_REVIEW";
  title: string;
  body: string;
  href: string;
  dedupeKey?: string | null;
  createdAt: string;
  readAt: string | null;
};

export type AdminSpecificationOption = {
  id: string;
  value: string;
  label: string;
  sortOrder: number;
  status: "ACTIVE" | "INACTIVE";
  specificationDefinitionId: string;
};

export type AdminSpecificationDefinition = {
  id: string;
  key: string;
  label: string;
  dataType: "TEXT" | "NUMBER" | "BOOLEAN" | "SELECT";
  unit?: string | null;
  sortOrder: number;
  isRequired: boolean;
  isFilterable: boolean;
  groupId: string;
  options?: AdminSpecificationOption[];
};

export type AdminSpecificationGroup = {
  id: string;
  name: string;
  sortOrder: number;
  productTypeId: string;
  definitions: AdminSpecificationDefinition[];
};

export type AdminSpecificationValueInput = {
  id?: string;
  specificationDefinitionId: string;
  valueText?: string | null;
  valueNumber?: number | string | null;
  valueBoolean?: boolean | null;
  specificationOptionId?: string | null;
};

export type CreateProductPayload = {
  name: string;
  slug: string;
  status: string;
  description?: string | null;
  shortDescription?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  vatRate: number;
  brandId?: string | null;
  productTypeId?: string | null;
  categoryIds?: string[];
  relatedProductIds?: string[];
  images?: AdminImageInput[];
  options?: AdminOptionInput[];
  variants?: AdminVariantInput[];
  specifications?: AdminSpecificationValueInput[];
};

// ----------------------
// Category
// ----------------------
export const getAdminCategories = () => browserApi<AdminCategory[]>("/catalog/categories");
export const getAdminCategory = (id: string) => browserApi<AdminCategory>(`/catalog/categories/${id}`);
export const createCategory = <T extends object>(data: T) => browserApi<AdminCategory>("/catalog/categories", { method: "POST", body: JSON.stringify(data) });
export const updateCategory = <T extends object>(id: string, data: T) => browserApi<AdminCategory>(`/catalog/categories/${id}`, { method: "PUT", body: JSON.stringify(data) });

// ----------------------
// Brand
// ----------------------
export const getAdminBrands = () => browserApi<AdminBrand[]>("/catalog/brands");
export const createBrand = <T extends object>(data: T) => browserApi<AdminBrand>("/catalog/brands", { method: "POST", body: JSON.stringify(data) });

// ----------------------
// Product Type
// ----------------------
export const getAdminProductTypes = () => browserApi<AdminProductType[]>("/catalog/product-types");
export const createProductType = <T extends object>(data: T) => browserApi<AdminProductType>("/catalog/product-types", { method: "POST", body: JSON.stringify(data) });

// ----------------------
// Specifications
// ----------------------
export const getProductTypeSpecifications = (productTypeId: string) =>
  browserApi<AdminSpecificationGroup[]>(`/catalog/product-types/${productTypeId}/specifications`);

export const createSpecificationGroup = (data: { productTypeId: string; name: string; sortOrder?: number }) =>
  browserApi<AdminSpecificationGroup>("/admin/specification-groups", { method: "POST", body: JSON.stringify(data) });

export const updateSpecificationGroup = (id: string, data: { name?: string; sortOrder?: number }) =>
  browserApi<AdminSpecificationGroup>(`/admin/specification-groups/${id}`, { method: "PUT", body: JSON.stringify(data) });

export const deleteSpecificationGroup = (id: string) =>
  browserApi<{ id: string }>(`/admin/specification-groups/${id}`, { method: "DELETE" });

export const createSpecificationDefinition = (data: {
  groupId: string;
  key: string;
  label: string;
  dataType: "TEXT" | "NUMBER" | "BOOLEAN" | "SELECT";
  unit?: string | null;
  sortOrder?: number;
  isRequired?: boolean;
  isFilterable?: boolean;
  options?: { value: string; label: string; sortOrder?: number }[];
}) =>
  browserApi<AdminSpecificationDefinition>("/admin/specification-definitions", { method: "POST", body: JSON.stringify(data) });

export const updateSpecificationDefinition = (
  id: string,
  data: {
    key?: string;
    label?: string;
    dataType?: "TEXT" | "NUMBER" | "BOOLEAN" | "SELECT";
    unit?: string | null;
    sortOrder?: number;
    isRequired?: boolean;
    isFilterable?: boolean;
    groupId?: string;
  },
) =>
  browserApi<AdminSpecificationDefinition>(`/admin/specification-definitions/${id}`, { method: "PUT", body: JSON.stringify(data) });

export const deleteSpecificationDefinition = (id: string) =>
  browserApi<{ id: string }>(`/admin/specification-definitions/${id}`, { method: "DELETE" });

export const createSpecificationOption = (data: {
  specificationDefinitionId: string;
  value: string;
  label: string;
  sortOrder?: number;
  status?: "ACTIVE" | "INACTIVE";
}) =>
  browserApi<AdminSpecificationOption>("/admin/specification-options", { method: "POST", body: JSON.stringify(data) });

export const updateSpecificationOption = (
  id: string,
  data: {
    value?: string;
    label?: string;
    sortOrder?: number;
    status?: "ACTIVE" | "INACTIVE";
  },
) =>
  browserApi<AdminSpecificationOption>(`/admin/specification-options/${id}`, { method: "PUT", body: JSON.stringify(data) });

export const deleteSpecificationOption = (id: string) =>
  browserApi<{ id: string }>(`/admin/specification-options/${id}`, { method: "DELETE" });

// ----------------------
// Product
// ----------------------
export const getAdminProducts = (params: URLSearchParams | string) => browserApi<AdminProductListResponse>(`/admin/catalog/products?${params.toString()}`);
export const getAdminProduct = (id: string) => browserApi<AdminProduct>(`/admin/catalog/products/${id}`);
export const getAdminNotifications = () =>
  browserApi<{ items: AdminNotification[]; unreadCount: number }>("/admin/notifications", { cache: "no-store" });
export const markAdminNotificationRead = (id: string) =>
  browserApi<{ success: boolean }>(`/admin/notifications/${id}/read`, { method: "PATCH" });
export const markAllAdminNotificationsRead = () =>
  browserApi<{ success: boolean; updated: number }>("/admin/notifications/read-all", { method: "PATCH" });
export const createProduct = (data: CreateProductPayload) => browserApi<AdminProduct>("/admin/catalog/products", { method: "POST", body: JSON.stringify(data) });
export const updateProduct = (id: string, data: Partial<CreateProductPayload>) => browserApi<AdminProduct>(`/admin/catalog/products/${id}`, { method: "PUT", body: JSON.stringify(data) });

// ----------------------
// Storage
// ----------------------
export type UploadedFileResult = {
  objectKey: string;
  publicUrl: string;
  originalName?: string;
};

export const uploadStorageImages = async (
  files: File[] | FileList | File,
  folder: string = "products",
): Promise<UploadedFileResult[]> => {
  const formData = new FormData();
  if (Array.isArray(files)) {
    for (const f of files) {
      formData.append("files", f);
    }
  } else if (typeof FileList !== "undefined" && files instanceof FileList) {
    for (let i = 0; i < files.length; i++) {
      formData.append("files", files[i]);
    }
  } else {
    formData.append("files", files as File);
  }
  formData.append("folder", folder);

  const res = await browserApi<
    UploadedFileResult[] | { success?: boolean; data?: UploadedFileResult[] }
  >("/storage/upload-multiple", {
    method: "POST",
    body: formData,
  });

  if (Array.isArray(res)) {
    return res;
  }
  if (res && "data" in res && Array.isArray(res.data)) {
    return res.data;
  }
  return [];
};

export const uploadStorageImage = async (
  file: File,
  folder: string = "categories",
): Promise<UploadedFileResult> => {
  const results = await uploadStorageImages(file, folder);
  if (!results || results.length === 0 || !results[0]?.objectKey) {
    throw new Error("Máy chủ không trả về thông tin ảnh tải lên");
  }
  return results[0];
};
