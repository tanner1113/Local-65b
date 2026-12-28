import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { remoteRoleSchema, type RemoteRole } from '@gfs/shared';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { AppError } from '../../errors.js';
import { parseBody } from '../../http.js';
import { resolveAuth, type AuthState } from '../../services/remote/access.js';
import { describeAction, RemoteAuditLog, remoteAuditLogPath } from '../../services/remote/audit-log.js';
import { clientIp, isTrueLocalhost, requestIsSecure } from '../../services/remote/client-ip.js';
import {
  buildLocalUrls,
  listLanIPv4Addresses,
  PHONE_SCAN_PATH,
  phoneScanUrl,
  qrDataUrl,
  resolveListenPort,
} from '../../services/remote/pairing.js';
import { verifyPassword } from '../../services/remote/passwords.js';
import { LoginRateLimiter } from '../../services/remote/rate-limit.js';
import { classifyRoute, normalizeApiPath, roleMayAccess } from '../../services/remote/rbac.js';
import { RemoteAuthStore, remoteAuthSidecarPath } from '../../services/remote/secret-store.js';
import {
  clearSessionCookieHeader,
  sessionCookieHeader,
  signSession,
} from '../../services/remote/session.js';
import { readTunnelStatus } from '../../services/remote/tunnel.js';

const loginBodySchema = z.object({
  role: remoteRoleSchema,
  password: z.string().min(1).max(200),
});

const localhostBypassSchema = z.object({
  enabled: z.boolean(),
});

declare module 'fastify' {
  interface FastifyRequest {
    gfsAuth?: AuthState;
  }
}

function boundPort(app: FastifyInstance): number | null {
  const address = app.server.address();
  if (address && typeof address === 'object') {
    return address.port;
  }
  return null;
}

function sendAuthError(reply: FastifyReply, statusCode: number, code: string, message: string): FastifyReply {
  return reply.status(statusCode).send({ error: code, message });
}

function shouldAudit(request: FastifyRequest, pathOnly: string): boolean {
  if (!pathOnly.startsWith('/api/')) {
    return false;
  }
  if (pathOnly === '/api/health' || pathOnly === '/api/auth/status') {
    return false;
  }
  if (pathOnly === '/api/auth/login' || pathOnly === '/api/auth/logout') {
    return true;
  }
  return !isTrueLocalhost(request);
}

