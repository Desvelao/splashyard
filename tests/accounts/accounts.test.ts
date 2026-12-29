import { DEFAULT_WEAPON_RULES } from '../../src/weapons/weaponRules';
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccountError, Accounts } from '../../server/accounts/Accounts';
import { MemoryStore } from '../../server/accounts/MemoryStore';
import { PgStore } from '../../server/accounts/PgStore';
import { SqliteStore } from '../../server/accounts/SqliteStore';
import type { AccountRow, Store } from '../../server/accounts/Store';
import { DEFAULT_LOOK } from '../../src/characters/CharacterLook';
import { fallbackName } from '../../src/net/names';
import type { AccountKind, PublicConfig } from '../../src/net/accounts';
import { NO_PROGRESS, type MatchSummary } from '../../src/progress/progress';

const FAMILY: PublicConfig = { accounts: ['family'], signup: 'open', guests: 'alone', parentalControls: true, progression: true, lockItems: true, customNames: false, weapons: DEFAULT_WEAPON_RULES };
const REGULAR: PublicConfig = { ...FAMILY, accounts: ['regular'] };
const BOTH: PublicConfig = { ...FAMILY, accounts: ['family', 'regular'] };
const PASSWORD = 'splash splash';
const PIN = '2468';
const MINUTE = 60_000;

const databaseUrl = process.env.TEST_DATABASE_URL;
const folder = mkdtempSync(join(tmpdir(), 'accounts-'));
afterAll(() => rmSync(folder, { recursive: true }));
const stores: Array<[name: string, open: () => Store | Promise<Store>]> = [
  ['memory', () => new MemoryStore()],
  ['a file', () => SqliteStore.open({ file: join(folder, 'accounts.sqlite'), password: 'for tests', passwordFile: join(folder, 'database.password') })],
];
if (databaseUrl) stores.push(['PostgreSQL', () => new PgStore(databaseUrl)]);
// Only "docker compose run --rm test" has a database. A skipped test shows that it is missing.
else it.skip('accounts in PostgreSQL need TEST_DATABASE_URL', () => {});

const match = (changes: Partial<MatchSummary> = {}): MatchSummary => ({
  seconds: 300,
  soaks: 10,
  targets: 0,
  tiles: 0,
  won: true,
  finished: true,
  together: true,
  ...changes,
});

