import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BACKUP_APP_ID, BACKUP_FOLDER_NAME } from '../src/services/backup/types.js';
import { createHarness, destroyHarness, multipartPdf, pdfBytes, type TestHarness } from './helpers.js';

async function waitUntil(predicate: () => boolean | Promise<boolean>, timeoutMs = 4000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error('Timed out waiting for backup condition');
}

async function seedGrievance(harness: TestHarness): Promise<void> {
  await harness.app.inject({ method: 'POST', url: '/api/cabinets', payload: { name: '2026 Grievances' } });
  await harness.app.inject({
    method: 'POST',
    url: '/api/cabinets/2026%20Grievances/drawers',
    payload: { name: 'Step 1' },
  });
  await harness.app.inject({
    method: 'POST',
    url: '/api/cabinets/2026%20Grievances/drawers/Step%201/files',
    payload: { name: '2026-041 - J. Smith' },
  });
  const upload = multipartPdf('01-Initial-Grievance.pdf', pdfBytes('initial'));
  const uploaded = await harness.app.inject({
    method: 'POST',
    url: '/api/cabinets/2026%20Grievances/drawers/Step%201/files/2026-041%20-%20J.%20Smith/documents',
    headers: upload.headers,
    payload: upload.payload,
  });
  expect(uploaded.statusCode).toBe(201);

  const metadata = await harness.app.inject({
    method: 'PUT',
    url: '/api/cabinets/2026%20Grievances/drawers/Step%201/files/2026-041%20-%20J.%20Smith/metadata',
    payload: { grievanceNumber: '2026-041', grievantName: 'J. Smith', status: 'Step 1' },
  });
  expect(metadata.statusCode).toBe(200);
}

