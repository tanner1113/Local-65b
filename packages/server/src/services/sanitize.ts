import { InvalidNameError } from '../errors.js';

const WINDOWS_RESERVED = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)/i;
const INVALID_CHARS = /[<>:"/\\|?*\u0000-\u001F]/g;

export function sanitizeWindowsName(input: string, options?: { allowPdfExtension?: boolean }): string {
  if (typeof input !== 'string') {
    throw new InvalidNameError('Name must be text');
  }

  let name = input.normalize('NFC').trim();
  if (!name) {
    throw new InvalidNameError('Name cannot be empty');
  }

  if (name.includes('..') || name.includes('/') || name.includes('\\') || name.includes('\0')) {
    throw new InvalidNameError('Name cannot contain path separators or parent-directory segments');
  }

  name = name.replace(INVALID_CHARS, '_');
  name = name.replace(/[. ]+$/g, '');
  name = name.replace(/^[. ]+/g, '');

  if (!name || name === '.' || name === '..') {
    throw new InvalidNameError('Name is not usable after Windows sanitization');
  }

  if (WINDOWS_RESERVED.test(name)) {
    name = `_${name}`;
  }

  if (name.length > 180) {
    const extension = options?.allowPdfExtension && name.toLowerCase().endsWith('.pdf') ? name.slice(-4) : '';
    if (extension) {
      name = `${name.slice(0, 180 - extension.length)}${extension}`;
    } else {
      name = name.slice(0, 180);
    }
  }

  if (options?.allowPdfExtension && !name.toLowerCase().endsWith('.pdf')) {
    name = `${name}.pdf`;
  }

  return name;
}

export function sanitizePdfFilename(input: string): string {
  const sanitized = sanitizeWindowsName(input, { allowPdfExtension: true });
  if (!sanitized.toLowerCase().endsWith('.pdf')) {
    throw new InvalidNameError('Documents must be PDF files');
  }
  return sanitized;
}

export function assertSafeSegment(segment: string): void {
  if (!segment || segment === '.' || segment === '..') {
    throw new InvalidNameError('Invalid path segment');
  }
  if (segment.includes('/') || segment.includes('\\') || segment.includes('\0') || segment.includes('..')) {
    throw new InvalidNameError('Path segment contains illegal characters');
  }
}
