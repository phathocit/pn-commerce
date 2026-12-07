import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const updateOrderItemShippingDimensionsSchema = z.object({
  itemId: z.string().trim().min(1).max(64),
  weightGrams: z.number().int().min(1).max(50000),
  lengthCm: z.number().int().min(1).max(200),
  widthCm: z.number().int().min(1).max(200),
  heightCm: z.number().int().min(1).max(200),
}).strict();

export class UpdateOrderItemShippingDimensionsDto extends createZodDto(updateOrderItemShippingDimensionsSchema) {}
