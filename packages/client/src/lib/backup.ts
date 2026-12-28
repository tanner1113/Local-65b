import type { BackupStatusView } from '../api/types';

export type BackupHealth = 'synced' | 'waiting' | 'syncing' | 'unconfigured' | 'error';

export function pendingBackupCount(status: BackupStatusView | null | undefined): number {
  if (!status) {
    return 0;
  }
  return status.pendingFilesCount ?? status.pendingFileCount ?? 0;
}

export function backupHealth(status: BackupStatusView | null | undefined): BackupHealth {
  if (!status) {
    return 'unconfigured';
  }
  const state = status.state.toLowerCase();
  if (state === 'error' || status.lastError) {
    return 'error';
  }
  if (state === 'syncing') {
    return 'syncing';
  }
  if (state === 'synced') {
    return 'synced';
  }
  if (state === 'pending' || state === 'waiting') {
    return status.usbConnected ? 'syncing' : 'waiting';
  }
  if (!status.usbPaired || state === 'unconfigured' || state === 'unpaired' || state === 'idle') {
    return status.usbPaired && !status.usbConnected ? 'waiting' : 'unconfigured';
  }
  if (status.usbPaired && !status.usbConnected) {
    return 'waiting';
  }
  return 'unconfigured';
}

export function backupHealthLabel(health: BackupHealth): string {
  switch (health) {
    case 'synced':
      return 'Synced';
    case 'waiting':
      return 'Waiting for USB';
    case 'syncing':
      return 'Syncing';
    case 'error':
      return 'Needs attention';
    default:
      return 'Not Set Up';
  }
}

export function shouldShowBackupBanner(status: BackupStatusView | null | undefined): boolean {
  if (!status) {
    return false;
  }
  return status.usbPaired && !status.usbConnected && pendingBackupCount(status) > 0;
}
