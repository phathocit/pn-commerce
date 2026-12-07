import { Injectable } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';

import { ErrorCode } from 'src/common/constants/error-code.constant';
import { UnauthorizedAppException } from 'src/common/exceptions/app.exception';
import { IntegrationSettingsService } from '../../integrations/integration-settings.service';

export type GoogleIdentity = {
  providerAccountId: string;
  email: string;
  emailVerified: boolean;
  fullName: string | null;
  avatarUrl: string | null;
};

@Injectable()
export class GoogleAuthService {
  private readonly client = new OAuth2Client();

  constructor(
    private readonly integrationSettings: IntegrationSettingsService,
  ) {}

  async verifyIdToken(idToken: string): Promise<GoogleIdentity> {
    const clientId = await this.integrationSettings.googleClientId();

    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: clientId,
      });

      const payload = ticket.getPayload();

      if (!payload || !payload.sub || !payload.email || payload.email_verified !== true) {
        throw new UnauthorizedAppException(ErrorCode.AUTH_GOOGLE_TOKEN_INVALID);
      }

      return {
        providerAccountId: payload.sub,

        email: payload.email.trim().toLowerCase(),

        emailVerified: payload.email_verified === true,

        fullName: payload.name ?? null,

        avatarUrl: payload.picture ?? null,
      };
    } catch {
      throw new UnauthorizedAppException(ErrorCode.AUTH_GOOGLE_TOKEN_INVALID);
    }
  }
}
