import type { FastifyRequest } from 'fastify';
import type { RemoteRole } from '@gfs/shared';
import type { AppContext } from '../../context.js';
import { clientIp, isPrivateLanIp, isTrueLocalhost } from './client-ip.js';
import { RemoteAuthStore } from './secret-store.js';
import { readCookie, SESSION_COOKIE, verifySession } from './session.js';

export interface AuthState {
  authenticated: boolean;
  role: RemoteRole | null;
  isLocalhost: boolean;
  requiresLogin: boolean;
  localhostBypass: boolean;
  officerPasswordSet: boolean;
  stewardPasswordSet: boolean;
  remoteEnabled: boolean;
}

export function passwordsAreSet(ctx: AppContext): boolean {
  return Boolean(ctx.storedSettings.remote.officerPasswordHash || ctx.storedSettings.remote.stewardPasswordHash);
}

export function remoteAccessLocked(ctx: AppContext): boolean {
  return ctx.settings.remote.enabled || passwordsAreSet(ctx);
}

export function resolveAuth(request: FastifyRequest, ctx: AppContext, store: RemoteAuthStore): AuthState {
  const sidecar = store.load();
  const isLocalhost = isTrueLocalhost(request);
  const officerPasswordSet = Boolean(ctx.storedSettings.remote.officerPasswordHash);
  const stewardPasswordSet = Boolean(ctx.storedSettings.remote.stewardPasswordHash);
  const remoteEnabled = ctx.settings.remote.enabled;
  const locked = remoteEnabled || officerPasswordSet || stewardPasswordSet;
  const session = verifySession(readCookie(request.headers.cookie, SESSION_COOKIE), sidecar.sessionSecret);

  const base = {
    isLocalhost,
    localhostBypass: sidecar.localhostBypass,
    officerPasswordSet,
    stewardPasswordSet,
    remoteEnabled,
  };

  if (isLocalhost && sidecar.localhostBypass) {
    return { ...base, authenticated: true, role: 'officer', requiresLogin: false };
  }

  if (session) {
    return { ...base, authenticated: true, role: session.role, requiresLogin: false };
  }

  if (isLocalhost) {
    if (!officerPasswordSet && !stewardPasswordSet) {
      return { ...base, authenticated: true, role: 'officer', requiresLogin: false };
    }
    return { ...base, authenticated: false, role: null, requiresLogin: true };
  }

  if (!locked && isPrivateLanIp(clientIp(request)) && ctx.settings.remote.allowLanWithoutAuth) {
    return { ...base, authenticated: true, role: 'officer', requiresLogin: false };
  }

  return { ...base, authenticated: false, role: null, requiresLogin: true };
}
