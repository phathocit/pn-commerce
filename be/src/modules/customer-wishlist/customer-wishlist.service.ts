import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { BadRequestAppException, NotFoundAppException } from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';

@Injectable()
export class CustomerWishlistService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string) {
    const entries = await this.prisma.wishlist.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        productId: true,
        variantId: true,
        createdAt: true,
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            deletedAt: true,
            shortDescription: true,
            brand: { select: { name: true } },
            images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { storageKey: true, alt: true } },
          },
        },
        variant: {
          select: {
            id: true,
            sku: true,
            status: true,
            deletedAt: true,
            pricingMode: true,
            price: true,
            optionValues: {
              select: { value: { select: { value: true, option: { select: { name: true } } } } },
            },
          },
        },
      },
    });

    return entries.map((entry) => ({
      ...entry,
      available: entry.product.status === 'PUBLISHED' && !entry.product.deletedAt &&
        (!entry.variantId || (entry.variant?.status === 'ACTIVE' && !entry.variant.deletedAt)),
    }));
  }

  async upsert(userId: string, productId: string, variantId?: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, status: 'PUBLISHED', deletedAt: null },
      select: { id: true },
    });
    if (!product) throw new NotFoundAppException(ErrorCode.PRODUCT_NOT_FOUND);

    if (variantId) {
      const variant = await this.prisma.productVariant.findFirst({
        where: { id: variantId, productId, status: 'ACTIVE', deletedAt: null },
        select: { id: true },
      });
      if (!variant) {
        throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
          { field: 'variantId', message: 'Phiên bản không hợp lệ hoặc không thuộc sản phẩm này.' },
        ]);
      }
    }

    await this.prisma.wishlist.upsert({
      where: { userId_productId: { userId, productId } },
      create: { userId, productId, variantId: variantId ?? null },
      update: { variantId: variantId ?? null },
    });
    return this.get(userId);
  }

  async remove(userId: string, productId: string) {
    await this.prisma.wishlist.deleteMany({ where: { userId, productId } });
    return this.get(userId);
  }
}
