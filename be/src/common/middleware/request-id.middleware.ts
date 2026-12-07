import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export function requestIdMiddleware(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  const incomingRequestId = request.header('x-request-id');
  const requestId =
    incomingRequestId &&
    incomingRequestId.length <= 128 &&
    /^[A-Za-z0-9._-]+$/.test(incomingRequestId)
      ? incomingRequestId
      : randomUUID();

  request.requestId = requestId;

  response.setHeader('x-request-id', requestId);

  next();
}
