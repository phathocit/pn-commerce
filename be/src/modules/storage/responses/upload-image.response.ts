import { z } from 'zod';

export const uploadImageResponseSchema = z.object({
  objectKey: z.string(),
  publicUrl: z.string(),
});

export type UploadImageResponse = z.infer<typeof uploadImageResponseSchema>;

export const uploadMultipleImagesResponseSchema = z.array(
  z.object({
    objectKey: z.string(),
    publicUrl: z.string(),
    originalName: z.string().optional(),
  }),
);

export type UploadMultipleImagesResponse = z.infer<
  typeof uploadMultipleImagesResponseSchema
>;
