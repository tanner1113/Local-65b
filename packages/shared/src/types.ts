import type {
  BACKUP_SYNC_STATES,
  GRIEVANCE_STATUSES,
  REMOTE_ROLES,
  SCANNER_JOB_STATUSES,
  SEARCH_ENTITY_TYPES,
  STORAGE_MUTATION_TYPES,
  TRASH_ITEM_TYPES,
} from './constants.js';

export type GrievanceStatus = (typeof GRIEVANCE_STATUSES)[number];
export type TrashItemType = (typeof TRASH_ITEM_TYPES)[number];
export type SearchEntityType = (typeof SEARCH_ENTITY_TYPES)[number];
export type StorageMutationType = (typeof STORAGE_MUTATION_TYPES)[number];
export type ScannerJobStatus = (typeof SCANNER_JOB_STATUSES)[number];
export type BackupSyncState = (typeof BACKUP_SYNC_STATES)[number];
export type RemoteRole = (typeof REMOTE_ROLES)[number];

export interface Cabinet {
  name: string;
  relativePath: string;
  drawerCount: number;
}

export interface Drawer {
  name: string;
  cabinet: string;
  relativePath: string;
  fileCount: number;
}

export interface GrievanceFile {
  name: string;
  cabinet: string;
  drawer: string;
  relativePath: string;
  documentCount: number;
  metadata: GrievanceMetadata;
}

export interface PdfDocument {
  filename: string;
  cabinet: string;
  drawer: string;
  file: string;
  relativePath: string;
  sizeBytes: number;
  modifiedAt: string;
  hasOcrText: boolean;
}

export interface GrievanceMetadata {
  grievanceNumber?: string;
  grievantName?: string;
  dateFiled?: string;
  department?: string;
  contractArticle?: string;
  status?: GrievanceStatus;
  notes?: string;
}

export interface SearchHit {
  entityType: SearchEntityType;
  cabinet: string | null;
  drawer: string | null;
  file: string | null;
  document: string | null;
  status: GrievanceStatus | null;
  relativePath: string;
  title: string;
  snippet: string;
  rank: number;
}

export interface SearchQuery {
  q: string;
  cabinet?: string;
  drawer?: string;
  status?: GrievanceStatus;
  limit?: number;
}

export interface SearchResponse {
  query: SearchQuery;
  hits: SearchHit[];
}

export interface SafeTrashItem {
  id: string;
  itemType: TrashItemType;
  name: string;
  originalRelativePath: string;
  deletedAt: string;
}

export interface CopierInboxItem {
  id: string;
  filename: string;
  absolutePath: string;
  sizeBytes: number;
  detectedAt: string;
  mimeType: string;
}

export interface BackupSettings {
  enabled: boolean;
  usbBackupPath: string | null;
  secondDriveMirrorPath: string | null;
  driveMarkerName: string;
}

export interface BackupStatus {
  state: BackupSyncState;
  usbPaired: boolean;
  usbConnected: boolean;
  pendingFileCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  secondDriveMirrorPath: string | null;
  secondDriveConnected: boolean;
}

export interface RemoteAuthSettings {
  enabled: boolean;
  allowLanWithoutAuth: boolean;
  officerPasswordSet: boolean;
  stewardPasswordSet: boolean;
  sessionTtlHours: number;
  tailscaleEnabled: boolean;
  cloudflareTunnelEnabled: boolean;
  cloudflareTunnelUrl: string | null;
}

export interface RemoteAuthSettingsUpdate {
  enabled?: boolean;
  allowLanWithoutAuth?: boolean;
  officerPassword?: string | null;
  stewardPassword?: string | null;
  sessionTtlHours?: number;
  tailscaleEnabled?: boolean;
  cloudflareTunnelEnabled?: boolean;
  cloudflareTunnelUrl?: string | null;
}

export interface ScannerJob {
  id: string;
  status: ScannerJobStatus;
  source: 'wia' | 'inbox' | 'phone' | 'upload';
  pageCount: number;
  targetRelativePath: string | null;
  createdAt: string;
  updatedAt: string;
  error: string | null;
}

export interface AppSettings {
  rootPath: string | null;
  copierInboxPath: string | null;
  backup: BackupSettings;
  remote: RemoteAuthSettings;
}

export interface AppSettingsUpdate {
  rootPath?: string | null;
  copierInboxPath?: string | null;
  backup?: Partial<BackupSettings>;
  remote?: RemoteAuthSettingsUpdate;
}

export interface StorageMutationEvent {
  type: StorageMutationType;
  itemType: TrashItemType | 'metadata' | 'settings' | 'index';
  relativePath: string | null;
  absolutePath: string | null;
  timestamp: string;
  details?: Record<string, unknown>;
}

export interface OcrQueueItem {
  relativePath: string;
  absolutePath: string;
  queuedAt: string;
}

export interface ApiErrorBody {
  error: string;
  message: string;
  details?: unknown;
}

export interface HealthResponse {
  ok: true;
  rootConfigured: boolean;
}
