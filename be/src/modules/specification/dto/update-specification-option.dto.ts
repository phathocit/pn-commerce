import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { CommonStatus } from 'generated/prisma/client';

export const updateSpecificationOptionSchema = z
  .object({
    value: z.string().trim().min(1, 'Giá trị tùy chọn không được để trống').optional(),
    label: z.string().trim().min(1, 'Nhãn tùy chọn không được để trống').optional(),
    sortOrder: z.number().int().optional(),
    status: z.enum(CommonStatus).optional(),
  })
  .strict();

export class UpdateSpecificationOptionDto extends createZodDto(
  updateSpecificationOptionSchema,
) {}
