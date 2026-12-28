import { describe, expect, it } from 'vitest';
import { InvalidNameError, PathTraversalError } from '../src/errors.js';
import { resolveUnderRoot } from '../src/services/paths.js';
import { sanitizePdfFilename, sanitizeWindowsName } from '../src/services/sanitize.js';

describe('Windows-safe names', () => {
  it('replaces illegal Windows characters', () => {
    expect(sanitizeWindowsName('Step:1?')).toBe('Step_1_');
  });

  it('strips trailing dots and spaces', () => {
    expect(sanitizeWindowsName('Arbitration. ')).toBe('Arbitration');
  });

  it('prefixes reserved device names', () => {
    expect(sanitizeWindowsName('CON')).toBe('_CON');
    expect(sanitizeWindowsName('com1')).toBe('_com1');
  });

  it('rejects parent-directory segments and separators', () => {
    expect(() => sanitizeWindowsName('..')).toThrow(InvalidNameError);
    expect(() => sanitizeWindowsName('foo/bar')).toThrow(InvalidNameError);
    expect(() => sanitizeWindowsName('foo\\bar')).toThrow(InvalidNameError);
  });

  it('forces a PDF extension for documents', () => {
    expect(sanitizePdfFilename('01-Initial-Grievance')).toBe('01-Initial-Grievance.pdf');
    expect(sanitizePdfFilename('response.PDF')).toBe('response.PDF');
  });
});

describe('path traversal protection', () => {
  const root = '/tmp/gfs-root-example';

  it('resolves nested grievance paths under the root', () => {
    expect(resolveUnderRoot(root, '2026 Grievances', 'Step 1', 'Smith')).toContain('Smith');
  });

  it('rejects parent traversal', () => {
    expect(() => resolveUnderRoot(root, '..', 'Windows')).toThrow(PathTraversalError);
    expect(() => resolveUnderRoot(root, 'Cabinet', '..', '..', 'etc')).toThrow(PathTraversalError);
  });
});
