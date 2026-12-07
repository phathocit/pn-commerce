import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { CommonStatus, PcBuildPartKey } from 'generated/prisma/client';

const requiredParts = ['CPU', 'MAINBOARD', 'RAM', 'SSD', 'CASE', 'PSU'] as const;

export const pcBuildPresetSchema = z.object({
  categoryId: z.string().min(1),
  budgetRangeId: z.string().optional().nullable(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().nullable(),
  imageStorageKey: z.string().trim().max(500).optional().nullable(),
  minBudget: z.number().int().positive().optional().nullable(),
  maxBudget: z.number().int().positive().optional().nullable(),
  status: z.enum(CommonStatus).default(CommonStatus.ACTIVE),
  sortOrder: z.number().int().min(0).default(0),
  items: z.array(z.object({ partKey: z.enum(PcBuildPartKey), variantId: z.string().min(1), displayName: z.string().trim().min(1).max(80) }).strict()).min(6).max(8)
    .refine((items) => new Set(items.map((item) => item.partKey)).size === items.length, 'Mỗi loại linh kiện chỉ được chọn một lần.')
    .refine((items) => requiredParts.every((part) => items.some((item) => item.partKey === part)), 'Cần chọn đủ CPU, mainboard, RAM, SSD, case và nguồn.'),
}).strict().refine((value) => value.minBudget == null || value.maxBudget == null || value.maxBudget > value.minBudget, {
  path: ['maxBudget'], message: 'Mức giá tối đa phải lớn hơn mức giá tối thiểu.',
});

export class PcBuildPresetDto extends createZodDto(pcBuildPresetSchema) {}

export const pcBuildGroupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  status: z.enum(CommonStatus).default(CommonStatus.ACTIVE),
  sortOrder: z.number().int().min(0).default(0),
}).strict();

export class PcBuildGroupDto extends createZodDto(pcBuildGroupSchema) {}

export const pcBuildBudgetRangeSchema = z.object({
  name: z.string().trim().min(2).max(100),
  minBudget: z.number().int().positive(),
  maxBudget: z.number().int().positive(),
  status: z.enum(CommonStatus).default(CommonStatus.ACTIVE),
  sortOrder: z.number().int().min(0).default(0),
}).strict().refine((value) => value.maxBudget > value.minBudget, {
  path: ['maxBudget'], message: 'Mức giá tối đa phải lớn hơn mức giá tối thiểu.',
});

export class PcBuildBudgetRangeDto extends createZodDto(pcBuildBudgetRangeSchema) {}