describe('backup API, USB pairing, catch-up sync, and mirror', () => {
  let harness: TestHarness;
  let usbPath: string;
  let usbUnpluggedPath: string;
  let mirrorPath: string;
  const previousPoll = process.env.GFS_BACKUP_POLL_MS;
  const previousDebounce = process.env.GFS_BACKUP_DEBOUNCE_MS;
  const previousExtra = process.env.GFS_EXTRA_BACKUP_DRIVE_PATHS;

  beforeEach(async () => {
    process.env.GFS_BACKUP_POLL_MS = '50';
    process.env.GFS_BACKUP_DEBOUNCE_MS = '30';
    harness = await createHarness();
    usbPath = path.join(harness.tempDir, 'usb-drive');
    usbUnpluggedPath = path.join(harness.tempDir, 'usb-drive-unplugged');
    mirrorPath = path.join(harness.tempDir, 'second-drive-mirror');
    fs.mkdirSync(usbPath, { recursive: true });
    process.env.GFS_EXTRA_BACKUP_DRIVE_PATHS = usbPath;
  });

  afterEach(async () => {
    await destroyHarness(harness);
    if (previousPoll === undefined) delete process.env.GFS_BACKUP_POLL_MS;
    else process.env.GFS_BACKUP_POLL_MS = previousPoll;
    if (previousDebounce === undefined) delete process.env.GFS_BACKUP_DEBOUNCE_MS;
    else process.env.GFS_BACKUP_DEBOUNCE_MS = previousDebounce;
    if (previousExtra === undefined) delete process.env.GFS_EXTRA_BACKUP_DRIVE_PATHS;
    else process.env.GFS_EXTRA_BACKUP_DRIVE_PATHS = previousExtra;
  });

  it('reports unconfigured status before a backup drive is paired', async () => {
    const status = await harness.app.inject({ method: 'GET', url: '/api/backup/status' });
    expect(status.statusCode).toBe(200);
    expect(status.json()).toMatchObject({
      state: 'unconfigured',
      usbPaired: false,
      usbConnected: false,
      usbDrivePath: null,
      pendingFilesCount: 0,
      mirrorEnabled: false,
    });
  });

  it('pairs a USB folder, writes the marker, and runs the initial catch-up sync', async () => {
    await seedGrievance(harness);

    const paired = await harness.app.inject({
      method: 'POST',
      url: '/api/backup/pair-usb',
      payload: { drivePath: usbPath, label: 'Hall Backup Stick' },
    });
    expect(paired.statusCode).toBe(200);
    expect(paired.json().paired).toBe(true);
    expect(paired.json().driveId).toBeTruthy();
    expect(paired.json().status.usbPaired).toBe(true);
    expect(paired.json().status.usbConnected).toBe(true);
    expect(paired.json().status.state).toBe('synced');

    const marker = JSON.parse(fs.readFileSync(path.join(usbPath, '.gfs-backup-drive.json'), 'utf8')) as {
      driveId: string;
      label: string;
      app: string;
      pairedAt: string;
    };
    expect(marker.app).toBe(BACKUP_APP_ID);
    expect(marker.label).toBe('Hall Backup Stick');
    expect(marker.driveId).toBe(paired.json().driveId);
    expect(marker.pairedAt).toBeTruthy();

    const backupPdf = path.join(
      usbPath,
      BACKUP_FOLDER_NAME,
      '2026 Grievances',
      'Step 1',
      '2026-041 - J. Smith',
      '01-Initial-Grievance.pdf',
    );
    expect(fs.existsSync(backupPdf)).toBe(true);
    expect(
      fs.existsSync(
        path.join(usbPath, BACKUP_FOLDER_NAME, '2026 Grievances', 'Step 1', '2026-041 - J. Smith', 'grievance.json'),
      ),
    ).toBe(true);

    const stored = JSON.parse(fs.readFileSync(harness.configPath, 'utf8')) as {
      backup: { usbBackupPath: string; usbDriveId: string; usbLabel: string };
    };
    expect(stored.backup.usbBackupPath).toBe(usbPath);
    expect(stored.backup.usbDriveId).toBe(marker.driveId);
    expect(stored.backup.usbLabel).toBe('Hall Backup Stick');

    const drives = await harness.app.inject({ method: 'GET', url: '/api/backup/drives' });
    expect(drives.statusCode).toBe(200);
    expect(drives.json().drives.some((drive: { path: string; paired: boolean }) => drive.path === usbPath && drive.paired)).toBe(
      true,
    );
  });

  it('never writes a backup onto an unrecognized drive and refuses a mismatched marker', async () => {
    await seedGrievance(harness);
    const stranger = path.join(harness.tempDir, 'random-thumb');
    fs.mkdirSync(stranger, { recursive: true });

    const sync = await harness.app.inject({ method: 'POST', url: '/api/backup/sync' });
    expect(sync.statusCode).toBe(200);
    expect(fs.existsSync(path.join(stranger, BACKUP_FOLDER_NAME))).toBe(false);
    expect(fs.existsSync(path.join(usbPath, BACKUP_FOLDER_NAME))).toBe(false);

    await harness.app.inject({
      method: 'POST',
      url: '/api/backup/pair-usb',
      payload: { drivePath: usbPath },
    });
    fs.writeFileSync(
      path.join(usbPath, '.gfs-backup-drive.json'),
      JSON.stringify({
        driveId: 'someone-elses-drive',
        label: 'Other',
        pairedAt: new Date().toISOString(),
        app: BACKUP_APP_ID,
      }),
    );

    const refused = await harness.app.inject({ method: 'POST', url: '/api/backup/sync' });
    expect(refused.statusCode).toBe(200);
    expect(refused.json().status.state).toBe('error');
    expect(refused.json().status.lastError).toMatch(/marker does not match/i);
  });

  it('keeps scanning available while USB is unplugged, then auto catch-up syncs and archives trash non-destructively', async () => {
    await seedGrievance(harness);
    const paired = await harness.app.inject({
      method: 'POST',
      url: '/api/backup/pair-usb',
      payload: { drivePath: usbPath, label: 'Hall Backup Stick' },
    });
    expect(paired.json().status.state).toBe('synced');

    fs.renameSync(usbPath, usbUnpluggedPath);
    await waitUntil(async () => {
      const status = await harness.app.inject({ method: 'GET', url: '/api/backup/status' });
      return status.json().usbConnected === false && status.json().state === 'pending';
    });

    const upload = multipartPdf('02-Company-Response.pdf', pdfBytes('company-response'));
    const saved = await harness.app.inject({
      method: 'POST',
      url: '/api/cabinets/2026%20Grievances/drawers/Step%201/files/2026-041%20-%20J.%20Smith/documents',
      headers: upload.headers,
      payload: upload.payload,
    });
    expect(saved.statusCode).toBe(201);
    expect(
      fs.existsSync(
        path.join(harness.rootPath, '2026 Grievances', 'Step 1', '2026-041 - J. Smith', '02-Company-Response.pdf'),
      ),
    ).toBe(true);

    await waitUntil(async () => {
      const status = await harness.app.inject({ method: 'GET', url: '/api/backup/status' });
      return status.json().pendingFilesCount >= 1 && status.json().state === 'pending';
    });

    fs.renameSync(usbUnpluggedPath, usbPath);
    const backupPdf = path.join(
      usbPath,
      BACKUP_FOLDER_NAME,
      '2026 Grievances',
      'Step 1',
      '2026-041 - J. Smith',
      '02-Company-Response.pdf',
    );
    await waitUntil(() => fs.existsSync(backupPdf));
    await waitUntil(async () => {
      const status = await harness.app.inject({ method: 'GET', url: '/api/backup/status' });
      return status.json().usbConnected === true && status.json().state === 'synced' && status.json().pendingFilesCount === 0;
    });

    const trashed = await harness.app.inject({
      method: 'DELETE',
      url: '/api/cabinets/2026%20Grievances/drawers/Step%201/files/2026-041%20-%20J.%20Smith/documents/02-Company-Response.pdf',
    });
    expect(trashed.statusCode).toBe(200);

    const synced = await harness.app.inject({ method: 'POST', url: '/api/backup/sync' });
    expect(synced.statusCode).toBe(200);
    expect(synced.json().archived).toBeGreaterThanOrEqual(1);
    expect(fs.existsSync(backupPdf)).toBe(false);

    const archiveRoot = path.join(usbPath, BACKUP_FOLDER_NAME, '.gfs-backup-archive');
    const stamps = fs.readdirSync(archiveRoot);
    expect(stamps.length).toBeGreaterThan(0);
    const archivedCopy = path.join(
      archiveRoot,
      stamps[0]!,
      '2026 Grievances',
      'Step 1',
      '2026-041 - J. Smith',
      '02-Company-Response.pdf',
    );
    expect(fs.existsSync(archivedCopy)).toBe(true);
    expect(fs.readFileSync(archivedCopy, 'utf8')).toContain('company-response');
  });

  it('unpairs without deleting files on the USB drive', async () => {
    await seedGrievance(harness);
    await harness.app.inject({
      method: 'POST',
      url: '/api/backup/pair-usb',
      payload: { drivePath: usbPath },
    });
    const backupPdf = path.join(
      usbPath,
      BACKUP_FOLDER_NAME,
      '2026 Grievances',
      'Step 1',
      '2026-041 - J. Smith',
      '01-Initial-Grievance.pdf',
    );
    expect(fs.existsSync(backupPdf)).toBe(true);

    const unpaired = await harness.app.inject({ method: 'DELETE', url: '/api/backup/pair-usb' });
    expect(unpaired.statusCode).toBe(200);
    expect(unpaired.json().ok).toBe(true);
    expect(unpaired.json().status.usbPaired).toBe(false);
    expect(fs.existsSync(backupPdf)).toBe(true);
    expect(fs.existsSync(path.join(usbPath, '.gfs-backup-drive.json'))).toBe(true);
  });

  it('mirrors to a second internal folder on demand and after storage mutations', async () => {
    await seedGrievance(harness);
    const enabled = await harness.app.inject({
      method: 'PUT',
      url: '/api/backup/mirror',
      payload: { enabled: true, mirrorPath },
    });
    expect(enabled.statusCode).toBe(200);
    expect(enabled.json().ok).toBe(true);
    expect(enabled.json().status.mirrorEnabled).toBe(true);
    expect(enabled.json().status.mirrorPath).toBe(mirrorPath);

    const mirroredPdf = path.join(
      mirrorPath,
      '2026 Grievances',
      'Step 1',
      '2026-041 - J. Smith',
      '01-Initial-Grievance.pdf',
    );
    expect(fs.existsSync(mirroredPdf)).toBe(true);

    const upload = multipartPdf('03-Step2-Appeal.pdf', pdfBytes('appeal'));
    const saved = await harness.app.inject({
      method: 'POST',
      url: '/api/cabinets/2026%20Grievances/drawers/Step%201/files/2026-041%20-%20J.%20Smith/documents',
      headers: upload.headers,
      payload: upload.payload,
    });
    expect(saved.statusCode).toBe(201);

    const appealMirror = path.join(
      mirrorPath,
      '2026 Grievances',
      'Step 1',
      '2026-041 - J. Smith',
      '03-Step2-Appeal.pdf',
    );
    await waitUntil(() => fs.existsSync(appealMirror));

    const disabled = await harness.app.inject({
      method: 'PUT',
      url: '/api/backup/mirror',
      payload: { enabled: false, mirrorPath },
    });
    expect(disabled.json().status.mirrorEnabled).toBe(false);
  });
});
