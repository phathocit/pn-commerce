import { Module } from '@nestjs/common';
import { AdminOrderController, GuestOrderLookupController, OrderController } from './order.controller';
import { OrderService } from './order.service';
import { GuestOrderLookupService } from './guest-order-lookup.service';
import { PaymentModule } from '../payment/payment.module';
import { LogisticsIntegrationModule } from '../logistics/logistics-integration.module';
import { OrderConfirmationModule } from '../order-confirmation/order-confirmation.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { MailModule } from '../mail/mail.module';
import { GuestOrderRateLimitGuard } from './guest-order-rate-limit.guard';
import { ShippingQuoteRateLimitGuard } from './shipping-quote-rate-limit.guard';

@Module({
  imports: [PaymentModule, LogisticsIntegrationModule, OrderConfirmationModule, NotificationsModule, MailModule],
  controllers: [OrderController, GuestOrderLookupController, AdminOrderController],
  providers: [OrderService, GuestOrderLookupService, GuestOrderRateLimitGuard, ShippingQuoteRateLimitGuard],
})
export class OrderModule {}
