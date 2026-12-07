import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';

import type { Request, Response } from 'express';

import { ZodValidationException } from 'nestjs-zod';

import { ZodError } from 'zod';

import { Prisma } from '../../../generated/prisma/client';

import { ErrorCode } from '../constants/error-code.constant';

import { BaseException } from '../exceptions/base.exception';

import type {
  ApiErrorDetail,
  ApiErrorResponse,
} from '../exceptions/types/api-error.type';

interface NormalizedException {
  statusCode: number;
  code: string;
  message: string;
  errors: ApiErrorDetail[];
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();

    const response = context.getResponse<Response>();

    const request = context.getRequest<Request>();
    const requestPath = request.originalUrl.split('?', 1)[0];

    const normalized = this.normalizeException(exception);

    const requestId = request.requestId || 'unknown';

    this.logException({
      exception,
      request,
      requestId,
      normalized,
    });

    const body: ApiErrorResponse = {
      requestId,
      success: false,
      statusCode: normalized.statusCode,
      code: normalized.code,
      message: normalized.message,

      errors: normalized.errors.length > 0 ? normalized.errors : undefined,

      path: requestPath,
      timestamp: new Date().toISOString(),
    };

    if (exception instanceof BaseException && exception.retryAfterSeconds) {
      response.setHeader('Retry-After', String(exception.retryAfterSeconds));
    }

    if (normalized.statusCode === HttpStatus.MOVED_PERMANENTLY || normalized.statusCode === HttpStatus.FOUND) {
      const resObj = exception instanceof HttpException ? exception.getResponse() : null;
      const targetPath = (resObj as any)?.targetPath || (exception as any)?.options?.headers?.Location;
      if (targetPath) {
        response.setHeader('Location', targetPath);
      }
    }

