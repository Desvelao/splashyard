import { randomUUID } from 'node:crypto';
import { DEFAULT_LOOK, type CharacterLook } from '../../src/characters/CharacterLook';
import {
  ACCOUNT_RULES,
  type AccountInfo,
  type AccountKind,
  type DailyMinutes,
  type ProfileInfo,
  type PublicConfig,
  type Reward,
  type SoloStats,
  type TogetherChoice,
} from '../../src/net/accounts';
import { fallbackName, randomName, type PlayerName } from '../../src/net/names';
import { applyMatch, NO_PROGRESS, plausible, type MatchSummary, type Progress } from '../../src/progress/progress';
import { allowedLook, itemsLocked } from '../../src/progress/unlocks';
import {
  createRecoveryCode,
  createToken,
  hashSecret,
  hashToken,
  isOutdated,
  isSecret,
  normalizeCode,
  pretendToCheck,
} from './passwords';
import type { AccountRow, ProfileRow, Store } from './Store';

export const SESSION_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const TICKET_MS = 30_000;
/** Without news for this long, the browser is gone. */
const LONGEST_BEAT = 60;
/** A forgotten match of a single player is thrown away after this time. */
const SOLO_MS = 3 * 60 * 60 * 1000;
/** So many wrong tries are free. After that, every further one takes longer. */
const FREE_TRIES = 4;
const FIRST_PAUSE = 30_000;
const LONGEST_PAUSE = 15 * 60_000;
/** So many unknown user names with wrong tries are remembered. */
const UNKNOWN_NAMES = 1000;

/** A refusal, with a message for the player. */
export class AccountError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 429,
    message: string,
  ) {
    super(message);
  }
}

interface SoloMatch {
  accountId: string;
  profileId: string;
  started: number;
  lastBeat: number;
  seconds: number;
}

interface Ticket {
  profileId: string;
  expires: number;
}

/** Who has come into a room with a ticket. */
export interface Visitor {
  accountId: string;
  profileId: string;
  name: PlayerName;
  look: CharacterLook;
  progress: Progress;
  /** The parents' settings are in force, so they are checked again before every match. */
  limited: boolean;
}

type Lock = 'password' | 'pin';

/** All rules about accounts, profiles, progress and the parents' settings. Knows nothing about HTTP. */
export class Accounts {
  private readonly solo = new Map<string, SoloMatch>();
  private readonly tickets = new Map<string, Ticket>();
  /** Wrong tries for user names without an account, which must answer like those with one. */
  private readonly unknown = new Map<string, { tries: number; blockedUntil: number }>();

  constructor(
    readonly store: Store,
    private settings: PublicConfig,
    private readonly now: () => number = Date.now,
  ) {}

  get config(): PublicConfig {
    return this.settings;
  }

  /** Other settings while the server is running. They count from the next request on. */
  configure(config: PublicConfig): void {
    this.settings = config;
  }

  private get itemsLocked(): boolean {
    return itemsLocked(this.config);
  }

  private shownName({ id, name }: ProfileRow): PlayerName {
    return typeof name === 'string' && !this.config.customNames ? fallbackName(id) : name;
  }

  /** The name to keep after a change. Saving something else must not lose a typed name that is not shown. */
  private keptName(row: ProfileRow, wished: PlayerName): PlayerName {
    if (this.config.customNames) return wished;
    const unchanged = typeof row.name === 'string' && String(wished) === String(fallbackName(row.id));
    return typeof wished === 'string' || unchanged ? row.name : wished;
  }

  // Accounts

  async signUp(kind: AccountKind, user: string, password: string, pin: string | null, name: PlayerName, look: CharacterLook) {
    const { config } = this;
    if (config.signup === 'closed') throw new AccountError(403, 'New accounts are switched off on this server.');
    if (!config.parentalControls || kind !== 'family') pin = null;
    else if (!pin) throw new AccountError(400, 'Please choose a PIN for the parents.');
    const { account, recoveryCode } = await this.create(kind, user, password, pin, name, look);
    return { token: await this.startSession(account.id), account: await this.describe(account), recoveryCode };
  }

