import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { verifyPassword, hashPassword } from '../src/services/remote/passwords.js';
import { LoginRateLimiter } from '../src/services/remote/rate-limit.js';
import { classifyRoute, roleMayAccess } from '../src/services/remote/rbac.js';
import { signSession, verifySession } from '../src/services/remote/session.js';
import { isTrueLocalhost, normalizeIp } from '../src/services/remote/client-ip.js';
import { createHarness, destroyHarness, type TestHarness } from './helpers.js';

function cookieFrom(response: { headers: Record<string, unknown> }): string {
  const raw = response.headers['set-cookie'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') {
    throw new Error('Expected a session cookie');
  }
  return value.split(';')[0] ?? value;
}

describe('remote password and session helpers', () => {
  it('verifies scrypt hashes with a timing-safe compare and rejects bad formats', () => {
    const stored = hashPassword('officer-secret');
    expect(stored.startsWith('scrypt:')).toBe(true);
    expect(verifyPassword('officer-secret', stored)).toBe(true);
    expect(verifyPassword('wrong-secret', stored)).toBe(false);
    expect(verifyPassword('officer-secret', null)).toBe(false);
    expect(verifyPassword('officer-secret', 'plaintext')).toBe(false);
    expect(verifyPassword('officer-secret', 'scrypt:abcd:ffff')).toBe(false);
  });

  it('signs and rejects tampered or expired session cookies', () => {
    const secret = 'a'.repeat(64);
    const token = signSession({ role: 'steward', iat: Date.now(), exp: Date.now() + 60_000 }, secret);
    expect(verifySession(token, secret)?.role).toBe('steward');
    expect(verifySession(`${token}x`, secret)).toBeNull();
    expect(verifySession(token, 'b'.repeat(64))).toBeNull();
    const expired = signSession({ role: 'officer', iat: Date.now() - 10_000, exp: Date.now() - 1 }, secret);
    expect(verifySession(expired, secret)).toBeNull();
  });

  it('treats forwarded loopback requests as remote', () => {
    expect(normalizeIp('::ffff:127.0.0.1')).toBe('127.0.0.1');
    const local = {
      socket: { remoteAddress: '127.0.0.1' },
      ip: '127.0.0.1',
      headers: {},
    };
    const proxied = {
      socket: { remoteAddress: '127.0.0.1' },
      ip: '127.0.0.1',
      headers: { 'x-forwarded-for': '203.0.113.10' },
    };
    const cloudflare = {
      socket: { remoteAddress: '::1' },
      ip: '::1',
      headers: { 'cf-connecting-ip': '198.51.100.20' },
    };
    expect(isTrueLocalhost(local as never)).toBe(true);
    expect(isTrueLocalhost(proxied as never)).toBe(false);
    expect(isTrueLocalhost(cloudflare as never)).toBe(false);
  });

  it('blocks an IP after 10 failed sign-in attempts in the window', () => {
    const limiter = new LoginRateLimiter(10, 15 * 60 * 1000);
    const now = Date.now();
    for (let i = 0; i < 10; i += 1) {
      expect(limiter.isBlocked('192.168.1.40', now)).toBe(false);
      limiter.recordFailure('192.168.1.40', now);
    }
    expect(limiter.isBlocked('192.168.1.40', now)).toBe(true);
    expect(limiter.isBlocked('192.168.1.41', now)).toBe(false);
    expect(limiter.isBlocked('192.168.1.40', now + 15 * 60 * 1000)).toBe(false);
  });

  it('lets stewards read and upload, and reserves officer actions', () => {
    expect(classifyRoute('GET', '/api/search?q=smith')).toBe('authenticated');
    expect(classifyRoute('POST', '/api/cabinets/A/drawers/B/files/C/documents')).toBe('authenticated');
    expect(classifyRoute('POST', '/api/pdf/from-images')).toBe('authenticated');
    expect(classifyRoute('POST', '/api/cabinets')).toBe('officer');
    expect(classifyRoute('DELETE', '/api/cabinets/A')).toBe('officer');
    expect(classifyRoute('PUT', '/api/settings')).toBe('officer');
    expect(classifyRoute('GET', '/api/remote/audit')).toBe('officer');
    expect(roleMayAccess('steward', 'authenticated')).toBe(true);
    expect(roleMayAccess('steward', 'officer')).toBe(false);
    expect(roleMayAccess('officer', 'officer')).toBe(true);
  });
});

