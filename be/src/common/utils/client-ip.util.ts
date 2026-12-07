import { isIP } from 'node:net';
import type { IncomingHttpHeaders } from 'node:http';
import type { Request } from 'express';

export function getClientIpFromHeaders(
  headers: IncomingHttpHeaders,
  fallback: string,
): string {
  const realIp = headers['x-real-ip'];
  const candidate = Array.isArray(realIp) ? realIp[0] : realIp;

  if (candidate && isIP(candidate)) return candidate;
  return fallback;
}

export function getClientIp(request: Request): string {
  const fallback = request.ip ?? request.socket.remoteAddress ?? 'unknown';
  return getClientIpFromHeaders(request.headers, fallback);
}
