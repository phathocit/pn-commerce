import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { pcBuildPackageSchema } from './update-order-status.dto';

export const updatePcBuildShippingPackagesSchema = z.object({
  pcBuildPackages: z.array(pcBuildPackageSchema).min(1).max(20),
}).strict();

export class UpdatePcBuildShippingPackagesDto extends createZodDto(
  updatePcBuildShippingPackagesSchema,
) {}
