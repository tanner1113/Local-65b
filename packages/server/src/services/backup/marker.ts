import fs from 'node:fs';
import path from 'node:path';
import { BACKUP_APP_ID, DEFAULT_DRIVE_MARKER_NAME, type BackupDriveMarker } from './types.js';

export function markerFilePath(drivePath: string, markerName = DEFAULT_DRIVE_MARKER_NAME): string {
  return path.join(drivePath, markerName);
}

export function readBackupMarker(
  drivePath: string,
  markerName = DEFAULT_DRIVE_MARKER_NAME,
): BackupDriveMarker | null {
  const filePath = markerFilePath(drivePath, markerName);
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<BackupDriveMarker>;
    if (
      raw.app !== BACKUP_APP_ID ||
      typeof raw.driveId !== 'string' ||
      raw.driveId.trim() === '' ||
      typeof raw.label !== 'string' ||
      typeof raw.pairedAt !== 'string'
    ) {
      return null;
    }
    return {
      driveId: raw.driveId,
      label: raw.label,
      pairedAt: raw.pairedAt,
      app: BACKUP_APP_ID,
    };
  } catch {
    return null;
  }
}

export function writeBackupMarker(
  drivePath: string,
  marker: BackupDriveMarker,
  markerName = DEFAULT_DRIVE_MARKER_NAME,
): BackupDriveMarker {
  fs.mkdirSync(drivePath, { recursive: true });
  const filePath = markerFilePath(drivePath, markerName);
  fs.writeFileSync(filePath, `${JSON.stringify(marker, null, 2)}\n`, 'utf8');
  return marker;
}

export function markerMatchesDrive(marker: BackupDriveMarker | null, driveId: string | null): boolean {
  return Boolean(marker && driveId && marker.driveId === driveId && marker.app === BACKUP_APP_ID);
}
