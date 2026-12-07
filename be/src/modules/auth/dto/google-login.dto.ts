import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const googleLoginSchema = z.object({
  idToken: z.string().trim().min(1),
});

export class GoogleLoginDto extends createZodDto(googleLoginSchema) {}
