import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

const trackingUrl = z.string().trim().url().max(1000).refine((value) => value.startsWith('https://'), 'Link theo dõi phải dùng HTTPS.').nullable().optional();

export const createManualShipmentSchema = z.object({
  providerName: z.string().trim().min(2).max(160),
  trackingCode: z.string().trim().max(160).nullable().optional(),
  trackingUrl,
  shippingFee: z.number().int().min(0).max(20_000_000).nullable().optional(),
  status: z.enum(['CREATED', 'IN_TRANSIT']).default('CREATED'),
  note: z.string().trim().max(1000).nullable().optional(),
}).strict();

export const updateManualShipmentSchema = z.object({
  status: z.enum(['CREATED', 'IN_TRANSIT', 'DELIVERED', 'FAILED', 'CANCELLED']).optional(),
  providerName: z.string().trim().min(2).max(160).optional(),
  trackingCode: z.string().trim().max(160).nullable().optional(),
  trackingUrl,
  shippingFee: z.number().int().min(0).max(20_000_000).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
}).strict()
  .refine((value) => Object.keys(value).length > 0, 'Cần có ít nhất một trường cập nhật.')
  .refine((value) => !['FAILED', 'CANCELLED'].includes(value.status ?? '') || (value.note?.trim().length ?? 0) >= 3,
    'Cần ghi lý do khi giao thất bại hoặc hủy lần giao.');

export class CreateManualShipmentDto extends createZodDto(createManualShipmentSchema) {}
export class UpdateManualShipmentDto extends createZodDto(updateManualShipmentSchema) {}
