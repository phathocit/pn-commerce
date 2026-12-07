import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { CommonStatus } from '../../../../generated/prisma/client';

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1, 'Tên danh mục không được để trống').optional(),
  slug: z
    .string()
    .trim()
    .min(1, 'Đường dẫn (slug) không được để trống')
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      'Slug chỉ được chứa chữ cái thường, số và dấu gạch ngang (-)',
    )
    .optional(),
  parentId: z.string().optional().nullable(),
  status: z.enum(CommonStatus).optional(),
  sortOrder: z.number().int().optional(),
  seoTitle: z.string().optional().nullable(),
  seoDescription: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  imageStorageKey: z.string().optional().nullable(),
  imageAlt: z.string().optional().nullable(),
});

export const UpdateCategorySchema = updateCategorySchema;
export class UpdateCategoryDto extends createZodDto(updateCategorySchema) {}
