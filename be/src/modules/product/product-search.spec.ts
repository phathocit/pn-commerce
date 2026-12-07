import { ProductService } from './product.service';

describe('ProductService product search', () => {
  const prisma = { $queryRaw: jest.fn(), product: { findMany: jest.fn() } };
  const service = new ProductService(prisma as any);

  beforeEach(() => jest.clearAllMocks());

  it('does not query for fewer than two normalized characters', async () => {
    await expect(service.findSearchSuggestions(' a ')).resolves.toEqual([]);
    expect(prisma.product.findMany).not.toHaveBeenCalled();
  });

  it('returns only compact suggestions for published products', async () => {
    prisma.$queryRaw.mockResolvedValue([{ id: 'product-1' }]);
    prisma.product.findMany.mockResolvedValue([{
      id: 'product-1',
      name: 'Laptop VNX',
      slug: 'laptop-vnx',
      brand: { name: 'VNX' },
      images: [{ storageKey: 'products/laptop.webp', alt: 'Laptop' }],
      variants: [{ price: { toString: () => '12500000' }, pricingMode: 'FIXED', sku: 'SKU-1' }],
    }]);

    await expect(service.findSearchSuggestions('  laptop   vnx ')).resolves.toEqual({
      data: [{
        id: 'product-1',
        name: 'Laptop VNX',
        slug: 'laptop-vnx',
        brandName: 'VNX',
        imageStorageKey: 'products/laptop.webp',
        imageAlt: 'Laptop',
        price: '12500000',
        comparePrice: null,
        pricingMode: 'FIXED',
      }],
      meta: { page: 1, hasMore: false },
    });

    const [query] = prisma.$queryRaw.mock.calls[0];
    expect(query.sql).toContain("p.status = 'PUBLISHED'");
    expect(query.values).toEqual(expect.arrayContaining(['%laptop%', '%vnx%', 9, 0]));
    expect(prisma.product.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: ['product-1'] } },
    }));
  });
});
