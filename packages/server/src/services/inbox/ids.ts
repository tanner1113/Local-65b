import path from 'node:path';
import { AppError, PathTraversalError } from '../../errors.js';

export function inboxIdFromFilename(filename: string): string {
  return Buffer.from(filename, 'utf8').toString('base64url');
}

export function filenameFromInboxId(id: string): string {
  if (!id || id.includes('/') || id.includes('\\') || id.includes('..')) {
    throw new PathTraversalError('Invalid inbox item id');
  }
  let filename: string;
  try {
    filename = Buffer.from(id, 'base64url').toString('utf8');
  } catch {
    throw new AppError(400, 'INVALID_INBOX_ID', 'Inbox item id is invalid');
  }
  if (!filename || filename !== path.basename(filename) || filename.includes('..')) {
    throw new PathTraversalError('Invalid inbox item id');
  }
  const roundTrip = inboxIdFromFilename(filename);
  if (roundTrip !== id) {
    throw new AppError(400, 'INVALID_INBOX_ID', 'Inbox item id is invalid');
  }
  return filename;
}

export function uniqueInboxFilename(dir: string, desired: string, exists: (abs: string) => boolean): string {
  const ext = path.extname(desired);
  const base = desired.slice(0, desired.length - ext.length) || 'scan';
  let candidate = desired;
  let n = 2;
  while (exists(path.join(dir, candidate))) {
    candidate = `${base}-${n}${ext}`;
    n += 1;
  }
  return candidate;
}
