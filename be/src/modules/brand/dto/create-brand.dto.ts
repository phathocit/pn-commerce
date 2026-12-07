import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { CommonStatus } from '../../../../generated/prisma/client';

export const createBrandSchema = z
  .object({
    name: z.string().trim().min(1, 'Tên thương hiệu không được để trống'),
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
    status: z.enum(CommonStatus).default(CommonStatus.ACTIVE),
  })
  .strict();

export const CreateBrandSchema = createBrandSchema;
export class CreateBrandDto extends createZodDto(createBrandSchema) {}
