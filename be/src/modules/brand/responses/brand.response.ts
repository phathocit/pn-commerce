import { z } from 'zod';
import { CommonStatus } from '../../../../generated/prisma/client';

export const brandResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string().nullable(),
  status: z.enum(CommonStatus),
  createdAt: z.date().or(z.string()),
  updatedAt: z.date().or(z.string()),
});

export type BrandResponse = z.infer<typeof brandResponseSchema>;
