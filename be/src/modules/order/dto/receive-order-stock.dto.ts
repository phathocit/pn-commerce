import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const receiveOrderStockSchema = z
  .object({
    itemId: z.string().min(1),
    quantity: z.number().int().positive().max(100000),
  })
  .strict();

export class ReceiveOrderStockDto extends createZodDto(
  receiveOrderStockSchema,
) {}
