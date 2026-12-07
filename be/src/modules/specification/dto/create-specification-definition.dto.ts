import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { SpecificationDataType } from 'generated/prisma/client';

export const specificationOptionInputSchema = z.object({
  value: z.string().trim().min(1, 'Giá trị tùy chọn không được để trống'),
  label: z.string().trim().min(1, 'Nhãn tùy chọn không được để trống'),
  sortOrder: z.number().int().default(0),
});

export const createSpecificationDefinitionSchema = z
  .object({
    groupId: z.string().min(1, 'Nhóm thông số không được để trống'),
    key: z
      .string()
      .trim()
      .min(1, 'Mã định danh (key) không được để trống')
      .regex(
        /^[a-z0-9_]+$/,
        'Key chỉ được chứa chữ cái thường, số và dấu gạch dưới (_)',
      ),
    label: z.string().trim().min(1, 'Tên hiển thị không được để trống'),
    dataType: z.enum(SpecificationDataType),
    unit: z.string().trim().optional().nullable(),
    sortOrder: z.number().int().default(0),
    isRequired: z.boolean().default(false),
    isFilterable: z.boolean().default(false),
    options: z.array(specificationOptionInputSchema).optional().default([]),
  })
  .strict();

export class CreateSpecificationDefinitionDto extends createZodDto(
  createSpecificationDefinitionSchema,
) {}