  /**
   * For the administrator, also if sign-up is closed. Nobody knows the password;
   * the owner chooses one with the recovery code.
   */
  async createFor(user: string, kind: AccountKind): Promise<{ id: string; recoveryCode: string }> {
    const { account, recoveryCode } = await this.create(kind, user, createToken(), null, randomName(), DEFAULT_LOOK);
    return { id: account.id, recoveryCode };
  }

  private async create(kind: AccountKind, user: string, password: string, pin: string | null, name: PlayerName, look: CharacterLook) {
    if (!this.config.accounts.includes(kind)) throw new AccountError(403, 'This type of account is not allowed on this server.');
    const recoveryCode = createRecoveryCode();
    const account: AccountRow = {
      id: randomUUID(),
      kind,
      user,
      passwordHash: await hashSecret(password),
      recoveryHash: hashToken(normalizeCode(recoveryCode)),
      pinHash: pin === null ? null : await hashSecret(pin),
      passwordTries: 0,
      passwordBlockedUntil: 0,
      pinTries: 0,
      pinBlockedUntil: 0,
    };
    if (!(await this.store.addAccount(account, this.newProfile(account.id, name, look)))) {
      throw new AccountError(409, 'This user name is taken. Please choose another one.');
    }
    return { account, recoveryCode };
  }

  async signIn(user: string, password: string) {
    const account = await this.store.accountOf(user);
    const wrong = new AccountError(401, 'The user name or the password is wrong.');
    if (!account) {
      this.countUnknown(user);
      await pretendToCheck(password);
      throw wrong;
    }
    if (!(await this.tryOpen(account, 'password', () => isSecret(password, account.passwordHash)))) throw wrong;
    // Only now the password is known, so only now its hash can be made anew.
    if (isOutdated(account.passwordHash)) {
      const passwordHash = await hashSecret(password);
      await this.store.changeAccount(account.id, (row) => (row.passwordHash === account.passwordHash ? { ...row, passwordHash } : row));
    }
    return { token: await this.startSession(account.id), account: await this.describe(account) };
  }

  /** The way back in after forgetting the password or the PIN. The code only works once. */
  async recover(user: string, code: string, password: string, pin: string | null) {
    const account = await this.store.accountOf(user);
    const wrong = new AccountError(401, 'The user name or the recovery code is wrong.');
    // No pauses here: nobody can guess such a code, and wrong passwords must not keep the owner out.
    const given = hashToken(normalizeCode(code));
    if (!account || given !== account.recoveryHash) throw wrong;
    // An account that the administrator has made has none yet. Only after the code, which proves who asks.
    if (this.isControlled(account) && !account.pinHash && pin === null) {
      throw new AccountError(400, 'Please choose a PIN for the parents.');
    }
    const recoveryCode = createRecoveryCode();
    const [passwordHash, pinHash] = [await hashSecret(password), pin === null ? null : await hashSecret(pin)];
    let used = false;
    const changed = await this.store.changeAccount(account.id, (row) => {
      used = row.recoveryHash !== given;
      if (used) return row;
      // Regular accounts have no PIN.
      const newPin = row.kind === 'family' ? pinHash : null;
      return {
        ...row,
        passwordHash,
        recoveryHash: hashToken(normalizeCode(recoveryCode)),
        passwordTries: 0,
        passwordBlockedUntil: 0,
        pinHash: newPin ?? row.pinHash,
        pinTries: newPin ? 0 : row.pinTries,
        pinBlockedUntil: newPin ? 0 : row.pinBlockedUntil,
      };
    });
    if (!changed || used) throw wrong;
    // Whoever knew the old password is signed out everywhere.
    await this.store.deleteSessionsOf(account.id);
    return { token: await this.startSession(account.id), account: await this.describe(changed), recoveryCode };
  }

