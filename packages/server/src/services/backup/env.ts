export function backupPollIntervalMs(): number {
  const raw = Number(process.env.GFS_BACKUP_POLL_MS ?? 2000);
  return Number.isFinite(raw) && raw >= 25 ? raw : 2000;
}

export function backupDebounceMs(): number {
  const raw = Number(process.env.GFS_BACKUP_DEBOUNCE_MS ?? 250);
  return Number.isFinite(raw) && raw >= 0 ? raw : 250;
}

export function extraBackupDrivePaths(): string[] {
  const raw = process.env.GFS_EXTRA_BACKUP_DRIVE_PATHS?.trim();
  if (!raw) {
    return [];
  }
  const separator = raw.includes(';') ? ';' : raw.includes(',') ? ',' : process.platform === 'win32' ? ';' : ':';
  return raw
    .split(separator)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function backupWatcherDisabled(): boolean {
  return process.env.GFS_BACKUP_DISABLE_WATCHER === '1';
}
