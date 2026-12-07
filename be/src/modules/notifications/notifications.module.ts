import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';
import { LowStockNotificationsScheduler } from './low-stock-notifications.scheduler';
import { PendingOrderRemindersScheduler } from './pending-order-reminders.scheduler';

@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationsGateway,
    NotificationsService,
    LowStockNotificationsScheduler,
    PendingOrderRemindersScheduler,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
