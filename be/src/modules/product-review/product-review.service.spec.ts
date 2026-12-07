import { ForbiddenAppException } from 'src/common/exceptions/app.exception';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
jest.mock('src/modules/storage/storage.service', () => ({ StorageService: class StorageService {} }));
import { ProductReviewService } from './product-review.service';

describe('ProductReviewService', () => {
  const db = {
    product: { findFirst: jest.fn() },
    orderItem: { findFirst: jest.fn() },
    productReview: {
      upsert: jest.fn(),
      aggregate: jest.fn(),
      groupBy: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn(),
  };
  const config = { getOrThrow: jest.fn().mockReturnValue('a'.repeat(32)) };
  const notifications = { recordForAdmins: jest.fn().mockResolvedValue(1), publishDedupeKey: jest.fn() };
  const storage = { uploadImage: jest.fn(), removeObject: jest.fn(), getPublicUrl: jest.fn((key: string) => `https://cdn.test/${key}`) };
  const redisClient = { eval: jest.fn().mockResolvedValue([1, 3600]) };
  const redis = { getClient: jest.fn(() => redisClient) };
  const service = new ProductReviewService(db as unknown as PrismaService, config as never, notifications as never, storage as never, redis as never);

  beforeEach(() => {
    jest.clearAllMocks();
    db.$transaction.mockImplementation((callback: (tx: typeof db) => Promise<unknown>) => callback(db));
  });

  it('does not include hidden reviews in public ratings or review lists', async () => {
    db.product.findFirst.mockResolvedValue({ id: 'product-1' });
    db.productReview.aggregate.mockResolvedValue({ _avg: { rating: 4 }, _count: 2 });
    db.productReview.findMany.mockResolvedValue([]);

    await service.list('product-slug');

    expect(db.productReview.aggregate).toHaveBeenCalledWith(expect.objectContaining({ where: { productId: 'product-1', isVisible: true } }));
    expect(db.productReview.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { productId: 'product-1', isVisible: true } }));
  });

  it('records visibility moderation in audit history', async () => {
    db.productReview.findUnique.mockResolvedValue({ id: 'review-1', rating: 2, isVisible: true, product: { name: 'RAM', slug: 'ram' } });
    db.productReview.update.mockResolvedValue({ id: 'review-1', rating: 2, isVisible: false, product: { name: 'RAM', slug: 'ram' } });

    await service.setVisibility('review-1', 'admin-1', false);

    expect(db.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      userId: 'admin-1', action: 'PRODUCT_REVIEW_VISIBILITY_UPDATED', resourceType: 'PRODUCT_REVIEW', resourceId: 'review-1',
      before: expect.objectContaining({ isVisible: true }), after: expect.objectContaining({ isVisible: false }),
    }) }));
  });

  it('returns product-wide rating totals for the admin accordion, independent of page filters', async () => {
    db.productReview.findMany.mockResolvedValue([{ id: 'review-1', product: { id: 'product-1', name: 'RAM', slug: 'ram' } }]);
    db.productReview.count.mockResolvedValue(1);
    db.productReview.groupBy.mockResolvedValue([
      { productId: 'product-1', rating: 5, _count: { _all: 6 } },
      { productId: 'product-1', rating: 2, _count: { _all: 2 } },
      { productId: 'product-1', rating: 3, _count: { _all: 1 } },
    ]);

    await expect(service.listAdmin({ rating: '5' })).resolves.toEqual(expect.objectContaining({
      meta: expect.objectContaining({ productSummaries: { 'product-1': { averageRating: 37 / 9, total: 9, lowRatingCount: 3 } } }),
    }));
    expect(db.productReview.groupBy).toHaveBeenCalledWith({
      by: ['productId', 'rating'], where: { productId: { in: ['product-1'] } }, _count: { _all: true },
    });
  });

  it('can load one review directly from an admin notification link', async () => {
    db.productReview.findMany.mockResolvedValue([]);
    db.productReview.count.mockResolvedValue(0);

    await service.listAdmin({ reviewId: 'review-1' });

    expect(db.productReview.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'review-1' } }));
    expect(db.productReview.count).toHaveBeenCalledWith({ where: { id: 'review-1' } });
  });

  it('allows saving only when the customer has a completed order containing the product', async () => {
    db.product.findFirst.mockResolvedValue({ id: 'product-1', name: 'RAM' });
    db.orderItem.findFirst.mockResolvedValue({ id: 'item-1' });
    db.productReview.findUnique.mockResolvedValue(null);
    db.productReview.upsert.mockResolvedValue({ id: 'review-1', rating: 5 });

    await service.save('product-slug', 'customer-1', {
      rating: 5,
      content: 'Tốt',
    });

    expect(db.orderItem.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          variant: { productId: 'product-1' },
          order: { userId: 'customer-1', status: 'COMPLETED' },
        },
      }),
    );
    expect(db.productReview.upsert).toHaveBeenCalled();
    expect(notifications.recordForAdmins).toHaveBeenCalledWith(db, expect.objectContaining({
      type: 'PRODUCT_REVIEW', title: 'Đánh giá mới: RAM', href: '/admin/product-reviews?reviewId=review-1', dedupeKey: 'product-review:review-1:new',
    }));
    expect(notifications.publishDedupeKey).toHaveBeenCalledWith('product-review:review-1:new');
  });

  it('does not create another admin notification when a customer edits an existing review', async () => {
    db.product.findFirst.mockResolvedValue({ id: 'product-1', name: 'RAM' });
    db.orderItem.findFirst.mockResolvedValue({ id: 'item-1' });
    db.productReview.findUnique.mockResolvedValue({ id: 'review-1' });
    db.productReview.upsert.mockResolvedValue({ id: 'review-1', rating: 4 });

    await service.save('product-slug', 'customer-1', { rating: 4, content: 'Đã cập nhật' });

    expect(notifications.recordForAdmins).not.toHaveBeenCalled();
  });

  it('lets a customer remove their own review and records the change', async () => {
    db.product.findFirst.mockResolvedValue({ id: 'product-1', name: 'RAM' });
    db.productReview.findUnique.mockResolvedValue({ id: 'review-1', rating: 2, content: 'Tệ', images: ['reviews/product-1/item-1/a.webp'] });

    await service.removeMine('product-slug', 'customer-1');

    expect(db.productReview.delete).toHaveBeenCalledWith({ where: { id: 'review-1' } });
    expect(db.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      userId: 'customer-1', action: 'PRODUCT_REVIEW_DELETED', resourceId: 'review-1',
    }) }));
    expect(storage.removeObject).toHaveBeenCalledWith('reviews/product-1/item-1/a.webp');
  });

  it('lets a guest remove only the review addressed by their signed purchase token', async () => {
    db.product.findFirst.mockResolvedValue({ id: 'product-1', name: 'RAM' });
    db.orderItem.findFirst.mockResolvedValue({
      id: 'item-1', productSnapshot: { productName: 'RAM' },
      productReview: { id: 'review-guest', rating: 4, content: 'Tốt', images: [] },
    });
    const token = service.createGuestReviewToken('order-1', 'item-1', 'product-1');

    await service.removeGuest('product-slug', token);

    expect(db.productReview.delete).toHaveBeenCalledWith({ where: { orderItemId: 'item-1' } });
    expect(db.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      userId: null, action: 'PRODUCT_REVIEW_DELETED', resourceId: 'review-guest',
    }) }));
  });

  it('stores uploaded review images under the exact verified purchase context', async () => {
    db.product.findFirst.mockResolvedValue({ id: 'product-1', name: 'RAM' });
    db.orderItem.findFirst.mockResolvedValue({ id: 'item-1' });
    db.productReview.findUnique.mockResolvedValue(null);
    db.productReview.upsert.mockResolvedValue({ id: 'review-1', rating: 5, content: null, images: ['reviews/product-1/item-1/photo.webp'] });
    storage.uploadImage.mockResolvedValue({ objectKey: 'reviews/product-1/item-1/photo.webp', publicUrl: 'https://cdn.test/reviews/product-1/item-1/photo.webp' });

    await service.save('product-slug', 'customer-1', { rating: 5, keepImages: '[]' }, [{ buffer: Buffer.from('image') } as Express.Multer.File]);

    expect(storage.uploadImage).toHaveBeenCalledWith(expect.anything(), 'reviews/product-1/item-1');
    expect(db.productReview.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ images: ['reviews/product-1/item-1/photo.webp'] }),
    }));
  });

  it('rejects a customer without a completed purchase', async () => {
    db.product.findFirst.mockResolvedValue({ id: 'product-1' });
    db.orderItem.findFirst.mockResolvedValue(null);

    await expect(
      service.save('product-slug', 'customer-1', { rating: 5 }),
    ).rejects.toBeInstanceOf(ForbiddenAppException);
    expect(db.productReview.upsert).not.toHaveBeenCalled();
  });

  it('validates guest review links against the exact completed order item', async () => {
    db.product.findFirst.mockResolvedValue({ id: 'product-1' });
    db.orderItem.findFirst.mockResolvedValue({ id: 'item-1', productSnapshot: { productName: 'RAM' }, productReview: null });
    const token = service.createGuestReviewToken('order-1', 'item-1', 'product-1');

    await expect(service.verifyGuestReview('product-slug', token)).resolves.toEqual({ productName: 'RAM', review: null });
    expect(db.orderItem.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: {
      id: 'item-1', orderId: 'order-1', order: { status: 'COMPLETED', userId: null }, variant: { productId: 'product-1' },
    } }));
  });

  it('stores a guest review against the purchased order item, not an account', async () => {
    db.product.findFirst.mockResolvedValue({ id: 'product-1' });
    db.orderItem.findFirst.mockResolvedValue({ id: 'item-1', productSnapshot: { productName: 'RAM' }, productReview: null });
    db.productReview.upsert.mockResolvedValue({ id: 'review-guest', rating: 4, content: 'Tốt' });
    const token = service.createGuestReviewToken('order-1', 'item-1', 'product-1');

    await service.saveGuestReview('product-slug', token, { rating: 4, content: ' Tốt ' });

    expect(db.productReview.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { orderItemId: 'item-1' },
      create: { productId: 'product-1', orderItemId: 'item-1', rating: 4, content: 'Tốt', images: [] },
      update: { rating: 4, content: 'Tốt', images: [] },
    }));
    expect(notifications.recordForAdmins).toHaveBeenCalledWith(db, expect.objectContaining({ type: 'PRODUCT_REVIEW' }));
  });

  it('rejects a modified guest review token', async () => {
    const token = service.createGuestReviewToken('order-1', 'item-1', 'product-1');
    const [payload, signature] = token.split('.');
    const changed = `${payload}.${signature.startsWith('A') ? 'B' : 'A'}${signature.slice(1)}`;

    await expect(service.verifyGuestReview('product-slug', changed)).rejects.toThrow('Liên kết đánh giá không hợp lệ hoặc đã hết hạn.');
    expect(db.product.findFirst).not.toHaveBeenCalled();
  });
});
