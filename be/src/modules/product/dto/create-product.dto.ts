import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import {
  ProductStatus,
  PricingMode,
  ProductCondition,
  InventoryMode,
} from '../../../../generated/prisma/client';

export const VariantOptionValueInputSchema = z.object({
  optionName: z.string().min(1),
  value: z.string().min(1),
});

export const SpecificationValueInputSchema = z.object({
  id: z.string().optional(),
  specificationDefinitionId: z.string().min(1),
  valueText: z.string().optional().nullable(),
  valueNumber: z.union([z.number(), z.string()]).optional().nullable(),
  valueBoolean: z.boolean().optional().nullable(),
  specificationOptionId: z.string().optional().nullable(),
});

export const VariantInputSchema = z.object({
  id: z.string().optional(),
  sku: z.string().optional().nullable(),
  pricingMode: z.enum(PricingMode).default(PricingMode.FIXED),
  price: z.union([z.number(), z.string()]).optional().nullable(),
  condition: z.enum(ProductCondition).default(ProductCondition.NEW),
  conditionNote: z.string().optional().nullable(),
  inventoryMode: z.enum(InventoryMode).default(InventoryMode.ORDER_ON_REQUEST),
  isDefault: z.boolean().default(false),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
  quantity: z.number().int().default(0),
  reservedQuantity: z.number().int().default(0),
  shippingWeightGrams: z.number().int().min(1).max(50000).optional().nullable(),
  shippingLengthCm: z.number().int().min(1).max(200).optional().nullable(),
  shippingWidthCm: z.number().int().min(1).max(200).optional().nullable(),
  shippingHeightCm: z.number().int().min(1).max(200).optional().nullable(),
  optionValues: z.array(VariantOptionValueInputSchema).optional().default([]),
  specifications: z.array(SpecificationValueInputSchema).optional().default([]),
});

export const ImageInputSchema = z.object({
  id: z.string().optional(),
  url: z.string().min(1),
  alt: z.string().optional().nullable(),
  sortOrder: z.number().int().default(0),
});

export const OptionValueInputSchema = z.object({
  value: z.string().min(1),
  specificationOptionId: z.string().optional().nullable(),
  specificationValueNumber: z.union([z.number(), z.string()]).optional().nullable(),
});

export const OptionInputSchema = z.object({
  name: z.string().min(1),
  values: z.array(z.union([z.string().min(1), OptionValueInputSchema])),
  specificationDefinitionId: z.string().optional().nullable(),
});

export const CreateProductSchema = z.object({
  name: z.string().min(1, 'Tên sản phẩm không được để trống'),
  slug: z.string().min(1, 'Slug không được để trống'),
  status: z.enum(ProductStatus).default(ProductStatus.DRAFT),
  description: z.string().optional().nullable(),
  shortDescription: z.string().optional().nullable(),
  seoTitle: z.string().optional().nullable(),
  seoDescription: z.string().optional().nullable(),
  vatRate: z.union([z.literal(0), z.literal(5), z.literal(8), z.literal(10)]).default(10),
  brandId: z.string().optional().nullable(),
  productTypeId: z.string().optional().nullable(),
  categoryIds: z.array(z.string()).optional().default([]),
  relatedProductIds: z
    .array(z.string().min(1))
    .max(6)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      'Sản phẩm liên quan không được trùng',
    )
    .optional()
    .default([]),
  images: z.array(ImageInputSchema).optional().default([]),
  options: z.array(OptionInputSchema).optional().default([]),
  variants: z.array(VariantInputSchema).optional().default([]),
  specifications: z.array(SpecificationValueInputSchema).optional().default([]),
});

export class CreateProductDto extends createZodDto(CreateProductSchema) {}
