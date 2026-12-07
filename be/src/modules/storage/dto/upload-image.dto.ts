import { StorageFolder } from 'src/modules/storage/constants/storage-folder.enum';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const uploadImageSchema = z.object({
  folder: z.nativeEnum(StorageFolder),
});

export class UploadImageDto extends createZodDto(uploadImageSchema) {}
