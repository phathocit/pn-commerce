import { z } from 'zod';

export const cartItemValidationResponseSchema = z.object({
  valid: z.boolean(),
  variantId: z.string(),
  productId: z.string(),
  productName: z.string(),
  productSlug: z.string().optional(),
  imageUrl: z.string().nullable().optional(),
  sku: z.string().nullable(),
  price: z.number(),
  comparePrice: z.number().nullable().optional(),
  vatRate: z.number().int(),
  quantity: z.number(),
  inventoryMode: z.string(),
  message: z.string().optional(),
});

export type CartItemValidationResponse = z.infer<
  typeof cartItemValidationResponseSchema
>;

export interface CartResolvedItem {
  lineId?: string;
  variantId: string;
  productId: string | null;
  productSlug: string | null;
  productName: string;
  variantName: string | null;
  sku: string | null;
  imageUrl: string | null;
  pricingMode: 'FIXED' | 'CONTACT';
  price: number | null;
  comparePrice?: number | null;
  vatRate: number;
  inventoryMode: 'TRACKED' | 'ORDER_ON_REQUEST';
  availableQuantity: number | null;
  purchasable: boolean;
  reason: string | null;
  message: string | null;
  pcBuild?: { id: string; name: string };
}

export interface ResolveCartItemsResponse {
  items: CartResolvedItem[];
  allPurchasable: boolean;
}
