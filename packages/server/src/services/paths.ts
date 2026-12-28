import fs from 'node:fs';
import path from 'node:path';
import { APP_FOLDER_NAMES } from '@gfs/shared';
import { PathTraversalError } from '../errors.js';
import { assertSafeSegment } from './sanitize.js';

export function toPosixRelative(relativePath: string): string {
  return relativePath.split(path.sep).join('/');
}

export function fromPosixRelative(relativePath: string): string {
  return relativePath.split('/').join(path.sep);
}

export function isHiddenAppName(name: string): boolean {
  return name === APP_FOLDER_NAMES.indexDir || name === APP_FOLDER_NAMES.trashDir || name.startsWith('.');
}

export function resolveUnderRoot(rootPath: string, ...segments: string[]): string {
  const rootResolved = path.resolve(rootPath);
  for (const segment of segments) {
    if (segment === '') continue;
    const parts = segment.split(/[\\/]/);
    for (const part of parts) {
      if (part === '' || part === '.') continue;
      if (part === '..') {
        throw new PathTraversalError();
      }
      assertSafeSegment(part);
    }
  }

  const resolved = path.resolve(rootResolved, ...segments.map((segment) => fromPosixRelative(segment)));
  const relative = path.relative(rootResolved, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new PathTraversalError();
  }
  return resolved;
}

export function relativeFromRoot(rootPath: string, absolutePath: string): string {
  const rootResolved = path.resolve(rootPath);
  const resolved = path.resolve(absolutePath);
  const relative = path.relative(rootResolved, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new PathTraversalError();
  }
  return toPosixRelative(relative);
}

export function ensureDir(dirPath: string): void {
  fs.mkdirSync(dirPath, { recursive: true });
}

export function cabinetPath(rootPath: string, cabinet: string): string {
  return resolveUnderRoot(rootPath, cabinet);
}

export function drawerPath(rootPath: string, cabinet: string, drawer: string): string {
  return resolveUnderRoot(rootPath, cabinet, drawer);
}

export function filePath(rootPath: string, cabinet: string, drawer: string, file: string): string {
  return resolveUnderRoot(rootPath, cabinet, drawer, file);
}

export function documentPath(
  rootPath: string,
  cabinet: string,
  drawer: string,
  file: string,
  filename: string,
): string {
  return resolveUnderRoot(rootPath, cabinet, drawer, file, filename);
}

export function sidecarPath(rootPath: string, cabinet: string, drawer: string, file: string): string {
  return resolveUnderRoot(rootPath, cabinet, drawer, file, APP_FOLDER_NAMES.grievanceSidecar);
}

export function indexDir(rootPath: string): string {
  return resolveUnderRoot(rootPath, APP_FOLDER_NAMES.indexDir);
}

export function indexDbPath(rootPath: string): string {
  return resolveUnderRoot(rootPath, APP_FOLDER_NAMES.indexDir, APP_FOLDER_NAMES.indexDb);
}

export function trashDir(rootPath: string): string {
  return resolveUnderRoot(rootPath, APP_FOLDER_NAMES.trashDir);
}

export function trashItemDir(rootPath: string, id: string): string {
  assertSafeSegment(id);
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
    throw new PathTraversalError('Invalid trash item id');
  }
  return resolveUnderRoot(rootPath, APP_FOLDER_NAMES.trashDir, id);
}
