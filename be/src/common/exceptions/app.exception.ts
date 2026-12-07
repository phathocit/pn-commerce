import { HttpStatus } from '@nestjs/common';

import { BaseException } from './base.exception';
import type { ApiErrorDetail } from './types/api-error.type';
import { ErrorCode } from '../constants/error-code.constant';

export class BadRequestAppException extends BaseException {
  constructor(errorCode: ErrorCode, errors: ApiErrorDetail[] = []) {
    super({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode,
      errors,
    });
  }
}

export class InternalServerError extends BaseException {
  constructor(errorCode: ErrorCode) {
    super({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      errorCode,
    });
  }
}

export class ServiceUnavailableAppException extends BaseException {
  constructor(errorCode: ErrorCode = ErrorCode.SYS_INTERNAL_ERROR) {
    super({
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      errorCode,
    });
  }
}

export class PayloadTooLargeAppException extends BaseException {
  constructor(errorCode: ErrorCode = ErrorCode.STORAGE_FILE_TOO_LARGE) {
    super({
      statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
      errorCode,
    });
  }
}

export class UnauthorizedAppException extends BaseException {
  constructor(errorCode: ErrorCode) {
    super({
      statusCode: HttpStatus.UNAUTHORIZED,
      errorCode,
    });
  }
}

export class ForbiddenAppException extends BaseException {
  constructor(errorCode: ErrorCode) {
    super({
      statusCode: HttpStatus.FORBIDDEN,
      errorCode,
    });
  }
}

export class NotFoundAppException extends BaseException {
  constructor(errorCode: ErrorCode) {
    super({
      statusCode: HttpStatus.NOT_FOUND,
      errorCode,
    });
  }
}

export class ConflictAppException extends BaseException {
  constructor(errorCode: ErrorCode, errors: ApiErrorDetail[] = []) {
    super({
      statusCode: HttpStatus.CONFLICT,
      errorCode,
      errors,
    });
  }
}

export class TooManyRequestsAppException extends BaseException {
  constructor(
    errorCode: ErrorCode = ErrorCode.SYS_TOO_MANY_REQUESTS,
    retryAfterSeconds?: number,
  ) {
    super({
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      errorCode,
      retryAfterSeconds,
    });
  }
}
