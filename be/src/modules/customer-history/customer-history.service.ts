import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import type { CustomerHistoryMergeDto } from './customer-history.dto';

const SEARCH_LIMIT = 8;
const VIEWED_LIMIT = 5;

function normalizeQuery(query: string) {
  return query.trim().toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
}

@Injectable()
export class CustomerHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string) {
    const [searches, viewedProducts] = await Promise.all([
      this.prisma.customerRecentSearch.findMany({
        where: { userId },
        orderBy: { searchedAt: 'desc' },
        take: SEARCH_LIMIT,
        select: { query: true },
      }),
      this.prisma.customerRecentlyViewedProduct.findMany({
        where: { userId, product: { status: 'PUBLISHED', deletedAt: null } },
        orderBy: { viewedAt: 'desc' },
        take: VIEWED_LIMIT,
        select: { product: { select: { slug: true } } },
      }),
    ]);

    return {
      searches: searches.map(({ query }) => query),
      viewedProducts: viewedProducts.map(({ product }) => product.slug),
    };
  }

  async recordSearch(userId: string, query: string) {
    const value = query.trim();
    const normalizedQuery = normalizeQuery(value);
    await this.prisma.customerRecentSearch.upsert({
      where: { userId_normalizedQuery: { userId, normalizedQuery } },
      create: { userId, query: value, normalizedQuery },
      update: { query: value, searchedAt: new Date() },
    });
    await this.trimSearches(userId);
    return this.get(userId);
  }

  async recordView(userId: string, productSlug: string) {
    const product = await this.prisma.product.findFirst({
      where: { slug: productSlug, status: 'PUBLISHED', deletedAt: null },
      select: { id: true },
    });
    if (!product) return this.get(userId);

    await this.prisma.customerRecentlyViewedProduct.upsert({
      where: { userId_productId: { userId, productId: product.id } },
      create: { userId, productId: product.id },
      update: { viewedAt: new Date() },
    });
    await this.trimViewed(userId);
    return this.get(userId);
  }

  async merge(userId: string, history: CustomerHistoryMergeDto) {
    const searches = [...history.searches].reverse();
    const mergeTime = Date.now();
    for (const [index, query] of searches.entries()) {
      const value = query.trim();
      const normalizedQuery = normalizeQuery(value);
      const searchedAt = new Date(mergeTime + index);
      await this.prisma.customerRecentSearch.upsert({
        where: { userId_normalizedQuery: { userId, normalizedQuery } },
        create: { userId, query: value, normalizedQuery, searchedAt },
        update: { query: value, searchedAt },
      });
    }

    const products = await this.prisma.product.findMany({
      where: { slug: { in: history.viewedProductSlugs }, status: 'PUBLISHED', deletedAt: null },
      select: { id: true, slug: true },
    });
    const productIdBySlug = new Map(products.map(({ id, slug }) => [slug, id]));
    const viewedSlugs = [...history.viewedProductSlugs].reverse();
    for (const [index, slug] of viewedSlugs.entries()) {
      const productId = productIdBySlug.get(slug);
      if (!productId) continue;
      const viewedAt = new Date(mergeTime + index);
      await this.prisma.customerRecentlyViewedProduct.upsert({
        where: { userId_productId: { userId, productId } },
        create: { userId, productId, viewedAt },
        update: { viewedAt },
      });
    }

    await Promise.all([this.trimSearches(userId), this.trimViewed(userId)]);
    return this.get(userId);
  }

  async removeSearches(userId: string, query?: string) {
    await this.prisma.customerRecentSearch.deleteMany({
      where: { userId, ...(query ? { normalizedQuery: normalizeQuery(query) } : {}) },
    });
    return this.get(userId);
  }

  async clearViewedProducts(userId: string) {
    await this.prisma.customerRecentlyViewedProduct.deleteMany({ where: { userId } });
    return this.get(userId);
  }

  private async trimSearches(userId: string) {
    const stale = await this.prisma.customerRecentSearch.findMany({
      where: { userId },
      orderBy: { searchedAt: 'desc' },
      skip: SEARCH_LIMIT,
      select: { id: true },
    });
    if (stale.length) await this.prisma.customerRecentSearch.deleteMany({ where: { id: { in: stale.map(({ id }) => id) } } });
  }

  private async trimViewed(userId: string) {
    const stale = await this.prisma.customerRecentlyViewedProduct.findMany({
      where: { userId },
      orderBy: { viewedAt: 'desc' },
      skip: VIEWED_LIMIT,
      select: { id: true },
    });
    if (stale.length) await this.prisma.customerRecentlyViewedProduct.deleteMany({ where: { id: { in: stale.map(({ id }) => id) } } });
  }
}
