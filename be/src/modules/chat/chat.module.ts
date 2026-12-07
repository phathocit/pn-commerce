import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { ChatAiService } from './chat-ai.service';
import { ChatGateway } from './chat.gateway';
import { ChatTelegramService } from './chat-telegram.service';
import { ChatTelegramWebhookController } from './chat-telegram-webhook.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { FacebookMessengerService } from './facebook-messenger.service';
import { FacebookWebhookController } from './facebook-webhook.controller';
import { StorageModule } from '../storage/storage.module';
import { GuestChatController } from './guest-chat.controller';
import { GuestChatImageRateLimitGuard } from './guest-chat-image-rate-limit.guard';
import { ChatWaitingScheduler } from './chat-waiting.scheduler';
import { ProductModule } from '../product/product.module';

@Module({
  imports: [NotificationsModule, IntegrationsModule, StorageModule, ProductModule],
  controllers: [
    ChatController,
    ChatTelegramWebhookController,
    FacebookWebhookController,
    GuestChatController,
  ],
  providers: [
    ChatService,
    ChatAiService,
    GuestChatImageRateLimitGuard,
    ChatGateway,
    ChatTelegramService,
    FacebookMessengerService,
    ChatWaitingScheduler,
  ],
  exports: [ChatGateway],
})
export class ChatModule {}
