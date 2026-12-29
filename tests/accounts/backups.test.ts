import { DEFAULT_WEAPON_RULES } from '../../src/weapons/weaponRules';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Accounts } from '../../server/accounts/Accounts';
import { Backups, weekOf } from '../../server/accounts/backups';
import { backUp, restore, type SqliteFile } from '../../server/accounts/sqliteFile';
import { SqliteStore } from '../../server/accounts/SqliteStore';
import { SQLITE_MIGRATIONS } from '../../server/accounts/migrations';
import { DEFAULT_LOOK } from '../../src/characters/CharacterLook';

const CONFIG = { accounts: ['regular' as const], signup: 'open' as const, guests: 'all' as const, parentalControls: true, progression: true, lockItems: true, customNames: false, weapons: DEFAULT_WEAPON_RULES };

let folder: string;
let place: SqliteFile;
const path = (...names: string[]) => join(folder, ...names);
const open = (changes: Partial<SqliteFile> = {}) => SqliteStore.open({ ...place, ...changes });
const signUp = (store: SqliteStore, user: string) => new Accounts(store, CONFIG).signUp('regular', user, 'splash splash', null, [0, 0], DEFAULT_LOOK);
const usersOf = async (store: SqliteStore) => (await store.list('', 0, 1000)).rows.map(({ user }) => user);
setFlagsFromString('--expose-gc');
const clearMemory = runInNewContext('gc') as () => void;
/** As if its program had ended: see `SqliteStore.close`. */
const end = async (store: SqliteStore): Promise<void> => {
  await store.close();
  for (let i = 0; i < 3; i++) {
    clearMemory();
    await new Promise((done) => setTimeout(done, 5));
  }
};
/** Opens it, looks at the names, and closes it again. */
const look = async (changes: Partial<SqliteFile> = {}) => {
  const store = await open(changes);
  try {
    return await usersOf(store);
  } finally {
    await end(store);
  }
};
const fill = async (changes: Partial<SqliteFile>, ...users: string[]) => {
  const store = await open(changes);
  for (const user of users) await signUp(store, user);
  await end(store);
};

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'accounts-'));
  place = { file: path('data', 'accounts.sqlite'), passwordFile: path('config', 'database.password') };
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  rmSync(folder, { recursive: true });
  vi.restoreAllMocks();
});

describe('before the tables are changed', () => {
  const next = 'CREATE TABLE added (id integer) STRICT;';

  it('the accounts are saved, but not for a new or an up to date file', async () => {
    const saved: number[] = [];
    const beforeUpgrade = async (version: number) => void saved.push(version, (await new Backups(place, path('backups')).beforeUpgrade(version)).length);
    await end(await SqliteStore.open(place, { beforeUpgrade }));
    await fill({}, 'marguerite');
    await end(await SqliteStore.open(place, { beforeUpgrade }));
    expect(saved).toEqual([]);
    await end(await SqliteStore.open(place, { beforeUpgrade, migrations: [...SQLITE_MIGRATIONS, next] }));
    expect(saved[0]).toBe(SQLITE_MIGRATIONS.length);
    const [copy] = readdirSync(path('backups'));
    expect(copy).toMatch(/^upgrade-from-1-.*\.sqlite$/);
    // The copy is from before, so the version of before can use it.
    await restore(place, path('backups', copy!));
    expect(await look()).toEqual(['marguerite']);
  });

  it('nothing changes if saving fails', async () => {
    await fill({}, 'marguerite');
    const beforeUpgrade = () => Promise.reject(new Error('the disk is full'));
    await expect(SqliteStore.open(place, { beforeUpgrade, migrations: [...SQLITE_MIGRATIONS, next] })).rejects.toThrow('the disk is full');
    expect(await look()).toEqual(['marguerite']);
  });
});

describe('the password of the file with the accounts', () => {
  it('is made at the first start, and nothing can be read without it', async () => {
    const store = await open();
    await signUp(store, 'marguerite');
    const made = readFileSync(place.passwordFile, 'utf8').trim();
    expect(made.length).toBeGreaterThan(30);
    expect(statSync(place.passwordFile).mode & 0o777).toBe(0o600);
    await backUp(place, path('data', 'copy.sqlite'));
    const files = readdirSync(path('data'));
    expect(files).toEqual(expect.arrayContaining(['accounts.sqlite', 'accounts.sqlite-wal', 'copy.sqlite']));
    for (const name of files) {
      const content = readFileSync(path('data', name), 'latin1');
      for (const text of ['marguerite', 'SQLite format', 'CREATE TABLE']) expect(content.includes(text), `${name} ${text}`).toBe(false);
      expect(statSync(path('data', name)).mode & 0o077, name).toBe(0);
    }
    await end(store);
    expect(await look()).toEqual(['marguerite']);
    expect(await look({ password: made })).toEqual(['marguerite']);
  });

  it('is needed: the file is never given up without it', async () => {
    await fill({ password: 'right' }, 'anna');
    const before = readFileSync(place.file);
    await expect(open({ password: 'wrong' })).rejects.toThrow('is wrong');
    await expect(open()).rejects.toThrow('needs its password');
    expect(readFileSync(place.file)).toEqual(before);
    expect(await look({ password: 'right' })).toEqual(['anna']);
    writeFileSync(place.file, `SQLite format 3\0${'x'.repeat(5000)}`);
    await expect(open({ password: 'right' })).rejects.toThrow('not encrypted');
  });

  it('can be changed, and the one that was made is forgotten', async () => {
    await fill({}, 'anna');
    const chosen = `it's "new" $1 ü`;
    expect(await look({ password: chosen })).toEqual(['anna']);
    expect(existsSync(place.passwordFile)).toBe(false);
    expect(statSync(`${place.passwordFile}.before`).mode & 0o777).toBe(0o600);
    expect(await look({ password: 'newer', before: chosen })).toEqual(['anna']);
    await expect(open({ password: chosen })).rejects.toThrow('is wrong');
    // It may stay in the settings.
    expect(await look({ password: 'newer', before: chosen })).toEqual(['anna']);
  });

  it('stays while another server uses the file', async () => {
    const other = await open({ password: 'one' });
    await expect(open({ password: 'two', before: 'one' })).rejects.toThrow('while another server uses it');
    await signUp(other, 'anna');
    await end(other);
    expect(await look({ password: 'one' })).toEqual(['anna']);
  });
});