  /**
   * A new password for someone who is signed in. Ends every other session and replaces the recovery
   * code, so that whoever has learned the old ones is out.
   */
  async changePassword(account: AccountRow, current: string, password: string, pin: string | null) {
    // Children may know the password of the family.
    if (this.isControlled(account) && account.pinHash) await this.checkPin(account, pin ?? '');
    await this.checkPassword(account, current);
    const recoveryCode = createRecoveryCode();
    const passwordHash = await hashSecret(password);
    let stale = false;
    const changed = await this.store.changeAccount(account.id, (row) => {
      stale = row.passwordHash !== account.passwordHash;
      return stale ? row : { ...row, passwordHash, recoveryHash: hashToken(normalizeCode(recoveryCode)) };
    });
    if (!changed || stale) throw new AccountError(409, 'The password has just been changed. Please sign in again.');
    await this.store.deleteSessionsOf(account.id);
    return { token: await this.startSession(account.id), account: await this.describe(changed), recoveryCode };
  }

  async signOut(token: string): Promise<void> {
    await this.store.deleteSession(hashToken(token));
  }

  /** Who is signed in with this token. */
  async find(token: string | null): Promise<AccountRow | null> {
    if (!token) return null;
    const session = await this.store.session(hashToken(token));
    if (!session || session.expires < this.now()) return null;
    return this.store.account(session.accountId);
  }

  async describe(account: AccountRow): Promise<AccountInfo> {
    const profiles = await this.store.profiles(account.id);
    return {
      user: account.user,
      kind: account.kind,
      hasPin: account.pinHash !== null,
      controlled: this.isControlled(account),
      profiles: profiles.map((row) => this.describeProfile(account, row)),
    };
  }

  /** The first PIN needs the password, a new one the old PIN. */
  async setPin(account: AccountRow, pin: string, secret: string): Promise<AccountInfo> {
    this.requireControls(account);
    if (account.pinHash) await this.checkPin(account, secret);
    else await this.checkPassword(account, secret);
    const pinHash = await hashSecret(pin);
    const changed = await this.store.changeAccount(account.id, (row) =>
      row.pinHash === account.pinHash ? { ...row, pinHash } : row,
    );
    return this.describe(changed ?? account);
  }

  async checkPin(account: AccountRow, pin: string): Promise<void> {
    const { pinHash } = account;
    if (!pinHash) throw new AccountError(403, 'Please choose a PIN for the parents first.');
    if (!(await this.tryOpen(account, 'pin', () => isSecret(pin, pinHash)))) {
      throw new AccountError(403, 'This PIN is wrong.');
    }
  }

  async deleteAccount(account: AccountRow, secret: string): Promise<void> {
    await this.confirm(account, secret);
    await this.store.deleteAccount(account.id);
  }

  // Profiles

  async addProfile(account: AccountRow, name: PlayerName, look: CharacterLook, secret: string): Promise<AccountInfo> {
    if (account.kind === 'regular') throw new AccountError(403, 'Regular accounts have only one profile.');
    // A new profile has no time limit yet, so children cannot add one by themselves.
    if (this.isControlled(account)) await this.confirm(account, secret);
    if (!(await this.store.addProfile(this.newProfile(account.id, name, look), ACCOUNT_RULES.maxProfiles))) {
      throw new AccountError(409, 'There is no room for another profile.');
    }
    return this.describe(account);
  }

  async changeProfile(account: AccountRow, id: string, name: PlayerName, look: CharacterLook): Promise<AccountInfo> {
    await this.own(account, id);
    await this.store.changeProfile(id, (row) => ({ ...row, name: this.keptName(row, name), look: allowedLook(look, this.itemsLocked, row.progress) }));
    return this.describe(account);
  }

  async setLimits(
    account: AccountRow,
    id: string,
    together: TogetherChoice,
    dailyMinutes: DailyMinutes,
    pin: string,
  ): Promise<AccountInfo> {
    this.requireControls(account);
    await this.own(account, id);
    await this.checkPin(account, pin);
    await this.store.changeProfile(id, (row) => ({ ...row, together, dailyMinutes }));
    return this.describe(account);
  }

  async resetProfile(account: AccountRow, id: string, secret: string): Promise<AccountInfo> {
    await this.own(account, id);
    await this.confirm(account, secret);
    await this.store.changeProfile(id, (row) => ({ ...row, progress: { ...NO_PROGRESS }, look: allowedLook(row.look, this.itemsLocked) }));
    return this.describe(account);
  }

