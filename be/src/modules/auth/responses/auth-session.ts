import { z } from 'zod';

export const sessionSchema = z.object({
  userId: z.string().min(1),
  refreshTokenHash: z.string().min(1),
  device: z.string(),
  ip: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
});

export type Session = z.infer<typeof sessionSchema>;
