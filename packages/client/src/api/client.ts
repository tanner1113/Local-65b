import type {
  AppSettings,
  AppSettingsUpdate,
  Cabinet,
  Drawer,
  GrievanceFile,
  GrievanceMetadata,
  PdfDocument,
  SafeTrashItem,
  SearchQuery,
  SearchResponse,
} from '@gfs/shared';
import { redirectIfUnauthorized } from '../lib/auth-redirect';
import type {
  AuthStatus,
  BackupDrivesResponse,
  BackupStatusView,
  BackupSyncResult,
  FromImagesResult,
  InboxFileBody,
  InboxListResponse,
  IndexRebuildResult,
  MirrorUpdateResult,
  OcrPendingResponse,
  OcrRunResult,
  OcrStatus,
  PacketExportBody,
  PairInfo,
  PairUsbResult,
  ScannerDevicesResponse,
  ScannerSaveBody,
  ScannerScanBody,
  ScannerScanResponse,
  UnpairUsbResult,
} from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly unavailable: boolean;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.unavailable = status === 501 || (status === 404 && code !== 'NOT_FOUND');
  }
}

export function isFeatureUnavailable(error: unknown): boolean {
  return error instanceof ApiError && error.unavailable;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'ROOT_NOT_CONFIGURED') {
      return 'Choose the filing folder first. You can do that at the top of the page or in Settings.';
    }
    if (error.unavailable) {
      return 'This tool is not connected yet. The rest of the filing system still works.';
    }
    return error.message;
  }
  if (error instanceof Error) {
    if (error.message === 'Failed to fetch') {
      return 'The grievance files program is not responding. Make sure it is running on this computer.';
    }
    return error.message;
  }
  return 'Something went wrong. Please try again.';
}

async function parseError(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => null)) as { message?: string; error?: string } | null;
  const code = body?.error ?? String(response.status);
  const message = body?.message ?? `The request could not be completed (${response.status}).`;
  return new ApiError(response.status, code, message);
}

