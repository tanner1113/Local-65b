import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ensureDir } from '../paths.js';

export interface AuditEntry {
  id: string;
  timestamp: string;
  ip: string;
  role: string;
  method: string;
  path: string;
  action: string;
}

export function remoteAuditLogPath(configPath: string): string {
  return path.join(path.dirname(configPath), 'remote-audit.jsonl');
}

export class RemoteAuditLog {
  constructor(private readonly filePath: string) {}

  get path(): string {
    return this.filePath;
  }

  append(entry: Omit<AuditEntry, 'id' | 'timestamp'> & { timestamp?: string }): AuditEntry {
    const record: AuditEntry = {
      id: randomUUID(),
      timestamp: entry.timestamp ?? new Date().toISOString(),
      ip: entry.ip,
      role: entry.role,
      method: entry.method,
      path: entry.path,
      action: entry.action,
    };
    ensureDir(path.dirname(this.filePath));
    fs.appendFileSync(this.filePath, `${JSON.stringify(record)}\n`, 'utf8');
    return record;
  }

  list(limit = 500): AuditEntry[] {
    if (!fs.existsSync(this.filePath)) {
      return [];
    }
    const lines = fs.readFileSync(this.filePath, 'utf8').split('\n').filter(Boolean);
    const entries: AuditEntry[] = [];
    for (const line of lines) {
      try {
        const parsed = JSON.parse(line) as AuditEntry;
        if (parsed.id && parsed.timestamp && parsed.action) {
          entries.push(parsed);
        }
      } catch {
        // Skip a corrupt line rather than failing the whole log.
      }
    }
    return entries.slice(-limit).reverse();
  }
}

export function describeAction(method: string, urlPath: string, statusCode: number): string {
  const pathOnly = urlPath.split('?')[0] ?? urlPath;
  const failed = statusCode >= 400 ? ' (did not succeed)' : '';

  if (pathOnly === '/api/auth/login') {
    return statusCode < 400 ? 'Signed in' : 'Tried to sign in';
  }
  if (pathOnly === '/api/auth/logout') {
    return 'Signed out';
  }
  if (pathOnly.includes('/documents/') && pathOnly.endsWith('/download')) {
    return `Downloaded a PDF${failed}`;
  }
  if (pathOnly.includes('/documents/') && pathOnly.endsWith('/stream')) {
    return `Viewed a PDF${failed}`;
  }
  if (method === 'POST' && pathOnly.endsWith('/documents')) {
    return `Uploaded a PDF${failed}`;
  }
  if (pathOnly === '/api/pdf/from-images') {
    return `Uploaded a phone scan${failed}`;
  }
  if (pathOnly.startsWith('/api/inbox/') && pathOnly.endsWith('/file')) {
    return `Filed a scan from the Inbox${failed}`;
  }
  if (pathOnly === '/api/search') {
    return `Searched grievance files${failed}`;
  }
  if (pathOnly === '/api/settings' && method === 'PUT') {
    return `Changed settings${failed}`;
  }
  if (pathOnly.startsWith('/api/backup')) {
    return method === 'GET' ? `Checked backup status${failed}` : `Changed backup settings${failed}`;
  }
  if (pathOnly.startsWith('/api/trash')) {
    if (method === 'GET') return `Opened Safe Trash${failed}`;
    if (pathOnly.endsWith('/restore')) return `Restored an item from Safe Trash${failed}`;
    return `Changed Safe Trash${failed}`;
  }
  if (pathOnly === '/api/remote/audit') {
    return `Viewed the remote activity log${failed}`;
  }
  if (pathOnly === '/api/pair/info') {
    return `Opened phone pairing codes${failed}`;
  }
  if (method === 'GET') {
    return `Viewed ${pathOnly}${failed}`;
  }
  if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
    return `Updated ${pathOnly}${failed}`;
  }
  if (method === 'DELETE') {
    return `Removed ${pathOnly}${failed}`;
  }
  return `${method} ${pathOnly}${failed}`;
}
