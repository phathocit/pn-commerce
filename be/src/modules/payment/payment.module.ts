import { Module } from '@nestjs/common';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { VnpayService } from './vnpay.service';
import { IntegrationsModule } from '../integrations/integrations.module';
import { OrderConfirmationModule } from '../order-confirmation/order-confirmation.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({ imports: [IntegrationsModule, OrderConfirmationModule, NotificationsModule], controllers: [PaymentController], providers: [PaymentService, VnpayService], exports: [VnpayService, PaymentService] })
export class PaymentModule {}
