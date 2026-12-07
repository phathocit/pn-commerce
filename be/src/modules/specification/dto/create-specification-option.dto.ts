import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { CommonStatus } from 'generated/prisma/client';

export const createSpecificationOptionSchema = z
  .object({
    specificationDefinitionId: z
      .string()
      .min(1, 'Định nghĩa thông số không được để trống'),
    value: z.string().trim().min(1, 'Giá trị tùy chọn không được để trống'),
    label: z.string().trim().min(1, 'Nhãn tùy chọn không được để trống'),
    sortOrder: z.number().int().default(0),
    status: z.enum(CommonStatus).default(CommonStatus.ACTIVE),
  })
  .strict();

export class CreateSpecificationOptionDto extends createZodDto(
  createSpecificationOptionSchema,
) {}
