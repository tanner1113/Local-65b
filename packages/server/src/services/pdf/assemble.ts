import { degrees, PDFDocument } from 'pdf-lib';
import { AppError } from '../../errors.js';
import { detectBinaryKind, normalizeRotation, prepareImage } from './images.js';

export interface AssembleSource {
  bytes: Buffer;
  filename: string;
  rotation?: number;
}

export interface AssembleOptions {
  sources: AssembleSource[];
  rotations?: number[];
  enhance?: boolean;
  appendToBytes?: Buffer;
}

export async function assemblePdf(options: AssembleOptions): Promise<Buffer> {
  if (options.sources.length === 0 && !options.appendToBytes) {
    throw new AppError(400, 'MISSING_FILE', 'Attach one or more images or PDF files');
  }

  const dest = options.appendToBytes
    ? await loadPdf(options.appendToBytes, 'The existing PDF could not be opened for appending')
    : await PDFDocument.create();

  const rotations = options.rotations ?? [];
  let pageCursor = 0;

  for (let index = 0; index < options.sources.length; index += 1) {
    const source = options.sources[index];
    if (!source) continue;
    const kind = detectBinaryKind(source.bytes, source.filename);
    const fileRotation = source.rotation ?? rotations[index] ?? 0;

    if (kind === 'pdf') {
      const src = await loadPdf(source.bytes, `Could not read PDF "${source.filename}"`);
      const copied = await dest.copyPages(src, src.getPageIndices());
      for (let pageIndex = 0; pageIndex < copied.length; pageIndex += 1) {
        const page = copied[pageIndex];
        if (!page) continue;
        const rotation = normalizeRotation(
          rotations.length === options.sources.length
            ? fileRotation
            : (rotations[pageCursor] ?? fileRotation),
        );
        if (rotation !== 0) {
          const current = page.getRotation().angle;
          page.setRotation(degrees((current + rotation) % 360));
        }
        dest.addPage(page);
        pageCursor += 1;
      }
      continue;
    }

    if (kind === 'unknown') {
      throw new AppError(
        400,
        'UNSUPPORTED_FILE',
        `"${source.filename}" is not a PDF or supported image (JPEG, PNG, WebP, TIFF)`,
      );
    }

    const rotation = normalizeRotation(
      rotations.length === options.sources.length ? fileRotation : (rotations[pageCursor] ?? fileRotation),
    );
    const prepared = await prepareImage(source.bytes, {
      filename: source.filename,
      rotation,
      enhance: options.enhance,
    });
    const embedded =
      prepared.kind === 'jpeg' ? await dest.embedJpg(prepared.bytes) : await dest.embedPng(prepared.bytes);
    const page = dest.addPage([prepared.width, prepared.height]);
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: prepared.width,
      height: prepared.height,
    });
    pageCursor += 1;
  }

  const saved = await dest.save();
  return Buffer.from(saved);
}

export async function countPdfPages(bytes: Buffer): Promise<number> {
  const doc = await loadPdf(bytes, 'Could not read PDF page count');
  return doc.getPageCount();
}

export async function loadPdf(bytes: Buffer, message: string): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { ignoreEncryption: true });
  } catch {
    throw new AppError(400, 'INVALID_PDF', message);
  }
}

export async function appendPdf(existing: Buffer, addition: Buffer): Promise<Buffer> {
  return assemblePdf({
    sources: [{ bytes: addition, filename: 'append.pdf' }],
    appendToBytes: existing,
  });
}