describe('remote auth API', () => {
  let harness: TestHarness;

  beforeEach(async () => {
    harness = await createHarness();
  });

  afterEach(async () => {
    await destroyHarness(harness);
  });

  it('keeps the union hall PC signed in as Officer on localhost', async () => {
    const status = await harness.app.inject({ method: 'GET', url: '/api/auth/status' });
    expect(status.statusCode).toBe(200);
    expect(status.json()).toMatchObject({
      authenticated: true,
      role: 'officer',
      isLocalhost: true,
      requiresLogin: false,
    });

    const cabinets = await harness.app.inject({ method: 'GET', url: '/api/cabinets' });
    expect(cabinets.statusCode).toBe(200);

    const sidecar = JSON.parse(
      fs.readFileSync(path.join(path.dirname(harness.configPath), 'remote-auth.json'), 'utf8'),
    ) as { sessionSecret: string };
    expect(sidecar.sessionSecret.length).toBeGreaterThanOrEqual(32);
    expect(sidecar.sessionSecret).not.toBe('changeme');
  });

  it('requires login for LAN and proxied requests once passwords are set', async () => {
    harness.ctx.updateSettings({
      remote: { enabled: true, officerPassword: 'officer-pass', stewardPassword: 'steward-pass' },
    });

    const lan = await harness.app.inject({
      method: 'GET',
      url: '/api/cabinets',
      remoteAddress: '192.168.10.24',
    });
    expect(lan.statusCode).toBe(401);

    const proxied = await harness.app.inject({
      method: 'GET',
      url: '/api/cabinets',
      remoteAddress: '127.0.0.1',
      headers: { 'x-forwarded-for': '203.0.113.44' },
    });
    expect(proxied.statusCode).toBe(401);
    expect(proxied.json().error).toBe('UNAUTHORIZED');

    const cloudflare = await harness.app.inject({
      method: 'GET',
      url: '/api/auth/status',
      remoteAddress: '127.0.0.1',
      headers: { 'cf-connecting-ip': '198.51.100.8' },
    });
    expect(cloudflare.json()).toMatchObject({
      authenticated: false,
      isLocalhost: false,
      requiresLogin: true,
      officerPasswordSet: true,
      stewardPasswordSet: true,
    });
  });

  it('signs in with a hashed password and an HTTP-only session cookie', async () => {
    harness.ctx.updateSettings({
      remote: { officerPassword: 'officer-pass', stewardPassword: 'steward-pass' },
    });

    const denied = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: '192.168.10.24',
      payload: { role: 'officer', password: 'nope' },
    });
    expect(denied.statusCode).toBe(401);

    const login = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: '192.168.10.24',
      payload: { role: 'steward', password: 'steward-pass' },
    });
    expect(login.statusCode).toBe(200);
    expect(login.json()).toEqual({ ok: true, role: 'steward' });
    const setCookie = String(login.headers['set-cookie']);
    expect(setCookie).toContain('gfs_session=');
    expect(setCookie.toLowerCase()).toContain('httponly');

    const cabinets = await harness.app.inject({
      method: 'GET',
      url: '/api/cabinets',
      remoteAddress: '192.168.10.24',
      headers: { cookie: cookieFrom(login) },
    });
    expect(cabinets.statusCode).toBe(200);

    const stored = JSON.parse(fs.readFileSync(harness.configPath, 'utf8')) as {
      remote: { officerPasswordHash: string; stewardPasswordHash: string };
    };
    expect(stored.remote.officerPasswordHash.startsWith('scrypt:')).toBe(true);
    expect(stored.remote.stewardPasswordHash.startsWith('scrypt:')).toBe(true);
    expect(JSON.stringify(stored)).not.toContain('officer-pass');
  });

  it('enforces Steward and Officer roles on remote sessions', async () => {
    harness.ctx.updateSettings({
      remote: { officerPassword: 'officer-pass', stewardPassword: 'steward-pass' },
    });

    const stewardLogin = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: '10.0.0.18',
      payload: { role: 'steward', password: 'steward-pass' },
    });
    const stewardCookie = cookieFrom(stewardLogin);

    const search = await harness.app.inject({
      method: 'GET',
      url: '/api/search?q=overtime',
      remoteAddress: '10.0.0.18',
      headers: { cookie: stewardCookie },
    });
    expect(search.statusCode).toBe(200);

    const createDenied = await harness.app.inject({
      method: 'POST',
      url: '/api/cabinets',
      remoteAddress: '10.0.0.18',
      headers: { cookie: stewardCookie },
      payload: { name: 'Should Fail' },
    });
    expect(createDenied.statusCode).toBe(403);

    const settingsDenied = await harness.app.inject({
      method: 'PUT',
      url: '/api/settings',
      remoteAddress: '10.0.0.18',
      headers: { cookie: stewardCookie },
      payload: { remote: { sessionTtlHours: 4 } },
    });
    expect(settingsDenied.statusCode).toBe(403);

    const auditDenied = await harness.app.inject({
      method: 'GET',
      url: '/api/remote/audit',
      remoteAddress: '10.0.0.18',
      headers: { cookie: stewardCookie },
    });
    expect(auditDenied.statusCode).toBe(403);

    const officerLogin = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: '10.0.0.19',
      payload: { role: 'officer', password: 'officer-pass' },
    });
    const officerCookie = cookieFrom(officerLogin);
    const created = await harness.app.inject({
      method: 'POST',
      url: '/api/cabinets',
      remoteAddress: '10.0.0.19',
      headers: { cookie: officerCookie },
      payload: { name: 'Officer Cabinet' },
    });
    expect(created.statusCode).toBe(201);
  });

  it('returns 429 after too many failed sign-in attempts from one IP', async () => {
    harness.ctx.updateSettings({ remote: { officerPassword: 'officer-pass' } });
    for (let i = 0; i < 10; i += 1) {
      const failed = await harness.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        remoteAddress: '192.168.10.77',
        payload: { role: 'officer', password: 'wrong' },
      });
      expect(failed.statusCode).toBe(401);
    }
    const blocked = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: '192.168.10.77',
      payload: { role: 'officer', password: 'officer-pass' },
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error).toBe('RATE_LIMITED');

    const otherIp = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: '192.168.10.78',
      payload: { role: 'officer', password: 'officer-pass' },
    });
    expect(otherIp.statusCode).toBe(200);
  });

  it('records remote views and officer actions in the audit log', async () => {
    harness.ctx.updateSettings({
      remote: { officerPassword: 'officer-pass', stewardPassword: 'steward-pass' },
    });
    const login = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: '192.168.10.30',
      payload: { role: 'officer', password: 'officer-pass' },
    });
    const cookie = cookieFrom(login);

    await harness.app.inject({
      method: 'POST',
      url: '/api/cabinets',
      remoteAddress: '192.168.10.30',
      headers: { cookie },
      payload: { name: 'Audit Cabinet' },
    });
    await harness.app.inject({
      method: 'GET',
      url: '/api/search?q=audit',
      remoteAddress: '192.168.10.30',
      headers: { cookie },
    });

    const audit = await harness.app.inject({ method: 'GET', url: '/api/remote/audit' });
    expect(audit.statusCode).toBe(200);
    const entries = audit.json().entries as Array<{ ip: string; role: string; action: string; path: string }>;
    expect(entries.some((entry) => entry.path === '/api/auth/login' && entry.ip === '192.168.10.30')).toBe(true);
    expect(entries.some((entry) => entry.path === '/api/cabinets' && entry.role === 'officer')).toBe(true);
    expect(entries.some((entry) => entry.path === '/api/search')).toBe(true);

    const logPath = path.join(path.dirname(harness.configPath), 'remote-audit.jsonl');
    expect(fs.existsSync(logPath)).toBe(true);
    expect(fs.readFileSync(logPath, 'utf8').trim().split('\n').length).toBeGreaterThan(1);
  });

  it('returns pairing QR codes and tunnel status', async () => {
    harness.ctx.updateSettings({
      remote: { cloudflareTunnelUrl: 'https://grievances.example.test' },
    });

    const pair = await harness.app.inject({ method: 'GET', url: '/api/pair/info' });
    expect(pair.statusCode).toBe(200);
    const body = pair.json() as {
      localUrls: string[];
      remoteUrl: string | null;
      phoneScanPath: string;
      qrDataUrl: string;
      remoteQrDataUrl: string | null;
    };
    expect(Array.isArray(body.localUrls)).toBe(true);
    expect(body.phoneScanPath).toBe('/scan?mode=phone');
    expect(body.qrDataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(body.remoteUrl).toBe('https://grievances.example.test');
    expect(body.remoteQrDataUrl?.startsWith('data:image/png;base64,')).toBe(true);

    const tunnel = await harness.app.inject({ method: 'GET', url: '/api/remote/tunnel-status' });
    expect(tunnel.statusCode).toBe(200);
    expect(tunnel.json()).toMatchObject({
      configuredRemoteUrl: 'https://grievances.example.test',
    });
    expect(typeof tunnel.json().tailscaleInstalled).toBe('boolean');
    expect(typeof tunnel.json().cloudflaredInstalled).toBe('boolean');
  });

  it('honors the localhost bypass toggle', async () => {
    harness.ctx.updateSettings({ remote: { officerPassword: 'officer-pass' } });
    const disabled = await harness.app.inject({
      method: 'PUT',
      url: '/api/remote/localhost-bypass',
      payload: { enabled: false },
    });
    expect(disabled.statusCode).toBe(200);

    const blocked = await harness.app.inject({ method: 'GET', url: '/api/cabinets' });
    expect(blocked.statusCode).toBe(401);

    const login = await harness.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { role: 'officer', password: 'officer-pass' },
    });
    expect(login.statusCode).toBe(200);
    const cabinets = await harness.app.inject({
      method: 'GET',
      url: '/api/cabinets',
      headers: { cookie: cookieFrom(login) },
    });
    expect(cabinets.statusCode).toBe(200);
  });
});

describe('network interface helper smoke', () => {
  it('can read local interfaces without throwing', () => {
    expect(os.networkInterfaces()).toBeTypeOf('object');
  });
});