  async deleteProfile(account: AccountRow, id: string, secret: string): Promise<AccountInfo> {
    await this.own(account, id);
    await this.confirm(account, secret);
    if ((await this.store.profiles(account.id)).length <= 1) {
      throw new AccountError(409, 'This is the last profile. You can delete the whole account instead.');
    }
    await this.store.deleteProfile(id);
    return this.describe(account);
  }

  // Matches of a single player. They run in the browser, so only the time is certain.

  async startSolo(account: AccountRow, profileId: string) {
    const profile = await this.own(account, profileId);
    const secondsLeft = this.secondsLeft(account, profile);
    if (secondsLeft === 0) throw timeIsUp();
    const now = this.now();
    // One match per profile, so that nobody collects points for several at the same time.
    for (const [id, match] of this.solo) {
      if (match.profileId === profileId || now - match.started > SOLO_MS) this.solo.delete(id);
    }
    const match = randomUUID();
    this.solo.set(match, { accountId: account.id, profileId, started: now, lastBeat: now, seconds: 0 });
    return { match, secondsLeft };
  }

  async beatSolo(account: AccountRow, id: string, playing: boolean) {
    const match = this.ownMatch(account, id);
    const seconds = this.passTime(match, playing);
    const profile = await this.play(match.profileId, seconds);
    return { secondsLeft: this.secondsLeft(account, profile) };
  }

  async finishSolo(account: AccountRow, id: string, stats: SoloStats) {
    const match = this.ownMatch(account, id);
    this.solo.delete(id);
    const seconds = this.passTime(match, true);
    const { reward, profile } = await this.reward(
      match.profileId,
      plausible({ ...stats, seconds: match.seconds, finished: true, together: false }),
      seconds,
    );
    return { reward, secondsLeft: this.secondsLeft(account, profile) };
  }

  // Matches with others

  /** Permission to enter a room once. This is where the parents' settings are checked. */
  async createTicket(account: AccountRow, profileId: string, pin: string | null): Promise<string> {
    const profile = await this.own(account, profileId);
    if (this.isControlled(account)) {
      if (!account.pinHash) throw new AccountError(403, 'Please choose a PIN for the parents first.');
      if (profile.together === 'never') throw new AccountError(403, 'Playing together is switched off for you.');
      if (this.secondsLeft(account, profile) === 0) throw timeIsUp();
      if (profile.together === 'ask') {
        if (pin === null) throw new AccountError(403, 'A parent has to type the PIN first.');
        await this.checkPin(account, pin);
      }
    }
    const now = this.now();
    for (const [key, { expires }] of this.tickets) if (expires < now) this.tickets.delete(key);
    const ticket = createToken();
    this.tickets.set(hashToken(ticket), { profileId, expires: now + TICKET_MS });
    return ticket;
  }

  /** Every ticket works only once. */
  async useTicket(ticket: string): Promise<Visitor | null> {
    const key = hashToken(ticket);
    const found = this.tickets.get(key);
    this.tickets.delete(key);
    if (!found || found.expires < this.now()) return null;
    const profile = await this.store.profile(found.profileId);
    const account = profile && (await this.store.account(profile.accountId));
    if (!profile || !account) return null;
    const { id, accountId, look, progress } = profile;
    const name = this.shownName(profile);
    return { profileId: id, accountId, name, look: allowedLook(look, this.itemsLocked, progress), progress, limited: this.isControlled(account) };
  }

  /** After a match on this server. Returns null if the profile has been deleted. */
  async finishTogether(profileId: string, summary: MatchSummary): Promise<Reward | null> {
    if (!(await this.store.profile(profileId))) return null;
    return (await this.reward(profileId, summary, summary.seconds)).reward;
  }

  /**
   * Why someone who is already in a room may not begin another match, or null if
   * they may. The PIN is not asked for again.
   */
  async togetherRefusal(profileId: string): Promise<'off' | 'time' | null> {
    const profile = await this.store.profile(profileId);
    const account = profile && (await this.store.account(profile.accountId));
    // Deleted meanwhile.
    if (!profile || !account) return 'off';
    if (this.isControlled(account) && (!account.pinHash || profile.together === 'never')) return 'off';
    return this.secondsLeft(account, profile) === 0 ? 'time' : null;
  }

