import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const createProductTypeSchema = z
  .object({
    name: z.string().trim().min(1, 'Tên loại sản phẩm không được để trống'),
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
  })
  .strict();

export const CreateProductTypeSchema = createProductTypeSchema;
export class CreateProductTypeDto extends createZodDto(createProductTypeSchema) {}
