import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { CommonStatus } from '../../../../generated/prisma/client';

export const createCategorySchema = z
  .object({
    name: z.string().trim().min(1, 'Tên danh mục không được để trống'),
    slug: z
      .string()
      .trim()
      .min(1, 'Đường dẫn (slug) không được để trống')
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        'Slug chỉ được chứa chữ cái thường, số và dấu gạch ngang (-)',
      ),
    parentId: z.string().optional().nullable(),
    status: z.enum(CommonStatus).default(CommonStatus.ACTIVE),
    sortOrder: z.number().int().default(0),
    seoTitle: z.string().optional().nullable(),
    seoDescription: z.string().optional().nullable(),
    description: z.string().optional().nullable(),
    imageStorageKey: z.string().optional().nullable(),
    imageAlt: z.string().optional().nullable(),
  })
  .strict();

export const CreateCategorySchema = createCategorySchema;
export class CreateCategoryDto extends createZodDto(createCategorySchema) {}