function requestHeaders(init?: RequestInit): HeadersInit {
  const hasJsonBody = init?.body !== undefined && !(init.body instanceof FormData);
  return {
    ...(hasJsonBody ? { 'Content-Type': 'application/json' } : {}),
    ...(init?.headers ?? {}),
  };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: 'include',
    headers: requestHeaders(init),
    ...init,
  });
  if (!response.ok) {
    redirectIfUnauthorized(response.status);
    throw await parseError(response);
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

async function requestBlob(path: string, init?: RequestInit): Promise<Blob> {
  const response = await fetch(path, {
    credentials: 'include',
    headers: requestHeaders(init),
    ...init,
  });
  if (!response.ok) {
    redirectIfUnauthorized(response.status);
    throw await parseError(response);
  }
  return response.blob();
}

function encode(value: string): string {
  return encodeURIComponent(value);
}

function cabinetPath(cabinet: string): string {
  return `/api/cabinets/${encode(cabinet)}`;
}

function drawerPath(cabinet: string, drawer: string): string {
  return `${cabinetPath(cabinet)}/drawers/${encode(drawer)}`;
}

function filePath(cabinet: string, drawer: string, file: string): string {
  return `${drawerPath(cabinet, drawer)}/files/${encode(file)}`;
}

function documentPath(cabinet: string, drawer: string, file: string, filename: string): string {
  return `${filePath(cabinet, drawer, file)}/documents/${encode(filename)}`;
}

export const api = {
  health: () => request<{ ok: true; rootConfigured: boolean }>('/api/health'),
  getSettings: () => request<AppSettings>('/api/settings'),
  updateSettings: (update: AppSettingsUpdate) =>
    request<AppSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(update) }),

  listCabinets: () => request<Cabinet[]>('/api/cabinets'),
  createCabinet: (name: string) =>
    request<Cabinet>('/api/cabinets', { method: 'POST', body: JSON.stringify({ name }) }),
  getCabinet: (cabinet: string) => request<Cabinet>(cabinetPath(cabinet)),
  renameCabinet: (cabinet: string, name: string) =>
    request<Cabinet>(cabinetPath(cabinet), { method: 'PATCH', body: JSON.stringify({ name }) }),
  trashCabinet: (cabinet: string) => request<SafeTrashItem>(cabinetPath(cabinet), { method: 'DELETE' }),

  listDrawers: (cabinet: string) => request<Drawer[]>(`${cabinetPath(cabinet)}/drawers`),
  createDrawer: (cabinet: string, name: string) =>
    request<Drawer>(`${cabinetPath(cabinet)}/drawers`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  getDrawer: (cabinet: string, drawer: string) => request<Drawer>(drawerPath(cabinet, drawer)),
  renameDrawer: (cabinet: string, drawer: string, name: string) =>
    request<Drawer>(drawerPath(cabinet, drawer), { method: 'PATCH', body: JSON.stringify({ name }) }),
  trashDrawer: (cabinet: string, drawer: string) =>
    request<SafeTrashItem>(drawerPath(cabinet, drawer), { method: 'DELETE' }),

  listFiles: (cabinet: string, drawer: string) => request<GrievanceFile[]>(`${drawerPath(cabinet, drawer)}/files`),
  createFile: (cabinet: string, drawer: string, name: string) =>
    request<GrievanceFile>(`${drawerPath(cabinet, drawer)}/files`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  getFile: (cabinet: string, drawer: string, file: string) =>
    request<GrievanceFile>(filePath(cabinet, drawer, file)),
  renameFile: (cabinet: string, drawer: string, file: string, name: string) =>
    request<GrievanceFile>(filePath(cabinet, drawer, file), {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  trashFile: (cabinet: string, drawer: string, file: string) =>
    request<SafeTrashItem>(filePath(cabinet, drawer, file), { method: 'DELETE' }),

  listDocuments: (cabinet: string, drawer: string, file: string) =>
    request<PdfDocument[]>(`${filePath(cabinet, drawer, file)}/documents`),
  uploadDocument: (cabinet: string, drawer: string, file: string, pdf: File) => {
    const body = new FormData();
    body.append('file', pdf);
    return request<PdfDocument>(`${filePath(cabinet, drawer, file)}/documents`, { method: 'POST', body });
  },
  trashDocument: (cabinet: string, drawer: string, file: string, filename: string) =>
    request<SafeTrashItem>(documentPath(cabinet, drawer, file, filename), { method: 'DELETE' }),
  documentStreamUrl: (cabinet: string, drawer: string, file: string, filename: string) =>
    `${documentPath(cabinet, drawer, file, filename)}/stream`,
  documentDownloadUrl: (cabinet: string, drawer: string, file: string, filename: string) =>
    `${documentPath(cabinet, drawer, file, filename)}/download`,

  getMetadata: (cabinet: string, drawer: string, file: string) =>
    request<GrievanceMetadata>(`${filePath(cabinet, drawer, file)}/metadata`),
  saveMetadata: (cabinet: string, drawer: string, file: string, metadata: GrievanceMetadata) =>
    request<GrievanceMetadata>(`${filePath(cabinet, drawer, file)}/metadata`, {
      method: 'PUT',
      body: JSON.stringify(metadata),
    }),

  search: (query: SearchQuery) => {
    const params = new URLSearchParams();
    params.set('q', query.q);
    if (query.cabinet) params.set('cabinet', query.cabinet);
    if (query.drawer) params.set('drawer', query.drawer);
    if (query.status) params.set('status', query.status);
    if (query.limit) params.set('limit', String(query.limit));
    return request<SearchResponse>(`/api/search?${params.toString()}`);
  },

  listTrash: () => request<SafeTrashItem[]>('/api/trash'),
  restoreTrash: (id: string) => request<SafeTrashItem>(`/api/trash/${encode(id)}/restore`, { method: 'POST' }),
  deleteTrashForever: (id: string) => request<SafeTrashItem>(`/api/trash/${encode(id)}`, { method: 'DELETE' }),

  rebuildIndex: () => request<IndexRebuildResult>('/api/index/rebuild', { method: 'POST' }),
  ocrPending: () => request<OcrPendingResponse>('/api/ocr/pending'),
  ocrStatus: () => request<OcrStatus>('/api/ocr/status'),
  runOcr: () => request<OcrRunResult>('/api/ocr/run', { method: 'POST' }),

  listInbox: () => request<InboxListResponse>('/api/inbox'),
  inboxPreviewUrl: (id: string) => `/api/inbox/${encode(id)}/preview`,
  fileInboxItem: (id: string, body: InboxFileBody) =>
    request<{ document: PdfDocument }>(`/api/inbox/${encode(id)}/file`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  trashInboxItem: (id: string) => request<{ ok: true }>(`/api/inbox/${encode(id)}`, { method: 'DELETE' }),

  fromImages: (body: FormData) => request<FromImagesResult>('/api/pdf/from-images', { method: 'POST', body }),
  exportPacket: (body: PacketExportBody) =>
    requestBlob('/api/pdf/packet', { method: 'POST', body: JSON.stringify(body) }),

  scannerDevices: () => request<ScannerDevicesResponse>('/api/scanner/devices'),
  scannerScan: (body: ScannerScanBody) =>
    request<ScannerScanResponse>('/api/scanner/scan', { method: 'POST', body: JSON.stringify(body) }),
  scannerPageUrl: (pageId: string) => `/api/scanner/pages/${encode(pageId)}`,
  saveScannerJob: (jobId: string, body: ScannerSaveBody) =>
    request<{ document: PdfDocument }>(`/api/scanner/jobs/${encode(jobId)}/save`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  backupStatus: () => request<BackupStatusView>('/api/backup/status'),
  backupDrives: () => request<BackupDrivesResponse>('/api/backup/drives'),
  pairUsb: (drivePath: string, label?: string) =>
    request<PairUsbResult>('/api/backup/pair-usb', {
      method: 'POST',
      body: JSON.stringify(label ? { drivePath, label } : { drivePath }),
    }),
  unpairUsb: () => request<UnpairUsbResult>('/api/backup/pair-usb', { method: 'DELETE' }),
  updateMirror: (enabled: boolean, mirrorPath: string | null) =>
    request<MirrorUpdateResult>('/api/backup/mirror', {
      method: 'PUT',
      body: JSON.stringify({ enabled, mirrorPath }),
    }),
  syncBackup: () => request<BackupSyncResult>('/api/backup/sync', { method: 'POST' }),

  pairInfo: () => request<PairInfo>('/api/pair/info'),
  authStatus: () => request<AuthStatus>('/api/auth/status'),
};
