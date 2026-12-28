import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { inboxIdFromFilename } from '../src/services/inbox/ids.js';
import { createHarness, destroyHarness, type TestHarness } from './helpers.js';
import { makeImage, makePdf, pdfPageCount, waitFor } from './scan-helpers.js';

describe('Copier Inbox watch, preview, file, and delete', () => {
  let harness: TestHarness;
  let inboxPath: string;

  beforeEach(async () => {
    harness = await createHarness();
    inboxPath = path.join(harness.tempDir, 'inbox');
    fs.mkdirSync(inboxPath, { recursive: true });
    const settings = await harness.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { copierInboxPath: inboxPath },
    });
    expect(settings.statusCode).toBe(200);
    harness.ctx.storage.createCabinet('2026 Grievances');
    harness.ctx.storage.createDrawer('2026 Grievances', 'Step 1');
    harness.ctx.storage.createFile('2026 Grievances', 'Step 1', '2026-041 - J. Smith');
  });

  afterEach(async () => {
    await destroyHarness(harness);
  });

  it('lists watched inbox files, previews them, files into a cabinet, and deletes leftovers', async () => {
    const pdf = await makePdf('Copier drop', 1);
    const png = await makeImage('png', { width: 64, height: 48 });
    fs.writeFileSync(path.join(inboxPath, 'copier-drop.pdf'), pdf);
    fs.writeFileSync(path.join(inboxPath, 'phone-page.png'), png);

    const listed = await waitFor(
      async () => (await harness.app.inject({ method: 'GET', url: '/api/inbox' })).json(),
      (body: { items: Array<{ filename: string }>; watching: boolean; inboxPath: string | null }) =>
        body.items.length === 2 && body.watching === true && Boolean(body.inboxPath),
    );
    expect(listed.items.map((item: { filename: string }) => item.filename).sort()).toEqual([
      'copier-drop.pdf',
      'phone-page.png',
    ]);

    const pdfId = inboxIdFromFilename('copier-drop.pdf');
    const preview = await harness.app.inject({ method: 'GET', url: `/api/inbox/${pdfId}/preview` });
    expect(preview.statusCode).toBe(200);
    expect(preview.headers['content-type']).toContain('application/pdf');
    expect(preview.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');

    const filedPdf = await harness.app.inject({
      method: 'POST',
      url: `/api/inbox/${pdfId}/file`,
      payload: {
        cabinet: '2026 Grievances',
        drawer: 'Step 1',
        file: '2026-041 - J. Smith',
        filename: '01-Initial-Grievance.pdf',
      },
    });
    expect(filedPdf.statusCode).toBe(200);
    expect(filedPdf.json().document.filename).toBe('01-Initial-Grievance.pdf');
    expect(fs.existsSync(path.join(inboxPath, 'copier-drop.pdf'))).toBe(false);
    expect(
      fs.existsSync(
        path.join(harness.rootPath, '2026 Grievances', 'Step 1', '2026-041 - J. Smith', '01-Initial-Grievance.pdf'),
      ),
    ).toBe(true);

    const pngId = inboxIdFromFilename('phone-page.png');
    const filedImage = await harness.app.inject({
      method: 'POST',
      url: `/api/inbox/${pngId}/file`,
      payload: {
        cabinet: '2026 Grievances',
        drawer: 'Step 1',
        file: '2026-041 - J. Smith',
        filename: '02-Photo.pdf',
      },
    });
    expect(filedImage.statusCode).toBe(200);
    const converted = fs.readFileSync(
      path.join(harness.rootPath, '2026 Grievances', 'Step 1', '2026-041 - J. Smith', '02-Photo.pdf'),
    );
    expect(await pdfPageCount(converted)).toBe(1);

    fs.writeFileSync(path.join(inboxPath, 'unwanted.pdf'), await makePdf('trash me'));
    const unwantedId = inboxIdFromFilename('unwanted.pdf');
    const deleted = await harness.app.inject({ method: 'DELETE', url: `/api/inbox/${unwantedId}` });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toEqual({ ok: true });
    expect(fs.existsSync(path.join(inboxPath, 'unwanted.pdf'))).toBe(false);

    const trash = await harness.app.inject({ method: 'GET', url: '/api/trash' });
    expect(trash.json().some((item: { name: string }) => item.name === 'unwanted.pdf')).toBe(true);

    const empty = await harness.app.inject({ method: 'GET', url: '/api/inbox' });
    expect(empty.json().items).toHaveLength(0);
  });

  it('rebinds the watcher when copierInboxPath changes', async () => {
    const nextInbox = path.join(harness.tempDir, 'inbox-two');
    fs.mkdirSync(nextInbox, { recursive: true });
    fs.writeFileSync(path.join(nextInbox, 'moved.pdf'), await makePdf('moved'));

    const updated = await harness.app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { copierInboxPath: nextInbox },
    });
    expect(updated.statusCode).toBe(200);

    const listed = await waitFor(
      async () => (await harness.app.inject({ method: 'GET', url: '/api/inbox' })).json(),
      (body: { inboxPath: string | null; items: Array<{ filename: string }> }) =>
        body.inboxPath === nextInbox && body.items.some((item) => item.filename === 'moved.pdf'),
    );
    expect(listed.items).toHaveLength(1);
  });
});
