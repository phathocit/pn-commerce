import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { NotificationsService } from './notifications.service';

@Injectable()
export class LowStockNotificationsScheduler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron('0 */15 * * * *')
  async notifyLowStockVariants() {
    const variants = await this.prisma.productVariant.findMany({
      where: { inventoryMode: 'TRACKED', status: 'ACTIVE', deletedAt: null, product: { status: 'PUBLISHED', deletedAt: null } },
      select: {
        id: true, sku: true,
        product: { select: { id: true, name: true } },
        inventories: { select: { quantity: true, reservedQuantity: true } },
      },
    });
    const day = new Date().toISOString().slice(0, 10);
    for (const variant of variants) {
      const available = variant.inventories.reduce((sum, inventory) => sum + inventory.quantity - inventory.reservedQuantity, 0);
      if (available > 5) continue;
      const dedupeKey = `inventory:low:${variant.id}:${day}`;
      const count = await this.prisma.$transaction((tx) => this.notifications.recordForAdmins(tx, {
        type: 'LOW_STOCK',
        title: available <= 0 ? `Đã hết hàng: ${variant.product.name}` : `Sắp hết hàng: ${variant.product.name}`,
        body: `${variant.sku} · còn khả dụng ${Math.max(0, available)} sản phẩm (ngưỡng cảnh báo: 5).`,
        href: `/admin/inventory?sku=${encodeURIComponent(variant.sku ?? variant.product.name)}`,
        dedupeKey,
      }));
      if (count) await this.notifications.publishDedupeKey(dedupeKey);
    }
  }
}
