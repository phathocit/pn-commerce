import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Request } from 'express';
import type { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { PaginatedResult, PaginationMeta } from '../types/pagination';

export type ApiSuccessResponse<T> = {
  success: true;
  data: T;
  timestamp: string;
  requestId: string;
  meta?: PaginationMeta | null;
  facets?: any;
};

type ServiceResult<T> = T | PaginatedResult<T>;

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<
  ServiceResult<T>,
  ApiSuccessResponse<T>
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler<ServiceResult<T>>,
  ): Observable<ApiSuccessResponse<T>> {
    const request = context.switchToHttp().getRequest<Request>();
    return next.handle().pipe(
      map((result) => {
        if (
          result &&
          typeof result === 'object' &&
          'data' in result &&
          'meta' in result
        ) {
          return {
            requestId: request.requestId,
            success: true,
            data: result.data,
            timestamp: new Date().toISOString(),
            meta: result.meta,
            ...('facets' in result ? { facets: (result as any).facets } : {}),
          };
        }

        return {
          requestId: request.requestId,
          success: true,
          data: result,
          timestamp: new Date().toISOString(),
          meta: null,
        };
      }),
    );
  }
}
