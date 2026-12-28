import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHarness, destroyHarness, type TestHarness } from './helpers.js';
import { pdfPageCount, pdfPageSize } from './scan-helpers.js';

describe('mock scanner scan-to-save flow', () => {
  let harness: TestHarness;

  beforeEach(async () => {
    process.env.GFS_MOCK_SCANNER = '1';
    harness = await createHarness();
    harness.ctx.storage.createCabinet('2026 Grievances');
    harness.ctx.storage.createDrawer('2026 Grievances', 'Step 1');
    harness.ctx.storage.createFile('2026 Grievances', 'Step 1', '2026-041 - J. Smith');
  });

  afterEach(async () => {
    await destroyHarness(harness);
  });

  it('lists mock devices, scans feeder pages, previews, rotates, and saves a PDF', async () => {
    const devices = await harness.app.inject({ method: 'GET', url: '/api/scanner/devices' });
    expect(devices.statusCode).toBe(200);
    expect(devices.json().mockMode).toBe(true);
    expect(devices.json().available).toBe(true);
    expect(devices.json().devices.length).toBeGreaterThan(0);

    const scanned = await harness.app.inject({
      method: 'POST',
      url: '/api/scanner/scan',
      payload: { source: 'feeder', colorMode: 'grayscale', dpi: 200 },
    });
    expect(scanned.statusCode).toBe(200);
    const body = scanned.json() as {
      job: { id: string; pageCount: number; status: string };
      pages: Array<{ pageId: string; previewUrl: string }>;
    };
    expect(body.job.pageCount).toBe(3);
    expect(body.pages).toHaveLength(3);

    const preview = await harness.app.inject({ method: 'GET', url: body.pages[0]!.previewUrl });
    expect(preview.statusCode).toBe(200);
    expect(preview.headers['content-type']).toContain('image/png');
    expect(preview.rawPayload.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');

    const saved = await harness.app.inject({
      method: 'POST',
      url: `/api/scanner/jobs/${body.job.id}/save`,
      payload: {
        cabinet: '2026 Grievances',
        drawer: 'Step 1',
        file: '2026-041 - J. Smith',
        filename: '03-Scan.pdf',
        pages: [
          { pageId: body.pages[2]!.pageId, rotation: 90 },
          { pageId: body.pages[0]!.pageId, rotation: 0 },
        ],
      },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().document.filename).toBe('03-Scan.pdf');

    const pdfPath = path.join(
      harness.rootPath,
      '2026 Grievances',
      'Step 1',
      '2026-041 - J. Smith',
      '03-Scan.pdf',
    );
    const bytes = fs.readFileSync(pdfPath);
    expect(await pdfPageCount(bytes)).toBe(2);
    const rotated = await pdfPageSize(bytes, 0);
    expect(rotated.width).toBeGreaterThan(rotated.height);

    const gone = await harness.app.inject({ method: 'GET', url: body.pages[0]!.previewUrl });
    expect(gone.statusCode).toBe(404);
  });
});
