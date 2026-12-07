'use client';

import { ensureAuthenticated } from '@/features/auth/services/auth-session.controller';

import { ApiError } from './api-error';
import { withApiTrailingSlash } from '../api/client';
import { silentRefreshToken } from './auth-refresh';
import { request, type RequestOptions } from './request';

const BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3002/api/v1';

export type BrowserApiOptions = RequestOptions & {
  skipAuth?: boolean;
  skipAuthRefresh?: boolean;
};

export async function browserApi<T>(
  path: string,
  options: BrowserApiOptions = {},
): Promise<T> {
  const {
    skipAuth = false,
    skipAuthRefresh = false,
    headers: customHeaders,
    ...rest
  } = options;

  const url = `${BASE_URL}${withApiTrailingSlash(path)}`;
  const headers = new Headers(customHeaders);

  // 1. Protected request gate: Chặn trước transport nếu chưa authenticated
  if (!skipAuth) {
    const authResult = await ensureAuthenticated();

    if (authResult.status !== 'authenticated' || !authResult.accessToken) {
      if (authResult.status === 'unavailable') {
        throw new ApiError(
          503,
          'SERVICE_UNAVAILABLE',
          'Không thể kết nối đến máy chủ xác thực. Vui lòng thử lại sau.',
          [],
          undefined,
          authResult.retryAfterMs,
        );
      }

      // authResult.status === 'anonymous' hoặc không có accessToken
      throw new ApiError(
        401,
        'UNAUTHORIZED',
        'Yêu cầu đăng nhập để thực hiện thao tác này',
      );
    }

    headers.set('Authorization', `Bearer ${authResult.accessToken}`);
  }

  const requestOptions: RequestOptions = {
    ...rest,
    headers,
    credentials: 'include',
  };

  try {
    return await request<T>(url, requestOptions);
  } catch (error) {
    // 2. Recovery khi access token hết hạn mid-session (chỉ retry đúng 1 lần)
    if (
      !skipAuthRefresh &&
      error instanceof ApiError &&
      error.statusCode === 401
    ) {
      const refreshResult = await silentRefreshToken();

      if (refreshResult.status === 'authenticated') {
        const retryHeaders = new Headers(requestOptions.headers);
        retryHeaders.set(
          'Authorization',
          `Bearer ${refreshResult.accessToken}`,
        );

        return request<T>(url, {
          ...requestOptions,
          headers: retryHeaders,
        });
      }

      if (refreshResult.status === 'anonymous') {
        throw new ApiError(
          401,
          'UNAUTHORIZED',
          'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        );
      }
    }

    throw error;
  }
}
