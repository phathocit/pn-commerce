import { Injectable } from '@nestjs/common';
import { CommonStatus, CouponDiscountType, Prisma, PricingMode, ProductStatus } from 'src/../generated/prisma/client';
import { BadRequestAppException, ConflictAppException, NotFoundAppException } from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { CouponAdminDto, ProductDiscountCampaignDto, ProductDiscountDto, UpdateCouponAdminDto, UpdateProductDiscountCampaignDto, UpdateProductDiscountDto } from './promotion.dto';

const discountInclude = {
  variant: {
    select: {
      id: true, sku: true, price: true,
      optionValues: { include: { value: { include: { option: { select: { name: true } } } } } },
      product: { select: { id: true, name: true, slug: true, deletedAt: true } },
    },
  },
} satisfies Prisma.ProductDiscountInclude;

type DiscountSchedule = {
  startAt: Date;
  endAt: Date | null;
  scheduleType: 'DATE_RANGE' | 'DAILY_WINDOW';
  dailyStartMinute?: number | null;
  dailyEndMinute?: number | null;
};

function discountSchedulesOverlap(left: DiscountSchedule, right: DiscountSchedule) {
  if ((left.endAt && left.endAt <= right.startAt) || (right.endAt && right.endAt <= left.startAt)) return false;
  if (left.scheduleType !== 'DAILY_WINDOW' || right.scheduleType !== 'DAILY_WINDOW') return true;
  if (left.dailyStartMinute == null || left.dailyEndMinute == null || right.dailyStartMinute == null || right.dailyEndMinute == null) return true;
  return left.dailyStartMinute < right.dailyEndMinute && right.dailyStartMinute < left.dailyEndMinute;
}

@Injectable()
export class PromotionsService {
  constructor(private readonly prisma: PrismaService) {}

