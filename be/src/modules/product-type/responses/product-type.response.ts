import { z } from 'zod';

export const productTypeResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string().nullable(),
  createdAt: z.date().or(z.string()),
  updatedAt: z.date().or(z.string()),
});

export type ProductTypeResponse = z.infer<typeof productTypeResponseSchema>;
