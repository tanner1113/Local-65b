import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import sharp from 'sharp';

const MIN_EMBEDDED_TEXT = 24;
const require = createRequire(import.meta.url);

export interface PdfExtractResult {
  text: string;
  pageCount: number;
  usedEmbeddedText: boolean;
  pageImages: Buffer[];
}

export function isMockOcr(): boolean {
  return (
    process.env.GFS_MOCK_OCR === '1' ||
    process.env.VITEST === 'true' ||
    process.env.NODE_ENV === 'test'
  );
}

export async function extractPdfContent(bytes: Buffer): Promise<PdfExtractResult> {
  const pdfjsRoot = path.dirname(require.resolve('pdfjs-dist/package.json'));
  const data = Uint8Array.from(bytes);
  const loadingTask = getDocument({
    data,
    verbosity: 0,
    useSystemFonts: true,
    standardFontDataUrl: pathToFileURL(path.join(pdfjsRoot, 'standard_fonts') + path.sep).href,
    cMapUrl: pathToFileURL(path.join(pdfjsRoot, 'cmaps') + path.sep).href,
    cMapPacked: true,
  });

  try {
    const pdf = await loadingTask.promise;
    const pageTexts: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      pageTexts.push(text);
    }
    const embedded = pageTexts.join('\n').trim();
    if (embedded.replace(/\s+/g, '').length >= MIN_EMBEDDED_TEXT) {
      return {
        text: embedded,
        pageCount: pdf.numPages,
        usedEmbeddedText: true,
        pageImages: [],
      };
    }

    const pageImages: Buffer[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const images = await extractPageImages(page);
      pageImages.push(...images);
    }

    return {
      text: embedded,
      pageCount: pdf.numPages,
      usedEmbeddedText: false,
      pageImages,
    };
  } finally {
    await loadingTask.destroy();
  }
}

async function extractPageImages(page: {
  getOperatorList: () => Promise<{ fnArray: number[]; argsArray: unknown[] }>;
  objs: { get: (name: string) => Promise<unknown> | unknown };
}): Promise<Buffer[]> {
  const ops = await page.getOperatorList();
  const images: Buffer[] = [];
  for (let index = 0; index < ops.fnArray.length; index += 1) {
    const fn = ops.fnArray[index];
    if (fn !== OPS.paintImageXObject && fn !== OPS.paintInlineImageXObject && fn !== OPS.paintImageMaskXObject) {
      continue;
    }
    const args = ops.argsArray[index] as unknown[];
    const image = await resolveImage(page, args[0]);
    if (!image) continue;
    const png = await rawImageToPng(image);
    if (png) images.push(png);
  }
  return images;
}

async function resolveImage(
  page: { objs: { get: (name: string) => Promise<unknown> | unknown } },
  ref: unknown,
): Promise<RawPdfImage | null> {
  if (!ref) return null;
  if (typeof ref === 'string') {
    const value = await Promise.resolve(page.objs.get(ref));
    return asRawImage(value);
  }
  return asRawImage(ref);
}

interface RawPdfImage {
  width: number;
  height: number;
  kind?: number;
  data?: Uint8Array | Uint8ClampedArray;
}

function asRawImage(value: unknown): RawPdfImage | null {
  if (!value || typeof value !== 'object') return null;
  const image = value as RawPdfImage;
  if (!image.width || !image.height || !image.data) return null;
  return image;
}

async function rawImageToPng(image: RawPdfImage): Promise<Buffer | null> {
  const data = image.data;
  if (!data) return null;
  const pixels = image.width * image.height;
  let channels: 1 | 3 | 4 = 4;
  if (data.length === pixels) channels = 1;
  else if (data.length === pixels * 3) channels = 3;
  else if (data.length === pixels * 4) channels = 4;
  else return null;

  return sharp(Buffer.from(data), {
    raw: { width: image.width, height: image.height, channels },
  })
    .png()
    .toBuffer();
}
