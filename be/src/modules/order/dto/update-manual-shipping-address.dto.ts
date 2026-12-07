import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { receiverPhoneSchema } from './receiver-contact.schema';
import { pcBuildPackageSchema } from './update-order-status.dto';

export const updateManualShippingAddressSchema = z.object({
  receiverName: z.string().trim().min(2).max(120),
  receiverPhone: receiverPhoneSchema,
  addressFormat: z.enum(['CURRENT', 'LEGACY']),
  provinceCode: z.string().trim().min(1).max(16),
  districtCode: z.string().trim().min(1).max(16).nullable().optional(),
  wardCode: z.string().trim().min(1).max(16),
  addressDetail: z.string().trim().min(3).max(250),
  latitude: z.number().min(8).max(24).nullable().optional(),
  longitude: z.number().min(102).max(110).nullable().optional(),
  pcBuildPackages: z.array(pcBuildPackageSchema).max(20).optional(),
}).strict().superRefine((value, context) => {
  if (value.addressFormat === 'LEGACY' && !value.districtCode)
    context.addIssue({ code: 'custom', path: ['districtCode'], message: 'Hãy chọn quận/huyện theo địa chỉ trước sáp nhập.' });
  if ((value.latitude == null) !== (value.longitude == null))
    context.addIssue({ code: 'custom', path: ['latitude'], message: 'Tọa độ bản đồ phải có đủ vĩ độ và kinh độ.' });
});

export class UpdateManualShippingAddressDto extends createZodDto(updateManualShippingAddressSchema) {}
