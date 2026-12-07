import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const resolveCartItemInputSchema = z.object({
  variantId: z.string().min(1, 'variantId không được để trống'),
  quantity: z.number().int().min(1, 'Số lượng phải lớn hơn 0').default(1),
});

export const resolveCartItemsSchema = z
  .object({
    items: z.array(resolveCartItemInputSchema).default([]),
  })
  .strict();

export class ResolveCartItemsDto extends createZodDto(resolveCartItemsSchema) {}
