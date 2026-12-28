import fs from 'node:fs';
import path from 'node:path';
import { AppError } from '../../errors.js';

export function resolveExistingDirectory(rawPath: string, label: string): string {
  const resolved = path.resolve(rawPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new AppError(400, 'INVALID_BACKUP_PATH', `${label} must be an existing folder`);
  }
  return resolved;
}

export function resolveOrCreateDirectory(rawPath: string, label: string): string {
  const resolved = path.resolve(rawPath);
  try {
    fs.mkdirSync(resolved, { recursive: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to create folder';
    throw new AppError(400, 'INVALID_BACKUP_PATH', `${label} could not be created: ${message}`);
  }
  if (!fs.statSync(resolved).isDirectory()) {
    throw new AppError(400, 'INVALID_BACKUP_PATH', `${label} must be a folder`);
  }
  return resolved;
}

export function assertNotWorkingRoot(candidatePath: string, rootPath: string | null, label: string): void {
  if (!rootPath) {
    return;
  }
  const candidate = path.resolve(candidatePath);
  const root = path.resolve(rootPath);
  if (candidate === root) {
    throw new AppError(400, 'INVALID_BACKUP_PATH', `${label} cannot be the working grievance folder`);
  }
  const relative = path.relative(root, candidate);
  if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
    throw new AppError(400, 'INVALID_BACKUP_PATH', `${label} cannot live inside the working grievance folder`);
  }
}

export function directoryIsPresent(dirPath: string | null): boolean {
  if (!dirPath) {
    return false;
  }
  try {
    return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}
