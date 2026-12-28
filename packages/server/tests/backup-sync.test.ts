import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { walkBackupTree } from '../src/services/backup/inventory.js';
import { readBackupMarker, writeBackupMarker } from '../src/services/backup/marker.js';
import { syncWorkingRootToTarget, usbBackupRoot } from '../src/services/backup/sync-engine.js';
import { BACKUP_APP_ID, BACKUP_FOLDER_NAME } from '../src/services/backup/types.js';
import { pdfBytes } from './helpers.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('backup marker and incremental sync engine', () => {
  it('writes and reads a recognized backup-drive marker', () => {
    const drive = makeTempDir('gfs-usb-');
    writeBackupMarker(drive, {
      driveId: 'drive-123',
      label: 'Local 65B Backup USB',
      pairedAt: '2026-12-28T14:00:00.000Z',
      app: BACKUP_APP_ID,
    });
    expect(readBackupMarker(drive)).toEqual({
      driveId: 'drive-123',
      label: 'Local 65B Backup USB',
      pairedAt: '2026-12-28T14:00:00.000Z',
      app: BACKUP_APP_ID,
    });
  });

  it('rejects markers from another app or with a missing driveId', () => {
    const drive = makeTempDir('gfs-usb-');
    fs.writeFileSync(
      path.join(drive, '.gfs-backup-drive.json'),
      JSON.stringify({ driveId: 'x', label: 'Nope', pairedAt: 'now', app: 'other-app' }),
    );
    expect(readBackupMarker(drive)).toBeNull();
  });

  it('mirrors cabinet folders and grievance.json while skipping .gfs index files', async () => {
    const root = makeTempDir('gfs-root-');
    const usb = makeTempDir('gfs-usb-');
    const fileDir = path.join(root, '2026 Grievances', 'Step 1', '2026-041 - J. Smith');
    fs.mkdirSync(fileDir, { recursive: true });
    fs.writeFileSync(path.join(fileDir, '01-Initial-Grievance.pdf'), pdfBytes('initial'));
    fs.writeFileSync(path.join(fileDir, 'grievance.json'), `${JSON.stringify({ grievantName: 'J. Smith' }, null, 2)}\n`);
    fs.mkdirSync(path.join(root, '.gfs'), { recursive: true });
    fs.writeFileSync(path.join(root, '.gfs', 'index.db'), 'sqlite-lock');
    fs.mkdirSync(path.join(root, '.gfs-trash', 'abc'), { recursive: true });
    fs.writeFileSync(path.join(root, '.gfs-trash', 'abc', 'meta.json'), '{}');

    const target = usbBackupRoot(usb, BACKUP_FOLDER_NAME);
    const first = await syncWorkingRootToTarget({ sourceRoot: root, targetRoot: target });
    expect(first.copied).toBe(2);
    expect(fs.existsSync(path.join(target, '2026 Grievances', 'Step 1', '2026-041 - J. Smith', '01-Initial-Grievance.pdf'))).toBe(
      true,
    );
    expect(fs.existsSync(path.join(target, '2026 Grievances', 'Step 1', '2026-041 - J. Smith', 'grievance.json'))).toBe(true);
    expect(fs.existsSync(path.join(target, '.gfs', 'index.db'))).toBe(false);
    expect(fs.existsSync(path.join(target, '.gfs-trash'))).toBe(false);

    const second = await syncWorkingRootToTarget({ sourceRoot: root, targetRoot: target });
    expect(second.copied).toBe(0);
    expect(second.archived).toBe(0);
  });

  it('copies only changed files and archives deletions instead of hard-deleting backups', async () => {
    const root = makeTempDir('gfs-root-');
    const usb = makeTempDir('gfs-usb-');
    const fileDir = path.join(root, '2026 Grievances', 'Step 1', 'Smith');
    fs.mkdirSync(fileDir, { recursive: true });
    const pdfPath = path.join(fileDir, 'scan.pdf');
    fs.writeFileSync(pdfPath, pdfBytes('v1'));
    fs.writeFileSync(path.join(fileDir, 'grievance.json'), '{}\n');

    const target = usbBackupRoot(usb, BACKUP_FOLDER_NAME);
    await syncWorkingRootToTarget({ sourceRoot: root, targetRoot: target });

    fs.writeFileSync(pdfPath, pdfBytes('v2-changed'));
    const updated = await syncWorkingRootToTarget({ sourceRoot: root, targetRoot: target });
    expect(updated.copied).toBe(1);
    expect(fs.readFileSync(path.join(target, '2026 Grievances', 'Step 1', 'Smith', 'scan.pdf'), 'utf8')).toContain('v2-changed');

    fs.rmSync(pdfPath);
    const archived = await syncWorkingRootToTarget({ sourceRoot: root, targetRoot: target });
    expect(archived.archived).toBe(1);
    expect(fs.existsSync(path.join(target, '2026 Grievances', 'Step 1', 'Smith', 'scan.pdf'))).toBe(false);

    const archiveRoot = path.join(target, '.gfs-backup-archive');
    const stamps = fs.readdirSync(archiveRoot);
    expect(stamps.length).toBe(1);
    const archivedPdf = path.join(archiveRoot, stamps[0]!, '2026 Grievances', 'Step 1', 'Smith', 'scan.pdf');
    expect(fs.existsSync(archivedPdf)).toBe(true);
    expect(fs.readFileSync(archivedPdf, 'utf8')).toContain('v2-changed');
    expect(walkBackupTree(target).files.has('2026 Grievances/Step 1/Smith/scan.pdf')).toBe(false);
  });
});
