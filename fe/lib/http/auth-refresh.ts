'use client';

import type { AuthUser, RefreshResponse } from '@/features/auth/types/auth.type';
import { useAuthStore } from '@/features/auth/stores/auth.store';

import { withApiTrailingSlash } from '../api/client';
import { ApiError } from './api-error';
import { request } from './request';

const BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3002/api/v1';

export type RefreshResult =
  | {
      status: 'authenticated';
      accessToken: string;
      user?: AuthUser;
    }
  | {
      status: 'anonymous';
    }
  | {
      status: 'unavailable';
      reason: 'network' | 'timeout' | 'rate_limit' | 'server_error';
      retryAfterMs?: number;
    };

let refreshPromise: Promise<RefreshResult> | null = null;

export function getActiveRefreshPromise(): Promise<RefreshResult> | null {
  return refreshPromise;
}

export function silentRefreshToken(): Promise<RefreshResult> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async (): Promise<RefreshResult> => {
    try {
      const result = await request<RefreshResponse>(
        `${BASE_URL}${withApiTrailingSlash('/auth/refresh')}`,
        {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
        },
      );

      useAuthStore.getState().setAuthenticated(
        result.accessToken,
        result.user,
      );

      return {
        status: 'authenticated',
        accessToken: result.accessToken,
        user: result.user,
      };
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.statusCode === 401 || error.statusCode === 403)
      ) {
        useAuthStore.getState().setAnonymous();
        return {
          status: 'anonymous',
        };
      }

      if (error instanceof ApiError && error.statusCode === 429) {
        useAuthStore.getState().setUnavailable();
        return {
          status: 'unavailable',
          reason: 'rate_limit',
          retryAfterMs: error.retryAfterMs,
        };
      }

      if (error instanceof ApiError && error.statusCode >= 500) {
        useAuthStore.getState().setUnavailable();
        return {
          status: 'unavailable',
          reason: 'server_error',
        };
      }

      if (
        error instanceof ApiError &&
        (error.statusCode === 408 || error.code === 'REQUEST_TIMEOUT')
      ) {
        useAuthStore.getState().setUnavailable();
        return {
          status: 'unavailable',
          reason: 'timeout',
        };
      }

      // Network error or unexpected connection failure
      useAuthStore.getState().setUnavailable();
      return {
        status: 'unavailable',
        reason: 'network',
      };
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}
