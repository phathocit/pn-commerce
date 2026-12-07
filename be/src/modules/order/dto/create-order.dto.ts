import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { receiverEmailSchema, receiverPhoneSchema } from './receiver-contact.schema';

const orderItemSchema = z.object({
  variantId: z.string().min(1),
  quantity: z.number().int().min(1).max(999),
  expectedUnitPrice: z.number().positive(),
  pcBuild: z.object({ id: z.string().min(1).max(128), name: z.string().trim().min(1).max(200) }).strict().optional(),
});

const invoiceSchema = z.object({
  buyerType: z.enum(['PERSONAL', 'BUSINESS']),
  usesShippingInfo: z.boolean().default(false),
  name: z.string().trim().min(2).max(200).optional(),
  taxCode: z.string().trim().min(1).max(20).optional(),
  address: z.string().trim().min(3).max(250).optional(),
  email: z.string().trim().email().max(254).optional(),
  representative: z.string().trim().min(2).max(120).optional(),
}).strict();

export const createOrderSchema = z
  .object({
    idempotencyKey: z.string().uuid(),
    paymentMethod: z.enum(['COD', 'VNPAY']).default('COD'),
    shippingProvider: z.enum(['GHN', 'AHAMOVE', 'MANUAL']).optional(),
    shippingServiceId: z.string().min(1).max(100).optional(),
    expectedShippingFee: z.number().int().min(0).optional(),
    requiresShippingConfirmation: z.boolean().default(false),
    couponCode: z.string().trim().min(1).max(40).optional(),
    destinationLatitude: z.number().min(8).max(24).optional(),
    destinationLongitude: z.number().min(102).max(110).optional(),
    items: z.array(orderItemSchema).min(1).max(50),
    receiverName: z.string().trim().min(2).max(120),
    receiverPhone: receiverPhoneSchema,
    receiverEmail: receiverEmailSchema,
    invoice: invoiceSchema.optional(),
    shippingAddressFormat: z.enum(['CURRENT', 'LEGACY']).default('CURRENT'),
    shippingProvinceCode: z.string().trim().min(1).max(16),
    shippingDistrictCode: z.string().trim().min(1).max(16).optional().nullable(),
    shippingWardCode: z.string().trim().min(1).max(16),
    shippingAddressDetail: z.string().trim().min(3).max(250),
    note: z.string().trim().max(1000).optional().nullable(),
  })
  .strict()
  .superRefine((address, context) => {
    if (address.shippingAddressFormat === 'LEGACY' && !address.shippingDistrictCode)
      context.addIssue({ code: 'custom', path: ['shippingDistrictCode'], message: 'Hãy chọn quận/huyện.' });
    if (address.requiresShippingConfirmation) {
      if (address.paymentMethod !== 'COD') context.addIssue({ code: 'custom', path: ['paymentMethod'], message: 'Yêu cầu xác nhận phí giao hàng chỉ hỗ trợ COD.' });
      if (address.shippingProvider || address.expectedShippingFee !== undefined) context.addIssue({ code: 'custom', path: ['shippingProvider'], message: 'Không gửi đơn vị/phí giao hàng khi cần nhân viên xác nhận.' });
    } else if (!address.shippingProvider || address.expectedShippingFee === undefined) {
      context.addIssue({ code: 'custom', path: ['shippingProvider'], message: 'Hãy chọn đơn vị giao hàng đã báo phí.' });
    }
    if (address.invoice) {
      const invoice = address.invoice;
      if (invoice.buyerType === 'BUSINESS' && invoice.usesShippingInfo)
        context.addIssue({ code: 'custom', path: ['invoice', 'usesShippingInfo'], message: 'Thông tin doanh nghiệp cần được nhập riêng.' });
      if (!(invoice.buyerType === 'PERSONAL' && invoice.usesShippingInfo)) {
        for (const [field, value, label] of [
          ['name', invoice.name, invoice.buyerType === 'BUSINESS' ? 'Tên công ty' : 'Tên người mua'],
          ['address', invoice.address, 'Địa chỉ trên hóa đơn'],
          ['email', invoice.email, 'Email nhận hóa đơn'],
        ] as const) {
          if (!value) context.addIssue({ code: 'custom', path: ['invoice', field], message: `${label} là bắt buộc khi yêu cầu hóa đơn.` });
        }
      }
      if (invoice.buyerType === 'BUSINESS' && !invoice.taxCode)
        context.addIssue({ code: 'custom', path: ['invoice', 'taxCode'], message: 'Mã số thuế doanh nghiệp là bắt buộc.' });
    }
  });

export class CreateOrderDto extends createZodDto(createOrderSchema) {}

export const couponPreviewSchema = z.object({
  code: z.string().trim().min(1).max(40),
  items: z.array(orderItemSchema).min(1).max(50),
}).strict();

export class CouponPreviewDto extends createZodDto(couponPreviewSchema) {}

export const availableCouponsSchema = z.object({
  items: z.array(orderItemSchema).min(1).max(50),
}).strict();

export class AvailableCouponsDto extends createZodDto(availableCouponsSchema) {}
