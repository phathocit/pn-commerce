import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Họ tên phải có ít nhất 2 ký tự')
      .max(100, 'Họ tên không được vượt quá 100 ký tự'),

    email: z
      .string()
      .trim()
      .email('Email không hợp lệ')
      .transform((value) => value.toLowerCase()),

    password: z
      .string()
      .min(8, 'Mật khẩu phải có ít nhất 8 ký tự')
      .max(128, 'Mật khẩu không được vượt quá 128 ký tự'),

    phone: z
      .string()
      .trim()
      .min(8, 'Số điện thoại không hợp lệ')
      .max(20, 'Số điện thoại không hợp lệ'),
  })
  .strict();

export class RegisterDto extends createZodDto(registerSchema) {}
