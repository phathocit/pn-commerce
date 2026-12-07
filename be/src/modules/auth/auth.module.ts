import { Module } from '@nestjs/common';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

import { AuthCookieService } from './service/auth-cookie.service';
import { GoogleAuthService } from './service/google-auth.service';

import { MailModule } from '../mail/mail.module';
import { StorageModule } from '../storage/storage.module';
import { IntegrationsModule } from '../integrations/integrations.module';

@Module({
  imports: [MailModule, StorageModule, IntegrationsModule],

  controllers: [AuthController],

  providers: [AuthService, AuthCookieService, GoogleAuthService],

  exports: [AuthService],
})
export class AuthModule {}
