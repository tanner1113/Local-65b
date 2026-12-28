import fs from 'node:fs';
import type { PdfDocument } from '@gfs/shared';
import { NotFoundError } from '../errors.js';
import { assemblePdf, appendPdf } from './pdf/assemble.js';
import { detectBinaryKind } from './pdf/images.js';
import { sanitizePdfFilename } from './sanitize.js';
import type { StorageService } from './storage.js';

export interface FilingTarget {
  cabinet: string;
  drawer: string;
  file: string;
  filename: string;
  appendToFilename?: string;
  createIfMissing?: boolean;
}

export function ensureFilingTarget(
  storage: StorageService,
  cabinet: string,
  drawer: string,
  file: string,
  createIfMissing: boolean,
): void {
  ensureCabinet(storage, cabinet, createIfMissing);
  ensureDrawer(storage, cabinet, drawer, createIfMissing);
  ensureFile(storage, cabinet, drawer, file, createIfMissing);
}

export async function fileBytesIntoStorage(
  storage: StorageService,
  target: FilingTarget,
  bytes: Buffer,
  sourceFilename: string,
): Promise<PdfDocument> {
  ensureFilingTarget(storage, target.cabinet, target.drawer, target.file, Boolean(target.createIfMissing));

  const kind = detectBinaryKind(bytes, sourceFilename);
  let pdfBytes = bytes;
  if (kind !== 'pdf') {
    pdfBytes = await assemblePdf({
      sources: [{ bytes, filename: sourceFilename }],
    });
  }

  if (target.appendToFilename) {
    const existingPath = storage.documentAbsolutePath(
      target.cabinet,
      target.drawer,
      target.file,
      target.appendToFilename,
    );
    const existing = fs.readFileSync(existingPath);
    const appended = await appendPdf(existing, pdfBytes);
    return storage.saveDocument(target.cabinet, target.drawer, target.file, target.appendToFilename, appended);
  }

  const filename = sanitizePdfFilename(target.filename || sourceFilename);
  return storage.saveDocument(target.cabinet, target.drawer, target.file, filename, pdfBytes);
}

function ensureCabinet(storage: StorageService, cabinet: string, createIfMissing: boolean): void {
  try {
    storage.getCabinet(cabinet);
  } catch (error) {
    if (createIfMissing && error instanceof NotFoundError) {
      storage.createCabinet(cabinet);
      return;
    }
    throw error;
  }
}

function ensureDrawer(storage: StorageService, cabinet: string, drawer: string, createIfMissing: boolean): void {
  try {
    storage.getDrawer(cabinet, drawer);
  } catch (error) {
    if (createIfMissing && error instanceof NotFoundError) {
      storage.createDrawer(cabinet, drawer);
      return;
    }
    throw error;
  }
}

function ensureFile(
  storage: StorageService,
  cabinet: string,
  drawer: string,
  file: string,
  createIfMissing: boolean,
): void {
  try {
    storage.getFile(cabinet, drawer, file);
  } catch (error) {
    if (createIfMissing && error instanceof NotFoundError) {
      storage.createFile(cabinet, drawer, file);
      return;
    }
    throw error;
  }
}
