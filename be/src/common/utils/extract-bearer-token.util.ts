import type { Request } from 'express';

export function extractBearerToken(request: Request): string | null {
  const authorization = request.header('authorization');

  if (!authorization) {
    return null;
  }

  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match?.[1]) {
    return null;
  }

  const token = match[1].trim();

  return token.length > 0 ? token : null;
}
