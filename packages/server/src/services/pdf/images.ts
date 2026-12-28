import path from 'node:path';
import sharp from 'sharp';
import { AppError } from '../../errors.js';

export const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.tif', '.tiff']);
export const PDF_EXTENSIONS = new Set(['.pdf']);
export const INBOX_EXTENSIONS = new Set([...IMAGE_EXTENSIONS, ...PDF_EXTENSIONS]);

export type EmbeddableImageKind = 'jpeg' | 'png';

export interface PreparedImage {
  bytes: Buffer;
  kind: EmbeddableImageKind;
  width: number;
  height: number;
}

export function extensionOf(filename: string): string {
  return path.extname(filename).toLowerCase();
}

export function isPdfFilename(filename: string): boolean {
  return PDF_EXTENSIONS.has(extensionOf(filename));
}

export function isImageFilename(filename: string): boolean {
  return IMAGE_EXTENSIONS.has(extensionOf(filename));
}

export function isInboxFilename(filename: string): boolean {
  return INBOX_EXTENSIONS.has(extensionOf(filename));
}

export function mimeFromFilename(filename: string): string {
  switch (extensionOf(filename)) {
    case '.pdf':
      return 'application/pdf';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.tif':
    case '.tiff':
      return 'image/tiff';
    default:
      return 'application/octet-stream';
  }
}

export function detectBinaryKind(bytes: Buffer, filename = ''): 'pdf' | 'jpeg' | 'png' | 'webp' | 'tiff' | 'unknown' {
  if (bytes.length >= 5 && bytes.subarray(0, 5).toString('latin1') === '%PDF-') {
    return 'pdf';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'png';
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
    bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'webp';
  }
  if (
    bytes.length >= 4 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a))
  ) {
    return 'tiff';
  }
  if (isPdfFilename(filename)) return 'pdf';
  const ext = extensionOf(filename);
  if (ext === '.jpg' || ext === '.jpeg') return 'jpeg';
  if (ext === '.png') return 'png';
  if (ext === '.webp') return 'webp';
  if (ext === '.tif' || ext === '.tiff') return 'tiff';
  return 'unknown';
}

export function normalizeRotation(value: unknown): 0 | 90 | 180 | 270 {
  const numeric = typeof value === 'string' ? Number(value) : value;
  if (numeric === 90 || numeric === 180 || numeric === 270 || numeric === 0) {
    return numeric;
  }
  if (numeric === undefined || numeric === null || numeric === '') {
    return 0;
  }
  throw new AppError(400, 'INVALID_ROTATION', 'Rotation must be 0, 90, 180, or 270 degrees');
}

export async function prepareImage(
  bytes: Buffer,
  options: { filename?: string; rotation?: number; enhance?: boolean } = {},
): Promise<PreparedImage> {
  const kind = detectBinaryKind(bytes, options.filename ?? '');
  if (kind === 'pdf' || kind === 'unknown') {
    throw new AppError(400, 'UNSUPPORTED_IMAGE', 'File is not a supported image (JPEG, PNG, WebP, or TIFF)');
  }

  const rotation = normalizeRotation(options.rotation ?? 0);
  let pipeline = sharp(bytes, { failOn: 'none', animated: false }).rotate();
  if (rotation !== 0) {
    pipeline = pipeline.rotate(rotation);
  }
  if (options.enhance) {
    pipeline = pipeline.normalize().sharpen({ sigma: 0.8 }).linear(1.08, -8);
  }

  const preferJpeg = kind === 'jpeg' && !options.enhance;
  const output = preferJpeg
    ? await pipeline.jpeg({ quality: 90, mozjpeg: true }).toBuffer({ resolveWithObject: true })
    : await pipeline.png({ compressionLevel: 8 }).toBuffer({ resolveWithObject: true });

  return {
    bytes: output.data,
    kind: preferJpeg ? 'jpeg' : 'png',
    width: output.info.width,
    height: output.info.height,
  };
}

export async function imageToPdfPageImage(
  bytes: Buffer,
  options: { filename?: string; rotation?: number; enhance?: boolean } = {},
): Promise<PreparedImage> {
  return prepareImage(bytes, options);
}
