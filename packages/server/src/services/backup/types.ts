export const BACKUP_APP_ID = 'local65b-gfs';
export const BACKUP_FOLDER_NAME = 'Local65B-Grievances-Backup';
export const BACKUP_ARCHIVE_DIR = '.gfs-backup-archive';
export const DEFAULT_DRIVE_MARKER_NAME = '.gfs-backup-drive.json';
export const DEFAULT_USB_LABEL = 'Local 65B Backup USB';

export type BackupApiState = 'synced' | 'syncing' | 'pending' | 'unconfigured' | 'error';
export type BackupHistoryTarget = 'usb' | 'mirror';
export type BackupHistoryStatus = 'ok' | 'error';

export interface BackupDriveMarker {
  driveId: string;
  label: string;
  pairedAt: string;
  app: typeof BACKUP_APP_ID;
}

export interface DetectedBackupDrive {
  path: string;
  label: string;
  paired: boolean;
  driveId?: string;
  removable: boolean;
}

export interface BackupHistoryEntry {
  timestamp: string;
  target: BackupHistoryTarget;
  copied: number;
  archived: number;
  status: BackupHistoryStatus;
  message?: string;
}

export interface BackupStatusResponse {
  state: BackupApiState;
  usbPaired: boolean;
  usbConnected: boolean;
  usbDriveId: string | null;
  usbDrivePath: string | null;
  usbLabel: string | null;
  pendingFilesCount: number;
  mirrorEnabled: boolean;
  mirrorPath: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  history: BackupHistoryEntry[];
}

export interface BackupPairingState {
  enabled: boolean;
  usbBackupPath: string | null;
  secondDriveMirrorPath: string | null;
  driveMarkerName: string;
  usbDriveId: string | null;
  usbLabel: string | null;
  usbPairedAt: string | null;
  mirrorEnabled: boolean;
}

export interface FileFingerprint {
  relativePath: string;
  sizeBytes: number;
  mtimeMs: number;
  sha256?: string;
}

export interface SyncTargetResult {
  copied: number;
  archived: number;
  pendingFilesCount: number;
}

export interface DriveDetector {
  listDrives(): Promise<DetectedBackupDrive[]>;
}
