import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const customerAddressBaseSchema = z.object({
    addressFormat: z.enum(['CURRENT', 'LEGACY']).default('CURRENT'),
    label: z.string().trim().min(1).max(40),
    receiverName: z.string().trim().min(2).max(120),
    receiverPhone: z.string().trim().min(8).max(24),
    provinceCode: z.string().trim().min(1).max(16),
    districtCode: z.string().trim().min(1).max(16).optional().nullable(),
    wardCode: z.string().trim().min(1).max(16),
    addressDetail: z.string().trim().min(3).max(250),
}).strict();

export const customerAddressSchema = customerAddressBaseSchema.superRefine((address, context) => {
    if (address.addressFormat === 'LEGACY' && !address.districtCode)
      context.addIssue({ code: 'custom', path: ['districtCode'], message: 'Hãy chọn quận/huyện.' });
  });

export const updateCustomerAddressSchema = customerAddressBaseSchema.partial();

export class CustomerAddressDto extends createZodDto(customerAddressSchema) {}
export class UpdateCustomerAddressDto extends createZodDto(
  updateCustomerAddressSchema,
) {}
