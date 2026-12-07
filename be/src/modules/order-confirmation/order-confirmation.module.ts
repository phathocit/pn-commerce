import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { OrderConfirmationService } from './order-confirmation.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProductReviewModule } from '../product-review/product-review.module';

@Module({
  imports: [MailModule, NotificationsModule, ProductReviewModule],
  providers: [OrderConfirmationService],
  exports: [OrderConfirmationService],
})
export class OrderConfirmationModule {}
