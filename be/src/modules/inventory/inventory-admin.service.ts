import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, StockMovementType } from 'generated/prisma/client';
import { PrismaService } from 'src/infrastructure/database/prisma.service';

@Injectable()
export class InventoryAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async balances(query: { page?: string; limit?: string; q?: string; filter?: string }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
    const q = query.q?.trim() || null;
    const lowOnly = query.filter === 'low';
    const outOnly = query.filter === 'out';
    const settings = await this.prisma.integrationSettings.findUnique({ where: { id: 'default' }, select: { lowStockThreshold: true } });
    const threshold = settings?.lowStockThreshold ?? 5;
    const stockCte = Prisma.sql`WITH stock AS (
      SELECT pv.id AS "variantId", pv.sku AS "sku", p.name AS "productName",
        COALESCE(SUM(i.quantity), 0)::int AS "quantity",
        COALESCE(SUM(i.reserved_quantity), 0)::int AS "reservedQuantity",
        COALESCE(SUM(i.quantity - i.reserved_quantity), 0)::int AS "available",
        COALESCE(STRING_AGG(w.name || ': ' || i.quantity::text, ', ' ORDER BY w.name) FILTER (WHERE w.id IS NOT NULL), '') AS "warehouseSummary",
        pv.inventory_mode AS "inventoryMode"
      FROM product_variants pv
      JOIN products p ON p.id = pv.product_id
      LEFT JOIN inventories i ON i.variant_id = pv.id
      LEFT JOIN warehouses w ON w.id = i.warehouse_id
      WHERE pv.inventory_mode IN ('TRACKED', 'ORDER_ON_REQUEST') AND pv.status = 'ACTIVE' AND pv.deleted_at IS NULL AND p.deleted_at IS NULL
        AND (${q}::text IS NULL OR p.name ILIKE ('%' || ${q} || '%') OR COALESCE(pv.sku, '') ILIKE ('%' || ${q} || '%'))
      GROUP BY pv.id, pv.sku, p.name
    )`;
    const [data, total, summary] = await Promise.all([
      this.prisma.$queryRaw<Array<{ variantId: string; sku: string | null; productName: string; quantity: number; reservedQuantity: number; available: number; warehouseSummary: string; inventoryMode: 'TRACKED' | 'ORDER_ON_REQUEST' }>>(Prisma.sql`${stockCte}
        SELECT * FROM stock WHERE ("inventoryMode" = 'TRACKED' OR ("inventoryMode" = 'ORDER_ON_REQUEST' AND ("quantity" > 0 OR "reservedQuantity" > 0)))
          AND (NOT ${lowOnly} OR ("inventoryMode" = 'TRACKED' AND "available" > 0 AND "available" <= ${threshold}))
          AND (NOT ${outOnly} OR ("inventoryMode" = 'TRACKED' AND "available" <= 0))
        ORDER BY "available" ASC, "productName" ASC
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`),
      this.prisma.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`${stockCte}
        SELECT COUNT(*)::bigint AS total FROM stock WHERE ("inventoryMode" = 'TRACKED' OR ("inventoryMode" = 'ORDER_ON_REQUEST' AND ("quantity" > 0 OR "reservedQuantity" > 0)))
          AND (NOT ${lowOnly} OR ("inventoryMode" = 'TRACKED' AND "available" > 0 AND "available" <= ${threshold}))
          AND (NOT ${outOnly} OR ("inventoryMode" = 'TRACKED' AND "available" <= 0))`),
      this.prisma.$queryRaw<Array<{ variants: bigint; outOfStock: bigint; lowStock: bigint; availableUnits: bigint }>>(Prisma.sql`${stockCte}
        SELECT COUNT(*) FILTER (WHERE "inventoryMode" = 'TRACKED')::bigint AS variants,
          COUNT(*) FILTER (WHERE "available" <= 0)::bigint AS "outOfStock",
          COUNT(*) FILTER (WHERE "available" > 0 AND "available" <= ${threshold})::bigint AS "lowStock",
          COALESCE(SUM("available"), 0)::bigint AS "availableUnits"
        FROM stock WHERE "inventoryMode" = 'TRACKED'`),
    ]);
    return { data, meta: { page, limit, total: Number(total[0]?.total ?? 0), totalPages: Math.ceil(Number(total[0]?.total ?? 0) / limit), lowStockThreshold: threshold,
      summary: { variants: Number(summary[0]?.variants ?? 0), outOfStock: Number(summary[0]?.outOfStock ?? 0), lowStock: Number(summary[0]?.lowStock ?? 0), availableUnits: Number(summary[0]?.availableUnits ?? 0) } } };
  }

  async variants(search?: string) {
    const q = search?.trim();
    const rows = await this.prisma.productVariant.findMany({
      where: { inventoryMode: 'TRACKED', deletedAt: null, ...(q ? { OR: [
        { sku: { contains: q, mode: 'insensitive' } },
        { product: { name: { contains: q, mode: 'insensitive' } } },
      ] } : {}) },
      select: { id: true, sku: true, product: { select: { name: true } }, inventories: { select: { warehouseId: true, quantity: true, reservedQuantity: true, warehouse: { select: { name: true } } } } },
      orderBy: { product: { name: 'asc' } }, take: 100,
    });
    return rows.flatMap((v) => v.inventories.map((i) => ({ variantId: v.id, sku: v.sku, productName: v.product.name,
      warehouseId: i.warehouseId, warehouseName: i.warehouse.name, quantity: i.quantity, reservedQuantity: i.reservedQuantity,
      available: i.quantity - i.reservedQuantity })));
  }

  async movements(query: { page?: string; limit?: string; q?: string; type?: string }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
    const type = Object.values(StockMovementType).includes(query.type as StockMovementType) ? query.type as StockMovementType : undefined;
    const q = query.q?.trim();
    const where: Prisma.StockMovementWhereInput = { ...(type ? { type } : {}), ...(q ? { OR: [
      { variant: { sku: { contains: q, mode: 'insensitive' } } },
      { variant: { product: { name: { contains: q, mode: 'insensitive' } } } },
      { note: { contains: q, mode: 'insensitive' } },
    ] } : {}) };
    const [data, total] = await Promise.all([
      this.prisma.stockMovement.findMany({ where, include: { variant: { select: { sku: true, product: { select: { name: true } } } }, warehouse: { select: { name: true } }, createdBy: { select: { id: true, fullName: true, email: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.stockMovement.count({ where }),
    ]);
    return { data, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async createMovement(actorId: string, input: { variantId: string; warehouseId: string; type: 'IMPORT' | 'RETURN' | 'SALE' | 'ADJUSTMENT'; quantity: number; direction?: 'IN' | 'OUT'; note: string }, ip: string | null = null) {
    const note = input.note?.trim();
    if (!input.variantId || !input.warehouseId || !Number.isSafeInteger(input.quantity) || input.quantity <= 0 || !note || note.length < 3 || note.length > 500)
      throw new BadRequestException('Cần chọn sản phẩm, kho, số lượng nguyên dương và nhập lý do từ 3 đến 500 ký tự.');
    if (!['IMPORT', 'RETURN', 'SALE', 'ADJUSTMENT'].includes(input.type)) throw new BadRequestException('Loại biến động kho không hợp lệ.');
    const direction = input.type === 'ADJUSTMENT' ? input.direction : input.type === 'SALE' ? 'OUT' : 'IN';
    if (!direction) throw new BadRequestException('Điều chỉnh tồn kho cần chọn nhập tăng hoặc xuất giảm.');
    return this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<Array<{ quantity: number; reserved_quantity: number }>>(Prisma.sql`
        SELECT quantity, reserved_quantity FROM inventories
        WHERE variant_id = ${input.variantId} AND warehouse_id = ${input.warehouseId} FOR UPDATE
      `);
      if (!row) throw new NotFoundException('Không tìm thấy tồn kho của sản phẩm tại kho đã chọn.');
      const [variant, warehouse] = await Promise.all([
        tx.productVariant.findUnique({ where: { id: input.variantId }, select: { sku: true, product: { select: { name: true } } } }),
        tx.warehouse.findUnique({ where: { id: input.warehouseId }, select: { name: true } }),
      ]);
      if (!variant || !warehouse) throw new NotFoundException('Không tìm thấy sản phẩm hoặc kho được chọn.');
      const delta = direction === 'IN' ? input.quantity : -input.quantity;
      const after = row.quantity + delta;
      if (after < row.reserved_quantity) throw new BadRequestException('Không thể giảm tồn kho dưới số lượng đang được giữ cho đơn hàng.');
      await tx.inventory.update({ where: { variantId_warehouseId: { variantId: input.variantId, warehouseId: input.warehouseId } }, data: { quantity: after } });
      const movement = await tx.stockMovement.create({ data: {
        type: input.type, quantity: input.quantity, referenceType: 'MANUAL_ADJUSTMENT', note,
        variantId: input.variantId, warehouseId: input.warehouseId, createdById: actorId,
        quantityBefore: row.quantity, quantityAfter: after,
        reservedBefore: row.reserved_quantity, reservedAfter: row.reserved_quantity,
      }, include: { variant: { select: { sku: true, product: { select: { name: true } } } }, warehouse: { select: { name: true } }, createdBy: { select: { id: true, fullName: true, email: true } } } });
      const before = {
        product: variant.product.name, sku: variant.sku, warehouse: warehouse.name,
        operation: input.type, direction, quantity: row.quantity,
        reserved: row.reserved_quantity, available: row.quantity - row.reserved_quantity,
      };
      const afterSnapshot = {
        product: variant.product.name, sku: variant.sku, warehouse: warehouse.name,
        operation: input.type, direction, quantity: after,
        reserved: row.reserved_quantity, available: after - row.reserved_quantity,
        changedBy: input.quantity, reason: note, stockMovementId: movement.id,
      };
      await tx.auditLog.create({ data: {
        userId: actorId, action: 'INVENTORY_STOCK_MOVEMENT_CREATED', resourceType: 'INVENTORY',
        resourceId: input.variantId, before, after: afterSnapshot, ip,
      } });
      return movement;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}
