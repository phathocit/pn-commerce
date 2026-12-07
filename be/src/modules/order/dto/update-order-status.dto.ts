import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const pcBuildPackageSchema = z.object({
  pcBuildId: z.string().trim().min(1).max(128),
  weightGrams: z.number().int().min(1).max(50000),
  lengthCm: z.number().int().min(1).max(200),
  widthCm: z.number().int().min(1).max(200),
  heightCm: z.number().int().min(1).max(200),
}).strict();

export const updateOrderStatusSchema = z
  .object({
    status: z.enum(['CONFIRMED', 'SHIPPING', 'COMPLETED', 'CANCELLED']),
    cancelNote: z.string().trim().max(1000).optional().nullable(),
    pcBuildPackages: z.array(pcBuildPackageSchema).max(20).optional(),
  })
  .strict();

export class UpdateOrderStatusDto extends createZodDto(updateOrderStatusSchema) {}
