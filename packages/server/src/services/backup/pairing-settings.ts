import type { BackupSettings } from '@gfs/shared';
import type { AppContext } from '../../context.js';
import { DEFAULT_DRIVE_MARKER_NAME, type BackupPairingState } from './types.js';

type StoredBackupSettings = BackupSettings & Partial<BackupPairingState>;

export function readBackupPairing(ctx: AppContext): BackupPairingState {
  const raw = ctx.settings.backup as StoredBackupSettings;
  const mirrorPath = raw.secondDriveMirrorPath ?? null;
  return {
    enabled: raw.enabled !== false,
    usbBackupPath: raw.usbBackupPath ?? null,
    secondDriveMirrorPath: mirrorPath,
    driveMarkerName: raw.driveMarkerName || DEFAULT_DRIVE_MARKER_NAME,
    usbDriveId: raw.usbDriveId ?? null,
    usbLabel: raw.usbLabel ?? null,
    usbPairedAt: raw.usbPairedAt ?? null,
    mirrorEnabled: raw.mirrorEnabled ?? Boolean(mirrorPath),
  };
}

export function writeBackupPairing(ctx: AppContext, patch: Partial<BackupPairingState>): void {
  ctx.updateSettings({
    backup: patch as Partial<BackupSettings>,
  });
}

export function isUsbPaired(pairing: BackupPairingState): boolean {
  return Boolean(pairing.usbBackupPath && pairing.usbDriveId);
}
