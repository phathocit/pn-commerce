import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { CommonStatus } from '../../../../generated/prisma/client';

export const updateBrandSchema = z.object({
  name: z.string().trim().min(1, 'Tên thương hiệu không được để trống').optional(),
  slug: z
    .string()
    .trim()
    .min(1, 'Slug không được để trống')
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      'Slug chỉ được chứa chữ cái thường, số và dấu gạch ngang (-)',
    )
    .optional()
    .nullable(),
  status: z.enum(CommonStatus).optional(),
});

export const UpdateBrandSchema = updateBrandSchema;
export class UpdateBrandDto extends createZodDto(updateBrandSchema) {}