  // For the administration panel

  /** The way back in for somebody who has lost the password and the recovery code. Ends all pauses. */
  async issueRecoveryCode(accountId: string): Promise<string> {
    const recoveryCode = createRecoveryCode();
    const changed = await this.store.changeAccount(accountId, (row) => ({
      ...row,
      recoveryHash: hashToken(normalizeCode(recoveryCode)),
      passwordTries: 0,
      passwordBlockedUntil: 0,
      pinTries: 0,
      pinBlockedUntil: 0,
    }));
    if (!changed) throw new AccountError(404, 'This account does not exist.');
    return recoveryCode;
  }

  async signOutEverywhere(accountId: string): Promise<void> {
    await this.store.deleteSessionsOf(accountId);
  }

  /** Returns false for the last profile, because an account needs one. */
  async removeProfile(profileId: string): Promise<boolean> {
    const profile = await this.store.profile(profileId);
    if (!profile || (await this.store.profiles(profile.accountId)).length <= 1) return false;
    await this.store.deleteProfile(profileId);
    return true;
  }

  /** Throws away what nobody needs any more. */
  async tidyUp(): Promise<void> {
    await this.store.deleteSessionsBefore(this.now());
  }

  // Helpers

  private isControlled({ kind }: AccountRow): boolean {
    return this.config.parentalControls && kind === 'family';
  }

  private requireControls({ kind }: AccountRow): void {
    if (!this.config.parentalControls) throw new AccountError(403, 'Parental controls are switched off on this server.');
    if (kind !== 'family') throw new AccountError(403, 'Only family accounts have parental controls.');
  }

  /** Asks for the PIN if there is one, and for the password otherwise. */
  private async confirm(account: AccountRow, secret: string): Promise<void> {
    if (this.config.parentalControls && account.pinHash) await this.checkPin(account, secret);
    else await this.checkPassword(account, secret);
  }

  private async checkPassword(account: AccountRow, password: string): Promise<void> {
    if (!(await this.tryOpen(account, 'password', () => isSecret(password, account.passwordHash)))) {
      throw new AccountError(403, 'This password is wrong.');
    }
  }

  /**
   * Checks a secret and slows down guessing. The try is counted before the
   * check, so that many tries at the same moment do not help.
   */
  private async tryOpen({ id }: AccountRow, lock: Lock, check: () => Promise<boolean>): Promise<boolean> {
    const now = this.now();
    let blockedUntil = 0;
    await this.store.changeAccount(id, (row) => {
      blockedUntil = lock === 'pin' ? row.pinBlockedUntil : row.passwordBlockedUntil;
      if (blockedUntil > now) return row;
      const tries = (lock === 'pin' ? row.pinTries : row.passwordTries) + 1;
      const pause = pauseAfter(tries);
      return lock === 'pin'
        ? { ...row, pinTries: tries, pinBlockedUntil: now + pause }
        : { ...row, passwordTries: tries, passwordBlockedUntil: now + pause };
    });
    if (blockedUntil > now) throw pleaseWait(blockedUntil - now);
    if (!(await check())) {
      // Without names or addresses: enough to notice that somebody is guessing.
      console.warn(`A wrong ${lock === 'pin' ? 'PIN' : 'password'} was tried`);
      return false;
    }
    await this.store.changeAccount(id, (row) =>
      lock === 'pin' ? { ...row, pinTries: 0, pinBlockedUntil: 0 } : { ...row, passwordTries: 0, passwordBlockedUntil: 0 },
    );
    return true;
  }

  /** As `tryOpen` does for accounts that exist, but only in memory. */
  private countUnknown(user: string): void {
    const now = this.now();
    const found = this.unknown.get(user) ?? { tries: 0, blockedUntil: 0 };
    if (found.blockedUntil > now) throw pleaseWait(found.blockedUntil - now);
    const tries = found.tries + 1;
    // The oldest name goes first.
    this.unknown.delete(user);
    this.unknown.set(user, { tries, blockedUntil: now + pauseAfter(tries) });
    if (this.unknown.size > UNKNOWN_NAMES) this.unknown.delete(this.unknown.keys().next().value!);
  }

