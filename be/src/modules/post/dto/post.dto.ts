import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

const idList = z.array(z.string().min(1)).max(30).default([]);
const contentSchema = z.unknown().nullable().optional();

export const savePostSchema = z.object({
  kind: z.enum(['ARTICLE', 'PRODUCT_INTRO']),
  title: z.string().trim().max(240).default(''),
  slug: z.string().trim().max(180).nullable().optional(),
  excerpt: z.string().trim().max(500).nullable().optional(),
  content: contentSchema,
  featuredImageKey: z.string().trim().max(500).nullable().optional(),
  featuredImageAlt: z.string().trim().max(300).nullable().optional(),
  seoTitle: z.string().trim().max(70).nullable().optional(),
  seoDescription: z.string().trim().max(180).nullable().optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).default('DRAFT'),
  authorId: z.string().min(1).nullable().optional(),
  categoryIds: idList,
  tagIds: idList,
  relatedPostIds: z.array(z.string().min(1)).max(6).default([]),
  mainProductId: z.string().min(1).nullable().optional(),
}).strict();

export class SavePostDto extends createZodDto(savePostSchema) {}

export const taxonomySchema = z.object({
  name: z.string().trim().min(1).max(100),
  slug: z.string().trim().max(140).optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
}).strict();

export class SavePostTaxonomyDto extends createZodDto(taxonomySchema) {}
