import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHarness, destroyHarness, multipartPdf, pdfBytes, type TestHarness } from './helpers.js';

describe('REST API integration', () => {
  let harness: TestHarness;

  beforeEach(async () => {
    harness = await createHarness();
  });

  afterEach(async () => {
    await destroyHarness(harness);
  });

  it('supports cabinet/drawer/file CRUD, PDF upload, metadata, search, and trash', async () => {
    const { app } = harness;

    const cabinet = await app.inject({
      method: 'POST',
      url: '/api/cabinets',
      payload: { name: '2026 Grievances' },
    });
    expect(cabinet.statusCode).toBe(201);

    const drawer = await app.inject({
      method: 'POST',
      url: '/api/cabinets/2026%20Grievances/drawers',
      payload: { name: 'Step 1' },
    });
    expect(drawer.statusCode).toBe(201);

    const file = await app.inject({
      method: 'POST',
      url: '/api/cabinets/2026%20Grievances/drawers/Step%201/files',
      payload: { name: '2026-041 - J. Smith' },
    });
    expect(file.statusCode).toBe(201);

    const upload = multipartPdf('01-Initial-Grievance.pdf', pdfBytes('initial'));
    const uploaded = await app.inject({
      method: 'POST',
      url: '/api/cabinets/2026%20Grievances/drawers/Step%201/files/2026-041%20-%20J.%20Smith/documents',
      headers: upload.headers,
      payload: upload.payload,
    });
    expect(uploaded.statusCode).toBe(201);
    expect(uploaded.json().filename).toBe('01-Initial-Grievance.pdf');

    const metadata = await app.inject({
      method: 'PUT',
      url: '/api/cabinets/2026%20Grievances/drawers/Step%201/files/2026-041%20-%20J.%20Smith/metadata',
      payload: {
        grievanceNumber: '2026-041',
        grievantName: 'J. Smith',
        status: 'Step 1',
        notes: 'Filed after overtime bypass',
      },
    });
    expect(metadata.statusCode).toBe(200);
    expect(metadata.json().grievantName).toBe('J. Smith');

    const ocr = await app.inject({
      method: 'PUT',
      url: '/api/ocr/text',
      payload: {
        relativePath: '2026 Grievances/Step 1/2026-041 - J. Smith/01-Initial-Grievance.pdf',
        text: 'Grievant J. Smith requests overtime equalization.',
      },
    });
    expect(ocr.statusCode).toBe(200);

    const search = await app.inject({
      method: 'GET',
      url: '/api/search?q=equalization&cabinet=2026%20Grievances&status=Step%201',
    });
    expect(search.statusCode).toBe(200);
    expect(search.json().hits.length).toBeGreaterThan(0);
    expect(search.json().hits[0].snippet).toContain('<mark>');

    const stream = await app.inject({
      method: 'GET',
      url: '/api/cabinets/2026%20Grievances/drawers/Step%201/files/2026-041%20-%20J.%20Smith/documents/01-Initial-Grievance.pdf/stream',
    });
    expect(stream.statusCode).toBe(200);
    expect(stream.headers['content-type']).toContain('application/pdf');

    const download = await app.inject({
      method: 'GET',
      url: '/api/cabinets/2026%20Grievances/drawers/Step%201/files/2026-041%20-%20J.%20Smith/documents/01-Initial-Grievance.pdf/download',
    });
    expect(download.statusCode).toBe(200);
    expect(String(download.headers['content-disposition'])).toContain('attachment');

    const trashed = await app.inject({
      method: 'DELETE',
      url: '/api/cabinets/2026%20Grievances/drawers/Step%201/files/2026-041%20-%20J.%20Smith/documents/01-Initial-Grievance.pdf',
    });
    expect(trashed.statusCode).toBe(200);
    const trashId = trashed.json().id as string;

    const listed = await app.inject({ method: 'GET', url: '/api/trash' });
    expect(listed.json()).toHaveLength(1);

    const restored = await app.inject({ method: 'POST', url: `/api/trash/${trashId}/restore` });
    expect(restored.statusCode).toBe(200);
    expect(
      fs.existsSync(
        path.join(
          harness.rootPath,
          '2026 Grievances',
          'Step 1',
          '2026-041 - J. Smith',
          '01-Initial-Grievance.pdf',
        ),
      ),
    ).toBe(true);
  });

  it('rejects path traversal and sanitizes Windows-unsafe cabinet names', async () => {
    const traversal = await harness.app.inject({
      method: 'POST',
      url: '/api/cabinets',
      payload: { name: '../Windows' },
    });
    expect(traversal.statusCode).toBe(400);

    const reserved = await harness.app.inject({
      method: 'POST',
      url: '/api/cabinets',
      payload: { name: 'CON' },
    });
    expect(reserved.statusCode).toBe(201);
    expect(reserved.json().name).toBe('_CON');

    const encoded = await harness.app.inject({
      method: 'GET',
      url: '/api/cabinets/..%2F..%2Fetc',
    });
    expect(encoded.statusCode).toBeGreaterThanOrEqual(400);
  });

  it('rebuilds the index through the API after folders are copied onto disk', async () => {
    const fileDir = path.join(harness.rootPath, 'USB Copy', 'Inbox', 'Hale');
    fs.mkdirSync(fileDir, { recursive: true });
    fs.writeFileSync(path.join(fileDir, 'scan.pdf'), pdfBytes('usb'));
    fs.writeFileSync(
      path.join(fileDir, 'grievance.json'),
      JSON.stringify({ grievantName: 'Morgan Hale', status: 'Open' }),
    );

    const rebuild = await harness.app.inject({ method: 'POST', url: '/api/index/rebuild' });
    expect(rebuild.statusCode).toBe(200);
    expect(rebuild.json().documents).toBe(1);

    const search = await harness.app.inject({ method: 'GET', url: '/api/search?q=Hale' });
    expect(search.json().hits.some((hit: { file: string }) => hit.file === 'Hale')).toBe(true);
  });

  it('persists settings in the local JSON config store', async () => {
    const updated = await harness.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: {
        copierInboxPath: path.join(harness.tempDir, 'inbox'),
        backup: { usbBackupPath: path.join(harness.tempDir, 'usb') },
        remote: { enabled: true, sessionTtlHours: 8 },
      },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().remote.enabled).toBe(true);
    expect(updated.json().backup.usbBackupPath).toContain('usb');

    const stored = JSON.parse(fs.readFileSync(harness.configPath, 'utf8')) as {
      copierInboxPath: string;
      remote: { enabled: boolean };
    };
    expect(stored.remote.enabled).toBe(true);
    expect(stored.copierInboxPath).toContain('inbox');
  });
});
