import { Injectable, NotFoundException } from '@nestjs/common';
import { CommonStatus, PcBuildPartKey, PricingMode, ProductStatus } from 'generated/prisma/client';
import { BadRequestAppException } from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { getEffectivePrice } from '../product/product-pricing';
import { PcBuildBudgetRangeDto, PcBuildGroupDto, PcBuildPresetDto } from './pc-build.dto';

const partTypes: Record<PcBuildPartKey, string> = {
  CPU: 'cpu', MAINBOARD: 'mainboard', RAM: 'ram', SSD: 'ssd', CASE: 'case', PSU: 'nguon-may-tinh', GPU: 'vga', COOLER: 'tan-nhiet-cpu',
};
const requiredParts = [PcBuildPartKey.CPU, PcBuildPartKey.MAINBOARD, PcBuildPartKey.RAM, PcBuildPartKey.SSD, PcBuildPartKey.CASE, PcBuildPartKey.PSU];

@Injectable()
export class PcBuildService {
  constructor(private readonly prisma: PrismaService) {}

  async listPublic(categoryId?: string) {
    const presets = await this.prisma.pcBuildPreset.findMany({
      where: { status: CommonStatus.ACTIVE, category: { status: CommonStatus.ACTIVE }, ...(categoryId ? { categoryId } : {}) },
      include: {
        category: true,
        budgetRange: true,
        items: {
          orderBy: { sortOrder: 'asc' },
          include: {
            variant: {
              include: {
                product: { select: { name: true, slug: true, status: true, deletedAt: true, productType: { select: { slug: true } } } },
                optionValues: { include: { value: { include: { option: { select: { name: true } } } } } },
                discounts: true,
                inventories: { select: { quantity: true, reservedQuantity: true } },
              },
            },
          },
        },
      },
      orderBy: [{ category: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { name: 'asc' }],
    });
    return presets.map((preset) => {
      const items = preset.items.map(({ partKey, displayName, variant }) => {
        const valid = variant.status === CommonStatus.ACTIVE && !variant.deletedAt && variant.product.status === ProductStatus.PUBLISHED && !variant.product.deletedAt && variant.product.productType?.slug === partTypes[partKey] && variant.pricingMode === PricingMode.FIXED && variant.price != null;
        const price = valid ? getEffectivePrice(variant) : null;
        return {
          partKey,
          variantId: variant.id,
          displayName,
          productName: variant.product.name,
          productSlug: variant.product.slug,
          sku: variant.sku,
          variantLabel: variant.optionValues.map(({ value }) => `${value.option.name}: ${value.value}`).join(' · ') || variant.sku || 'Phiên bản mặc định',
          price,
          availableQuantity: variant.inventoryMode === 'ORDER_ON_REQUEST' ? null : variant.inventories.reduce((sum, inventory) => sum + Math.max(0, inventory.quantity - inventory.reservedQuantity), 0),
          inventoryMode: variant.inventoryMode,
          valid,
        };
      });
      const parts = new Set(items.filter((item) => item.valid).map((item) => item.partKey));
      const usable = requiredParts.every((part) => parts.has(part));
      const totalPrice = items.reduce((sum, item) => sum + (item.price ?? 0), 0);
      return { id: preset.id, categoryId: preset.categoryId, category: preset.category, budgetRangeId: preset.budgetRangeId, budgetRange: preset.budgetRange, name: preset.name, description: preset.description, imageStorageKey: preset.imageStorageKey, minBudget: preset.minBudget == null ? null : Number(preset.minBudget), maxBudget: preset.maxBudget == null ? null : Number(preset.maxBudget), items, totalPrice, usable };
    });
  }

  async listPublicGroups() {
    return this.prisma.pcBuildGroup.findMany({
      where: { status: CommonStatus.ACTIVE },
      include: { budgetRanges: { where: { status: CommonStatus.ACTIVE }, orderBy: [{ sortOrder: 'asc' }, { minBudget: 'asc' }] } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async listAdminGroups() {
    return this.prisma.pcBuildGroup.findMany({ include: { _count: { select: { presets: true } }, budgetRanges: { orderBy: [{ sortOrder: 'asc' }, { minBudget: 'asc' }] } }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  }

  async listAdmin(categoryId?: string) {
    return this.prisma.pcBuildPreset.findMany({
      where: categoryId ? { categoryId } : {},
      include: {
        category: true,
        budgetRange: true,
        items: {
          orderBy: { sortOrder: 'asc' },
          include: {
            variant: {
              select: {
                id: true, sku: true, price: true, pricingMode: true, status: true, deletedAt: true,
                product: { select: { name: true, slug: true, status: true, productType: { select: { slug: true } } } },
                optionValues: { include: { value: { include: { option: { select: { name: true } } } } } },
              },
            },
          },
        },
      },
      orderBy: [{ category: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { updatedAt: 'desc' }],
    });
  }

  async createGroup(dto: PcBuildGroupDto, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const group = await tx.pcBuildGroup.create({ data: dto });
      await tx.auditLog.create({ data: { userId: actorId, action: 'PC_BUILD_GROUP_CREATED', resourceType: 'PC_BUILD_GROUP', resourceId: group.id, after: group } });
      return group;
    });
  }

  async updateGroup(id: string, dto: PcBuildGroupDto, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.pcBuildGroup.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Không tìm thấy nhóm cấu hình.');
      const group = await tx.pcBuildGroup.update({ where: { id }, data: dto });
      await tx.auditLog.create({ data: { userId: actorId, action: 'PC_BUILD_GROUP_UPDATED', resourceType: 'PC_BUILD_GROUP', resourceId: id, before: existing, after: group } });
      return group;
    });
  }

  async createBudgetRange(groupId: string, dto: PcBuildBudgetRangeDto, actorId: string) {
    const group = await this.prisma.pcBuildGroup.findUnique({ where: { id: groupId } });
    if (!group) throw new NotFoundException('Không tìm thấy nhóm cấu hình.');
    return this.prisma.$transaction(async (tx) => {
      const range = await tx.pcBuildBudgetRange.create({ data: { ...dto, groupId } });
      await tx.auditLog.create({ data: { userId: actorId, action: 'PC_BUILD_BUDGET_RANGE_CREATED', resourceType: 'PC_BUILD_BUDGET_RANGE', resourceId: range.id, after: range } });
      return range;
    });
  }

  async updateBudgetRange(id: string, dto: PcBuildBudgetRangeDto, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.pcBuildBudgetRange.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Không tìm thấy khoảng giá.');
      const presets = await tx.pcBuildPreset.findMany({ where: { budgetRangeId: id }, include: { items: { include: { variant: { select: { price: true } } } } } });
      const outsideRange = presets.some((preset) => {
        const total = preset.items.reduce((sum, item) => sum + Number(item.variant.price ?? 0), 0);
        return total < dto.minBudget || total > dto.maxBudget;
      });
      if (outsideRange) throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'minBudget', message: 'Khoảng giá mới sẽ không còn bao gồm tổng giá của một hoặc nhiều cấu hình đang dùng mức này.' }]);
      const range = await tx.pcBuildBudgetRange.update({ where: { id }, data: dto });
      await tx.pcBuildPreset.updateMany({ where: { budgetRangeId: id }, data: { minBudget: dto.minBudget, maxBudget: dto.maxBudget } });
      await tx.auditLog.create({ data: { userId: actorId, action: 'PC_BUILD_BUDGET_RANGE_UPDATED', resourceType: 'PC_BUILD_BUDGET_RANGE', resourceId: id, before: existing, after: range } });
      return range;
    });
  }

  async searchVariants(partKey: PcBuildPartKey, q = '') {
    const term = q.trim().slice(0, 100);
    return this.prisma.productVariant.findMany({
      where: { deletedAt: null, status: CommonStatus.ACTIVE, pricingMode: PricingMode.FIXED, price: { not: null }, product: {
        status: ProductStatus.PUBLISHED, deletedAt: null, productType: { slug: partTypes[partKey] },
        ...(term ? { OR: [{ name: { contains: term, mode: 'insensitive' } }, { variants: { some: { sku: { contains: term, mode: 'insensitive' } } } }] } : {}),
      } },
      select: { id: true, sku: true, price: true, optionValues: { include: { value: { include: { option: { select: { name: true } } } } } }, product: { select: { name: true, slug: true } } },
      orderBy: [{ product: { name: 'asc' } }, { sku: 'asc' }], take: 30,
    });
  }

  private async validateItems(items: PcBuildPresetDto['items']) {
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: items.map((item) => item.variantId) }, deletedAt: null },
      select: { id: true, status: true, pricingMode: true, price: true, product: { select: { status: true, deletedAt: true, productType: { select: { slug: true } } } } },
    });
    const byId = new Map(variants.map((variant) => [variant.id, variant]));
    const invalid = items.find((item) => {
      const variant = byId.get(item.variantId);
      return !variant || variant.status !== CommonStatus.ACTIVE || variant.pricingMode !== PricingMode.FIXED || variant.price == null || variant.product.status !== ProductStatus.PUBLISHED || variant.product.deletedAt || variant.product.productType?.slug !== partTypes[item.partKey];
    });
    if (invalid) throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'items', message: 'Có phiên bản không còn bán, chưa có giá cố định hoặc không thuộc đúng loại linh kiện.' }]);
    return variants.reduce((total, variant) => total + Number(variant.price), 0);
  }

  async create(dto: PcBuildPresetDto, actorId: string) {
    const group = await this.validateGroup(dto.categoryId);
    const budgetRange = await this.validateBudgetRange(group.requiresBudget, dto.categoryId, dto.budgetRangeId);
    const totalPrice = await this.validateItems(dto.items);
    this.validateBudget(budgetRange ? Number(budgetRange.minBudget) : null, budgetRange ? Number(budgetRange.maxBudget) : null, totalPrice);
    return this.prisma.$transaction(async (tx) => {
      const preset = await tx.pcBuildPreset.create({ data: {
        categoryId: dto.categoryId, name: dto.name, description: dto.description ?? null,
        budgetRangeId: budgetRange?.id ?? null, minBudget: budgetRange ? Number(budgetRange.minBudget) : null, maxBudget: budgetRange ? Number(budgetRange.maxBudget) : null, status: dto.status, sortOrder: dto.sortOrder,
        items: { create: dto.items.map((item, sortOrder) => ({ ...item, sortOrder })) },
      }, include: { items: true } });
      await tx.auditLog.create({ data: { userId: actorId, action: 'PC_BUILD_PRESET_CREATED', resourceType: 'PC_BUILD_PRESET', resourceId: preset.id, after: { name: preset.name, categoryId: preset.categoryId, itemCount: preset.items.length } } });
      return preset;
    });
  }

  async update(id: string, dto: PcBuildPresetDto, actorId: string) {
    const group = await this.validateGroup(dto.categoryId, undefined, undefined, false);
    const budgetRange = await this.validateBudgetRange(group.requiresBudget, dto.categoryId, dto.budgetRangeId);
    const totalPrice = await this.validateItems(dto.items);
    this.validateBudget(budgetRange ? Number(budgetRange.minBudget) : null, budgetRange ? Number(budgetRange.maxBudget) : null, totalPrice);
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.pcBuildPreset.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Không tìm thấy cấu hình PC mẫu.');
      const updated = await tx.pcBuildPreset.update({ where: { id }, data: {
        categoryId: dto.categoryId, name: dto.name, description: dto.description ?? null,
        budgetRangeId: budgetRange?.id ?? null, minBudget: budgetRange ? Number(budgetRange.minBudget) : null, maxBudget: budgetRange ? Number(budgetRange.maxBudget) : null, status: dto.status, sortOrder: dto.sortOrder,
        items: { deleteMany: {}, create: dto.items.map((item, sortOrder) => ({ ...item, sortOrder })) },
      }, include: { items: true } });
      await tx.auditLog.create({ data: { userId: actorId, action: 'PC_BUILD_PRESET_UPDATED', resourceType: 'PC_BUILD_PRESET', resourceId: id, before: { name: existing.name, categoryId: existing.categoryId }, after: { name: updated.name, categoryId: updated.categoryId, itemCount: updated.items.length } } });
      return updated;
    });
  }

  private async validateGroup(categoryId: string, minBudget?: number | null, maxBudget?: number | null, requireActive = true) {
    const group = await this.prisma.pcBuildGroup.findUnique({ where: { id: categoryId } });
    if (!group || (requireActive && group.status !== CommonStatus.ACTIVE)) throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'categoryId', message: 'Nhóm cấu hình không tồn tại hoặc đang ẩn.' }]);
    return group;
  }

  private async validateBudgetRange(requiresBudget: boolean, groupId: string, budgetRangeId?: string | null) {
    if (!budgetRangeId) {
      if (requiresBudget) throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'budgetRangeId', message: 'Hãy chọn khoảng giá cụ thể.' }]);
      return null;
    }
    const range = await this.prisma.pcBuildBudgetRange.findUnique({ where: { id: budgetRangeId } });
    if (!range || range.groupId !== groupId || range.status !== CommonStatus.ACTIVE) throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'budgetRangeId', message: 'Khoảng giá không tồn tại, không thuộc nhóm này hoặc đang ẩn.' }]);
    return range;
  }

  private validateBudget(minBudget: number | null | undefined, maxBudget: number | null | undefined, totalPrice: number) {
    if (minBudget != null && maxBudget != null && (totalPrice < minBudget || totalPrice > maxBudget)) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'items', message: 'Tổng giá linh kiện hiện tại phải nằm trong khoảng giá đã chọn.' }]);
    }
  }
}