describe.each(stores)('accounts in %s', (_name, open) => {
  let store: Store;
  let now: number;
  let user: string;

  beforeAll(async () => void (store = await open()));
  afterAll(() => store.close());
  beforeEach(() => {
    now = new Date(2026, 11, 22, 15).getTime();
    user = `u${randomUUID().slice(0, 12)}`;
  });

  const using = (config: PublicConfig): Accounts => new Accounts(store, config, () => now);
  const signUp = async (accounts: Accounts, pin: string | null = PIN, kind: AccountKind = accounts.config.accounts[0]!) => {
    const { token, recoveryCode, account } = await accounts.signUp(kind, user, PASSWORD, pin, [1, 2], DEFAULT_LOOK);
    return { token, recoveryCode, info: account, profile: account.profiles[0]!.id, row: (await accounts.find(token))! };
  };
  const fresh = async (accounts: Accounts, row: AccountRow) => accounts.describe((await store.account(row.id))!);

  describe('hashes and PINs', () => {
    it('makes a hash of before anew at the next sign-in', async () => {
      const accounts = using(FAMILY);
      const { row } = await signUp(accounts);
      expect(row.passwordHash.split('.')).toHaveLength(3);
      const salt = randomBytes(16);
      const old = `${salt.toString('base64url')}.${scryptSync(PASSWORD, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('base64url')}`;
      await store.changeAccount(row.id, (one) => ({ ...one, passwordHash: old }));
      await accounts.signIn(user, PASSWORD);
      const made = (await store.account(row.id))!.passwordHash;
      expect(made).not.toBe(old);
      expect(made.split('.')[2]).toBe('3');
      await accounts.signIn(user, PASSWORD);
    });

    it('asks a family without a PIN for one when it recovers', async () => {
      const accounts = using(FAMILY);
      const { recoveryCode } = await accounts.createFor(user, 'family');
      await expect(accounts.recover(user, recoveryCode, PASSWORD, null)).rejects.toThrow('PIN');
      // The code is still good.
      const { account } = await accounts.recover(user, recoveryCode, PASSWORD, PIN);
      expect(account.hasPin).toBe(true);
    });
  });

  describe('signing up and in', () => {
    it('works, and keeps no readable secrets', async () => {
      const accounts = using(FAMILY);
      const { token, info, row, recoveryCode } = await signUp(accounts);
      expect(info).toMatchObject({ user, hasPin: true, controlled: true });
      expect(info.profiles).toHaveLength(1);
      expect(info.profiles[0]).toMatchObject({ name: [1, 2], progress: NO_PROGRESS, together: 'ask', secondsLeft: null });
      const stored = JSON.stringify(row);
      for (const secret of [PASSWORD, `"${PIN}"`, recoveryCode, token]) expect(stored).not.toContain(secret);
      expect(JSON.stringify(info)).not.toMatch(/hash/i);

      const second = await accounts.signIn(user, PASSWORD);
      expect(second.token).not.toBe(token);
      expect((await accounts.find(second.token))!.id).toBe(row.id);
      await accounts.signOut(second.token);
      expect(await accounts.find(second.token)).toBeNull();
      expect(await accounts.find(token)).not.toBeNull();
    });

    it('refuses taken names, closed servers and families without a PIN', async () => {
      await signUp(using(FAMILY));
      await expect(signUp(using(FAMILY))).rejects.toThrow('taken');
      user += 'x';
      await expect(signUp(using({ ...FAMILY, signup: 'closed' }))).rejects.toThrow('switched off');
      await expect(signUp(using(FAMILY), null)).rejects.toThrow('PIN');
      expect(await store.accountOf(user)).toBeNull();
    });

    it('gives a name to only one of two people who ask at the same moment', async () => {
      const results = await Promise.allSettled([signUp(using(FAMILY)), signUp(using(FAMILY))]);
      expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    });

    it('ends after 30 days', async () => {
      const accounts = using(FAMILY);
      const { token } = await signUp(accounts);
      now += 29 * 24 * 60 * MINUTE;
      expect(await accounts.find(token)).not.toBeNull();
      now += 2 * 24 * 60 * MINUTE;
      expect(await accounts.find(token)).toBeNull();
      await accounts.tidyUp();
    });

    it('slows down guessing, even with many tries at once', async () => {
      const accounts = using(FAMILY);
      await signUp(accounts);
      const errors = await Promise.all(
        Array.from({ length: 10 }, () => accounts.signIn(user, 'wrong').catch((error: AccountError) => error.status)),
      );
      expect(errors.filter((status) => status === 401)).toHaveLength(5);
      expect(errors.filter((status) => status === 429)).toHaveLength(5);
      await expect(accounts.signIn(user, PASSWORD)).rejects.toThrow('Please wait');
      now += 31_000;
      await expect(accounts.signIn(user, 'wrong')).rejects.toThrow('wrong');
      now += 31_000;
      await expect(accounts.signIn(user, PASSWORD)).rejects.toThrow('Please wait');
      now += 31_000;
      await accounts.signIn(user, PASSWORD);
      await expect(accounts.signIn(user, 'wrong')).rejects.toThrow('is wrong');
    });

    it('does not tell whether a user name exists', async () => {
      const accounts = using(FAMILY);
      await signUp(accounts);
      const answers = async (name: string): Promise<string[]> => {
        const found = [];
        for (let i = 0; i < 6; i++) found.push(await accounts.signIn(name, 'wrong').catch((error: AccountError) => error.message));
        now += 16 * MINUTE;
        found.push(await accounts.signIn(name, 'wrong').catch((error: AccountError) => error.message));
        return found as string[];
      };
      const known = await answers(user);
      expect(known[5]).toContain('Too many');
      expect(await answers(`${user}x`)).toEqual(known);
    });

    it('can be repaired with the recovery code after many wrong passwords', async () => {
      const accounts = using(FAMILY);
      const { recoveryCode } = await signUp(accounts);
      for (let i = 0; i < 5; i++) await expect(accounts.signIn(user, 'wrong')).rejects.toThrow('wrong');
      await expect(accounts.signIn(user, PASSWORD)).rejects.toThrow('Too many');
      await accounts.recover(user, recoveryCode, 'new password', null);
      await accounts.signIn(user, 'new password');
    });

    it('can be repaired with the recovery code, once', async () => {
      const accounts = using(FAMILY);
      const { token, recoveryCode } = await signUp(accounts);
      await expect(accounts.recover(user, 'AAAA-BBBB-CCCC-DDDD', 'new password', null)).rejects.toThrow('wrong');
      const typed = recoveryCode.toLowerCase().replaceAll('-', ' ');
      const back = await accounts.recover(user, typed, 'new password', '1357');
      expect(await accounts.find(token)).toBeNull();
      await expect(accounts.signIn(user, PASSWORD)).rejects.toThrow('wrong');
      await accounts.signIn(user, 'new password');
      await accounts.checkPin((await accounts.find(back.token))!, '1357');
      await expect(accounts.recover(user, recoveryCode, PASSWORD, null)).rejects.toThrow('wrong');
      await accounts.recover(user, back.recoveryCode, PASSWORD, null);
    });
  });

  describe('changing the password', () => {
    it('signs out other devices and gives a new recovery code', async () => {
      const accounts = using(FAMILY);
      const { token, row, recoveryCode } = await signUp(accounts);
      const tablet = (await accounts.signIn(user, PASSWORD)).token;
      const changed = await accounts.changePassword(row, PASSWORD, 'something new', PIN);
      expect(changed.recoveryCode).not.toBe(recoveryCode);
      expect([await accounts.find(token), await accounts.find(tablet)]).toEqual([null, null]);
      expect((await accounts.find(changed.token))!.id).toBe(row.id);
      await expect(accounts.signIn(user, PASSWORD)).rejects.toThrow('wrong');
      await accounts.signIn(user, 'something new');
      await expect(accounts.recover(user, recoveryCode, PASSWORD, null)).rejects.toThrow('wrong');
      await accounts.recover(user, changed.recoveryCode, PASSWORD, null);
    });

    it('needs the password, and for families the PIN', async () => {
      const accounts = using(FAMILY);
      const { token, row } = await signUp(accounts);
      await expect(accounts.changePassword(row, 'guessed wrong', 'something new', PIN)).rejects.toThrow('password is wrong');
      await expect(accounts.changePassword(row, PASSWORD, 'something new', null)).rejects.toThrow('PIN is wrong');
      await expect(accounts.changePassword(row, PASSWORD, 'something new', '1111')).rejects.toThrow('PIN is wrong');
      expect(await accounts.find(token)).not.toBeNull();
      await accounts.signIn(user, PASSWORD);
    });

    it('needs no PIN for a regular account', async () => {
      const accounts = using(REGULAR);
      const { row } = await signUp(accounts, null);
      await accounts.changePassword(row, PASSWORD, 'something new', null);
      await accounts.signIn(user, 'something new');
    });
  });

  describe('profiles', () => {
    it('can be added with the PIN, changed, reset and deleted', async () => {
      const accounts = using(FAMILY);
      const { row, profile } = await signUp(accounts);
      await expect(accounts.addProfile(row, [3, 3], DEFAULT_LOOK, '0000')).rejects.toThrow('PIN');
      const { profiles } = await accounts.addProfile(row, [3, 3], DEFAULT_LOOK, PIN);
      expect(profiles.map(({ name }) => name)).toEqual([[1, 2], [3, 3]]);

      const wished = { ...DEFAULT_LOOK, costume: 'cat', hat: 'wizard' } as const;
      const changed = await accounts.changeProfile(row, profile, [4, 4], wished);
      // The hat has not been earned.
      expect(changed.profiles[0]).toMatchObject({ name: [4, 4], look: { ...wished, hat: 'costume' } });

      await accounts.finishTogether(profile, match());
      await expect(accounts.resetProfile(row, profile, '0000')).rejects.toThrow('PIN');
      expect((await accounts.resetProfile(row, profile, PIN)).profiles[0]!.progress).toEqual(NO_PROGRESS);
      expect((await accounts.deleteProfile(row, profile, PIN)).profiles).toHaveLength(1);
      await expect(accounts.deleteProfile(row, profiles[1]!.id, PIN)).rejects.toThrow('last profile');
    });

    it('are at most six, and one in regular accounts', async () => {
      const accounts = using(FAMILY);
      const { row } = await signUp(accounts);
      for (let i = 0; i < 5; i++) await accounts.addProfile(row, [i, 0], DEFAULT_LOOK, PIN);
      await expect(accounts.addProfile(row, [9, 9], DEFAULT_LOOK, PIN)).rejects.toThrow('no room');
      // Existing accounts stay what they are when the server only allows others.
      expect(await using(REGULAR).describe(row)).toMatchObject({ kind: 'family', controlled: true, profiles: { length: 6 } });
      user += 'r';
      const { row: regular } = await signUp(using(REGULAR));
      await expect(accounts.addProfile(regular, [9, 9], DEFAULT_LOOK, PASSWORD)).rejects.toThrow('only one profile');
    });

    it('belong to one account only', async () => {
      const accounts = using(FAMILY);
      const { profile } = await signUp(accounts);
      user += 'b';
      const { row: other } = await signUp(accounts);
      const tries: Array<() => Promise<unknown>> = [
        () => accounts.changeProfile(other, profile, [0, 0], DEFAULT_LOOK),
        () => accounts.setLimits(other, profile, 'always', null, PIN),
        () => accounts.resetProfile(other, profile, PIN),
        () => accounts.deleteProfile(other, profile, PIN),
        () => accounts.startSolo(other, profile),
        () => accounts.createTicket(other, profile, PIN),
      ];
      for (const attempt of tries) await expect(attempt()).rejects.toThrow('does not exist');
    });

    it('disappear completely with the account', async () => {
      const accounts = using(FAMILY);
      const { row, profile, token } = await signUp(accounts);
      await expect(accounts.deleteAccount(row, PASSWORD)).rejects.toThrow('PIN');
      await accounts.deleteAccount(row, PIN);
      expect(await store.account(row.id)).toBeNull();
      expect(await store.profile(profile)).toBeNull();
      expect(await accounts.find(token)).toBeNull();
      expect(await accounts.finishTogether(profile, match())).toBeNull();
    });
  });

  describe('progress', () => {
    it('is still there for another server with the same data', async () => {
      const accounts = using(FAMILY);
      const { row, profile } = await signUp(accounts);
      const reward = await accounts.finishTogether(profile, match());
      expect(reward).toMatchObject({ before: NO_PROGRESS, after: { matches: 1, wins: 1, soaks: 10, xp: 125 } });
      expect((await using(FAMILY).describe(row)).profiles[0]!.progress).toEqual(reward!.after);
    });

    it('loses nothing when several things happen at once', async () => {
      const accounts = using(FAMILY);
      const { row, profile } = await signUp(accounts);
      await Promise.all(Array.from({ length: 8 }, () => accounts.finishTogether(profile, match())));
      expect((await fresh(accounts, row)).profiles[0]!.progress).toMatchObject({ matches: 8, soaks: 80 });
    });

    it('from matches alone depends on the time that has really passed', async () => {
      const accounts = using(FAMILY);
      const { row, profile } = await signUp(accounts);
      const wild = { soaks: 1e6, targets: 1e6, tiles: 1e6, won: true };
      const quick = await accounts.startSolo(row, profile);
      now += 3000;
      const { reward } = await accounts.finishSolo(row, quick.match, wild);
      expect(reward!.after).toMatchObject({ matches: 0, wins: 0, soaks: 1, targets: 3, tiles: 6 });
      await expect(accounts.finishSolo(row, quick.match, wild)).rejects.toThrow('does not exist');

      const { match: first } = await accounts.startSolo(row, profile);
      const { match: second } = await accounts.startSolo(row, profile);
      await expect(accounts.beatSolo(row, first, true)).rejects.toThrow('does not exist');
      for (let i = 0; i < 4; i++) {
        now += 30_000;
        await accounts.beatSolo(row, second, true);
      }
      // A long break does not count.
      now += 20 * MINUTE;
      await accounts.beatSolo(row, second, false);
      const done = await accounts.finishSolo(row, second, { soaks: 4, targets: 0, tiles: 0, won: false });
      expect(done.reward!.after.xp - done.reward!.before.xp).toBe(20 + 20);
      expect(done.reward!.after.matches).toBe(1);
    });
  });

  describe('the server\'s settings for progression', () => {
    const wizard = { ...DEFAULT_LOOK, hat: 'wizard' } as const;

    it('let everybody wear everything while nothing is locked', async () => {
      const accounts = using({ ...FAMILY, lockItems: false, customNames: false });
      const { row, profile } = await signUp(accounts);
      const info = await accounts.changeProfile(row, profile, [1, 2], wizard);
      expect(info.profiles[0]!.look.hat).toBe('wizard');
      // Locked later: it is not shown any more, and returns when the lock is off again.
      accounts.configure(FAMILY);
      expect((await fresh(accounts, row)).profiles[0]!.look.hat).toBe(DEFAULT_LOOK.hat);
      accounts.configure({ ...FAMILY, lockItems: false, customNames: false });
      expect((await fresh(accounts, row)).profiles[0]!.look.hat).toBe('wizard');
    });

    it('can switch progression off, which locks nothing', async () => {
      const accounts = using({ ...FAMILY, progression: false });
      const { row, profile } = await signUp(accounts);
      expect((await accounts.changeProfile(row, profile, [1, 2], wizard)).profiles[0]!.look.hat).toBe('wizard');
      expect(await accounts.finishTogether(profile, match())).toBeNull();
      expect((await fresh(accounts, row)).profiles[0]!.progress).toEqual(NO_PROGRESS);
    });
  });

  describe('typed names', () => {
    const nameOf = async (accounts: Accounts, row: AccountRow) => (await fresh(accounts, row)).profiles[0]!.name;

    it('are refused unless the server allows them', async () => {
      const accounts = using(FAMILY);
      const { row, profile } = await signUp(accounts);
      await accounts.changeProfile(row, profile, 'Alex', DEFAULT_LOOK);
      expect(await nameOf(accounts, row)).toEqual([1, 2]);
    });

    it('are kept, but not shown, when switched off again', async () => {
      const allowed = { ...FAMILY, customNames: true };
      const accounts = using(allowed);
      const { row, profile } = await signUp(accounts);
      await accounts.changeProfile(row, profile, 'Alex', DEFAULT_LOOK);
      expect(await nameOf(accounts, row)).toBe('Alex');

      accounts.configure(FAMILY);
      const shown = await nameOf(accounts, row);
      expect(shown).toEqual(fallbackName(profile));
      // As the browser does when only the look changes.
      await accounts.changeProfile(row, profile, shown, DEFAULT_LOOK);
      accounts.configure(allowed);
      expect(await nameOf(accounts, row)).toBe('Alex');

      // Another ready-made name, chosen on purpose, replaces it.
      accounts.configure(FAMILY);
      await accounts.changeProfile(row, profile, [3, 3], DEFAULT_LOOK);
      accounts.configure(allowed);
      expect(await nameOf(accounts, row)).toEqual([3, 3]);
    });
  });

  describe('the parents\' settings', () => {
    it('need the PIN', async () => {
      const accounts = using(FAMILY);
      const { row, profile } = await signUp(accounts);
      await expect(accounts.setLimits(row, profile, 'always', null, PASSWORD)).rejects.toThrow('PIN');
      const { profiles } = await accounts.setLimits(row, profile, 'always', 30, PIN);
      expect(profiles[0]).toMatchObject({ together: 'always', dailyMinutes: 30, secondsLeft: 1800 });
    });

    it('protect the PIN itself', async () => {
      const accounts = using(FAMILY);
      const { row } = await signUp(accounts);
      // The password is not enough, because children may know it.
      await expect(accounts.setPin(row, '1111', PASSWORD)).rejects.toThrow('PIN');
      for (let i = 0; i < 4; i++) await accounts.checkPin(row, '0000').catch(() => {});
      await expect(accounts.checkPin(row, PIN)).rejects.toThrow('Please wait');
      now += MINUTE;
      await accounts.setPin(row, '1111', PIN);
      await accounts.checkPin((await store.account(row.id))!, '1111');
    });

    it('decide about playing together', async () => {
      const accounts = using(FAMILY);
      const { row, profile } = await signUp(accounts);
      await expect(accounts.createTicket(row, profile, null)).rejects.toThrow('PIN');
      await expect(accounts.createTicket(row, profile, '0000')).rejects.toThrow('PIN');
      await accounts.createTicket(row, profile, PIN);
      await accounts.setLimits(row, profile, 'never', null, PIN);
      await expect(accounts.createTicket(row, profile, PIN)).rejects.toThrow('switched off');
      await accounts.setLimits(row, profile, 'always', null, PIN);
      await accounts.createTicket(row, profile, null);
    });

    it('limit the time per day, but let a match end', async () => {
      const accounts = using(FAMILY);
      const { row, profile } = await signUp(accounts);
      await accounts.setLimits(row, profile, 'always', 15, PIN);
      const { match: id, secondsLeft } = await accounts.startSolo(row, profile);
      expect(secondsLeft).toBe(900);
      for (let i = 0; i < 32; i++) {
        now += 30_000;
        await accounts.beatSolo(row, id, true);
      }
      expect((await accounts.finishSolo(row, id, { soaks: 0, targets: 0, tiles: 0, won: false })).secondsLeft).toBe(0);
      expect(await accounts.togetherRefusal(profile)).toBe('time');
      await expect(accounts.startSolo(row, profile)).rejects.toThrow('tomorrow');
      await expect(accounts.createTicket(row, profile, null)).rejects.toThrow('tomorrow');
      now += 24 * 60 * MINUTE;
      expect(await accounts.togetherRefusal(profile)).toBeNull();
      expect((await accounts.startSolo(row, profile)).secondsLeft).toBe(900);
    });

    it('do nothing when the server has switched them off', async () => {
      const { row, profile } = await signUp(using(FAMILY));
      await using(FAMILY).setLimits(row, profile, 'never', 15, PIN);
      const free = using({ ...FAMILY, parentalControls: false, progression: true, lockItems: true, customNames: false });
      await free.finishTogether(profile, match({ seconds: 3600 }));
      expect(await free.togetherRefusal(profile)).toBeNull();
      await free.createTicket(row, profile, null);
      expect((await free.describe(row)).controlled).toBe(false);
      await expect(free.setLimits(row, profile, 'always', null, PIN)).rejects.toThrow('switched off');
      await expect(free.resetProfile(row, profile, PIN)).rejects.toThrow('password');
      await free.resetProfile(row, profile, PASSWORD);
    });

    it('are strict for a family that has no PIN yet', async () => {
      const { row, profile } = await signUp(using({ ...FAMILY, parentalControls: false, progression: true, lockItems: true, customNames: false }), null);
      const accounts = using(FAMILY);
      await expect(accounts.createTicket(row, profile, null)).rejects.toThrow('choose a PIN');
      await expect(accounts.setPin(row, PIN, 'wrong')).rejects.toThrow('password');
      expect((await accounts.setPin(row, PIN, PASSWORD)).hasPin).toBe(true);
    });

    it('do not exist in regular accounts, which never get a PIN', async () => {
      const accounts = using(BOTH);
      const { row, profile, info, recoveryCode } = await signUp(accounts, PIN, 'regular');
      expect(info).toMatchObject({ kind: 'regular', hasPin: false, controlled: false });
      await accounts.createTicket(row, profile, null);
      await expect(accounts.setPin(row, PIN, PASSWORD)).rejects.toThrow('Only family');
      await expect(accounts.setLimits(row, profile, 'never', null, '')).rejects.toThrow('Only family');
      expect((await accounts.recover(user, recoveryCode, PASSWORD, PIN)).account.hasPin).toBe(false);
      await accounts.resetProfile(row, profile, PASSWORD);
    });
  });

  describe('the administrator', () => {
    it('decides which types are allowed, also while the server is running', async () => {
      const accounts = using(BOTH);
      await signUp(accounts, null, 'regular');
      accounts.configure(FAMILY);
      user += 'x';
      await expect(signUp(accounts, null, 'regular')).rejects.toThrow('not allowed');
      await expect(accounts.createFor(user, 'regular')).rejects.toThrow('not allowed');
      expect((await signUp(accounts, PIN, 'family')).info).toMatchObject({ kind: 'family', controlled: true });
    });

    it('creates accounts without knowing their passwords, even if sign-up is closed', async () => {
      const accounts = using({ ...BOTH, signup: 'closed' });
      const { id, recoveryCode } = await accounts.createFor(user, 'family');
      await expect(accounts.createFor(user, 'family')).rejects.toThrow('taken');
      const { account } = await accounts.recover(user, recoveryCode, PASSWORD, PIN);
      expect(account).toMatchObject({ kind: 'family', hasPin: true, profiles: { length: 1 } });
      await expect(accounts.recover(user, recoveryCode, PASSWORD, PIN)).rejects.toThrow('wrong');
      expect((await store.account(id))!.user).toBe(user);
    });

    it('finds accounts by a part of the name, page by page', async () => {
      const accounts = using(BOTH);
      const base = user;
      for (const end of ['_b', '_c', '_a']) await accounts.createFor(base + end, end === '_b' ? 'regular' : 'family');
      const { rows, total } = await store.list(base, 0, 2);
      expect(total).toBe(3);
      expect(rows).toMatchObject([
        { user: `${base}_a`, kind: 'family', players: 1 },
        { user: `${base}_b`, kind: 'regular', players: 1 },
      ]);
      expect((await store.list(base, 2, 2)).rows).toMatchObject([{ user: `${base}_c` }]);
      // Nothing in it has a special meaning.
      expect((await store.list(`${base}%`, 0, 2)).total).toBe(0);
    });
  });

  it('tickets work once and for a short time', async () => {
    const accounts = using(FAMILY);
    const { row, profile } = await signUp(accounts);
    const ticket = await accounts.createTicket(row, profile, PIN);
    expect(await accounts.useTicket('something else')).toBeNull();
    expect(await accounts.useTicket(ticket)).toMatchObject({ accountId: row.id, profileId: profile, name: [1, 2] });
    expect(await accounts.useTicket(ticket)).toBeNull();
    const late = await accounts.createTicket(row, profile, PIN);
    now += 31_000;
    expect(await accounts.useTicket(late)).toBeNull();
  });
});
