import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { extractPdfContent } from '../src/services/ocr/extract.js';
import { MOCK_OCR_TEXT } from '../src/services/ocr/engine.js';
import { createHarness, destroyHarness, type TestHarness } from './helpers.js';
import { assemblePdf } from '../src/services/pdf/assemble.js';
import { makeImage, makePdf, waitFor } from './scan-helpers.js';

describe('background OCR queue and FTS5 indexing', () => {
  let harness: TestHarness;

  beforeEach(async () => {
    process.env.GFS_MOCK_OCR = '1';
    harness = await createHarness();
    harness.ctx.storage.createCabinet('2026 Grievances');
    harness.ctx.storage.createDrawer('2026 Grievances', 'Step 1');
    harness.ctx.storage.createFile('2026 Grievances', 'Step 1', '2026-041 - J. Smith');
  });

  afterEach(async () => {
    await destroyHarness(harness);
  });

  it('extracts embedded PDF text without invoking image OCR', async () => {
    const bytes = await makePdf('Grievant J. Smith requests overtime equalization');
    const extracted = await extractPdfContent(bytes);
    expect(extracted.usedEmbeddedText).toBe(true);
    expect(extracted.text).toContain('overtime equalization');
  });

  it('indexes embedded PDF text into SQLite FTS5 through the OCR queue', async () => {
    const relativePath = '2026 Grievances/Step 1/2026-041 - J. Smith/hearing.pdf';
    harness.ctx.storage.saveDocument(
      '2026 Grievances',
      'Step 1',
      '2026-041 - J. Smith',
      'hearing.pdf',
      await makePdf('Supervisor skipped the overtime equalization list'),
    );

    await waitFor(
      async () => (await harness.app.inject({ method: 'GET', url: '/api/ocr/status' })).json(),
      (status: { pendingCount: number; processedCount: number }) =>
        status.pendingCount === 0 && status.processedCount >= 1,
    );

    const search = await harness.app.inject({ method: 'GET', url: '/api/search?q=equalization' });
    expect(search.statusCode).toBe(200);
    expect(search.json().hits.some((hit: { document: string | null }) => hit.document === 'hearing.pdf')).toBe(true);

    const docs = harness.ctx.storage.listDocuments('2026 Grievances', 'Step 1', '2026-041 - J. Smith');
    expect(docs.find((doc) => doc.relativePath === relativePath)?.hasOcrText).toBe(true);
  });

  it('runs mock OCR for image-only PDFs and supports POST /api/ocr/run', async () => {
    const imagePdf = await assemblePdf({
      sources: [{ bytes: await makeImage('png', { width: 120, height: 80 }), filename: 'scan.png' }],
    });
    harness.ctx.storage.saveDocument(
      '2026 Grievances',
      'Step 1',
      '2026-041 - J. Smith',
      'image-only.pdf',
      imagePdf,
    );

    const run = await harness.app.inject({ method: 'POST', url: '/api/ocr/run' });
    expect(run.statusCode).toBe(200);
    expect(run.json().started).toBe(true);

    await waitFor(
      async () => (await harness.app.inject({ method: 'GET', url: '/api/ocr/status' })).json(),
      (status: { pendingCount: number }) => status.pendingCount === 0,
    );

    const search = await harness.app.inject({
      method: 'GET',
      url: `/api/search?q=${encodeURIComponent('LOCAL65B MOCK OCR')}`,
    });
    expect(search.json().hits.some((hit: { document: string | null }) => hit.document === 'image-only.pdf')).toBe(true);
    expect(MOCK_OCR_TEXT).toContain('LOCAL65B MOCK OCR');
  });
});
