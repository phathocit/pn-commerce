import { z } from 'zod';
import {
  ProductStatus,
  PricingMode,
  ProductCondition,
  InventoryMode,
  CouponDiscountType,
  CommonStatus,
} from '../../../../generated/prisma/client';

export const productVariantOptionValueResponseSchema = z.object({
  id: z.string(),
  optionValue: z.object({
    id: z.string(),
    value: z.string(),
    option: z.object({
      id: z.string(),
      name: z.string(),
    }),
  }),
});

export const productVariantResponseSchema = z.object({
  id: z.string(),
  sku: z.string().nullable(),
  pricingMode: z.enum(PricingMode),
  price: z.number().nullable(),
  discountType: z.enum(CouponDiscountType).nullable().optional(),
  discountValue: z.number().nullable().optional(),
  salePrice: z.number().nullable().optional(),
  promotionEndsAt: z.string().datetime().nullable().optional(),
  condition: z.enum(ProductCondition),
  conditionNote: z.string().nullable(),
  inventoryMode: z.enum(InventoryMode),
  shippingWeightGrams: z.number().int().nullable().optional(),
  shippingLengthCm: z.number().int().nullable().optional(),
  shippingWidthCm: z.number().int().nullable().optional(),
  shippingHeightCm: z.number().int().nullable().optional(),
  isDefault: z.boolean(),
  status: z.string(),
  quantity: z.number().int().optional(),
  reservedQuantity: z.number().int().optional(),
  optionValues: z.array(productVariantOptionValueResponseSchema).optional(),
});

export const productImageResponseSchema = z.object({
  id: z.string(),
  url: z.string(),
  alt: z.string().nullable(),
  sortOrder: z.number().int(),
});

export const productOptionValueResponseSchema = z.object({
  id: z.string(),
  value: z.string(),
  sortOrder: z.number().int(),
});

export const productOptionResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  sortOrder: z.number().int(),
  values: z.array(productOptionValueResponseSchema),
});

export const productAdminDetailResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  status: z.enum(ProductStatus),
  description: z.string().nullable(),
  shortDescription: z.string().nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  vatRate: z.number().int(),
  brandId: z.string().nullable(),
  productTypeId: z.string().nullable(),
  brand: z
    .object({
      id: z.string(),
      name: z.string(),
    })
    .nullable()
    .optional(),
  productType: z
    .object({
      id: z.string(),
      name: z.string(),
    })
    .nullable()
    .optional(),
  productCategories: z.array(
    z.object({
      categoryId: z.string(),
      category: z.object({
        id: z.string(),
        name: z.string(),
      }),
    }),
  ),
  images: z.array(productImageResponseSchema),
  options: z.array(productOptionResponseSchema),
  variants: z.array(productVariantResponseSchema),
  createdAt: z.date().or(z.string()),
  updatedAt: z.date().or(z.string()),
});

export type ProductAdminDetailResponse = z.infer<
  typeof productAdminDetailResponseSchema
>;

export const productAdminListResponseSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    status: z.enum(ProductStatus),
    createdAt: z.date().or(z.string()),
    updatedAt: z.date().or(z.string()),
    brand: z.object({ name: z.string() }).nullable().optional(),
    productType: z.object({ name: z.string() }).nullable().optional(),
    variants: z.array(
      z.object({
        id: z.string(),
        price: z.number().nullable(),
        pricingMode: z.enum(PricingMode),
        isDefault: z.boolean(),
      }),
    ),
    images: z.array(
      z.object({
        url: z.string(),
      }),
    ),
  }),
);

export type ProductAdminListResponse = z.infer<
  typeof productAdminListResponseSchema
>;
