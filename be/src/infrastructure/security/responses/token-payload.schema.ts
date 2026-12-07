import { ROLE } from 'src/common/constants/role.constant';
import { z } from 'zod';

export const roleSchema = z.enum([ROLE.ADMIN, ROLE.CUSTOMER]);

export const accessTokenPayloadSchema = z.object({
  sub: z.string().min(1),
  sid: z.string().min(1),
  role: roleSchema,
  type: z.literal('access'),
});

export const refreshTokenPayloadSchema = z.object({
  sub: z.string().min(1),
  sid: z.string().min(1),
  type: z.literal('refresh'),
});

export type AccessTokenPayload = z.infer<typeof accessTokenPayloadSchema>;

export type RefreshTokenPayload = z.infer<typeof refreshTokenPayloadSchema>;
