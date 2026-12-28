import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import sharp from 'sharp';

export async function makePdf(label: string, pages = 1): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i += 1) {
    const page = doc.addPage([612, 792]);
    page.drawText(`${label} page ${i + 1}`, {
      x: 72,
      y: 700,
      size: 18,
      font,
      color: rgb(0, 0, 0),
    });
  }
  return Buffer.from(await doc.save());
}

export async function makeImage(
  format: 'png' | 'jpeg' | 'webp',
  options: { width?: number; height?: number; color?: string } = {},
): Promise<Buffer> {
  const width = options.width ?? 80;
  const height = options.height ?? 40;
  const color = options.color ?? '#cc3344';
  const image = sharp({
    create: { width, height, channels: 3, background: color },
  });
  if (format === 'jpeg') return image.jpeg().toBuffer();
  if (format === 'webp') return image.webp().toBuffer();
  return image.png().toBuffer();
}

export function multipartForm(
  fields: Record<string, string>,
  files: Array<{ field?: string; filename: string; contentType: string; bytes: Buffer }>,
): { payload: Buffer; headers: Record<string, string> } {
  const boundary = '----gfsScanBoundary9c1e';
  const chunks: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }
  for (const file of files) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.field ?? 'files'}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`,
      ),
    );
    chunks.push(file.bytes);
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(chunks),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

export async function waitFor<T>(
  fn: () => Promise<T> | T,
  predicate: (value: T) => boolean,
  timeoutMs = 4000,
): Promise<T> {
  const start = Date.now();
  let last: T | undefined;
  while (Date.now() - start < timeoutMs) {
    last = await fn();
    if (predicate(last)) return last;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for condition. Last value: ${JSON.stringify(last)}`);
}

export async function pdfPageCount(bytes: Buffer): Promise<number> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPageCount();
}

export async function pdfPageSize(bytes: Buffer, index = 0): Promise<{ width: number; height: number; rotation: number }> {
  const doc = await PDFDocument.load(bytes);
  const page = doc.getPage(index);
  const { width, height } = page.getSize();
  return { width, height, rotation: page.getRotation().angle };
}

export async function pdfText(bytes: Buffer): Promise<string> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({ data: Uint8Array.from(bytes), verbosity: 0 });
  try {
    const pdf = await task.promise;
    const parts: string[] = [];
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      parts.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
    }
    return parts.join('\n');
  } finally {
    await task.destroy();
  }
}
