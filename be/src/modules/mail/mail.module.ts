import { Module } from '@nestjs/common';
import { MailController } from './mail.controller';
import { MailService } from './mail.service';
import { IntegrationsModule } from '../integrations/integrations.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ConsultationAdminController } from './consultation-admin.controller';
import { ConsultationAdminService } from './consultation-admin.service';

@Module({
  imports: [IntegrationsModule, NotificationsModule],
  controllers: [MailController, ConsultationAdminController],
  providers: [MailService, ConsultationAdminService],
  exports: [MailService],
})
export class MailModule {}
