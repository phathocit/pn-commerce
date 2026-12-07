import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const saveProductReviewSchema = z
  .object({
    rating: z.coerce.number().int().min(1).max(5),
    content: z.string().trim().max(1500).optional().nullable(),
    keepImages: z.string().optional(),
  })
  .strict();

export class SaveProductReviewDto extends createZodDto(
  saveProductReviewSchema,
) {}

export const saveGuestProductReviewSchema = saveProductReviewSchema.extend({
  token: z.string().min(1).max(2000),
}).strict();

export class SaveGuestProductReviewDto extends createZodDto(
  saveGuestProductReviewSchema,
) {}

export class GuestReviewTokenDto extends createZodDto(
  z.object({ token: z.string().min(1).max(2000) }).strict(),
) {}

export class UpdateProductReviewVisibilityDto extends createZodDto(
  z.object({ isVisible: z.boolean() }).strict(),
) {}
