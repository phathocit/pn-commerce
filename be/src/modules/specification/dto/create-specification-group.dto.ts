import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const createSpecificationGroupSchema = z
  .object({
    productTypeId: z.string().min(1, 'Loại sản phẩm không được để trống'),
    name: z.string().trim().min(1, 'Tên nhóm thông số không được để trống'),
    sortOrder: z.number().int().default(0),
  })
  .strict();

export class CreateSpecificationGroupDto extends createZodDto(
  createSpecificationGroupSchema,
) {}
