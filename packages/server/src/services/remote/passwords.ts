import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 32;
const DUMMY_SALT = '0'.repeat(32);
const DUMMY_HASH = scryptSync('gfs-dummy-password', DUMMY_SALT, KEY_LENGTH);

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, KEY_LENGTH).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function parseScryptHash(stored: string | null | undefined): { salt: string; hash: Buffer } | null {
  if (!stored) {
    return null;
  }
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt' || !parts[1] || !parts[2]) {
    return null;
  }
  if (!/^[0-9a-f]+$/i.test(parts[1]) || !/^[0-9a-f]+$/i.test(parts[2]) || parts[2].length !== KEY_LENGTH * 2) {
    return null;
  }
  return { salt: parts[1], hash: Buffer.from(parts[2], 'hex') };
}

/**
 * Verify a password against the core `scrypt:<salt>:<hash>` format.
 * Always runs scrypt so a missing hash does not return faster than a wrong password.
 */
export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  const parsed = parseScryptHash(stored);
  const salt = parsed?.salt ?? DUMMY_SALT;
  const expected = parsed?.hash ?? DUMMY_HASH;
  const actual = scryptSync(password, salt, expected.length);
  const matches = actual.length === expected.length && timingSafeEqual(actual, expected);
  return Boolean(parsed) && matches;
}
