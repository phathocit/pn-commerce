import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const updateSpecificationGroupSchema = z
  .object({
    name: z.string().trim().min(1, 'Tên nhóm thông số không được để trống').optional(),
    sortOrder: z.number().int().optional(),
  })
  .strict();

export class UpdateSpecificationGroupDto extends createZodDto(
  updateSpecificationGroupSchema,
) {}
