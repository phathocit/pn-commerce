import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';

import { Env } from 'config/env.config';

@Injectable()
export class AuthCookieService {
  private readonly cookieName = 'refresh_token';

  private readonly cookiePath = '/api/v1/auth';

  private readonly frontendOrigins: Set<string>;

  constructor(private readonly configService: ConfigService<Env, true>) {
    const configuredOrigins =
      this.configService.get('CORS_ORIGINS', { infer: true }) ??
      this.configService.getOrThrow('FRONTEND_URL', { infer: true });
    this.frontendOrigins = new Set(
      configuredOrigins
        .split(',')
        .map((origin) => new URL(origin.trim()).origin),
    );
  }

  assertFrontendOrigin(origin?: string): void {
    if (!origin || !this.frontendOrigins.has(origin)) {
      throw new ForbiddenException('Origin is not allowed.');
    }
  }

  /**
   * Lưu refresh token vào HttpOnly cookie.
   *
   * Access token hiện vẫn trả qua response body.
   */
  setRefreshToken(
    response: Response,
    refreshToken: string,
    expiresInSeconds?: number,
  ): void {
    const defaultExpiresInSeconds = this.configService.getOrThrow(
      'JWT_REFRESH_EXPIRES_IN_SECONDS',
      {
        infer: true,
      },
    );

    const nodeEnv = this.configService.getOrThrow('NODE_ENV', {
      infer: true,
    });

    const maxAgeSeconds = expiresInSeconds ?? defaultExpiresInSeconds;

    if (maxAgeSeconds <= 0) {
      throw new Error('Refresh cookie TTL must be greater than 0');
    }

    response.cookie(this.cookieName, refreshToken, {
      httpOnly: true,

      secure: nodeEnv === 'production' || this.configService.get('AUTH_COOKIE_SECURE', { infer: true }) === 'true',

      sameSite: 'lax',

      /**
       * Refresh token chỉ được gửi
       * tới các Auth endpoints.
       */
      path: this.cookiePath,

      /**
       * Express maxAge dùng milliseconds.
       */
      maxAge: maxAgeSeconds * 1000,
    });
  }

  /**
   * Xóa refresh-token cookie.
   *
   * Options phải khớp với lúc set cookie,
   * đặc biệt là path.
   */
  clearRefreshToken(response: Response): void {
    const nodeEnv = this.configService.getOrThrow('NODE_ENV', {
      infer: true,
    });

    response.clearCookie(this.cookieName, {
      httpOnly: true,

      secure: nodeEnv === 'production' || this.configService.get('AUTH_COOKIE_SECURE', { infer: true }) === 'true',

      sameSite: 'lax',

      path: this.cookiePath,
    });
  }

  /**
   * Lấy refresh token từ request cookie.
   *
   * cookie-parser phải được bật trong main.ts.
   */
  getRefreshTokenFromRequest(request: Request): string | null {
    const cookies = request.cookies as Record<string, unknown> | undefined;

    if (!cookies) {
      return null;
    }

    const token = cookies[this.cookieName];

    return typeof token === 'string' ? token : null;
  }
}
