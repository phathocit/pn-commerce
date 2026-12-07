import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

const cartLineSchema = z.object({
  lineId: z.string().min(1).max(256).optional(),
  variantId: z.string().min(1).max(128),
  quantity: z.number().int().min(1).max(99),
  selected: z.boolean().default(true),
  pcBuild: z.object({ id: z.string().min(1).max(128), name: z.string().trim().min(1).max(200) }).strict().optional(),
});

export const updateCartQuantitySchema = z
  .object({ quantity: z.number().int().min(1).max(99) })
  .strict();
export class UpdateCartQuantityDto extends createZodDto(
  updateCartQuantitySchema,
) {}

export const updateCartSelectionSchema = z
  .object({ selected: z.boolean() })
  .strict();
export class UpdateCartSelectionDto extends createZodDto(
  updateCartSelectionSchema,
) {}

export const updateAllCartSelectionSchema = z.object({ selected: z.boolean() }).strict();
export class UpdateAllCartSelectionDto extends createZodDto(updateAllCartSelectionSchema) {}

export const prepareBuyNowCartSchema = z
  .object({
    productId: z.string().min(1).max(128),
    variantId: z.string().min(1).max(128),
    expectedUnitPrice: z.number().finite().positive(),
  })
  .strict();
export class PrepareBuyNowCartDto extends createZodDto(prepareBuyNowCartSchema) {}

export const importLocalCartSchema = z
  .object({
    migrationId: z.string().uuid(),
    items: z.array(cartLineSchema).max(50),
  })
  .strict();
export class ImportLocalCartDto extends createZodDto(importLocalCartSchema) {}

export type CartLineInput = z.infer<typeof cartLineSchema>;

export interface CartSnapshotItem {
  lineId: string;
  variantId: string;
  quantity: number;
  selected: boolean;
  productId: string | null;
  productSlug: string | null;
  productName: string;
  variantName: string | null;
  sku: string | null;
  imageUrl: string | null;
  pricingMode: 'FIXED' | 'CONTACT';
  price: number | null;
  inventoryMode: 'TRACKED' | 'ORDER_ON_REQUEST';
  availableQuantity: number | null;
  purchasable: boolean;
  reason: string | null;
  message: string | null;
  pcBuild?: { id: string; name: string };
}

export interface CartSnapshot {
  items: CartSnapshotItem[];
  allPurchasable: boolean;
}
