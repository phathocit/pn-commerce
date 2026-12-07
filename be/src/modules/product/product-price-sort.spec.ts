import { ProductService } from './product.service';
import { PrismaService } from 'src/infrastructure/database/prisma.service';

describe('ProductService public catalog price sorting', () => {
  const prisma = {
    product: { findMany: jest.fn(), count: jest.fn() },
    productVariant: { findMany: jest.fn() },
    productReview: { groupBy: jest.fn() },
  };
  const service = new ProductService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(service as any, 'computeFacets').mockResolvedValue({});
    prisma.productReview.groupBy.mockResolvedValue([]);
  });

  async function sortProducts(ids: string[], variants: { productId: string; price: number }[], sort: 'price-asc' | 'price-desc') {
    prisma.product.count.mockResolvedValue(ids.length);
    prisma.product.findMany
      .mockResolvedValueOnce(ids.map((id) => ({ id })))
      // The database may return the requested page in a different order.
      .mockResolvedValueOnce([...ids].reverse().map((id) => ({ id, variants: [] })));
    prisma.productVariant.findMany.mockResolvedValue(variants.map((variant, index) => ({
      id: `variant-${index}`, ...variant, salePrice: null, pricingMode: 'FIXED',
      inventoryMode: 'ORDER_ON_REQUEST', inventories: [], discounts: [],
    })));
    const result = await service.findAllPublic({ sort });
    return result.data.map(({ id }) => id);
  }

  it('sorts ascending by effective purchasable price, preserving ties and putting unpriced products last', async () => {
    await expect(sortProducts(
      ['newer', 'cheapest', 'contact', 'tie'],
      [{ productId: 'newer', price: 200 }, { productId: 'cheapest', price: 100 }, { productId: 'tie', price: 100 }],
      'price-asc',
    )).resolves.toEqual(['cheapest', 'tie', 'newer', 'contact']);
  });

  it('sorts descending and keeps products without prices last', async () => {
    await expect(sortProducts(
      ['lower', 'higher', 'contact'],
      [{ productId: 'lower', price: 100 }, { productId: 'higher', price: 150 }],
      'price-desc',
    )).resolves.toEqual(['higher', 'lower', 'contact']);
  });
});
