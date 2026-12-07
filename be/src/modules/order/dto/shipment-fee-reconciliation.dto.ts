import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const reconcileShipmentFeeSchema = z
  .object({
    attemptNumber: z.number().int().positive().max(10000),
    finalFee: z.number().int().min(0).max(100_000_000),
    note: z.string().trim().min(2).max(1000),
  })
  .strict();

export class ReconcileShipmentFeeDto extends createZodDto(
  reconcileShipmentFeeSchema,
) {}
