import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class UpsertCustomerWishlistDto extends createZodDto(z.object({
  productId: z.string().trim().min(1),
  variantId: z.string().trim().min(1).optional(),
}).strict()) {}