describe('the file with the accounts', () => {
  let now: Date;
  const backups = () => new Backups(place, path('backups'), () => now);
  const saved = () => readdirSync(path('backups')).sort();
  beforeEach(() => void (now = new Date(2026, 11, 24, 12)));

  it('is not opened by an older version of the game', async () => {
    const store = await open();
    store.database.exec('PRAGMA user_version = 99');
    await end(store);
    await expect(open()).rejects.toThrow('newer version');
  });

  it('can be saved while it is used, and brought back', async () => {
    const store = await open();
    await signUp(store, 'anna');
    const file = await backups().once();
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(saved()).toEqual(['manual-2026-12-24-120000.sqlite']);
    await signUp(store, 'berta');
    await expect(restore(place, file)).rejects.toThrow('Stop it first');
    await end(store);
    const kept = await restore(place, file);
    expect(await look()).toEqual(['anna']);
    expect(await look({ file: kept! })).toEqual(['anna', 'berta']);
    await fill({}, 'clara');
    // Into an installation that has nothing yet but the password.
    const elsewhere = { ...place, file: path('new', 'accounts.sqlite') };
    expect(await restore(elsewhere, file)).toBeNull();
    expect(await look(elsewhere)).toEqual(['anna']);
  });

  it('can be brought back from before a password was chosen', async () => {
    await fill({}, 'anna');
    const file = await new Backups(place, path('backups'), () => now).once();
    expect(await look({ password: 'chosen' })).toEqual(['anna']);
    await restore({ ...place, password: 'chosen' }, file);
    // The restored file has the former password, so the server changes it again.
    expect(await look({ password: 'chosen' })).toEqual(['anna']);
  });

  it('is not replaced by what cannot be used', async () => {
    await fill({ password: 'one' }, 'anna');
    await fill({ password: 'two', file: path('other') });
    writeFileSync(path('junk'), 'junk'.repeat(5000));
    await fill({ password: 'one', file: path('damaged') });
    const store = await open({ password: 'one', file: path('damaged') });
    store.database.exec('CREATE TABLE more (text text)');
    for (let i = 0; i < 300; i++) store.database.exec(`INSERT INTO more VALUES ('${String(i).repeat(50)}')`);
    await end(store);
    const damaged = readFileSync(path('damaged'));
    writeFileSync(path('damaged'), damaged.fill(7, damaged.length / 2, damaged.length / 2 + 6000));
    const cases = { other: 'another password', junk: 'another password', missing: 'no backup', damaged: 'is damaged' };
    for (const [name, message] of Object.entries(cases)) await expect(restore({ ...place, password: 'one' }, path(name)), name).rejects.toThrow(message);
    expect(await look({ password: 'one' })).toEqual(['anna']);
    expect(readdirSync(dirname(place.file))).toEqual(['accounts.sqlite']);
  });

  it('is saved once a day, and the last seven days and four weeks are kept', async () => {
    await fill({}, 'anna');
    await backups().once();
    for (let day = 1; day <= 40; day++) {
      now = new Date(2026, 11, day, 12);
      await backups().daily(() => true);
      await backups().daily(() => true);
    }
    const names = saved();
    expect(names.filter((name) => name.startsWith('daily'))).toEqual([3, 4, 5, 6, 7, 8, 9].map((day) => `daily-2027-01-0${day}.sqlite`));
    expect(names.filter((name) => name.startsWith('weekly'))).toEqual(['2026-51', '2026-52', '2026-53', '2027-01'].map((week) => `weekly-${week}.sqlite`));
    expect(names.filter((name) => name.startsWith('manual'))).toHaveLength(1);
    expect(names).toHaveLength(12);
  });

  it('does not push out good backups when the accounts are gone', async () => {
    const store = await open();
    expect(store.hasAccounts()).toBe(false);
    await backups().daily(() => store.hasAccounts());
    expect(existsSync(path('backups'))).toBe(false);
    await signUp(store, 'anna');
    await backups().daily(() => store.hasAccounts());
    expect(saved()).toHaveLength(2);
    await end(store);
  });

  it('counts weeks as calendars do', () => {
    const weeks: Array<[number, number, number, string]> = [
      [2026, 1, 1, '2026-01'], [2026, 12, 31, '2026-53'], [2027, 1, 3, '2026-53'], [2027, 1, 4, '2027-01'], [2024, 12, 30, '2025-01'],
    ];
    for (const [year, month, day, week] of weeks) expect(weekOf(new Date(year, month - 1, day))).toBe(week);
  });
});
