import { createZodDto } from 'nestjs-zod';
import { createProductTypeSchema } from './create-product-type.dto';

export const updateProductTypeSchema = createProductTypeSchema.partial();
export const UpdateProductTypeSchema = updateProductTypeSchema;

export class UpdateProductTypeDto extends createZodDto(updateProductTypeSchema) {}
