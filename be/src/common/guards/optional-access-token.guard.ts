import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';

import { TokenService } from 'src/infrastructure/security/token.service';
import { AuthSessionService } from 'src/modules/auth/service/auth-session.service';

import { UnauthorizedAppException } from '../exceptions/app.exception';
import { ErrorCode } from '../constants/error-code.constant';
import { extractBearerToken } from '../utils/extract-bearer-token.util';

@Injectable()
export class OptionalAccessTokenGuard implements CanActivate {
  constructor(
    private readonly tokenService: TokenService,
    private readonly authSessionService: AuthSessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();

    const authorization = request.header('authorization');

    /**
     * Không gửi Authorization
     * => guest request.
     */
    if (!authorization) {
      return true;
    }

    const accessToken = extractBearerToken(request);

    /**
     * Có Authorization nhưng format sai
     * => không coi là guest.
     */
    if (!accessToken) {
      throw new UnauthorizedAppException(ErrorCode.AUTH_UNAUTHORIZED);
    }

    try {
      const payload = await this.tokenService.verifyAccessToken(accessToken);

      const session = await this.authSessionService.get(payload.sid);

      if (!session) {
        throw new UnauthorizedAppException(ErrorCode.AUTH_UNAUTHORIZED);
      }

      if (session.userId !== payload.sub) {
        throw new UnauthorizedAppException(ErrorCode.AUTH_UNAUTHORIZED);
      }

      if (!(await this.authSessionService.isUserActiveWithRole(payload.sub, payload.role))) {
        throw new UnauthorizedAppException(ErrorCode.AUTH_UNAUTHORIZED);
      }

      request.user = {
        userId: payload.sub,
        sessionId: payload.sid,
        role: payload.role,
      };

      return true;
    } catch {
      throw new UnauthorizedAppException(ErrorCode.AUTH_UNAUTHORIZED);
    }
  }
}
