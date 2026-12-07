import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { SpecificationDataType } from 'generated/prisma/client';

export const updateSpecificationDefinitionSchema = z
  .object({
    key: z
      .string()
      .trim()
      .min(1, 'Mã định danh (key) không được để trống')
      .regex(
        /^[a-z0-9_]+$/,
        'Key chỉ được chứa chữ cái thường, số và dấu gạch dưới (_)',
      )
      .optional(),
    label: z.string().trim().min(1, 'Tên hiển thị không được để trống').optional(),
    dataType: z.enum(SpecificationDataType).optional(),
    unit: z.string().trim().optional().nullable(),
    sortOrder: z.number().int().optional(),
    isRequired: z.boolean().optional(),
    isFilterable: z.boolean().optional(),
    groupId: z.string().optional(),
  })
  .strict();

export class UpdateSpecificationDefinitionDto extends createZodDto(
  updateSpecificationDefinitionSchema,
) {}
