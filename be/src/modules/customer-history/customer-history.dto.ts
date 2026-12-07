import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const querySchema = z.string().trim().min(1).max(200);

export class CustomerHistorySearchDto extends createZodDto(z.object({ query: querySchema }).strict()) {}

export class CustomerHistoryViewDto extends createZodDto(z.object({ productSlug: z.string().trim().min(1).max(200) }).strict()) {}

export class CustomerHistoryMergeDto extends createZodDto(z.object({
  searches: z.array(querySchema).max(8).default([]),
  viewedProductSlugs: z.array(z.string().trim().min(1).max(200)).max(5).default([]),
}).strict()) {}
