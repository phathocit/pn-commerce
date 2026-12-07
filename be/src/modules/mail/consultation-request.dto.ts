import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const consultationRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120).regex(/^[^\r\n]+$/),
    email: z
      .string()
      .trim()
      .email('Email không hợp lệ')
      .max(254)
      .transform((value) => value.toLowerCase()),
    phone: z.string().trim().regex(/^[+0-9()\s.-]{8,25}$/),
    company: z.string().trim().max(160).optional(),
    serviceSlug: z.string().trim().max(80).optional(),
    serviceName: z.string().trim().min(1).max(120).regex(/^[^\r\n]+$/),
    needs: z.string().trim().min(10).max(2000),
  })
  .strict();

export class ConsultationRequestDto extends createZodDto(
  consultationRequestSchema,
) {}
