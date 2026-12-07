import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { receiverPhoneSchema } from './receiver-contact.schema';

export const shippingOptionsSchema = z.object({
  paymentMethod: z.enum(['COD', 'VNPAY']).default('COD'),
  items: z.array(z.object({ variantId: z.string().min(1), quantity: z.number().int().min(1).max(999), expectedUnitPrice: z.number().positive() })).min(1).max(50),
  receiverName: z.string().trim().min(2).max(120),
  receiverPhone: receiverPhoneSchema,
  shippingAddressFormat: z.enum(['CURRENT', 'LEGACY']).default('CURRENT'),
  shippingProvinceCode: z.string().trim().min(1).max(16),
  shippingDistrictCode: z.string().trim().min(1).max(16).optional().nullable(),
  shippingWardCode: z.string().trim().min(1).max(16),
  shippingAddressDetail: z.string().trim().min(3).max(250),
  destinationLatitude: z.number().min(8).max(24).optional(),
  destinationLongitude: z.number().min(102).max(110).optional(),
}).strict().superRefine((address, context) => {
  if (address.shippingAddressFormat === 'LEGACY' && !address.shippingDistrictCode)
    context.addIssue({ code: 'custom', path: ['shippingDistrictCode'], message: 'Hãy chọn quận/huyện.' });
});
export class ShippingOptionsDto extends createZodDto(shippingOptionsSchema) {}
