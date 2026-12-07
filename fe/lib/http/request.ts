import { ApiError, type ApiErrorDetail } from './api-error';
import { createUuid } from '../utils/uuid';

export type RequestOptions = RequestInit & {
  timeoutMs?: number;
  preserveMeta?: boolean;
  next?: {
    revalidate?: number | false;
    tags?: string[];
  };
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getString(record: JsonRecord, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

function getErrorDetails(record: JsonRecord): ApiErrorDetail[] {
  const candidate = Array.isArray(record.details)
    ? record.details
    : Array.isArray(record.errors)
      ? record.errors
      : [];

  return candidate
    .filter(isRecord)
    .map((item) => ({
      field: typeof item.field === 'string' ? item.field : undefined,
      message:
        typeof item.message === 'string'
          ? item.message
          : 'Dữ liệu không hợp lệ',
      code: typeof item.code === 'string' ? item.code : undefined,
    }));
}

export async function request<T>(
  url: string,
  options: RequestOptions = {},
): Promise<T> {
  const { timeoutMs = 10_000, preserveMeta = false, ...init } = options;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = new Headers(init.headers);

    headers.set('Accept', 'application/json');

    if (!headers.has('X-Request-Id')) {
      headers.set('X-Request-Id', createUuid());
    }

    const isFormData =
      typeof FormData !== 'undefined' && init.body instanceof FormData;

    if (isFormData) {
      // Must delete Content-Type so browser sets multipart/form-data with correct boundary
      headers.delete('Content-Type');
    } else if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const response = await fetch(url, {
      ...init,
      headers,
      signal: controller.signal,
    });

    if (response.status === 204) {
      return undefined as T;
    }

    const contentType = response.headers.get('content-type');
    const isJson = contentType?.includes('application/json') ?? false;

    const body: unknown = isJson
      ? await response.json()
      : await response.text();

    if (!response.ok) {
      const record = isRecord(body) ? body : {};

      let retryAfterMs: number | undefined;
      const retryAfterHeader = response.headers.get('retry-after');
      if (retryAfterHeader) {
        const seconds = parseInt(retryAfterHeader, 10);
        if (!isNaN(seconds)) {
          retryAfterMs = Math.max(0, seconds * 1000);
        } else {
          const parsedDate = Date.parse(retryAfterHeader);
          if (!isNaN(parsedDate)) {
            retryAfterMs = Math.max(0, parsedDate - Date.now());
          }
        }
      }

      throw new ApiError(
        response.status,
        getString(record, 'code') ?? `HTTP_${response.status}`,
        getString(record, 'message') ?? 'Đã xảy ra lỗi không xác định',
        getErrorDetails(record),
        getString(record, 'requestId'),
        retryAfterMs,
      );
    }

    if (isRecord(body) && 'data' in body) {
      if (preserveMeta && 'meta' in body) {
        return { data: body.data, meta: body.meta } as T;
      }
      return body.data as T;
    }

    return body as T;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError(
        408,
        'REQUEST_TIMEOUT',
        'Yêu cầu xử lý quá thời gian quy định',
      );
    }

    throw new ApiError(
      503,
      'NETWORK_ERROR',
      'Không thể kết nối đến máy chủ API',
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
