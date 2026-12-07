import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const forgotPasswordSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email('Email không hợp lệ')
      .transform((value) => value.toLowerCase()),
  })
  .strict();

export class ForgotPasswordDto extends createZodDto(forgotPasswordSchema) {}
