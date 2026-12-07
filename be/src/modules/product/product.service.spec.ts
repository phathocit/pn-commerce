import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { ProductService } from './product.service';

describe('ProductService', () => {
  let service: ProductService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProductService, { provide: PrismaService, useValue: {} }],
    }).compile();

    service = module.get<ProductService>(ProductService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('requires 3 to 6 images when publishing a new product', async () => {
    const prisma = {
      category: { findFirst: jest.fn().mockResolvedValue(null) },
      seoRoute: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const localService = new ProductService(prisma as never);
    const validateProduct = Reflect.get(localService, 'validateProduct') as (data: unknown) => Promise<void>;

    await expect(validateProduct.call(localService, {
      slug: 'san-pham-thu', status: 'PUBLISHED', images: [{ url: '/media/one.webp' }, { url: '/media/two.webp' }],
    })).rejects.toThrow('Dữ liệu đầu vào không hợp lệ');
  });

  it('stores related products in the selected order', async () => {
    const setRelatedProducts = Reflect.get(service, 'setRelatedProducts') as (
      tx: unknown,
      productId: string,
      ids: string[],
    ) => Promise<void>;
    const tx = {
      product: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'ram' }, { id: 'mainboard' }]),
      },
      productRelatedProduct: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
    };

    await setRelatedProducts(tx, 'gpu', ['ram', 'mainboard']);

    expect(tx.productRelatedProduct.createMany).toHaveBeenCalledWith({
      data: [
        { productId: 'gpu', relatedProductId: 'ram', sortOrder: 0 },
        { productId: 'gpu', relatedProductId: 'mainboard', sortOrder: 1 },
      ],
    });
  });

  it('rejects self-links before changing related products', async () => {
    const setRelatedProducts = Reflect.get(service, 'setRelatedProducts') as (
      tx: unknown,
      productId: string,
      ids: string[],
    ) => Promise<void>;
    const tx = {
      product: { findMany: jest.fn() },
      productRelatedProduct: { deleteMany: jest.fn(), createMany: jest.fn() },
    };

    await expect(setRelatedProducts(tx, 'gpu', ['gpu'])).rejects.toThrow();
    expect(tx.productRelatedProduct.deleteMany).not.toHaveBeenCalled();
  });

  it('attaches visible-review summaries to cards and uses an empty state for unrated products', async () => {
    const withReviewSummaries = Reflect.get(service, 'withReviewSummaries') as (
      products: Array<{ id: string; name: string }>,
    ) => Promise<Array<{ id: string; name: string; reviewSummary: { averageRating: number; total: number } }>>;
    const prisma = {
      productReview: {
        groupBy: jest.fn().mockResolvedValue([
          { productId: 'rated', _avg: { rating: 4.5 }, _count: { _all: 2 } },
        ]),
      },
    };
    const localService = new ProductService(prisma as never);

    await expect(withReviewSummaries.call(localService, [
      { id: 'rated', name: 'Có đánh giá' },
      { id: 'unrated', name: 'Chưa có đánh giá' },
    ])).resolves.toEqual([
      { id: 'rated', name: 'Có đánh giá', reviewSummary: { averageRating: 4.5, total: 2 } },
      { id: 'unrated', name: 'Chưa có đánh giá', reviewSummary: { averageRating: 0, total: 0 } },
    ]);
    expect(prisma.productReview.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: { productId: { in: ['rated', 'unrated'] }, isVisible: true },
    }));
  });

  it('matches mixed product and variant specs without splitting variant constraints', async () => {
    const prisma = {
      specificationDefinition: {
        findMany: jest.fn().mockResolvedValue([{
          id: 'capacity',
          key: 'ram_capacity_gb',
          dataType: 'NUMBER',
          _count: { productSpecifications: 1, variantSpecifications: 1 },
        }]),
      },
      product: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const localService = new ProductService(prisma as never);
    (localService as any).computeFacets = jest.fn().mockResolvedValue({});

    await localService.findAllPublic({ productType: 'ram', spec_ram_capacity_gb: '8' });

    const where = prisma.product.count.mock.calls[0][0].where;
    const mixedSpecCondition = where.AND.find((condition: any) => condition.OR);
    expect(mixedSpecCondition.OR).toHaveLength(2);
    expect(mixedSpecCondition.OR[0].AND[0]).toHaveProperty('specifications.some');
    expect(mixedSpecCondition.OR[1].AND[0].variants.some.AND).toEqual(
      expect.arrayContaining([expect.objectContaining({ specifications: { some: expect.any(Object) } })]),
    );
  });

  it('includes a product in the sale feed when its discounted variant is not the default', async () => {
    const discount = {
      id: 'discount-1', variantId: 'variant-1', status: 'ACTIVE', discountType: 'PERCENTAGE', discountValue: 8,
      startAt: new Date(Date.now() - 60_000), endAt: new Date(Date.now() + 86_400_000), scheduleType: 'DATE_RANGE',
      dailyStartMinute: null, dailyEndMinute: null,
      variant: { productId: 'product-1', price: 2_990_000, product: { publishedAt: new Date(), createdAt: new Date() } },
    };
    const product = {
      id: 'product-1', name: 'RAM', slug: 'ram', publishedAt: new Date(), createdAt: new Date(),
      variants: [{ id: 'variant-1', isDefault: false, price: 2_990_000, salePrice: null, pricingMode: 'FIXED', status: 'ACTIVE' }],
    };
    const prisma = {
      productDiscount: { findMany: jest.fn().mockResolvedValueOnce([discount]).mockResolvedValueOnce([discount]) },
      product: { findMany: jest.fn().mockResolvedValue([product]) },
      productReview: { groupBy: jest.fn().mockResolvedValue([]) },
    };
    const localService = new ProductService(prisma as never);

    const result = await localService.findOnSalePublic();

    expect(prisma.productDiscount.findMany.mock.calls[0][0].where.variant).not.toHaveProperty('isDefault');
    expect(result[0].variants[0]).toMatchObject({ price: 2_750_800, comparePrice: 2_990_000 });
  });
});
