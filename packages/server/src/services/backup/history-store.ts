import fs from 'node:fs';
import path from 'node:path';
import { ensureDir } from '../paths.js';
import type { BackupHistoryEntry } from './types.js';

const MAX_HISTORY = 40;

export class BackupHistoryStore {
  constructor(private readonly filePath: string) {}

  load(): BackupHistoryEntry[] {
    if (!fs.existsSync(this.filePath)) {
      return [];
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as unknown;
      if (!Array.isArray(raw)) {
        return [];
      }
      return raw.filter(isHistoryEntry).slice(0, MAX_HISTORY);
    } catch {
      return [];
    }
  }

  save(entries: BackupHistoryEntry[]): void {
    ensureDir(path.dirname(this.filePath));
    fs.writeFileSync(this.filePath, `${JSON.stringify(entries.slice(0, MAX_HISTORY), null, 2)}\n`, 'utf8');
  }
}

export class BackupManifestStore {
  constructor(private readonly filePath: string) {}

  load(): Record<string, { sizeBytes: number; mtimeMs: number }> {
    if (!fs.existsSync(this.filePath)) {
      return {};
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as unknown;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return {};
      }
      return raw as Record<string, { sizeBytes: number; mtimeMs: number }>;
    } catch {
      return {};
    }
  }

  save(manifest: Record<string, { sizeBytes: number; mtimeMs: number }>): void {
    ensureDir(path.dirname(this.filePath));
    fs.writeFileSync(this.filePath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }
}

function isHistoryEntry(value: unknown): value is BackupHistoryEntry {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const entry = value as Partial<BackupHistoryEntry>;
  return (
    typeof entry.timestamp === 'string' &&
    (entry.target === 'usb' || entry.target === 'mirror') &&
    typeof entry.copied === 'number' &&
    typeof entry.archived === 'number' &&
    (entry.status === 'ok' || entry.status === 'error')
  );
}
