import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';

/** Slow on purpose, so that a stolen database is of little use. Needs 32 MB for a moment. */
const COST = { N: 2 ** 15, r: 8, maxmem: 64 * 1024 * 1024 };
/** How many times the work is done, as OWASP asks for with this size. Stored with each hash. */
const ROUNDS = 3;
const HASH_BYTES = 32;

const derive = (secret: string, salt: Buffer, p: number): Promise<Buffer> =>
  new Promise((resolve, reject) =>
    scrypt(secret.normalize('NFKC'), salt, HASH_BYTES, { ...COST, p }, (error, key) => (error ? reject(error) : resolve(key))),
  );

/** For passwords and PINs. */
export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('base64url')}.${(await derive(secret, salt, ROUNDS)).toString('base64url')}.${ROUNDS}`;
}

export async function isSecret(secret: string, stored: string): Promise<boolean> {
  // Hashes without a number were made with one round.
  const [salt = '', key = '', rounds = '1'] = stored.split('.');
  const expected = Buffer.from(key, 'base64url');
  const actual = await derive(secret, Buffer.from(salt, 'base64url'), Number(rounds));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Whether a hash was made with less work than new ones. */
export const isOutdated = (stored: string): boolean => stored.split('.')[2] !== String(ROUNDS);

/** Takes as long as a real check, so that nobody can find out which user names exist. */
export async function pretendToCheck(secret: string): Promise<void> {
  await derive(secret, Buffer.alloc(16), ROUNDS);
}

/** For long random texts, which nobody can guess. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

export function createToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Without characters that look alike. */
const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ23456789';

/** Such as K7PW-3MRT-XH4C-9BQD. */
export function createRecoveryCode(): string {
  const group = (): string => Array.from({ length: 4 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
  return Array.from({ length: 4 }, group).join('-');
}

/** Ignores how the code was typed: small letters, spaces and dashes. */
export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
