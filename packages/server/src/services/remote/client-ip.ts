import type { FastifyRequest } from 'fastify';

export function normalizeIp(value: string | undefined | null): string {
  if (!value) {
    return '';
  }
  let ip = value.trim().toLowerCase();
  if (ip.startsWith('[') && ip.endsWith(']')) {
    ip = ip.slice(1, -1);
  }
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice('::ffff:'.length);
  }
  if (ip === '::1' || ip === '0:0:0:0:0:0:0:1') {
    return '::1';
  }
  return ip;
}

export function isLoopbackIp(value: string | undefined | null): boolean {
  const ip = normalizeIp(value);
  return ip === '127.0.0.1' || ip === '::1' || ip.startsWith('127.');
}

export function headerValue(request: FastifyRequest, name: string): string | undefined {
  const raw = request.headers[name];
  if (Array.isArray(raw)) {
    return raw[0];
  }
  return raw;
}

export function isProxiedRequest(request: FastifyRequest): boolean {
  const forwarded = headerValue(request, 'x-forwarded-for');
  const cloudflare = headerValue(request, 'cf-connecting-ip');
  return Boolean((forwarded && forwarded.trim()) || (cloudflare && cloudflare.trim()));
}

export function socketIp(request: FastifyRequest): string {
  return normalizeIp(request.socket.remoteAddress ?? request.ip);
}

export function forwardedClientIp(request: FastifyRequest): string | null {
  const cloudflare = headerValue(request, 'cf-connecting-ip')?.trim();
  if (cloudflare) {
    return normalizeIp(cloudflare.split(',')[0]);
  }
  const forwarded = headerValue(request, 'x-forwarded-for')?.trim();
  if (forwarded) {
    return normalizeIp(forwarded.split(',')[0]);
  }
  return null;
}

/** Client IP used for audit logs and login rate limiting. */
export function clientIp(request: FastifyRequest): string {
  return forwardedClientIp(request) || socketIp(request) || 'unknown';
}

/**
 * True only for a direct loopback connection. A tunnel or reverse proxy that
 * connects from 127.0.0.1 still counts as remote when it forwards a client IP.
 */
export function isTrueLocalhost(request: FastifyRequest): boolean {
  return isLoopbackIp(socketIp(request)) && !isProxiedRequest(request);
}

export function isPrivateLanIp(value: string): boolean {
  const ip = normalizeIp(value);
  if (isLoopbackIp(ip)) {
    return false;
  }
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) {
    return true;
  }
  const match = /^172\.(\d+)\./.exec(ip);
  if (match) {
    const second = Number(match[1]);
    return second >= 16 && second <= 31;
  }
  return ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:');
}

export function requestIsSecure(request: FastifyRequest): boolean {
  const proto = headerValue(request, 'x-forwarded-proto');
  if (proto) {
    return proto.split(',')[0]?.trim().toLowerCase() === 'https';
  }
  return request.protocol === 'https';
}
