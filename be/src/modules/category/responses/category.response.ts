import { z } from 'zod';
import { CommonStatus } from '../../../../generated/prisma/client';

export const categoryResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  parentId: z.string().nullable(),
  status: z.enum(CommonStatus),
  sortOrder: z.number().int(),
  imageStorageKey: z.string().nullable().optional(),
  imageAlt: z.string().nullable().optional(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  description: z.string().nullable(),
  createdAt: z.date().or(z.string()),
  updatedAt: z.date().or(z.string()),
});
export type CategoryResponse = z.infer<typeof categoryResponseSchema>;

export const categoryTreeResponseSchema = categoryResponseSchema.extend({
  children: z.array(categoryResponseSchema).optional(),
});
export type CategoryTreeResponse = z.infer<typeof categoryTreeResponseSchema>;
