import type { CopierInboxItem, PdfDocument, ScannerJob } from '@gfs/shared';

export interface InboxListResponse {
  items: CopierInboxItem[];
  inboxPath: string | null;
  watching: boolean;
}

export interface InboxFileBody {
  cabinet: string;
  drawer: string;
  file: string;
  filename?: string;
  appendToFilename?: string;
  createIfMissing?: boolean;
}

export interface FromImagesResult {
  document?: PdfDocument;
  inboxItem?: CopierInboxItem;
}

export interface PacketExportBody {
  cabinet: string;
  drawer: string;
  file: string;
  filenames?: string[];
  includeCoverSheet?: boolean;
}

export interface ScannerDevice {
  id: string;
  name: string;
  type: string;
}

export interface ScannerDevicesResponse {
  available: boolean;
  platform: string;
  mockMode: boolean;
  devices: ScannerDevice[];
}

export interface ScannerScanBody {
  deviceId?: string;
  source?: 'flatbed' | 'feeder';
  colorMode?: 'color' | 'grayscale' | 'bw';
  dpi?: number;
}

export interface ScannerPagePreview {
  pageId: string;
  previewUrl: string;
}

export interface ScannerScanResponse {
  job: ScannerJob;
  pages: ScannerPagePreview[];
}

export interface ScannerSaveBody {
  cabinet: string;
  drawer: string;
  file: string;
  filename: string;
  pages: Array<{ pageId: string; rotation?: number }>;
  appendToFilename?: string;
  createIfMissing?: boolean;
}

export interface OcrStatus {
  running: boolean;
  pendingCount: number;
  processedCount: number;
  failedCount: number;
  currentDocument: string | null;
}

export interface OcrRunResult {
  started: boolean;
  pendingCount: number;
}

export interface OcrPendingResponse {
  documents: string[];
}

export interface IndexRebuildResult {
  cabinets: number;
  drawers: number;
  files: number;
  documents: number;
}

export interface BackupHistoryEntry {
  timestamp: string;
  target: string;
  copied: number;
  archived: number;
  status: string;
  message?: string;
}

export interface BackupStatusView {
  state: string;
  usbPaired: boolean;
  usbConnected: boolean;
  usbDriveId?: string | null;
  usbDrivePath?: string | null;
  usbLabel?: string | null;
  pendingFilesCount?: number;
  pendingFileCount?: number;
  mirrorEnabled?: boolean;
  mirrorPath?: string | null;
  secondDriveMirrorPath?: string | null;
  secondDriveConnected?: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  history?: BackupHistoryEntry[];
}

export interface BackupDrive {
  path: string;
  label: string;
  paired: boolean;
  driveId?: string;
  removable: boolean;
}

export interface BackupDrivesResponse {
  drives: BackupDrive[];
}

export interface PairUsbResult {
  paired: true;
  driveId: string;
  status: BackupStatusView;
}

export interface UnpairUsbResult {
  ok: true;
  status: BackupStatusView;
}

export interface MirrorUpdateResult {
  ok: true;
  status: BackupStatusView;
}

export interface BackupSyncResult {
  ok: true;
  copied: number;
  archived: number;
  status: BackupStatusView;
}

export interface PairInfo {
  localUrls: string[];
  remoteUrl: string | null;
  phoneScanPath: string;
  qrDataUrl: string;
  remoteQrDataUrl: string | null;
}

export interface AuthStatus {
  authenticated: boolean;
  role: 'officer' | 'steward' | null;
  isLocalhost: boolean;
  requiresLogin: boolean;
  officerPasswordSet: boolean;
  stewardPasswordSet: boolean;
  remoteEnabled: boolean;
}