export async function registerRemotePhoneAuth(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const store = new RemoteAuthStore(remoteAuthSidecarPath(ctx.settingsStore.path));
  const audit = new RemoteAuditLog(remoteAuditLogPath(ctx.settingsStore.path));
  const limiter = new LoginRateLimiter();
  store.load();

  app.addHook('onRequest', async (request, reply) => {
    const pathOnly = normalizeApiPath(request.url);
    const state = resolveAuth(request, ctx, store);
    request.gfsAuth = state;

    const access = classifyRoute(request.method, pathOnly);
    if (access === 'public') {
      return;
    }
    if (!state.authenticated) {
      return sendAuthError(
        reply,
        401,
        'UNAUTHORIZED',
        'Sign in to open grievance files from this phone or computer.',
      );
    }
    if (!roleMayAccess(state.role, access)) {
      return sendAuthError(reply, 403, 'FORBIDDEN', 'Only an Officer can do that.');
    }
  });

  app.addHook('onResponse', async (request, reply) => {
    const pathOnly = normalizeApiPath(request.url);
    if (!shouldAudit(request, pathOnly)) {
      return;
    }
    try {
      audit.append({
        ip: clientIp(request),
        role: request.gfsAuth?.role ?? 'none',
        method: request.method,
        path: pathOnly,
        action: describeAction(request.method, pathOnly, reply.statusCode),
      });
    } catch {
      // Audit logging must never block a steward from filing a grievance.
    }
  });

  app.get('/api/auth/status', async (request) => {
    const state = request.gfsAuth ?? resolveAuth(request, ctx, store);
    return {
      authenticated: state.authenticated,
      role: state.role,
      isLocalhost: state.isLocalhost,
      requiresLogin: state.requiresLogin,
      officerPasswordSet: state.officerPasswordSet,
      stewardPasswordSet: state.stewardPasswordSet,
      remoteEnabled: state.remoteEnabled,
      localhostBypass: state.localhostBypass,
    };
  });

  app.post('/api/auth/login', async (request, reply) => {
    const ip = clientIp(request);
    if (limiter.isBlocked(ip)) {
      reply.header('Retry-After', String(limiter.retryAfterSeconds(ip)));
      return sendAuthError(
        reply,
        429,
        'RATE_LIMITED',
        'Too many sign-in tries. Wait 15 minutes and try again.',
      );
    }

    const body = parseBody<{ role: RemoteRole; password: string }>(loginBodySchema, request.body);
    const storedHash =
      body.role === 'officer'
        ? ctx.storedSettings.remote.officerPasswordHash
        : ctx.storedSettings.remote.stewardPasswordHash;

    if (!storedHash) {
      limiter.recordFailure(ip);
      throw new AppError(
        401,
        'PASSWORD_NOT_SET',
        body.role === 'officer'
          ? 'The Officer password is not set up yet. Ask an Officer to set it in Settings.'
          : 'The Steward password is not set up yet. Ask an Officer to set it in Settings.',
      );
    }

    if (!verifyPassword(body.password, storedHash)) {
      limiter.recordFailure(ip);
      throw new AppError(401, 'INVALID_PASSWORD', 'That password did not match. Try again.');
    }

    limiter.recordSuccess(ip);
    const ttlHours = ctx.settings.remote.sessionTtlHours;
    const now = Date.now();
    const token = signSession(
      { role: body.role, iat: now, exp: now + ttlHours * 60 * 60 * 1000 },
      store.load().sessionSecret,
    );
    reply.header('Set-Cookie', sessionCookieHeader(token, ttlHours * 60 * 60, requestIsSecure(request)));
    return { ok: true as const, role: body.role };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    reply.header('Set-Cookie', clearSessionCookieHeader(requestIsSecure(request)));
    return { ok: true as const };
  });

  app.get('/api/pair/info', async (request) => {
    const port = resolveListenPort(request.headers.host, boundPort(app));
    const localUrls = buildLocalUrls(listLanIPv4Addresses(), port);
    const configuredRemoteUrl = ctx.settings.remote.cloudflareTunnelUrl;
    const tunnel = await readTunnelStatus(configuredRemoteUrl);
    const remoteBase =
      configuredRemoteUrl?.replace(/\/$/, '') ||
      (tunnel.tailscaleIp ? `http://${tunnel.tailscaleIp}:${port}` : null);
    const qrTarget = phoneScanUrl(localUrls[0] ?? `http://127.0.0.1:${port}`);
    return {
      localUrls,
      remoteUrl: remoteBase,
      phoneScanPath: PHONE_SCAN_PATH,
      qrDataUrl: await qrDataUrl(qrTarget),
      remoteQrDataUrl: remoteBase ? await qrDataUrl(phoneScanUrl(remoteBase)) : null,
    };
  });

  app.get('/api/remote/audit', async () => ({
    entries: audit.list(),
  }));

  app.get('/api/remote/tunnel-status', async () => {
    return readTunnelStatus(ctx.settings.remote.cloudflareTunnelUrl);
  });

  app.get('/api/remote/access', async (request) => {
    const state = request.gfsAuth ?? resolveAuth(request, ctx, store);
    return {
      localhostBypass: state.localhostBypass,
      allowLanWithoutAuth: ctx.settings.remote.allowLanWithoutAuth,
    };
  });

  app.put('/api/remote/localhost-bypass', async (request) => {
    const body = parseBody<{ enabled: boolean }>(localhostBypassSchema, request.body);
    const next = store.setLocalhostBypass(body.enabled);
    return { ok: true as const, localhostBypass: next.localhostBypass };
  });
}
