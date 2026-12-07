import { Module } from '@nestjs/common';
import { LogisticsCustomerController, LogisticsIntegrationController, LogisticsWebhookController } from './logistics-integration.controller';
import { LogisticsIntegrationService } from './logistics-integration.service';
import { AhamoveService } from './ahamove.service';
import { ChatModule } from '../chat/chat.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [ChatModule, NotificationsModule],
  controllers: [LogisticsIntegrationController, LogisticsCustomerController, LogisticsWebhookController],
  providers: [LogisticsIntegrationService, AhamoveService],
  exports: [LogisticsIntegrationService, AhamoveService],
})
export class LogisticsIntegrationModule {}
