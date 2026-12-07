import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class ChatWaitingScheduler {
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  @Cron('*/30 * * * * *')
  async alertLongWaitingChats() {
    const cutoff = new Date(Date.now() - 5 * 60 * 1000);
    const waiting = await this.prisma.chatConversation.findMany({
      where: { status: 'OPEN', assignmentStatus: 'WAITING', waitingSince: { lte: cutoff }, waitAlertedAt: null },
      select: { id: true, waitingSince: true, guestName: true, customer: { select: { fullName: true } } },
      take: 100,
    });
    for (const conversation of waiting) {
      if (!conversation.waitingSince) continue;
      const key = `chat:waiting:${conversation.id}:${conversation.waitingSince.getTime()}`;
      const sent = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.chatConversation.updateMany({
          where: { id: conversation.id, status: 'OPEN', assignmentStatus: 'WAITING', waitAlertedAt: null, waitingSince: conversation.waitingSince },
          data: { waitAlertedAt: new Date() },
        });
        if (!claimed.count) return 0;
        return this.notifications.recordForAdmins(tx, {
          type: 'CHAT_WAITING',
          title: 'Hội thoại đang chờ nhân viên quá 5 phút',
          body: `${conversation.guestName ?? conversation.customer?.fullName ?? 'Khách'} vẫn chưa được tiếp nhận.`,
          href: `/admin/chat?conversationId=${encodeURIComponent(conversation.id)}`,
          dedupeKey: key,
        });
      });
      if (sent) await this.notifications.publishDedupeKey(key);
    }
  }
}
