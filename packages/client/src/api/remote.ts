import type { AppSettings, AppSettingsUpdate, Cabinet, Drawer, GrievanceFile, RemoteRole } from '@gfs/shared';
import { redirectIfUnauthorized } from '../lib/auth-redirect';

export interface AuthStatus {
  authenticated: boolean;
  role: RemoteRole | null;
  isLocalhost: boolean;
  requiresLogin: boolean;
  officerPasswordSet: boolean;
  stewardPasswordSet: boolean;
  remoteEnabled: boolean;
  localhostBypass?: boolean;
}

export interface PairInfo {
  localUrls: string[];
  remoteUrl: string | null;
  phoneScanPath: string;
  qrDataUrl: string;
  remoteQrDataUrl: string | null;
}

export interface TunnelStatus {
  tailscaleInstalled: boolean;
  tailscaleIp: string | null;
  cloudflaredInstalled: boolean;
  configuredRemoteUrl: string | null;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  ip: string;
  role: string;
  method: string;
  path: string;
  action: string;
}

export class RemoteApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'RemoteApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: 'include',
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  if (!response.ok) {
    redirectIfUnauthorized(response.status);
    const body = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
    throw new RemoteApiError(
      response.status,
      body?.error ?? 'REQUEST_FAILED',
      body?.message ?? `Request failed: ${response.status}`,
    );
  }
  if (response.status === 204) {
    return undefined as T;
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return undefined as T;
}

function encode(value: string): string {
  return encodeURIComponent(value);
}

export const remoteApi = {
  status: () => request<AuthStatus>('/api/auth/status'),
  login: (role: RemoteRole, password: string) =>
    request<{ ok: true; role: RemoteRole }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ role, password }),
    }),
  logout: () => request<{ ok: true }>('/api/auth/logout', { method: 'POST' }),
  pairInfo: () => request<PairInfo>('/api/pair/info'),
  tunnelStatus: () => request<TunnelStatus>('/api/remote/tunnel-status'),
  audit: () => request<{ entries: AuditEntry[] }>('/api/remote/audit'),
  setLocalhostBypass: (enabled: boolean) =>
    request<{ ok: true; localhostBypass: boolean }>('/api/remote/localhost-bypass', {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    }),
  getSettings: () => request<AppSettings>('/api/settings'),
  updateSettings: (update: AppSettingsUpdate) =>
    request<AppSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(update) }),
  listCabinets: () => request<Cabinet[]>('/api/cabinets'),
  listDrawers: (cabinet: string) => request<Drawer[]>(`/api/cabinets/${encode(cabinet)}/drawers`),
  listFiles: (cabinet: string, drawer: string) =>
    request<GrievanceFile[]>(`/api/cabinets/${encode(cabinet)}/drawers/${encode(drawer)}/files`),
  uploadPhoneScan: (form: FormData) =>
    request<{ document?: unknown; inboxItem?: unknown }>('/api/pdf/from-images', {
      method: 'POST',
      body: form,
    }),
};