    response.status(normalized.statusCode).json(body);
  }

  private logException(input: {
    exception: unknown;
    request: Request;
    requestId: string;
    normalized: NormalizedException;
  }): void {
    const { exception, request, requestId, normalized } = input;
    const requestPath = request.route?.path ?? '[unmatched]';

    const logPayload = {
      requestId,
      method: request.method,
      path: requestPath,
      statusCode: normalized.statusCode,
      code: normalized.code,
      exceptionName:
        exception instanceof Error ? exception.name : 'UnknownException',

    };

    const logMessage = JSON.stringify(logPayload, null, 2);

    /*
     * statusCode là number nên dùng trực tiếp 500,
     * tránh lỗi so sánh number với enum HttpStatus.
     */
    if (normalized.statusCode >= 500) {
      this.logger.error(logMessage);

      return;
    }

    /*
     * Các lỗi 400, 401, 403, 404, 409...
     * vẫn được log đầy đủ.
     */
    this.logger.warn(logMessage);
  }

  private normalizeException(exception: unknown): NormalizedException {
    if (exception instanceof ZodValidationException) {
      return this.handleZodException(exception);
    }

    if (exception instanceof BaseException) {
      return {
        statusCode: exception.getStatus(),
        code: exception.code,
        message: exception.message,
        errors: exception.errors ?? [],
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      return this.handlePrismaKnownError(exception);
    }

    if (exception instanceof Prisma.PrismaClientValidationError) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        code: 'DATABASE_VALIDATION_ERROR',
        message: 'Dữ liệu truy vấn không hợp lệ',
        errors: [],
      };
    }

    if (exception instanceof HttpException) {
      return this.handleHttpException(exception);
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,

      code: ErrorCode.SYS_INTERNAL_ERROR.code,

      message: ErrorCode.SYS_INTERNAL_ERROR.message,

      errors: [],
    };
  }

  private handleZodException(
    exception: ZodValidationException,
  ): NormalizedException {
    const zodError = exception.getZodError();

    if (!(zodError instanceof ZodError)) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,

        code: ErrorCode.SYS_VALIDATION_ERROR.code,

        message: ErrorCode.SYS_VALIDATION_ERROR.message,

        errors: [],
      };
    }

    const errors: ApiErrorDetail[] = zodError.issues.map((issue) => {
      const field = issue.path.map(String).join('.');

      return {
        ...(field ? { field } : {}),

        message: issue.message,
        code: String(issue.code),
      };
    });

    return {
      statusCode: HttpStatus.BAD_REQUEST,

      code: ErrorCode.SYS_VALIDATION_ERROR.code,

      message: ErrorCode.SYS_VALIDATION_ERROR.message,

      errors,
    };
  }

  private handlePrismaKnownError(
    exception: Prisma.PrismaClientKnownRequestError,
  ): NormalizedException {
    switch (exception.code) {
      case 'P2002':
        return {
          statusCode: HttpStatus.CONFLICT,

          code: ErrorCode.DB_CONFLICT.code,

          message: ErrorCode.DB_CONFLICT.message,

          errors: [],
        };

      case 'P2025':
        return {
          statusCode: HttpStatus.NOT_FOUND,

          code: ErrorCode.DB_NOT_FOUND.code,

          message: ErrorCode.DB_NOT_FOUND.message,

          errors: [],
        };

      case 'P2003':
        return {
          statusCode: HttpStatus.BAD_REQUEST,

          code: 'FOREIGN_KEY_CONSTRAINT_FAILED',

          message: 'Dữ liệu liên quan không hợp lệ',

          errors: [],
        };

      case 'P2034':
        return {
          statusCode: HttpStatus.CONFLICT,

          code: 'TRANSACTION_CONFLICT',

          message: 'Dữ liệu đang được xử lý bởi yêu cầu khác, vui lòng thử lại',

          errors: [],
        };

      default:
        return {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,

          code: ErrorCode.SYS_INTERNAL_ERROR.code,

          message: ErrorCode.SYS_INTERNAL_ERROR.message,

          errors: [],
        };
    }
  }

  private handleHttpException(exception: HttpException): NormalizedException {
    const statusCode = exception.getStatus();

    const exceptionResponse = exception.getResponse();

    if (typeof exceptionResponse === 'string') {
      return {
        statusCode,

        code: this.getDefaultHttpCode(statusCode),

        message: exceptionResponse,
        errors: [],
      };
    }

    if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
      const body = exceptionResponse as Record<string, unknown>;

      const rawMessage = body.message;

      const errors = this.normalizeHttpErrors(body.errors ?? rawMessage);

      let message = exception.message;

      if (typeof rawMessage === 'string') {
        message = rawMessage;
      } else if (errors.length > 0) {
        message = 'Dữ liệu không hợp lệ';
      }

      const code =
        typeof body.code === 'string'
          ? body.code
          : typeof body.errorCode === 'string'
            ? body.errorCode
            : this.getDefaultHttpCode(statusCode);

      return {
        statusCode,
        code,
        message,
        errors,
      };
    }

    return {
      statusCode,

      code: this.getDefaultHttpCode(statusCode),

      message: exception.message,
      errors: [],
    };
  }

  private normalizeHttpErrors(value: unknown): ApiErrorDetail[] {
    if (!Array.isArray(value)) {
      return [];
    }

    return value.map((error): ApiErrorDetail => {
      if (typeof error === 'string') {
        return {
          message: error,
          code: 'VALIDATION_ERROR',
        };
      }

      if (typeof error === 'object' && error !== null) {
        const detail = error as Record<string, unknown>;

        let field: string | undefined;

        if (typeof detail.field === 'string') {
          field = detail.field;
        } else if (Array.isArray(detail.path)) {
          const path = detail.path.map(String).join('.');

          field = path || undefined;
        }

        const message =
          typeof detail.message === 'string'
            ? detail.message
            : 'Dữ liệu không hợp lệ';

        const code =
          typeof detail.code === 'string' ? detail.code : 'VALIDATION_ERROR';

        return {
          ...(field ? { field } : {}),
          message,
          code,
        };
      }

      return {
        message: 'Dữ liệu không hợp lệ',

        code: 'VALIDATION_ERROR',
      };
    });
  }

  private getDefaultHttpCode(statusCode: number): string {
    const codes: Record<number, string> = {
      [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',

      [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',

      [HttpStatus.FORBIDDEN]: 'FORBIDDEN',

      [HttpStatus.NOT_FOUND]: 'NOT_FOUND',

      [HttpStatus.CONFLICT]: 'CONFLICT',

      [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',

      [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',

      [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',

      [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_SERVER_ERROR',
    };

    return codes[statusCode] ?? 'HTTP_ERROR';
  }
}
