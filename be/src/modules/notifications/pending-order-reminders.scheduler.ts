import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { NotificationsService } from './notifications.service';

const REMINDERS = [
  { ageMs: 2 * 60 * 60_000, label: '2 giờ', key: '2h' },
  { ageMs: 45 * 60_000, label: '45 phút', key: '45m' },
  { ageMs: 15 * 60_000, label: '15 phút', key: '15m' },
] as const;

@Injectable()
export class PendingOrderRemindersScheduler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron('0 * * * * *')
  async remindPendingOrders() {
    const now = new Date();
    const orders = await this.prisma.order.findMany({
      where: {
        status: 'PENDING',
        createdAt: { lte: new Date(now.getTime() - REMINDERS[2].ageMs) },
        OR: [
          { payment: { is: { method: 'COD' } } },
          { payment: { is: { status: 'PAID' } } },
        ],
      },
      select: {
        id: true,
        orderCode: true,
        receiverPhone: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    for (const order of orders) {
      const ageMs = now.getTime() - order.createdAt.getTime();
      const reminder = REMINDERS.find((item) => ageMs >= item.ageMs);
      if (!reminder) continue;

      const dedupeKey = `order-pending-reminder:${order.id}`;
      const title = `Đơn chờ xác nhận quá ${reminder.label}`;
      const currentReminder = await this.prisma.adminNotification.findFirst({
        where: { dedupeKey },
        select: { title: true },
      });
      if (currentReminder?.title === title) continue;
      const count = await this.prisma.$transaction(async (tx) => {
        const stillPending = await tx.order.findFirst({
          where: {
            id: order.id,
            status: 'PENDING',
            createdAt: { lte: new Date(now.getTime() - reminder.ageMs) },
            OR: [
              { payment: { is: { method: 'COD' } } },
              { payment: { is: { status: 'PAID' } } },
            ],
          },
          select: { id: true },
        });
        if (!stillPending) return 0;

        return this.notifications.updateOrderReminderForAdmins(
          tx,
          {
            type: 'ORDER_ISSUE',
            title,
            body: `${order.orderCode} · ${order.receiverPhone} · Vẫn đang chờ Admin xác nhận.`,
            href: `/admin/orders/${order.id}`,
            dedupeKey,
          },
          `order-pending-reminder:${order.id}:${reminder.key}`,
        );
      });

      if (count) await this.notifications.publishDedupeKey(dedupeKey);
    }
  }
}
