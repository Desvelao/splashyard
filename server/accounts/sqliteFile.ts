/**
 * The encrypted file itself: its password, copies of it, and putting a copy in its place. What is
 * in an existing file is never given up: if it cannot be opened, that is an error and no reason
 * for a new one.
 */
import { randomBytes } from 'node:crypto';
import { chmod, chown, copyFile, mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
// SQLite with encryption, and the interface of better-sqlite3.
import Database from 'libsql';

export interface SqliteFile {
  file: string;
  /** As the installation sets it. */
  password?: string;
  /** The one from before, to change it. */
  before?: string;
  /** Where the server keeps a password that it has made itself. */
  passwordFile: string;
}

const codeOf = (error: unknown) => (error as { code?: string }).code;
/** The types of the library leave out what they do not share with the real better-sqlite3. */
export const connect = (file: string, password: string) => new Database(file, { encryptionCipher: 'aes256cbc', encryptionKey: password } as object);
const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;
const sizeOf = (file: string) => stat(file).then(({ size }) => size, (error) => (codeOf(error) === 'ENOENT' ? 0 : Promise.reject(error)));

/**
 * Runs SQL without wanting an answer. Only `exec` is used here: a statement of its own would keep
 * the file open after `close`, until its memory is cleared, and the password could not be changed.
 */
function run(file: string, password: string, ...statements: string[]): void {
  const database = connect(file, password);
  try {
    database.exec('PRAGMA busy_timeout = 10000');
    for (const statement of statements) database.exec(statement);
  } finally {
    database.close();
  }
}

/** Whether this is the password. Anything else that is wrong with the file is an error. */
function opens(file: string, password: string): boolean {
  try {
    run(file, password, 'SELECT count(*) FROM sqlite_master');
    return true;
  } catch (error) {
    if (codeOf(error) === 'SQLITE_NOTADB') return false;
    throw error;
  }
}

async function mustBeEncrypted(file: string): Promise<void> {
  const handle = await open(file);
  try {
    const { buffer } = await handle.read(Buffer.alloc(15), 0, 15, 0);
    if (buffer.toString('latin1') === 'SQLite format 3') throw new Error(`The database ${file} is not encrypted, so it is not one of this game`);
  } finally {
    await handle.close();
  }
}

const made = (passwordFile: string): Promise<string | undefined> =>
  readFile(passwordFile, 'utf8').then((text) => text.trim() || undefined, (error) => (codeOf(error) === 'ENOENT' ? undefined : Promise.reject(error)));

/** Where a password that the server had made stays after another one is chosen: backups made with it still need it. */
const retired = (passwordFile: string): string => `${passwordFile}.before`;

/** Makes the file if there is none, and changes its password if another one is wanted. Returns the one that counts. */
export async function prepareFile({ file, password, before, passwordFile }: SqliteFile): Promise<string> {
  const own = await made(passwordFile);
  if ((await sizeOf(file)) === 0) {
    let first = password ?? own;
    if (!first) {
      first = randomBytes(24).toString('base64url');
      await mkdir(dirname(passwordFile), { recursive: true });
      try {
        await writeFile(passwordFile, `${first}\n`, { mode: 0o600, flag: 'wx' });
        console.log(`Made a password for the database: ${passwordFile}. Keep a copy: without it nobody can read the database`);
      } catch (error) {
        // Another server was faster.
        if (codeOf(error) !== 'EEXIST') throw error;
        first = (await made(passwordFile))!;
      }
    }
    await mkdir(dirname(file), { recursive: true });
    // Readable only for its owner; SQLite gives its other files the same rights.
    await writeFile(file, '', { mode: 0o600, flag: 'a' });
    console.log(`New database: ${file}`);
    return first;
  }
  await mustBeEncrypted(file);
  const wanted = password ?? own;
  if (!wanted) throw new Error(`The database ${file} needs its password: set DATABASE_PASSWORD, or put back ${passwordFile}`);
  if (opens(file, wanted)) return wanted;
  // The retired one opens a backup of that time which has just been brought back.
  const former = [before, own, await made(retired(passwordFile))].find((other) => other && other !== wanted && opens(file, other));
  if (!former) throw new Error(`The password for the database ${file} is wrong. If you have changed DATABASE_PASSWORD, set DATABASE_PASSWORD_BEFORE to the one from before`);
  try {
    // Only possible without the second file that WAL uses, and only while nobody else has the database open.
    run(file, former, 'PRAGMA journal_mode = DELETE', `PRAGMA rekey = ${quoted(wanted)}`);
  } catch (error) {
    if (codeOf(error)?.startsWith('SQLITE_BUSY')) throw new Error('The password of the database cannot be changed while another server uses it', { cause: error });
    throw error;
  }
  if (!opens(file, wanted)) throw new Error(`The password of the database ${file} could not be changed`);
  if (former === own) await rename(passwordFile, retired(passwordFile));
  console.log('The database has a new password');
  if (former === own) console.log(`The former one is kept for the backups made with it: ${retired(passwordFile)}`);
  return wanted;
}

/** The passwords that may be meant, the one that counts first. */
async function passwords({ password, before, passwordFile }: SqliteFile): Promise<string[]> {
  return [password, await made(passwordFile), before, await made(retired(passwordFile))].filter((one) => one !== undefined && one !== '') as string[];
}

/** A whole copy with the same password, also while the game runs. */
export async function backUp(place: SqliteFile, target: string): Promise<void> {
  if ((await sizeOf(place.file)) === 0) throw new Error(`There is no database ${place.file}`);
  if (await stat(target).catch(() => null)) throw new Error(`${target} exists already`);
  const password = (await passwords(place)).find((one) => opens(place.file, one));
  if (!password) throw new Error(`The password for the database ${place.file} is wrong or missing`);
  const part = `${target}.part`;
  await rm(part, { force: true });
  try {
    await writeFile(part, '', { mode: 0o600, flag: 'wx' });
    run(place.file, password, `VACUUM INTO ${quoted(part)}`);
    if (!opens(part, password)) throw new Error('The copy cannot be read');
    await rename(part, target);
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
}

/** Puts a copy in the place of the database, and returns where the present one is kept. */
export async function restore(place: SqliteFile, source: string): Promise<string | null> {
  const { file } = place;
  if ((await sizeOf(source)) === 0) throw new Error(`There is no backup ${source}`);
  await mustBeEncrypted(source);
  // Not read where it lies: SQLite may want to write beside it.
  await mkdir(dirname(file), { recursive: true });
  const part = `${file}.part`;
  await rm(part, { force: true });
  try {
    await copyFile(source, part);
    await chmod(part, 0o600);
    const known = await passwords(place);
    const password = known.find((one) => opens(part, one));
    if (!password) throw new Error('The backup has another password. Set DATABASE_PASSWORD to that of the backup');
    const passes = (...statements: string[]) => {
      try {
        run(part, password, ...statements);
        return true;
      } catch {
        return false;
      }
    };
    // The table takes nothing but "ok", so anything else is an error.
    if (!passes("CREATE TEMP TABLE state (found text CHECK (found = 'ok'))", 'INSERT INTO state SELECT integrity_check FROM pragma_integrity_check')) throw new Error('The backup is damaged');
    if (!passes('SELECT 1 FROM accounts LIMIT 0')) throw new Error('The backup is not one of this game');
    let kept: string | null = null;
    if ((await sizeOf(file)) > 0) {
      const present = known.find((one) => opens(file, one));
      if (present) {
        try {
          // Takes in what is in the second file, and works only if nobody else has the database open.
          run(file, present, 'PRAGMA busy_timeout = 0', 'PRAGMA journal_mode = DELETE');
        } catch (error) {
          if (codeOf(error)?.startsWith('SQLITE_BUSY')) throw new Error('The server uses the database. Stop it first', { cause: error });
          throw error;
        }
      }
      kept = `${file}.before-restore-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`;
      await rename(file, kept);
      // Without its password they could not be taken in, so they stay with it.
      for (const end of ['-wal', '-shm']) await rename(file + end, kept + end).catch(() => {});
    }
    // Run by root, it still has to belong to the service.
    const { uid, gid } = await stat(dirname(file));
    if (process.getuid?.() === 0) await chown(part, uid, gid);
    await rename(part, file);
    return kept;
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
}
