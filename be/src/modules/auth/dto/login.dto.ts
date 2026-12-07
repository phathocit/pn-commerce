import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const loginSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email('Email không hợp lệ')
      .transform((value) => value.toLowerCase()),

    password: z
      .string()
      .min(1, 'Mật khẩu không được để trống')
      .max(128, 'Mật khẩu không hợp lệ'),
  })
  .strict();

export class LoginDto extends createZodDto(loginSchema) {}
