import { z } from 'zod';

export const authMethodSchema = z.enum(['LOCAL', 'GOOGLE']);
export type AuthMethod = z.infer<typeof authMethodSchema>;

export const userProfileSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  fullName: z.string(),
  phone: z.string().nullable(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Định dạng ngày sinh phải là YYYY-MM-DD')
    .nullable(),
  role: z.string(),
  avatar: z.string().nullable(),
  authMethod: authMethodSchema,
});
export type UserProfile = z.infer<typeof userProfileSchema>;

export const profileResponseSchema = userProfileSchema;
export type ProfileResponse = UserProfile;
