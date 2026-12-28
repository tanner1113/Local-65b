import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { extraBackupDrivePaths } from './env.js';
import { readBackupMarker } from './marker.js';
import type { DetectedBackupDrive, DriveDetector } from './types.js';

const execFileAsync = promisify(execFile);

export interface DriveDetectorOptions {
  markerName: () => string;
  pairedDriveId: () => string | null;
  pairedDrivePath: () => string | null;
}

interface RawWindowsDrive {
  path: string;
  label: string;
  removable: boolean;
}

export class CompositeDriveDetector implements DriveDetector {
  constructor(private readonly options: DriveDetectorOptions) {}

  async listDrives(): Promise<DetectedBackupDrive[]> {
    const candidates = new Map<string, { label: string; removable: boolean }>();

    if (process.platform === 'win32') {
      for (const drive of await listWindowsDrives()) {
        candidates.set(normalizeDrivePath(drive.path), {
          label: drive.label,
          removable: drive.removable,
        });
      }
    } else {
      for (const mountPath of listUnixMountCandidates()) {
        candidates.set(normalizeDrivePath(mountPath), {
          label: path.basename(mountPath) || mountPath,
          removable: true,
        });
      }
    }

    for (const extraPath of extraBackupDrivePaths()) {
      candidates.set(normalizeDrivePath(extraPath), {
        label: path.basename(extraPath) || extraPath,
        removable: true,
      });
    }

    const pairedPath = this.options.pairedDrivePath();
    if (pairedPath) {
      const normalized = normalizeDrivePath(pairedPath);
      if (!candidates.has(normalized)) {
        candidates.set(normalized, {
          label: path.basename(pairedPath) || pairedPath,
          removable: true,
        });
      }
    }

    const markerName = this.options.markerName();
    const pairedDriveId = this.options.pairedDriveId();
    const drives: DetectedBackupDrive[] = [];

    for (const [drivePath, meta] of candidates) {
      if (!directoryExists(drivePath)) {
        continue;
      }
      const marker = readBackupMarker(drivePath, markerName);
      const paired = Boolean(marker && pairedDriveId && marker.driveId === pairedDriveId);
      drives.push({
        path: drivePath,
        label: marker?.label || meta.label,
        paired,
        driveId: marker?.driveId,
        removable: meta.removable,
      });
    }

    return drives.sort((a, b) => a.path.localeCompare(b.path));
  }
}

export type PairedDriveResolution =
  | { kind: 'connected'; drive: DetectedBackupDrive }
  | { kind: 'mismatch'; path: string }
  | { kind: 'missing' };

export async function findConnectedPairedDrive(
  detector: DriveDetector,
  driveId: string | null,
  fallbackPath: string | null,
  markerName: string,
): Promise<DetectedBackupDrive | null> {
  const resolved = await resolvePairedDrive(detector, driveId, fallbackPath, markerName);
  return resolved.kind === 'connected' ? resolved.drive : null;
}

export async function resolvePairedDrive(
  detector: DriveDetector,
  driveId: string | null,
  fallbackPath: string | null,
  markerName: string,
): Promise<PairedDriveResolution> {
  if (!driveId) {
    return { kind: 'missing' };
  }

  const drives = await detector.listDrives();
  const matched = drives.find((drive) => drive.driveId === driveId);
  if (matched) {
    return { kind: 'connected', drive: matched };
  }

  if (fallbackPath && directoryExists(fallbackPath)) {
    const marker = readBackupMarker(fallbackPath, markerName);
    if (marker?.driveId === driveId) {
      return {
        kind: 'connected',
        drive: {
          path: normalizeDrivePath(fallbackPath),
          label: marker.label,
          paired: true,
          driveId: marker.driveId,
          removable: true,
        },
      };
    }
    return { kind: 'mismatch', path: normalizeDrivePath(fallbackPath) };
  }

  return { kind: 'missing' };
}

async function listWindowsDrives(): Promise<RawWindowsDrive[]> {
  const fromLogicalDisk = await queryWindowsLogicalDisks();
  if (fromLogicalDisk.length > 0) {
    return fromLogicalDisk;
  }
  return queryWindowsVolumes();
}

async function queryWindowsLogicalDisks(): Promise<RawWindowsDrive[]> {
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID,DriveType,VolumeName | ConvertTo-Json -Compress',
      ],
      { timeout: 8000, windowsHide: true },
    );
    return parseWindowsDriveJson(stdout, 'logical');
  } catch {
    return [];
  }
}

async function queryWindowsVolumes(): Promise<RawWindowsDrive[]> {
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Get-Volume | Where-Object { $_.DriveLetter } | Select-Object DriveLetter,FileSystemLabel,DriveType | ConvertTo-Json -Compress',
      ],
      { timeout: 8000, windowsHide: true },
    );
    return parseWindowsDriveJson(stdout, 'volume');
  } catch {
    return [];
  }
}

function parseWindowsDriveJson(stdout: string, source: 'logical' | 'volume'): RawWindowsDrive[] {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return [];
  }
  const parsed = JSON.parse(trimmed) as unknown;
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  const drives: RawWindowsDrive[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') {
      continue;
    }
    const record = row as Record<string, unknown>;
    if (source === 'logical') {
      const deviceId = typeof record.DeviceID === 'string' ? record.DeviceID : '';
      if (!deviceId) {
        continue;
      }
      const driveType = Number(record.DriveType);
      drives.push({
        path: `${deviceId}\\`,
        label: typeof record.VolumeName === 'string' && record.VolumeName ? record.VolumeName : deviceId,
        removable: driveType === 2,
      });
      continue;
    }
    const letter = typeof record.DriveLetter === 'string' ? record.DriveLetter : '';
    if (!letter) {
      continue;
    }
    const driveType = String(record.DriveType ?? '');
    drives.push({
      path: `${letter}:\\`,
      label:
        typeof record.FileSystemLabel === 'string' && record.FileSystemLabel
          ? record.FileSystemLabel
          : `${letter}:`,
      removable: driveType.toLowerCase() === 'removable',
    });
  }
  return drives;
}

function listUnixMountCandidates(): string[] {
  const roots = ['/media', '/mnt', '/run/media', path.join(os.homedir(), 'media')];
  const found: string[] = [];
  for (const root of roots) {
    if (!directoryExists(root)) {
      continue;
    }
    found.push(root);
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      const child = path.join(root, entry.name);
      found.push(child);
      try {
        for (const nested of fs.readdirSync(child, { withFileTypes: true })) {
          if (nested.isDirectory()) {
            found.push(path.join(child, nested.name));
          }
        }
      } catch {
        // Ignore unreadable mount parents.
      }
    }
  }
  return found;
}

function directoryExists(dirPath: string): boolean {
  try {
    return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

function normalizeDrivePath(drivePath: string): string {
  return path.resolve(drivePath);
}
