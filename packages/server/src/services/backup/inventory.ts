import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { APP_FOLDER_NAMES } from '@gfs/shared';
import { BACKUP_ARCHIVE_DIR, type FileFingerprint } from './types.js';

const SKIP_TOP_LEVEL = new Set<string>([
  APP_FOLDER_NAMES.indexDir,
  APP_FOLDER_NAMES.trashDir,
  BACKUP_ARCHIVE_DIR,
]);

export interface InventorySnapshot {
  files: Map<string, FileFingerprint>;
  directories: string[];
}

export function shouldSkipBackupName(name: string, depth: number): boolean {
  if (name === '.' || name === '..') {
    return true;
  }
  if (name.endsWith('.gfs-partial')) {
    return true;
  }
  if (depth === 0 && SKIP_TOP_LEVEL.has(name)) {
    return true;
  }
  if (name === APP_FOLDER_NAMES.indexDb || name.startsWith(`${APP_FOLDER_NAMES.indexDb}-`)) {
    return true;
  }
  return false;
}

export function walkBackupTree(rootPath: string): InventorySnapshot {
  const files = new Map<string, FileFingerprint>();
  const directories: string[] = [];
  if (!fs.existsSync(rootPath)) {
    return { files, directories };
  }

  const visit = (absoluteDir: string, relativeDir: string, depth: number): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absoluteDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (shouldSkipBackupName(entry.name, depth)) {
        continue;
      }
      const relativePath = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
      const absolutePath = path.join(absoluteDir, entry.name);
      if (entry.isDirectory()) {
        directories.push(relativePath);
        visit(absolutePath, relativePath, depth + 1);
        continue;
      }
      if (!entry.isFile()) {
        continue;
      }
      try {
        const stat = fs.statSync(absolutePath);
        files.set(relativePath, {
          relativePath,
          sizeBytes: stat.size,
          mtimeMs: stat.mtimeMs,
        });
      } catch {
        // Skip files that disappear or are locked mid-walk.
      }
    }
  };

  visit(rootPath, '', 0);
  directories.sort((a, b) => a.localeCompare(b));
  return { files, directories };
}

export async function sha256File(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  const stream = fs.createReadStream(filePath);
  for await (const chunk of stream) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}

export async function filesDiffer(
  sourcePath: string,
  targetPath: string,
  source: FileFingerprint,
  target: FileFingerprint | undefined,
): Promise<boolean> {
  if (!target) {
    return true;
  }
  if (source.sizeBytes !== target.sizeBytes) {
    return true;
  }
  if (Math.abs(source.mtimeMs - target.mtimeMs) < 1) {
    return false;
  }
  const [sourceHash, targetHash] = await Promise.all([sha256File(sourcePath), sha256File(targetPath)]);
  source.sha256 = sourceHash;
  target.sha256 = targetHash;
  return sourceHash !== targetHash;
}

export function countPendingAgainstManifest(
  source: InventorySnapshot,
  manifest: Record<string, { sizeBytes: number; mtimeMs: number }>,
): number {
  let pending = 0;
  for (const [relativePath, fingerprint] of source.files) {
    const previous = manifest[relativePath];
    if (!previous || previous.sizeBytes !== fingerprint.sizeBytes || Math.abs(previous.mtimeMs - fingerprint.mtimeMs) > 2000) {
      pending += 1;
    }
  }
  for (const relativePath of Object.keys(manifest)) {
    if (!source.files.has(relativePath)) {
      pending += 1;
    }
  }
  return pending;
}

export function manifestFromInventory(source: InventorySnapshot): Record<string, { sizeBytes: number; mtimeMs: number }> {
  const manifest: Record<string, { sizeBytes: number; mtimeMs: number }> = {};
  for (const [relativePath, fingerprint] of source.files) {
    manifest[relativePath] = { sizeBytes: fingerprint.sizeBytes, mtimeMs: fingerprint.mtimeMs };
  }
  return manifest;
}
