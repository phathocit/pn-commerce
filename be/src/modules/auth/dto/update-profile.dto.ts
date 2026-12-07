import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const updateProfileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Họ tên phải có ít nhất 2 ký tự')
      .max(100, 'Họ tên không được vượt quá 100 ký tự')
      .optional(),

    phone: z
      .string()
      .trim()
      .min(8, 'Số điện thoại không hợp lệ')
      .max(20, 'Số điện thoại không hợp lệ')
      .nullable()
      .optional(),

    dateOfBirth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Định dạng ngày sinh phải là YYYY-MM-DD')
      .refine((val) => {
        if (!val) return true;
        const d = new Date(`${val}T00:00:00.000Z`);
        if (isNaN(d.getTime())) return false;
        const iso = d.toISOString().slice(0, 10);
        if (iso !== val) return false;
        const today = new Date().toISOString().slice(0, 10);
        return val <= today;
      }, 'Ngày sinh không hợp lệ hoặc ở tương lai')
      .nullable()
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.fullName !== undefined ||
      data.phone !== undefined ||
      data.dateOfBirth !== undefined,
    {
      message: 'Phải cung cấp ít nhất một trường để cập nhật',
    },
  );

export class UpdateProfileDto extends createZodDto(updateProfileSchema) {}
