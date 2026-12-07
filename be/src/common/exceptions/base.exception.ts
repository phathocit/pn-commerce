import { HttpException, HttpStatus } from '@nestjs/common';
import type { ApiErrorDetail } from './types/api-error.type';
import { ErrorCode } from '../constants/error-code.constant';

export type BaseExceptionOptions = {
  statusCode?: HttpStatus;
  errorCode: ErrorCode;
  errors?: ApiErrorDetail[];
  retryAfterSeconds?: number;
};

export class BaseException extends HttpException {
  readonly code: string;
  readonly errors: ApiErrorDetail[];
  readonly retryAfterSeconds?: number;

  constructor({
    statusCode = HttpStatus.BAD_REQUEST,
    errorCode,
    errors = [],
    retryAfterSeconds,
  }: BaseExceptionOptions) {
    super(
      {
        code: errorCode.code,
        message: errorCode.message,
        errors,
      },
      statusCode,
    );

    this.code = errorCode.code;
    this.errors = errors;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
