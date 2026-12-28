import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { assemblePdf, countPdfPages } from '../src/services/pdf/assemble.js';
import { createHarness, destroyHarness, type TestHarness } from './helpers.js';
import { makeImage, makePdf, multipartForm, pdfPageCount, pdfPageSize, pdfText } from './scan-helpers.js';

describe('PDF engine assembly, rotation, append, and packets', () => {
  let harness: TestHarness;

  beforeEach(async () => {
    harness = await createHarness();
    harness.ctx.storage.createCabinet('2026 Grievances');
    harness.ctx.storage.createDrawer('2026 Grievances', 'Step 1');
    harness.ctx.storage.createFile('2026 Grievances', 'Step 1', '2026-041 - J. Smith');
  });

  afterEach(async () => {
    await destroyHarness(harness);
  });

  it('assembles rotated PNG/JPEG/WebP pages into a multi-page PDF', async () => {
    const png = await makeImage('png', { width: 80, height: 40 });
    const jpeg = await makeImage('jpeg', { width: 60, height: 30, color: '#2255aa' });
    const webp = await makeImage('webp', { width: 50, height: 25, color: '#228833' });

    const pdf = await assemblePdf({
      sources: [
        { bytes: png, filename: 'page-1.png' },
        { bytes: jpeg, filename: 'page-2.jpg' },
        { bytes: webp, filename: 'page-3.webp' },
      ],
      rotations: [90, 0, 180],
    });

    expect(await pdfPageCount(pdf)).toBe(3);
    const first = await pdfPageSize(pdf, 0);
    expect(first.width).toBe(40);
    expect(first.height).toBe(80);
  });

  it('creates a grievance PDF from uploaded images, rotates pages, and appends later', async () => {
    const first = await makeImage('png', { width: 90, height: 50 });
    const second = await makeImage('jpeg', { width: 70, height: 35 });
    const createdForm = multipartForm(
      {
        cabinet: '2026 Grievances',
        drawer: 'Step 1',
        file: '2026-041 - J. Smith',
        filename: '01-Initial-Grievance.pdf',
        rotations: JSON.stringify([90, 0]),
        enhance: 'true',
      },
      [
        { filename: 'page-1.png', contentType: 'image/png', bytes: first },
        { filename: 'page-2.jpg', contentType: 'image/jpeg', bytes: second },
      ],
    );

    const created = await harness.app.inject({
      method: 'POST',
      url: '/api/pdf/from-images',
      headers: createdForm.headers,
      payload: createdForm.payload,
    });
    expect(created.statusCode).toBe(200);
    expect(created.json().document.filename).toBe('01-Initial-Grievance.pdf');

    const savedPath = path.join(
      harness.rootPath,
      '2026 Grievances',
      'Step 1',
      '2026-041 - J. Smith',
      '01-Initial-Grievance.pdf',
    );
    const saved = fs.readFileSync(savedPath);
    expect(await pdfPageCount(saved)).toBe(2);
    const rotated = await pdfPageSize(saved, 0);
    expect(rotated.width).toBe(50);
    expect(rotated.height).toBe(90);

    const extra = await makeImage('png', { width: 40, height: 40, color: '#111111' });
    const appendForm = multipartForm(
      {
        cabinet: '2026 Grievances',
        drawer: 'Step 1',
        file: '2026-041 - J. Smith',
        filename: '01-Initial-Grievance.pdf',
        appendToFilename: '01-Initial-Grievance.pdf',
      },
      [{ filename: 'page-3.png', contentType: 'image/png', bytes: extra }],
    );
    const appended = await harness.app.inject({
      method: 'POST',
      url: '/api/pdf/from-images',
      headers: appendForm.headers,
      payload: appendForm.payload,
    });
    expect(appended.statusCode).toBe(200);
    expect(await pdfPageCount(fs.readFileSync(savedPath))).toBe(3);
  });

  it('saves an assembled phone scan into the Copier Inbox when sendToInbox is true', async () => {
    const inboxPath = path.join(harness.tempDir, 'inbox');
    fs.mkdirSync(inboxPath, { recursive: true });
    await harness.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { copierInboxPath: inboxPath },
    });

    const page = await makeImage('png');
    const form = multipartForm(
      { filename: 'phone-scan.pdf', sendToInbox: 'true' },
      [{ filename: 'phone.png', contentType: 'image/png', bytes: page }],
    );
    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/pdf/from-images',
      headers: form.headers,
      payload: form.payload,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().inboxItem.filename).toBe('phone-scan.pdf');
    expect(fs.existsSync(path.join(inboxPath, 'phone-scan.pdf'))).toBe(true);
    expect(await countPdfPages(fs.readFileSync(path.join(inboxPath, 'phone-scan.pdf')))).toBe(1);
  });

  it('exports a grievance packet with a cover sheet and merged documents', async () => {
    const storage = harness.ctx.storage;
    storage.saveMetadata('2026 Grievances', 'Step 1', '2026-041 - J. Smith', {
      grievanceNumber: '2026-041',
      grievantName: 'J. Smith',
      dateFiled: '2026-03-12',
      department: 'Maintenance',
      contractArticle: 'Article 8',
      status: 'Step 1',
      notes: 'Overtime bypass on Saturday crew.',
    });
    storage.saveDocument(
      '2026 Grievances',
      'Step 1',
      '2026-041 - J. Smith',
      '01-Initial-Grievance.pdf',
      await makePdf('Initial grievance', 2),
    );
    storage.saveDocument(
      '2026 Grievances',
      'Step 1',
      '2026-041 - J. Smith',
      '02-Company-Response.pdf',
      await makePdf('Company response', 1),
    );

    const packet = await harness.app.inject({
      method: 'POST',
      url: '/api/pdf/packet',
      payload: {
        cabinet: '2026 Grievances',
        drawer: 'Step 1',
        file: '2026-041 - J. Smith',
      },
    });
    expect(packet.statusCode).toBe(200);
    expect(packet.headers['content-type']).toContain('application/pdf');
    expect(String(packet.headers['content-disposition'])).toContain('2026-041 - J. Smith-packet.pdf');

    const bytes = packet.rawPayload;
    expect(await pdfPageCount(bytes)).toBe(4);
    const text = await pdfText(bytes);
    expect(text).toContain('Grievance Packet');
    expect(text).toContain('2026-041');
    expect(text).toContain('J. Smith');
    expect(text).toContain('Article 8');
    expect(text).toContain('01-Initial-Grievance.pdf');
    expect(text).toContain('2 pages');
    expect(text).toContain('Initial grievance page 1');
    expect(text).toContain('Company response page 1');
  });
});