  async listDiscounts(query: { page?: number; limit?: number; status?: string; q?: string }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const q = query.q?.trim().slice(0, 100);
    const where: Prisma.ProductDiscountWhereInput = {
      campaignId: null,
      ...(query.status && Object.values(CommonStatus).includes(query.status as CommonStatus) ? { status: query.status as CommonStatus } : {}),
      ...(q ? { variant: { OR: [
        { sku: { contains: q, mode: 'insensitive' } },
        { product: { name: { contains: q, mode: 'insensitive' } } },
      ] } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.productDiscount.findMany({ where, include: discountInclude, orderBy: [{ startAt: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * limit, take: limit }),
      this.prisma.productDiscount.count({ where }),
    ]);
    return { items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }

  async listBulkCategories() {
    return this.prisma.category.findMany({
      where: {
        status: CommonStatus.ACTIVE, deletedAt: null,
        productCategories: { some: { product: { status: ProductStatus.PUBLISHED, deletedAt: null } } },
      },
      select: { id: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async findBulkProducts(query: { categoryId?: string; q?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(30, Math.max(1, Number(query.limit) || 15));
    const term = query.q?.trim().slice(0, 100);
    const where: Prisma.ProductWhereInput = {
      status: ProductStatus.PUBLISHED,
      deletedAt: null,
      ...(query.categoryId ? { categories: { some: { categoryId: query.categoryId, category: { status: CommonStatus.ACTIVE, deletedAt: null } } } } : {}),
      ...(term ? { OR: [
        { name: { contains: term, mode: 'insensitive' } },
        { variants: { some: { deletedAt: null, sku: { contains: term, mode: 'insensitive' } } } },
      ] } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        select: {
          id: true, name: true, slug: true,
          categories: { select: { categoryId: true } },
          variants: {
            where: { deletedAt: null },
            select: {
              id: true, sku: true, status: true, pricingMode: true, price: true,
              optionValues: { include: { value: { include: { option: { select: { name: true } } } } } },
              discounts: { select: { status: true, startAt: true, endAt: true, scheduleType: true, dailyStartMinute: true, dailyEndMinute: true } },
            },
            orderBy: [{ sku: 'asc' }],
          },
        },
        orderBy: { name: 'asc' }, skip: (page - 1) * limit, take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);
    return { items: items.map(({ categories, ...product }) => ({ ...product, categoryIds: categories.map(({ categoryId }) => categoryId) })), page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }

  async listDiscountCampaigns(query: { page?: number; limit?: number; status?: string; q?: string }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const term = query.q?.trim().slice(0, 100);
    const where: Prisma.ProductDiscountCampaignWhereInput = {
      ...(query.status && Object.values(CommonStatus).includes(query.status as CommonStatus) ? { status: query.status as CommonStatus } : {}),
      ...(term ? { name: { contains: term, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.productDiscountCampaign.findMany({ where, include: { _count: { select: { discounts: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.productDiscountCampaign.count({ where }),
    ]);
    return { items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }

  async getDiscountCampaign(id: string) {
    const campaign = await this.prisma.productDiscountCampaign.findUnique({
      where: { id }, include: { discounts: { include: discountInclude, orderBy: { createdAt: 'asc' } } },
    });
    if (!campaign) throw new NotFoundAppException(ErrorCode.DB_NOT_FOUND);
    return campaign;
  }

  private async lockDiscountVariants(tx: Prisma.TransactionClient, ids: string[]) {
    const sortedIds = [...ids].sort();
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(variant_id)) FROM unnest(ARRAY[${Prisma.join(sortedIds)}]::text[]) AS selected(variant_id) ORDER BY variant_id`;
  }

  private async assertDiscountCampaignVariants(
    tx: Prisma.TransactionClient,
    ids: string[],
    type: CouponDiscountType,
    value: number,
    startAt: Date,
    endAt: Date,
    schedule: Pick<DiscountSchedule, 'scheduleType' | 'dailyStartMinute' | 'dailyEndMinute'>,
    excludeDiscountIds: string[] = [],
    checkOverlap = true,
  ) {
    const variants = await tx.productVariant.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, sku: true, price: true, pricingMode: true, status: true, product: { select: { name: true, status: true, deletedAt: true } } },
    });
    const byId = new Map(variants.map((variant) => [variant.id, variant]));
    const errors: { field: string; message: string }[] = [];
    for (const id of ids) {
      const variant = byId.get(id);
      const title = variant ? `${variant.product.name} · ${variant.sku || 'Phiên bản mặc định'}` : `Phiên bản ${id}`;
      if (!variant || variant.status !== CommonStatus.ACTIVE || variant.product.status !== ProductStatus.PUBLISHED || variant.product.deletedAt) {
        errors.push({ field: 'variantIds', message: `${title}: phiên bản hoặc sản phẩm không còn hoạt động.` });
        continue;
      }
      const price = Number(variant.price);
      if (variant.pricingMode !== PricingMode.FIXED || !Number.isFinite(price) || price <= 0) {
        errors.push({ field: 'variantIds', message: `${title}: không có giá cố định hợp lệ.` });
      } else if (type === CouponDiscountType.FIXED && value >= price) {
        errors.push({ field: 'variantIds', message: `${title}: mức giảm phải thấp hơn giá gốc ${new Intl.NumberFormat('vi-VN').format(price)} ₫.` });
      }
    }
    if (errors.length) throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, errors);
    if (!checkOverlap) return;
    const possibleOverlaps = await tx.productDiscount.findMany({
      where: {
        variantId: { in: ids }, status: CommonStatus.ACTIVE,
        ...(excludeDiscountIds.length ? { id: { notIn: excludeDiscountIds } } : {}),
        startAt: { lt: endAt }, OR: [{ endAt: null }, { endAt: { gt: startAt } }],
      },
      select: { variantId: true, startAt: true, endAt: true, scheduleType: true, dailyStartMinute: true, dailyEndMinute: true, variant: { select: { sku: true, product: { select: { name: true } } } } },
    });
    const overlaps = possibleOverlaps.filter((discount) => discountSchedulesOverlap(
      { startAt, endAt, ...schedule }, discount,
    ));
    if (overlaps.length) throw new ConflictAppException(ErrorCode.PRODUCT_DISCOUNT_OVERLAP, overlaps.map(({ variant }) => ({
      field: 'variantIds', message: `${variant.product.name} · ${variant.sku || 'Phiên bản mặc định'}: đã có chương trình giảm giá trùng thời gian.`,
    })));
  }

  async createDiscountCampaign(dto: ProductDiscountCampaignDto, actorId: string) {
    const ids = [...dto.variantIds].sort();
    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    return this.prisma.$transaction(async (tx) => {
      await this.lockDiscountVariants(tx, ids);
      await this.assertDiscountCampaignVariants(tx, ids, dto.discountType, dto.discountValue, startAt, endAt, {
        scheduleType: dto.scheduleType,
        dailyStartMinute: dto.dailyStartMinute,
        dailyEndMinute: dto.dailyEndMinute,
      }, [], dto.status === CommonStatus.ACTIVE);
      const campaign = await tx.productDiscountCampaign.create({ data: {
        name: dto.name, discountType: dto.discountType, discountValue: dto.discountValue,
        scheduleType: dto.scheduleType, startAt, endAt,
        dailyStartMinute: dto.scheduleType === 'DAILY_WINDOW' ? dto.dailyStartMinute : null,
        dailyEndMinute: dto.scheduleType === 'DAILY_WINDOW' ? dto.dailyEndMinute : null,
        status: dto.status,
      } });
      await tx.productDiscount.createMany({ data: ids.map((variantId) => ({
        campaignId: campaign.id, variantId, discountType: dto.discountType, discountValue: dto.discountValue,
        scheduleType: dto.scheduleType, startAt, endAt,
        dailyStartMinute: dto.scheduleType === 'DAILY_WINDOW' ? dto.dailyStartMinute ?? null : null,
        dailyEndMinute: dto.scheduleType === 'DAILY_WINDOW' ? dto.dailyEndMinute ?? null : null,
        status: dto.status,
      })) });
      await tx.auditLog.create({ data: { userId: actorId, action: 'PRODUCT_DISCOUNT_CAMPAIGN_CREATED', resourceType: 'PRODUCT_DISCOUNT_CAMPAIGN', resourceId: campaign.id,
        after: { name: campaign.name, variantCount: ids.length, discountType: campaign.discountType, discountValue: Number(campaign.discountValue), scheduleType: campaign.scheduleType, startAt, endAt, status: campaign.status } } });
      return { ...campaign, variantCount: ids.length };
    });
  }

  async updateDiscountCampaign(id: string, dto: UpdateProductDiscountCampaignDto, actorId: string) {
    const existing = await this.prisma.productDiscountCampaign.findUnique({ where: { id }, include: { discounts: { select: { id: true, variantId: true } } } });
    if (!existing) throw new NotFoundAppException(ErrorCode.DB_NOT_FOUND);
    const variantIds = existing.discounts.map((discount) => discount.variantId);
    const startAt = dto.startAt ? new Date(dto.startAt) : existing.startAt;
    const endAt = dto.endAt ? new Date(dto.endAt) : existing.endAt;
    const type = dto.discountType ?? existing.discountType;
    const value = dto.discountValue ?? Number(existing.discountValue);
    const scheduleType = dto.scheduleType ?? existing.scheduleType;
    const dailyStartMinute = scheduleType === 'DAILY_WINDOW' ? dto.dailyStartMinute ?? existing.dailyStartMinute : null;
    const dailyEndMinute = scheduleType === 'DAILY_WINDOW' ? dto.dailyEndMinute ?? existing.dailyEndMinute : null;
    const status = dto.status ?? existing.status;
    if (scheduleType === 'DAILY_WINDOW' && (dailyStartMinute == null || dailyEndMinute == null || dailyStartMinute >= dailyEndMinute)) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'dailyEndMinute', message: 'Khung giờ mỗi ngày chưa hợp lệ.' }]);
    }
    const termsChanged = dto.discountType !== undefined || dto.discountValue !== undefined || dto.startAt !== undefined || dto.endAt !== undefined || dto.scheduleType !== undefined || dto.dailyStartMinute !== undefined || dto.dailyEndMinute !== undefined;
    return this.prisma.$transaction(async (tx) => {
      await this.lockDiscountVariants(tx, variantIds);
      if (status === CommonStatus.ACTIVE || termsChanged) await this.assertDiscountCampaignVariants(tx, variantIds, type, value, startAt, endAt, {
        scheduleType,
        dailyStartMinute,
        dailyEndMinute,
      }, existing.discounts.map((discount) => discount.id), status === CommonStatus.ACTIVE);
      const data = { name: dto.name ?? existing.name, discountType: type, discountValue: value, scheduleType, startAt, endAt, dailyStartMinute, dailyEndMinute, status };
      const updated = await tx.productDiscountCampaign.update({ where: { id }, data });
      await tx.productDiscount.updateMany({ where: { campaignId: id }, data: { discountType: type, discountValue: value, scheduleType, startAt, endAt, dailyStartMinute, dailyEndMinute, status } });
      await tx.auditLog.create({ data: { userId: actorId, action: 'PRODUCT_DISCOUNT_CAMPAIGN_UPDATED', resourceType: 'PRODUCT_DISCOUNT_CAMPAIGN', resourceId: id,
        before: { name: existing.name, discountType: existing.discountType, discountValue: Number(existing.discountValue), scheduleType: existing.scheduleType, startAt: existing.startAt, endAt: existing.endAt, status: existing.status },
        after: { name: updated.name, variantCount: variantIds.length, discountType: updated.discountType, discountValue: Number(updated.discountValue), scheduleType: updated.scheduleType, startAt, endAt, status } } });
      return { ...updated, variantCount: variantIds.length };
    });
  }

  async findVariants(q = '') {
    const term = q.trim().slice(0, 100);
    return this.prisma.productVariant.findMany({
      where: {
        deletedAt: null,
        status: CommonStatus.ACTIVE,
        pricingMode: PricingMode.FIXED,
        price: { not: null },
        ...(term ? { OR: [
          { sku: { contains: term, mode: 'insensitive' } },
          { product: { name: { contains: term, mode: 'insensitive' } } },
        ] } : {}),
      },
      select: {
        id: true, sku: true, price: true,
        product: { select: { name: true } },
        optionValues: { include: { value: { include: { option: { select: { name: true } } } } } },
      },
      orderBy: [{ product: { name: 'asc' } }, { sku: 'asc' }],
      take: 30,
    });
  }

  private async validateDiscount(tx: Prisma.TransactionClient, variantId: string, type: CouponDiscountType, value: number) {
    const variant = await tx.productVariant.findFirst({ where: { id: variantId, deletedAt: null }, select: { id: true, price: true, pricingMode: true } });
    if (!variant) throw new NotFoundAppException(ErrorCode.PRODUCT_NOT_FOUND);
    const price = Number(variant.price);
    if (variant.pricingMode !== PricingMode.FIXED || !Number.isFinite(price) || price <= 0) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'variantId', message: 'Chỉ phiên bản có giá cố định mới áp dụng giảm giá.' }]);
    }
    const amount = Number(value);
    const validAmount = type === CouponDiscountType.PERCENTAGE
      ? Number.isSafeInteger(amount) && amount >= 1 && amount <= 99
      : Number.isSafeInteger(amount) && amount >= 1_000 && amount % 1_000 === 0 && amount < price;
    if (!validAmount) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{
        field: 'discountValue',
        message: type === CouponDiscountType.PERCENTAGE
          ? 'Phần trăm giảm phải là số nguyên từ 1–99%.'
          : 'Mức giảm phải là bội số 1.000 ₫ và nhỏ hơn giá gốc.',
      }]);
    }
  }

  async createDiscount(dto: ProductDiscountDto, actorId: string) {
    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    if (dto.scheduleType === 'DAILY_WINDOW' && (dto.dailyStartMinute == null || dto.dailyEndMinute == null || dto.dailyStartMinute >= dto.dailyEndMinute)) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'dailyEndMinute', message: 'Khung giờ trong ngày không hợp lệ.' }]);
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${dto.variantId}))`;
      await this.validateDiscount(tx, dto.variantId, dto.discountType, dto.discountValue);
      const possibleOverlaps = dto.status === CommonStatus.ACTIVE ? await tx.productDiscount.findMany({ where: {
        variantId: dto.variantId, status: CommonStatus.ACTIVE,
        startAt: { lt: endAt }, OR: [{ endAt: null }, { endAt: { gt: startAt } }],
      }, select: { startAt: true, endAt: true, scheduleType: true, dailyStartMinute: true, dailyEndMinute: true } }) : [];
      const overlap = possibleOverlaps.some((discount) => discountSchedulesOverlap({
        startAt, endAt, scheduleType: dto.scheduleType, dailyStartMinute: dto.dailyStartMinute, dailyEndMinute: dto.dailyEndMinute,
      }, discount));
      if (dto.status === CommonStatus.ACTIVE && overlap) {
        throw new ConflictAppException(ErrorCode.PRODUCT_DISCOUNT_OVERLAP);
      }
      const created = await tx.productDiscount.create({
        data: { variantId: dto.variantId, discountType: dto.discountType, discountValue: dto.discountValue, scheduleType: dto.scheduleType, dailyStartMinute: dto.scheduleType === 'DAILY_WINDOW' ? dto.dailyStartMinute : null, dailyEndMinute: dto.scheduleType === 'DAILY_WINDOW' ? dto.dailyEndMinute : null, startAt, endAt, status: dto.status },
        include: discountInclude,
      });
      await tx.auditLog.create({ data: { userId: actorId, action: 'PRODUCT_DISCOUNT_CREATED', resourceType: 'PRODUCT_DISCOUNT', resourceId: created.id,
        after: { product: created.variant.product.name, sku: created.variant.sku, discountType: created.discountType, discountValue: Number(created.discountValue), scheduleType: created.scheduleType, dailyStartMinute: created.dailyStartMinute, dailyEndMinute: created.dailyEndMinute, startAt, endAt, status: created.status } } });
      return created;
    });
  }

  async updateDiscount(id: string, dto: UpdateProductDiscountDto, actorId: string) {
    const existing = await this.prisma.productDiscount.findUnique({ where: { id }, include: discountInclude });
    if (!existing) throw new NotFoundAppException(ErrorCode.DB_NOT_FOUND);
    if (existing.campaignId) throw new ConflictAppException(ErrorCode.PRODUCT_DISCOUNT_CAMPAIGN_MANAGED);
    const type = dto.discountType ?? existing.discountType;
    const value = dto.discountValue ?? Number(existing.discountValue);
    const startAt = dto.startAt ? new Date(dto.startAt) : existing.startAt;
    const endAt = dto.endAt ? new Date(dto.endAt) : existing.endAt;
    const scheduleType = dto.scheduleType ?? existing.scheduleType;
    const dailyStartMinute = scheduleType === 'DAILY_WINDOW' ? dto.dailyStartMinute ?? existing.dailyStartMinute : null;
    const dailyEndMinute = scheduleType === 'DAILY_WINDOW' ? dto.dailyEndMinute ?? existing.dailyEndMinute : null;
    const status = dto.status ?? existing.status;
    if (endAt && endAt <= startAt) throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'endAt', message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.' }]);
    if (scheduleType === 'DAILY_WINDOW' && (dailyStartMinute == null || dailyEndMinute == null || dailyStartMinute >= dailyEndMinute)) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'dailyEndMinute', message: 'Khung giờ trong ngày không hợp lệ.' }]);
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${existing.variantId}))`;
      if (status === CommonStatus.ACTIVE || dto.discountType !== undefined || dto.discountValue !== undefined) {
        await this.validateDiscount(tx, existing.variantId, type, value);
      }
      const possibleOverlaps = status === CommonStatus.ACTIVE ? await tx.productDiscount.findMany({ where: {
        id: { not: id }, variantId: existing.variantId, status: CommonStatus.ACTIVE,
        ...(endAt ? { startAt: { lt: endAt } } : {}),
        OR: [{ endAt: null }, { endAt: { gt: startAt } }],
      }, select: { startAt: true, endAt: true, scheduleType: true, dailyStartMinute: true, dailyEndMinute: true } }) : [];
      const overlap = possibleOverlaps.some((discount) => discountSchedulesOverlap({ startAt, endAt, scheduleType, dailyStartMinute, dailyEndMinute }, discount));
      if (overlap) throw new ConflictAppException(ErrorCode.PRODUCT_DISCOUNT_OVERLAP);
      const updated = await tx.productDiscount.update({ where: { id }, data: { discountType: type, discountValue: value, scheduleType, dailyStartMinute, dailyEndMinute, startAt, endAt, status }, include: discountInclude });
      await tx.auditLog.create({ data: { userId: actorId, action: 'PRODUCT_DISCOUNT_UPDATED', resourceType: 'PRODUCT_DISCOUNT', resourceId: id,
        before: { discountType: existing.discountType, discountValue: Number(existing.discountValue), scheduleType: existing.scheduleType, dailyStartMinute: existing.dailyStartMinute, dailyEndMinute: existing.dailyEndMinute, startAt: existing.startAt, endAt: existing.endAt, status: existing.status },
        after: { discountType: updated.discountType, discountValue: Number(updated.discountValue), scheduleType: updated.scheduleType, dailyStartMinute: updated.dailyStartMinute, dailyEndMinute: updated.dailyEndMinute, startAt, endAt, status } } });
      return updated;
    });
  }

  async listCoupons(query: { page?: number; limit?: number; status?: string; q?: string }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const q = query.q?.trim().slice(0, 100);
    const where: Prisma.CouponWhereInput = {
      NOT: { code: { startsWith: 'XTECH', mode: 'insensitive' } },
      ...(query.status && Object.values(CommonStatus).includes(query.status as CommonStatus) ? { status: query.status as CommonStatus } : {}),
      ...(q ? { OR: [{ code: { contains: q, mode: 'insensitive' } }, { name: { contains: q, mode: 'insensitive' } }] } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.coupon.findMany({ where, include: { _count: { select: { usages: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.coupon.count({ where }),
    ]);
    return { items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }

  async createCoupon(dto: CouponAdminDto, actorId: string) {
    const duplicate = await this.prisma.coupon.findFirst({ where: { code: { equals: dto.code, mode: 'insensitive' } }, select: { id: true } });
    if (duplicate) throw new ConflictAppException(ErrorCode.COUPON_CODE_EXISTS);
    const created = await this.prisma.coupon.create({ data: {
      ...dto, startAt: new Date(dto.startAt), endAt: new Date(dto.endAt),
      discountValue: dto.discountValue, minimumOrderAmount: dto.minimumOrderAmount ?? null,
      maximumDiscountAmount: dto.maximumDiscountAmount ?? null, usageLimit: dto.usageLimit ?? null,
      usageLimitPerUser: dto.usageLimitPerUser ?? null,
    } });
    await this.prisma.auditLog.create({ data: { userId: actorId, action: 'COUPON_CREATED', resourceType: 'COUPON', resourceId: created.id,
      after: { code: created.code, name: created.name, description: created.description, discountType: created.discountType, discountValue: Number(created.discountValue), allowOnDiscountedProducts: created.allowOnDiscountedProducts, minimumOrderAmount: created.minimumOrderAmount != null ? Number(created.minimumOrderAmount) : null, maximumDiscountAmount: created.maximumDiscountAmount != null ? Number(created.maximumDiscountAmount) : null, usageLimit: created.usageLimit, usageLimitPerUser: created.usageLimitPerUser, startAt: created.startAt, endAt: created.endAt, status: created.status } } });
    return created;
  }

  async updateCoupon(id: string, dto: UpdateCouponAdminDto, actorId: string) {
    const existing = await this.prisma.coupon.findUnique({ where: { id } });
    if (!existing) throw new NotFoundAppException(ErrorCode.COUPON_NOT_FOUND);
    const startAt = dto.startAt ? new Date(dto.startAt) : existing.startAt;
    const endAt = dto.endAt ? new Date(dto.endAt) : existing.endAt;
    if (endAt <= startAt) throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'endAt', message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.' }]);
    const discountType = dto.discountType ?? existing.discountType;
    const discountValue = Number(dto.discountValue ?? existing.discountValue);
    if (discountValue <= 0 || (discountType === CouponDiscountType.PERCENTAGE && discountValue >= 100)
      || (discountType === CouponDiscountType.FIXED && !Number.isInteger(discountValue))) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'discountValue', message: 'Mức giảm không hợp lệ với cách giảm đã chọn.' }]);
    }
    const usageCounts = await this.prisma.couponUsage.groupBy({ by: ['userId'], where: { couponId: id, status: 'USED' }, _count: { _all: true } });
    const usedCount = Math.max(existing.usedCount, usageCounts.reduce((total, usage) => total + usage._count._all, 0));
    if (dto.usageLimit != null && dto.usageLimit < usedCount) throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'usageLimit', message: 'Giới hạn không thể thấp hơn số lượt đã dùng.' }]);
    if (dto.usageLimitPerUser != null && usageCounts.some((usage) => usage._count._all > dto.usageLimitPerUser!)) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'usageLimitPerUser', message: 'Giới hạn mỗi khách không thể thấp hơn số lượt khách đó đã dùng.' }]);
    }
    const changesLockedTerms = (dto.code !== undefined && dto.code !== existing.code)
      || (dto.discountType !== undefined && dto.discountType !== existing.discountType)
      || (dto.discountValue !== undefined && Number(dto.discountValue) !== Number(existing.discountValue))
      || (dto.allowOnDiscountedProducts !== undefined && dto.allowOnDiscountedProducts !== existing.allowOnDiscountedProducts)
      || (dto.minimumOrderAmount !== undefined && Number(dto.minimumOrderAmount) !== Number(existing.minimumOrderAmount))
      || (dto.maximumDiscountAmount !== undefined && Number(dto.maximumDiscountAmount) !== Number(existing.maximumDiscountAmount));
    if (usedCount > 0 && changesLockedTerms) throw new ConflictAppException(ErrorCode.COUPON_TERMS_LOCKED);
    if (dto.code && dto.code !== existing.code) {
      const duplicate = await this.prisma.coupon.findFirst({ where: { code: { equals: dto.code, mode: 'insensitive' }, id: { not: id } }, select: { id: true } });
      if (duplicate) throw new ConflictAppException(ErrorCode.COUPON_CODE_EXISTS);
    }
    const { startAt: _startAt, endAt: _endAt, minimumOrderAmount, maximumDiscountAmount, usageLimit, usageLimitPerUser, ...fields } = dto;
    const updated = await this.prisma.coupon.update({ where: { id }, data: {
      ...fields, startAt, endAt,
      ...(minimumOrderAmount !== undefined ? { minimumOrderAmount } : {}),
      ...(maximumDiscountAmount !== undefined ? { maximumDiscountAmount } : {}),
      ...(usageLimit !== undefined ? { usageLimit } : {}),
      ...(usageLimitPerUser !== undefined ? { usageLimitPerUser } : {}),
    } });
    await this.prisma.auditLog.create({ data: { userId: actorId, action: 'COUPON_UPDATED', resourceType: 'COUPON', resourceId: id,
      before: { code: existing.code, name: existing.name, description: existing.description, discountType: existing.discountType, discountValue: Number(existing.discountValue), allowOnDiscountedProducts: existing.allowOnDiscountedProducts, minimumOrderAmount: existing.minimumOrderAmount != null ? Number(existing.minimumOrderAmount) : null, maximumDiscountAmount: existing.maximumDiscountAmount != null ? Number(existing.maximumDiscountAmount) : null, usageLimit: existing.usageLimit, usageLimitPerUser: existing.usageLimitPerUser, startAt: existing.startAt, endAt: existing.endAt, status: existing.status, usedCount: existing.usedCount },
      after: { code: updated.code, name: updated.name, description: updated.description, discountType: updated.discountType, discountValue: Number(updated.discountValue), allowOnDiscountedProducts: updated.allowOnDiscountedProducts, minimumOrderAmount: updated.minimumOrderAmount != null ? Number(updated.minimumOrderAmount) : null, maximumDiscountAmount: updated.maximumDiscountAmount != null ? Number(updated.maximumDiscountAmount) : null, usageLimit: updated.usageLimit, usageLimitPerUser: updated.usageLimitPerUser, startAt: updated.startAt, endAt: updated.endAt, status: updated.status, usedCount: updated.usedCount } } });
    return updated;
  }
}
