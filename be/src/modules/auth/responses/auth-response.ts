import { z } from 'zod';

export const registerResponseSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  email: z.string().email(),
  phone: z.string().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'LOCKED']),
  createdAt: z.iso.datetime(),
});
export type RegisterResponse = z.infer<typeof registerResponseSchema>;

export const loginResponseSchema = z.object({
  accessToken: z.string(),
  expiresIn: z.number().int().positive(),
  user: z.object({
    id: z.string(),
    fullName: z.string(),
    email: z.string().email(),
    phone: z.string().nullable(),
    status: z.enum(['ACTIVE', 'INACTIVE', 'LOCKED']),
    role: z.string(),
    avatar: z.string().nullable().optional(),
  }),
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const refreshUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  fullName: z.string(),
  role: z.string(),
  avatar: z.string().nullable(),
});

export const refreshResponseSchema = z.object({
  accessToken: z.string(),
  expiresIn: z.number().int().positive(),
  user: refreshUserSchema,
});
export type RefreshResponse = z.infer<typeof refreshResponseSchema>;

export const logoutResponseSchema = z.object({
  message: z.string(),
});
export type LogoutResponse = z.infer<typeof logoutResponseSchema>;

export const forgotPasswordResponseSchema = z.object({
  message: z.string(),
});
export type ForgotPasswordResponse = z.infer<
  typeof forgotPasswordResponseSchema
>;

export const resetPasswordResponseSchema = z.object({
  message: z.string(),
});
export type ResetPasswordResponse = z.infer<typeof resetPasswordResponseSchema>;

export const changePasswordResponseSchema = z.object({
  message: z.string(),
});
export type ChangePasswordResponse = z.infer<
  typeof changePasswordResponseSchema
>;

