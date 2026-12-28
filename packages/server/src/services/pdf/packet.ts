import fs from 'node:fs';
import type { GrievanceMetadata, PdfDocument } from '@gfs/shared';
import { PDFDocument } from 'pdf-lib';
import { AppError, NotFoundError } from '../../errors.js';
import type { StorageService } from '../storage.js';
import { countPdfPages, loadPdf } from './assemble.js';
import { buildCoverSheet, type PacketDocumentEntry } from './cover-sheet.js';

export interface PacketRequest {
  cabinet: string;
  drawer: string;
  file: string;
  filenames?: string[];
  includeCoverSheet?: boolean;
}

export async function buildGrievancePacket(
  storage: StorageService,
  request: PacketRequest,
): Promise<{ bytes: Buffer; downloadName: string }> {
  const record = storage.getFile(request.cabinet, request.drawer, request.file);
  const available = storage.listDocuments(record.cabinet, record.drawer, record.name);
  const selected = selectDocuments(available, request.filenames);
  if (selected.length === 0 && request.includeCoverSheet === false) {
    throw new AppError(400, 'EMPTY_PACKET', 'This File has no PDF documents to export');
  }

  const merged = await PDFDocument.create();
  const entries: PacketDocumentEntry[] = [];

  for (const doc of selected) {
    const abs = storage.documentAbsolutePath(doc.cabinet, doc.drawer, doc.file, doc.filename);
    const bytes = fs.readFileSync(abs);
    let pageCount = 0;
    try {
      pageCount = await countPdfPages(bytes);
      const src = await loadPdf(bytes, `Could not merge "${doc.filename}"`);
      const pages = await merged.copyPages(src, src.getPageIndices());
      for (const page of pages) {
        merged.addPage(page);
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(400, 'INVALID_PDF', `Could not merge "${doc.filename}"`);
    }
    entries.push({ filename: doc.filename, pageCount });
  }

  const includeCover = request.includeCoverSheet !== false;
  const output = await PDFDocument.create();
  if (includeCover) {
    const coverBytes = await buildCoverSheet({
      fileName: record.name,
      cabinet: record.cabinet,
      drawer: record.drawer,
      metadata: record.metadata as GrievanceMetadata,
      documents: entries,
    });
    const cover = await PDFDocument.load(coverBytes);
    const coverPages = await output.copyPages(cover, cover.getPageIndices());
    for (const page of coverPages) {
      output.addPage(page);
    }
  }
  const bodyPages = await output.copyPages(merged, merged.getPageIndices());
  for (const page of bodyPages) {
    output.addPage(page);
  }

  const saved = await output.save();
  return {
    bytes: Buffer.from(saved),
    downloadName: `${record.name}-packet.pdf`,
  };
}

function selectDocuments(available: PdfDocument[], filenames?: string[]): PdfDocument[] {
  if (!filenames || filenames.length === 0) {
    return available;
  }
  const byName = new Map(available.map((doc) => [doc.filename, doc]));
  return filenames.map((name) => {
    const doc = byName.get(name);
    if (!doc) {
      throw new NotFoundError(`Document "${name}" was not found`);
    }
    return doc;
  });
}
