import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

const cartItemSchema = z.object({
    variantId: z.string().min(1, 'variantId không được để trống'),
    quantity: z
      .number()
      .int()
      .min(1, 'Số lượng phải lớn hơn 0')
      .max(99, 'Số lượng tối đa cho một sản phẩm là 99')
      .default(1),
  }).strict();

export const addToCartSchema = cartItemSchema.extend({
  expectedUnitPrice: z.number().finite().positive(),
  pcBuild: z.object({ id: z.string().min(1).max(128), name: z.string().trim().min(1).max(200) }).strict().optional(),
});

export const validateCartItemSchema = cartItemSchema;

export class AddToCartDto extends createZodDto(addToCartSchema) {}
export class ValidateCartItemDto extends createZodDto(validateCartItemSchema) {}