  private async startSession(accountId: string): Promise<string> {
    const token = createToken();
    await this.store.addSession({ tokenHash: hashToken(token), accountId, expires: this.now() + SESSION_DAYS * DAY });
    return token;
  }

  private newProfile(accountId: string, name: PlayerName, look: CharacterLook): ProfileRow {
    return {
      id: randomUUID(),
      accountId,
      name: typeof name === 'string' && !this.config.customNames ? randomName() : name,
      look: allowedLook(look, this.itemsLocked),
      progress: { ...NO_PROGRESS },
      together: 'ask',
      dailyMinutes: null,
      playedDay: this.today(),
      playedSeconds: 0,
    };
  }

  private describeProfile(account: AccountRow, row: ProfileRow): ProfileInfo {
    const { id, look, progress, together, dailyMinutes } = row;
    return { id, name: this.shownName(row), look: allowedLook(look, this.itemsLocked, progress), progress, together, dailyMinutes, secondsLeft: this.secondsLeft(account, row) };
  }

  /** Other people's profiles look as if they did not exist. */
  private async own(account: AccountRow, profileId: string): Promise<ProfileRow> {
    const profile = await this.store.profile(profileId);
    if (!profile || profile.accountId !== account.id) throw new AccountError(404, 'This profile does not exist.');
    return profile;
  }

  private ownMatch(account: AccountRow, id: string): SoloMatch {
    const match = this.solo.get(id);
    if (!match || match.accountId !== account.id) throw new AccountError(404, 'This match does not exist.');
    return match;
  }

  /** Seconds since the last call, if they were spent playing. */
  private passTime(match: SoloMatch, playing: boolean): number {
    const now = this.now();
    const seconds = playing ? Math.min(LONGEST_BEAT, Math.max(0, (now - match.lastBeat) / 1000)) : 0;
    match.lastBeat = now;
    match.seconds += seconds;
    return seconds;
  }

  private async play(profileId: string, seconds: number): Promise<ProfileRow> {
    return existing(await this.store.changeProfile(profileId, (row) => this.addTime(row, seconds)));
  }

  private async reward(profileId: string, summary: MatchSummary, newSeconds: number) {
    const { progression } = this.config;
    let before = NO_PROGRESS;
    const profile = existing(
      await this.store.changeProfile(profileId, (row) => {
        before = row.progress;
        return { ...this.addTime(row, newSeconds), progress: progression ? applyMatch(row.progress, summary) : row.progress };
      }),
    );
    // The time counts in any case.
    return { reward: progression ? { before, after: profile.progress } : null, profile };
  }

  private addTime(row: ProfileRow, seconds: number): ProfileRow {
    const today = this.today();
    return { ...row, playedDay: today, playedSeconds: (row.playedDay === today ? row.playedSeconds : 0) + seconds };
  }

  private secondsLeft(account: AccountRow, { dailyMinutes, playedDay, playedSeconds }: ProfileRow): number | null {
    if (dailyMinutes === null || !this.isControlled(account)) return null;
    const played = playedDay === this.today() ? playedSeconds : 0;
    return Math.max(0, Math.ceil(dailyMinutes * 60 - played));
  }

  /** In the time zone of the server. */
  private today(): string {
    const date = new Date(this.now());
    const two = (value: number): string => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  }
}

function pauseAfter(tries: number): number {
  return tries <= FREE_TRIES ? 0 : Math.min(LONGEST_PAUSE, FIRST_PAUSE * 2 ** (tries - FREE_TRIES - 1));
}

function pleaseWait(milliseconds: number): AccountError {
  const seconds = Math.ceil(milliseconds / 1000);
  const time = seconds > 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds} seconds`;
  return new AccountError(429, `Too many wrong tries. Please wait ${time}.`);
}

function timeIsUp(): AccountError {
  return new AccountError(403, 'That was all the playing time for today. See you tomorrow!');
}

function existing(profile: ProfileRow | null): ProfileRow {
  if (!profile) throw new AccountError(404, 'This profile does not exist.');
  return profile;
}
