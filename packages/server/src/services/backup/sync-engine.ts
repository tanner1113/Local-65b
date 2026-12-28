import fs from 'node:fs';
import path from 'node:path';
import { ensureDir } from '../paths.js';
import { filesDiffer, walkBackupTree } from './inventory.js';
import { BACKUP_ARCHIVE_DIR, type SyncTargetResult } from './types.js';

export interface SyncEngineOptions {
  sourceRoot: string;
  targetRoot: string;
}

export async function syncWorkingRootToTarget(options: SyncEngineOptions): Promise<SyncTargetResult> {
  const sourceRoot = path.resolve(options.sourceRoot);
  const targetRoot = path.resolve(options.targetRoot);
  if (sourceRoot === targetRoot) {
    throw new Error('Backup target cannot be the working grievance folder');
  }
  if (!fs.existsSync(sourceRoot)) {
    throw new Error('Working grievance folder is missing');
  }

  ensureDir(targetRoot);
  const source = walkBackupTree(sourceRoot);
  const target = walkBackupTree(targetRoot);

  for (const relativeDir of source.directories) {
    ensureDir(path.join(targetRoot, ...relativeDir.split('/')));
  }

  let copied = 0;
  for (const [relativePath, fingerprint] of source.files) {
    const sourcePath = path.join(sourceRoot, ...relativePath.split('/'));
    const targetPath = path.join(targetRoot, ...relativePath.split('/'));
    const existing = target.files.get(relativePath);
    if (!(await filesDiffer(sourcePath, targetPath, fingerprint, existing))) {
      continue;
    }
    await copyFilePreservingTimes(sourcePath, targetPath, fingerprint.mtimeMs);
    copied += 1;
  }

  const missingFromSource = [...target.files.keys()].filter((relativePath) => !source.files.has(relativePath));
  let archived = 0;
  if (missingFromSource.length > 0) {
    const stamp = archiveStamp();
    for (const relativePath of missingFromSource) {
      const currentPath = path.join(targetRoot, ...relativePath.split('/'));
      if (!fs.existsSync(currentPath)) {
        continue;
      }
      const archivePath = uniqueArchivePath(targetRoot, stamp, relativePath);
      ensureDir(path.dirname(archivePath));
      movePath(currentPath, archivePath);
      archived += 1;
    }
  }

  return { copied, archived, pendingFilesCount: 0 };
}

export function usbBackupRoot(drivePath: string, folderName: string): string {
  return path.join(drivePath, folderName);
}

async function copyFilePreservingTimes(sourcePath: string, targetPath: string, mtimeMs: number): Promise<void> {
  ensureDir(path.dirname(targetPath));
  const partialPath = `${targetPath}.gfs-partial`;
  await fs.promises.copyFile(sourcePath, partialPath);
  const mtime = new Date(mtimeMs);
  await fs.promises.utimes(partialPath, mtime, mtime);
  if (fs.existsSync(targetPath)) {
    await fs.promises.unlink(targetPath);
  }
  await fs.promises.rename(partialPath, targetPath);
}

function archiveStamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function uniqueArchivePath(targetRoot: string, stamp: string, relativePath: string): string {
  const base = path.join(targetRoot, BACKUP_ARCHIVE_DIR, stamp, ...relativePath.split('/'));
  if (!fs.existsSync(base)) {
    return base;
  }
  let n = 1;
  while (fs.existsSync(`${base}.${n}`)) {
    n += 1;
  }
  return `${base}.${n}`;
}

function movePath(fromPath: string, toPath: string): void {
  try {
    fs.renameSync(fromPath, toPath);
  } catch {
    fs.copyFileSync(fromPath, toPath);
    fs.unlinkSync(fromPath);
  }
}
