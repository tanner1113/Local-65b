import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHarness, destroyHarness, pdfBytes, type TestHarness } from './helpers.js';

describe('real-folder storage, sidecars, trash, and search', () => {
  let harness: TestHarness;

  beforeEach(async () => {
    harness = await createHarness();
  });

  afterEach(async () => {
    await destroyHarness(harness);
  });

  it('creates Cabinet / Drawer / File folders on disk', () => {
    const storage = harness.ctx.storage;
    storage.createCabinet('2026 Grievances');
    storage.createDrawer('2026 Grievances', 'Step 1');
    storage.createFile('2026 Grievances', 'Step 1', '2026-041 - J. Smith - Overtime Bypass');

    const fileDir = path.join(
      harness.rootPath,
      '2026 Grievances',
      'Step 1',
      '2026-041 - J. Smith - Overtime Bypass',
    );
    expect(fs.existsSync(fileDir)).toBe(true);
    expect(storage.listCabinets()).toHaveLength(1);
    expect(storage.listDrawers('2026 Grievances')[0]?.name).toBe('Step 1');
    expect(storage.listFiles('2026 Grievances', 'Step 1')).toHaveLength(1);
  });

  it('round-trips grievance.json sidecar metadata', () => {
    const storage = harness.ctx.storage;
    storage.createCabinet('2026 Grievances');
    storage.createDrawer('2026 Grievances', 'Maintenance');
    storage.createFile('2026 Grievances', 'Maintenance', 'Smith Overtime');

    const saved = storage.saveMetadata('2026 Grievances', 'Maintenance', 'Smith Overtime', {
      grievanceNumber: '2026-041',
      grievantName: 'J. Smith',
      dateFiled: '2026-03-12',
      department: 'Maintenance',
      contractArticle: 'Article 8',
      status: 'Step 1',
      notes: 'Overtime bypass on Saturday crew.',
    });

    const sidecar = path.join(
      harness.rootPath,
      '2026 Grievances',
      'Maintenance',
      'Smith Overtime',
      'grievance.json',
    );
    expect(JSON.parse(fs.readFileSync(sidecar, 'utf8'))).toEqual(saved);
    expect(storage.getMetadata('2026 Grievances', 'Maintenance', 'Smith Overtime')).toEqual(saved);
  });

  it('moves items to Safe Trash, restores with collision rename, and permanently deletes', () => {
    const storage = harness.ctx.storage;
    storage.createCabinet('Safety');
    storage.createDrawer('Safety', 'Mill');
    storage.createFile('Safety', 'Mill', 'Near Miss');
    storage.saveDocument('Safety', 'Mill', 'Near Miss', 'photo-log.pdf', pdfBytes('log'));

    const trashedDoc = storage.trashDocument('Safety', 'Mill', 'Near Miss', 'photo-log.pdf');
    expect(fs.existsSync(path.join(harness.rootPath, 'Safety', 'Mill', 'Near Miss', 'photo-log.pdf'))).toBe(false);
    expect(storage.listTrash().map((item) => item.id)).toContain(trashedDoc.id);

    storage.saveDocument('Safety', 'Mill', 'Near Miss', 'photo-log.pdf', pdfBytes('replacement'));
    const restored = storage.restoreTrash(trashedDoc.id);
    expect(restored.restoredRelativePath).toBe('Safety/Mill/Near Miss/photo-log (restored).pdf');
    expect(fs.existsSync(path.join(harness.rootPath, 'Safety', 'Mill', 'Near Miss', 'photo-log (restored).pdf'))).toBe(
      true,
    );

    const trashedFile = storage.trashFile('Safety', 'Mill', 'Near Miss');
    expect(storage.listFiles('Safety', 'Mill')).toHaveLength(0);
    storage.restoreTrash(trashedFile.id);
    expect(storage.getFile('Safety', 'Mill', 'Near Miss').name).toBe('Near Miss');

    const again = storage.trashFile('Safety', 'Mill', 'Near Miss');
    storage.permanentlyDeleteTrash(again.id);
    expect(storage.listTrash()).toHaveLength(0);
    expect(fs.existsSync(path.join(harness.rootPath, '.gfs-trash', again.id))).toBe(false);
  });

  it('indexes OCR text and returns highlighted FTS5 snippets', () => {
    const storage = harness.ctx.storage;
    storage.createCabinet('Arbitration');
    storage.createDrawer('Arbitration', 'Casting');
    storage.createFile('Arbitration', 'Casting', 'Badge 4412');
    storage.saveMetadata('Arbitration', 'Casting', 'Badge 4412', {
      grievantName: 'Riley Chen',
      grievanceNumber: '2026-088',
      status: 'Arbitration',
    });
    const doc = storage.saveDocument('Arbitration', 'Casting', 'Badge 4412', 'hearing.pdf', pdfBytes('hearing'));
    storage.updateDocumentOcrText(doc.relativePath, 'The supervisor skipped the overtime equalization list.');

    const hits = storage.search({ q: 'equalization' });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.snippet).toContain('<mark>');
    expect(hits.some((hit) => hit.document === 'hearing.pdf')).toBe(true);

    const filtered = storage.search({ q: 'Riley', cabinet: 'Arbitration', status: 'Arbitration' });
    expect(filtered.some((hit) => hit.file === 'Badge 4412')).toBe(true);
    expect(storage.search({ q: 'Riley', cabinet: 'Missing' })).toHaveLength(0);
  });

  it('rebuilds the FTS index entirely from real folders', () => {
    const storage = harness.ctx.storage;
    const cabinetDir = path.join(harness.rootPath, 'Copied Cabinet');
    const drawerDir = path.join(cabinetDir, 'Copied Drawer');
    const fileDir = path.join(drawerDir, 'Copied File');
    fs.mkdirSync(fileDir, { recursive: true });
    fs.writeFileSync(
      path.join(fileDir, 'grievance.json'),
      JSON.stringify({ grievantName: 'Morgan Hale', status: 'Open', notes: 'Copied from USB backup' }, null, 2),
    );
    fs.writeFileSync(path.join(fileDir, '01-scan.pdf'), pdfBytes('copied'));

    const counts = storage.rebuildIndexFromDisk();
    expect(counts).toEqual({ cabinets: 1, drawers: 1, files: 1, documents: 1 });
    expect(storage.search({ q: 'Morgan' }).some((hit) => hit.file === 'Copied File')).toBe(true);
    expect(storage.search({ q: 'Copied' }).length).toBeGreaterThan(0);
  });
});
