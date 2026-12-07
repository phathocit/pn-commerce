import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Prisma, ProductStatus } from 'src/../generated/prisma/client';
import { Env } from 'config/env.config';
import {
  NotFoundAppException,
  ForbiddenAppException,
  TooManyRequestsAppException,
} from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { NotificationsService } from 'src/modules/notifications/notifications.service';
import { StorageService } from 'src/modules/storage/storage.service';
import { RedisService } from 'src/infrastructure/redis/redis.service';
import { redisKey } from 'src/infrastructure/redis/redis-key.util';
import { SaveProductReviewDto } from './product-review.dto';

@Injectable()
export class ProductReviewService {
  private readonly logger = new Logger(ProductReviewService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    private readonly redis: RedisService,
  ) {}

  createGuestReviewToken(orderId: string, orderItemId: string, productId: string) {
    const issuedAt = Date.now();
    const payload = Buffer.from(JSON.stringify({ orderId, orderItemId, productId, iat: issuedAt, exp: issuedAt + 30 * 24 * 60 * 60_000 })).toString('base64url');
    const signature = createHmac('sha256', this.config.getOrThrow('JWT_ACCESS_SECRET', { infer: true })).update(payload).digest('base64url');
    return `${payload}.${signature}`;
  }

  private async guestReviewContext(slug: string, token: string) {
    if (token.length > 2000) throw new NotFoundException('Liên kết đánh giá không hợp lệ hoặc đã hết hạn.');
    const [payload, supplied] = token.split('.');
    if (!payload || !supplied) throw new NotFoundException('Liên kết đánh giá không hợp lệ hoặc đã hết hạn.');
    const expected = createHmac('sha256', this.config.getOrThrow('JWT_ACCESS_SECRET', { infer: true })).update(payload).digest();
    let provided: Buffer;
    try { provided = Buffer.from(supplied, 'base64url'); } catch { throw new NotFoundException('Liên kết đánh giá không hợp lệ hoặc đã hết hạn.'); }
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) throw new NotFoundException('Liên kết đánh giá không hợp lệ hoặc đã hết hạn.');
    let claims: { orderId?: string; orderItemId?: string; productId?: string; iat?: number; exp?: number };
    try { claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { throw new NotFoundException('Liên kết đánh giá không hợp lệ hoặc đã hết hạn.'); }
    const now = Date.now();
    const maxAge = 30 * 24 * 60 * 60_000;
    if (!claims.orderId || !claims.orderItemId || !claims.productId || !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) || claims.iat! > now || claims.exp! <= now || claims.exp! <= claims.iat! || claims.exp! - claims.iat! > maxAge || now - claims.iat! > maxAge) throw new NotFoundException('Liên kết đánh giá không hợp lệ hoặc đã hết hạn.');
    const productId = await this.getPublishedProductId(slug);
    if (productId !== claims.productId) throw new NotFoundException('Liên kết đánh giá không khớp sản phẩm.');
    const item = await this.prisma.orderItem.findFirst({
      where: { id: claims.orderItemId, orderId: claims.orderId, order: { status: 'COMPLETED', userId: null }, variant: { productId } },
      select: { id: true, productSnapshot: true, productReview: { select: { id: true, rating: true, content: true, images: true, createdAt: true } } },
    });
    if (!item) throw new NotFoundException('Đơn hàng không đủ điều kiện đánh giá hoặc liên kết đã hết hạn.');
    const snapshot = item.productSnapshot as { productName?: string } | null;
    return { item, productName: snapshot?.productName || 'Sản phẩm' };
  }

  async verifyGuestReview(slug: string, token: string) {
    const { productName, item } = await this.guestReviewContext(slug, token);
    const review = item.productReview;
    return { productName, review: review ? { ...review, images: (review.images ?? []).map((key) => ({ key, url: this.storage.getPublicUrl(key) })) } : null };
  }

  async removeGuest(slug: string, token: string) {
    const { item, productName } = await this.guestReviewContext(slug, token);
    const review = item.productReview;
    if (!review) throw new NotFoundException('Không tìm thấy đánh giá để gỡ.');
    await this.prisma.$transaction(async (tx) => {
      await tx.productReview.delete({ where: { orderItemId: item.id } });
      await tx.auditLog.create({ data: {
        userId: null, action: 'PRODUCT_REVIEW_DELETED', resourceType: 'PRODUCT_REVIEW', resourceId: review.id,
        before: { productName, rating: review.rating, content: review.content, imageCount: review.images.length },
        after: { removed: true, source: 'GUEST' },
      } });
    });
    await this.deleteImages(review.images);
    return { deleted: true };
  }

  async saveGuestReview(slug: string, token: string, dto: SaveProductReviewDto, files: Express.Multer.File[] = []) {
    const { item } = await this.guestReviewContext(slug, token);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const [count, ttl] = (await this.redis.getClient().eval(
      `
        local count = redis.call('INCR', KEYS[1])
        if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
        return { count, redis.call('TTL', KEYS[1]) }
      `,
      1,
      redisKey.rateLimitGuestReviewToken(tokenHash),
      '3600',
    )) as [number, number];
    if (Number(count) > 10) {
      throw new TooManyRequestsAppException(
        ErrorCode.SYS_TOO_MANY_REQUESTS,
        Math.max(1, Number(ttl)),
      );
    }

    const product = await this.getPublishedProduct(slug);
    const oldImages = item.productReview?.images ?? [];
    const { images, uploaded } = await this.prepareImages(product.id, item.id, oldImages, dto.keepImages, files);
    let review;
    try {
      review = await this.prisma.productReview.upsert({
        where: { orderItemId: item.id },
        create: { productId: product.id, orderItemId: item.id, rating: dto.rating, content: dto.content?.trim() || null, images },
        update: { rating: dto.rating, content: dto.content?.trim() || null, images },
        select: { id: true, rating: true, content: true, images: true, createdAt: true, updatedAt: true },
      });
    } catch (error) {
      await this.deleteImages(uploaded);
      throw error;
    }
    await this.deleteImages(oldImages.filter((key) => !images.includes(key)));
    if (!item.productReview) await this.notifyNewReview(review, product.name);
    return { ...review, images: images.map((key) => ({ key, url: this.storage.getPublicUrl(key) })) };
  }

  private async getPublishedProduct(slug: string) {
    const product = await this.prisma.product.findFirst({
      where: { slug, status: ProductStatus.PUBLISHED, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!product) throw new NotFoundAppException(ErrorCode.PRODUCT_NOT_FOUND);
    return product;
  }

  private async getPublishedProductId(slug: string) {
    return (await this.getPublishedProduct(slug)).id;
  }

  private async notifyNewReview(review: { id: string; rating: number; content: string | null; images?: string[] }, productName: string) {
    const dedupeKey = `product-review:${review.id}:new`;
    try {
      const created = await this.prisma.$transaction((tx) => this.notifications.recordForAdmins(tx, {
        type: 'PRODUCT_REVIEW', title: `Đánh giá mới: ${productName}`,
        body: `${review.rating}/5 · ${review.content?.replace(/\s+/g, ' ').trim().slice(0, 150) || 'Khách gửi đánh giá không kèm nhận xét.'}${review.images?.length ? ` · Có ${review.images.length} ảnh` : ''}`,
        href: `/admin/product-reviews?reviewId=${encodeURIComponent(review.id)}`, dedupeKey,
      }));
      if (created) await this.notifications.publishDedupeKey(dedupeKey);
    } catch (error) {
      this.logger.warn(`Could not notify admins about product review ${review.id}: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  }

  async list(slug: string) {
    const productId = await this.getPublishedProductId(slug);
    const [aggregate, reviews] = await Promise.all([
      this.prisma.productReview.aggregate({
        where: { productId, isVisible: true },
        _avg: { rating: true },
        _count: true,
      }),
      this.prisma.productReview.findMany({
        where: { productId, isVisible: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50,
        select: { id: true, rating: true, content: true, images: true, createdAt: true },
      }),
    ]);

    return {
      averageRating: aggregate._avg.rating ?? 0,
      total: aggregate._count,
      reviews: reviews.map((review) => ({
        ...review,
        images: (review.images ?? []).map((key) => ({ key, url: this.storage.getPublicUrl(key) })),
        displayName: 'Khách đã mua hàng',
      })),
    };
  }

  async listAdmin(query: { page?: string; limit?: string; q?: string; rating?: string; visibility?: string; fromDate?: string; toDate?: string; reviewId?: string }) {
    const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit ?? '20', 10) || 20));
    const q = query.q?.trim().slice(0, 120);
    const rating = query.rating ? Number(query.rating) : undefined;
    if (rating !== undefined && (!Number.isInteger(rating) || rating < 1 || rating > 5)) throw new BadRequestException('Số sao lọc không hợp lệ.');
    if (query.visibility && !['VISIBLE', 'HIDDEN'].includes(query.visibility)) throw new BadRequestException('Trạng thái hiển thị không hợp lệ.');
    const parseDate = (value?: string, end = false) => {
      if (!value) return undefined;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException('Ngày lọc không hợp lệ.');
      const date = new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}+07:00`);
      if (Number.isNaN(date.getTime()) || date.toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }) !== value) throw new BadRequestException('Ngày lọc không hợp lệ.');
      return date;
    };
    const from = parseDate(query.fromDate);
    const to = parseDate(query.toDate, true);
    if (from && to && from > to) throw new BadRequestException('Ngày bắt đầu không được sau ngày kết thúc.');
    const where: Prisma.ProductReviewWhereInput = {
      ...(query.reviewId?.trim() ? { id: query.reviewId.trim().slice(0, 100) } : {}),
      ...(rating ? { rating } : {}),
      ...(query.visibility ? { isVisible: query.visibility === 'VISIBLE' } : {}),
      ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      ...(q ? { OR: [
        { content: { contains: q, mode: 'insensitive' } },
        { product: { is: { name: { contains: q, mode: 'insensitive' } } } },
        { product: { is: { slug: { contains: q, mode: 'insensitive' } } } },
        { user: { is: { fullName: { contains: q, mode: 'insensitive' } } } },
        { user: { is: { email: { contains: q, mode: 'insensitive' } } } },
        { orderItem: { is: { order: { is: { receiverName: { contains: q, mode: 'insensitive' } } } } } },
        { orderItem: { is: { order: { is: { receiverEmail: { contains: q, mode: 'insensitive' } } } } } },
      ] } : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.productReview.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit,
        select: { id: true, rating: true, content: true, isVisible: true, createdAt: true, updatedAt: true,
          product: { select: { id: true, name: true, slug: true } }, user: { select: { id: true, fullName: true, email: true } },
          images: true,
          orderItem: { select: { order: { select: { orderCode: true, receiverName: true, receiverEmail: true } } } },
        },
      }),
      this.prisma.productReview.count({ where }),
    ]);
    const productIds = [...new Set(data.map((review) => review.product.id))];
    const summaries = productIds.length ? await this.prisma.productReview.groupBy({
      by: ['productId', 'rating'], where: { productId: { in: productIds } }, _count: { _all: true },
    }) : [];
    const groupedSummaries = summaries.reduce<Record<string, { averageRating: number; total: number; lowRatingCount: number; ratingTotal: number }>>((result, row) => {
      const summary = result[row.productId] ?? { averageRating: 0, total: 0, lowRatingCount: 0, ratingTotal: 0 };
      summary.total += row._count._all;
      summary.ratingTotal += row.rating * row._count._all;
      if (row.rating <= 3) summary.lowRatingCount += row._count._all;
      summary.averageRating = summary.ratingTotal / summary.total;
      result[row.productId] = summary;
      return result;
    }, {});
    const productSummaries = Object.fromEntries(Object.entries(groupedSummaries).map(([productId, { averageRating, total, lowRatingCount }]) => [
      productId, { averageRating, total, lowRatingCount },
    ]));
    return {
      data: data.map((review) => ({ ...review, images: (review.images ?? []).map((key) => ({ key, url: this.storage.getPublicUrl(key) })) })),
      meta: {
        page, limit, total, totalPages: Math.ceil(total / limit),
        productSummaries,
      },
    };
  }

  async setVisibility(id: string, adminId: string, isVisible: boolean) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.productReview.findUnique({ where: { id }, select: {
        id: true, rating: true, isVisible: true, product: { select: { name: true, slug: true } },
      } });
      if (!current) throw new NotFoundException('Không tìm thấy đánh giá.');
      if (current.isVisible === isVisible) return current;
      const updated = await tx.productReview.update({ where: { id }, data: { isVisible }, select: {
        id: true, rating: true, isVisible: true, product: { select: { name: true, slug: true } },
      } });
      await tx.auditLog.create({ data: {
        userId: adminId, action: 'PRODUCT_REVIEW_VISIBILITY_UPDATED', resourceType: 'PRODUCT_REVIEW', resourceId: id,
        before: { productName: current.product.name, productSlug: current.product.slug, rating: current.rating, isVisible: current.isVisible },
        after: { productName: updated.product.name, productSlug: updated.product.slug, rating: updated.rating, isVisible: updated.isVisible },
      } });
      return updated;
    });
  }

  async mine(slug: string, userId: string) {
    const productId = await this.getPublishedProductId(slug);
    const purchase = await this.prisma.orderItem.findFirst({
      where: { variant: { productId }, order: { userId, status: 'COMPLETED' } },
      select: { id: true },
    });
    if (!purchase) return { eligible: false, review: null };
    const review = await this.prisma.productReview.findUnique({
      where: { productId_userId: { productId, userId } },
      select: { id: true, rating: true, content: true, images: true, createdAt: true, updatedAt: true },
    });
    return { eligible: true, review: review ? { ...review, images: (review.images ?? []).map((key) => ({ key, url: this.storage.getPublicUrl(key) })) } : null };
  }

  async removeMine(slug: string, userId: string) {
    const product = await this.getPublishedProduct(slug);
    const review = await this.prisma.productReview.findUnique({
      where: { productId_userId: { productId: product.id, userId } },
      select: { id: true, rating: true, content: true, images: true },
    });
    if (!review) throw new NotFoundException('Không tìm thấy đánh giá để gỡ.');
    await this.prisma.$transaction(async (tx) => {
      await tx.productReview.delete({ where: { id: review.id } });
      await tx.auditLog.create({ data: {
        userId, action: 'PRODUCT_REVIEW_DELETED', resourceType: 'PRODUCT_REVIEW', resourceId: review.id,
        before: { productName: product.name, rating: review.rating, content: review.content, imageCount: review.images.length },
        after: { removed: true, source: 'CUSTOMER' },
      } });
    });
    await this.deleteImages(review.images);
    return { deleted: true };
  }

  async save(slug: string, userId: string, dto: SaveProductReviewDto, files: Express.Multer.File[] = []) {
    const product = await this.getPublishedProduct(slug);
    const purchased = await this.prisma.orderItem.findFirst({
      where: {
        variant: { productId: product.id },
        order: { userId, status: 'COMPLETED' },
      },
      select: { id: true },
    });
    if (!purchased) throw new ForbiddenAppException(ErrorCode.AUTH_FORBIDDEN);

    const existing = await this.prisma.productReview.findUnique({
      where: { productId_userId: { productId: product.id, userId } }, select: { id: true, images: true, orderItemId: true },
    });
    const { images, uploaded } = await this.prepareImages(product.id, existing?.orderItemId ?? purchased.id, existing?.images ?? [], dto.keepImages, files);
    let review;
    try {
      review = await this.prisma.productReview.upsert({
        where: { productId_userId: { productId: product.id, userId } },
        create: { productId: product.id, userId, rating: dto.rating, content: dto.content?.trim() || null, images },
        update: { rating: dto.rating, content: dto.content?.trim() || null, images },
        select: { id: true, rating: true, content: true, images: true, createdAt: true, updatedAt: true },
      });
    } catch (error) {
      await this.deleteImages(uploaded);
      throw error;
    }
    await this.deleteImages((existing?.images ?? []).filter((key) => !images.includes(key)));
    if (!existing) await this.notifyNewReview(review, product.name);
    return { ...review, images: images.map((key) => ({ key, url: this.storage.getPublicUrl(key) })) };
  }

  private async prepareImages(productId: string, orderItemId: string, existing: string[], keepValue?: string, files: Express.Multer.File[] = []) {
    let keep = existing;
    if (keepValue !== undefined) {
      try {
        const parsed: unknown = JSON.parse(keepValue);
        if (!Array.isArray(parsed) || parsed.some((key) => typeof key !== 'string') || new Set(parsed).size !== parsed.length || parsed.some((key) => !existing.includes(key))) throw new Error();
        keep = parsed;
      } catch {
        throw new BadRequestException('Danh sách ảnh đánh giá không hợp lệ.');
      }
    }
    if (keep.length + files.length > 3) throw new BadRequestException('Mỗi đánh giá được gửi tối đa 3 ảnh.');
    const uploaded: string[] = [];
    try {
      for (const file of files) {
        const result = await this.storage.uploadImage(file, `reviews/${productId}/${orderItemId}`);
        uploaded.push(result.objectKey);
      }
    } catch (error) {
      await this.deleteImages(uploaded);
      throw error;
    }
    return { images: [...keep, ...uploaded], uploaded };
  }

  private async deleteImages(keys: string[]) {
    await Promise.allSettled(keys.map((key) => this.storage.removeObject(key)));
  }
}
