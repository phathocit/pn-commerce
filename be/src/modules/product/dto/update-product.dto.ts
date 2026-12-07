import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { ProductStatus } from '../../../../generated/prisma/client';
import {
  ImageInputSchema,
  OptionInputSchema,
  VariantInputSchema,
  SpecificationValueInputSchema,
} from './create-product.dto';

export const updateProductSchema = z.object({
  name: z.string().min(1, 'Tên sản phẩm không được để trống').optional(),
  slug: z.string().min(1, 'Slug không được để trống').optional(),
  status: z.enum(ProductStatus).optional(),
  description: z.string().optional().nullable(),
  shortDescription: z.string().optional().nullable(),
  seoTitle: z.string().optional().nullable(),
  seoDescription: z.string().optional().nullable(),
  vatRate: z.union([z.literal(0), z.literal(5), z.literal(8), z.literal(10)]).optional(),
  brandId: z.string().optional().nullable(),
  productTypeId: z.string().optional().nullable(),
  categoryIds: z.array(z.string()).optional(),
  relatedProductIds: z
    .array(z.string().min(1))
    .max(6)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      'Sản phẩm liên quan không được trùng',
    )
    .optional(),
  images: z.array(ImageInputSchema).optional(),
  options: z.array(OptionInputSchema).optional(),
  variants: z.array(VariantInputSchema).optional(),
  specifications: z.array(SpecificationValueInputSchema).optional(),
});

export const UpdateProductSchema = updateProductSchema;
export class UpdateProductDto extends createZodDto(updateProductSchema) {}
