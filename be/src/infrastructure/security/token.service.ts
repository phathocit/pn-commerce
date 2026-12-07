import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Env } from 'config/env.config';
import {
  AccessTokenPayload,
  accessTokenPayloadSchema,
  RefreshTokenPayload,
  refreshTokenPayloadSchema,
  roleSchema,
} from './responses/token-payload.schema';
import { createHash, timingSafeEqual } from 'node:crypto';

@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<Env, true>,
  ) {}

  async signAccessToken(payload: AccessTokenPayload): Promise<string> {
    const secret = this.configService.getOrThrow('JWT_ACCESS_SECRET', {
      infer: true,
    });

    const expiresInSeconds = this.configService.getOrThrow(
      'JWT_ACCESS_EXPIRES_IN_SECONDS',
      { infer: true },
    );

    return this.jwtService.signAsync(payload as object, {
      secret,

      expiresIn: expiresInSeconds,
      algorithm: 'HS256',
    });
  }

  async signRefreshToken(
    payload: RefreshTokenPayload,
    expiresInSeconds?: number,
  ): Promise<string> {
    const secret = this.configService.getOrThrow('JWT_REFRESH_SECRET', {
      infer: true,
    });

    const defaultExpiresInSeconds = this.configService.getOrThrow(
      'JWT_REFRESH_EXPIRES_IN_SECONDS',
      { infer: true },
    );

    return this.jwtService.signAsync(payload as object, {
      secret,

      expiresIn: expiresInSeconds ?? defaultExpiresInSeconds,
      algorithm: 'HS256',
    });
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    const secret = this.configService.getOrThrow('JWT_ACCESS_SECRET', {
      infer: true,
    });

    const decoded = await this.jwtService.verifyAsync<AccessTokenPayload>(
      token,
      {
        secret,
        algorithms: ['HS256'],
      },
    );

    return accessTokenPayloadSchema.parse(decoded);
  }

  async verifyRefreshToken(token: string): Promise<RefreshTokenPayload> {
    const secret = this.configService.getOrThrow('JWT_REFRESH_SECRET', {
      infer: true,
    });

    const decoded = await this.jwtService.verifyAsync<RefreshTokenPayload>(
      token,
      {
        secret,
        algorithms: ['HS256'],
      },
    );

    return refreshTokenPayloadSchema.parse(decoded);
  }

  async createTokenPair(params: {
    userId: string;
    role: string;
    sessionId: string;
    refreshExpiresInSeconds?: number;
  }): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    const accessPayload: AccessTokenPayload = {
      sub: params.userId,
      sid: params.sessionId,
      role: roleSchema.parse(params.role),
      type: 'access',
    };

    const refreshPayload: RefreshTokenPayload = {
      sub: params.userId,
      sid: params.sessionId,
      type: 'refresh',
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.signAccessToken(accessPayload),
      this.signRefreshToken(refreshPayload, params.refreshExpiresInSeconds),
    ]);

    return {
      accessToken,
      refreshToken,
    };
  }

  hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  safeTokenHashEqual(left: string, right: string): boolean {
    const leftBuffer = Buffer.from(left, 'hex');

    const rightBuffer = Buffer.from(right, 'hex');

    if (leftBuffer.length !== rightBuffer.length) {
      return false;
    }

    return timingSafeEqual(leftBuffer, rightBuffer);
  }
}
