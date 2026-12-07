import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { receiverPhoneSchema } from './receiver-contact.schema';
import { pcBuildPackageSchema } from './update-order-status.dto';

const pcBuildPackagesSchema = z.array(pcBuildPackageSchema).max(20).optional();

export const shippingConfirmationAddressSchema = z.object({
  receiverPhone: receiverPhoneSchema,
  shippingAddressFormat: z.enum(['CURRENT', 'LEGACY']),
  shippingProvinceCode: z.string().trim().min(1).max(16),
  shippingProvince: z.string().trim().min(2).max(120),
  shippingDistrictCode: z.string().trim().min(1).max(16).nullable().optional(),
  shippingDistrict: z.string().trim().min(2).max(120).nullable().optional(),
  shippingWardCode: z.string().trim().min(1).max(16),
  shippingWard: z.string().trim().min(2).max(120),
  shippingAddressDetail: z.string().trim().min(3).max(250),
  destinationLatitude: z.number().min(8).max(24).optional(),
  destinationLongitude: z.number().min(102).max(110).optional(),
  shippingProvider: z.enum(['GHN', 'AHAMOVE']),
  shippingServiceId: z.string().trim().min(1).max(100).optional(),
  pcBuildPackages: pcBuildPackagesSchema,
}).superRefine((value, context) => {
  if (value.shippingAddressFormat === 'LEGACY' && (!value.shippingDistrictCode || !value.shippingDistrict))
    context.addIssue({ code: 'custom', path: ['shippingDistrictCode'], message: 'Hãy chọn đầy đủ quận/huyện theo địa chỉ trước sáp nhập.' });
  if (value.shippingProvider === 'AHAMOVE' && !value.shippingServiceId)
    context.addIssue({ code: 'custom', path: ['shippingServiceId'], message: 'Chọn dịch vụ Ahamove trước khi lưu.' });
  if (value.shippingProvider === 'AHAMOVE' && (value.destinationLatitude === undefined || value.destinationLongitude === undefined))
    context.addIssue({ code: 'custom', path: ['destinationLatitude'], message: 'Chọn lại địa chỉ từ VietMap để có tọa độ chính xác cho Ahamove.' });
});

export const confirmShippingSchema = shippingConfirmationAddressSchema.extend({
  shippingFee: z.number().int().min(0).max(20_000_000),
});

export const quoteShippingOptionsSchema = z.object({
  receiverPhone: receiverPhoneSchema,
  shippingAddressFormat: z.enum(['CURRENT', 'LEGACY']),
  shippingProvinceCode: z.string().trim().min(1).max(16),
  shippingProvince: z.string().trim().min(2).max(120),
  shippingDistrictCode: z.string().trim().min(1).max(16).nullable().optional(),
  shippingDistrict: z.string().trim().min(2).max(120).nullable().optional(),
  shippingWardCode: z.string().trim().min(1).max(16),
  shippingWard: z.string().trim().min(2).max(120),
  shippingAddressDetail: z.string().trim().min(3).max(250),
  destinationLatitude: z.number().min(8).max(24).optional(),
  destinationLongitude: z.number().min(102).max(110).optional(),
  pcBuildPackages: pcBuildPackagesSchema,
}).superRefine((value, context) => {
  if (value.shippingAddressFormat === 'LEGACY' && (!value.shippingDistrictCode || !value.shippingDistrict))
    context.addIssue({ code: 'custom', path: ['shippingDistrictCode'], message: 'Hãy chọn đầy đủ quận/huyện theo địa chỉ trước sáp nhập.' });
});

export class ConfirmShippingDto extends createZodDto(confirmShippingSchema) {}
export class QuoteShippingConfirmationDto extends createZodDto(shippingConfirmationAddressSchema) {}
export class QuoteShippingOptionsDto extends createZodDto(quoteShippingOptionsSchema) {}
