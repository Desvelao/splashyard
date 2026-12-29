import type { CharacterLook } from '../../src/characters/CharacterLook';
import type { AccountKind, DailyMinutes, TogetherChoice } from '../../src/net/accounts';
import type { PlayerName } from '../../src/net/names';
import type { Progress } from '../../src/progress/progress';

/** Everything that is kept about an account. There is no e-mail, real name, birthday or address. */
export interface AccountRow {
  id: string;
  kind: AccountKind;
  user: string;
  passwordHash: string;
  recoveryHash: string;
  pinHash: string | null;
  /** Wrong tries in a row, and until when no further ones are accepted (milliseconds since 1970). */
  passwordTries: number;
  passwordBlockedUntil: number;
  pinTries: number;
  pinBlockedUntil: number;
}

export interface ProfileRow {
  id: string;
  accountId: string;
  name: PlayerName;
  look: CharacterLook;
  progress: Progress;
  together: TogetherChoice;
  dailyMinutes: DailyMinutes;
  /** The day that `playedSeconds` belongs to, such as 2026-12-22. */
  playedDay: string;
  playedSeconds: number;
}

/** What the administrator sees in the list. */
export interface ListedAccount {
  id: string;
  user: string;
  kind: AccountKind;
  players: number;
}

export interface SessionRow {
  tokenHash: string;
  accountId: string;
  expires: number;
}

/** How much there is, for monitoring. */
export interface Counts {
  accounts: Record<AccountKind, number>;
  profiles: number;
}

/**
 * Where accounts are kept. The `change` functions get the stored state and return
 * the new one; nobody else can change it in between.
 */
export interface Store {
  /** Returns false if the user name is taken. */
  addAccount(account: AccountRow, profile: ProfileRow): Promise<boolean>;
  account(id: string): Promise<AccountRow | null>;
  accountOf(user: string): Promise<AccountRow | null>;
  /** Accounts whose user name contains the text, in alphabetical order, and how many there are in all. */
  list(search: string, offset: number, limit: number): Promise<{ rows: ListedAccount[]; total: number }>;
  changeAccount(id: string, change: (row: AccountRow) => AccountRow): Promise<AccountRow | null>;
  /** Also deletes the profiles and sessions. */
  deleteAccount(id: string): Promise<void>;

  /** Oldest first. */
  profiles(accountId: string): Promise<ProfileRow[]>;
  profile(id: string): Promise<ProfileRow | null>;
  /** Returns false if the account has `max` profiles already. */
  addProfile(profile: ProfileRow, max: number): Promise<boolean>;
  changeProfile(id: string, change: (row: ProfileRow) => ProfileRow): Promise<ProfileRow | null>;
  deleteProfile(id: string): Promise<void>;

  addSession(session: SessionRow): Promise<void>;
  session(tokenHash: string): Promise<SessionRow | null>;
  deleteSession(tokenHash: string): Promise<void>;
  deleteSessionsOf(accountId: string): Promise<void>;
  deleteSessionsBefore(time: number): Promise<void>;

  counts(): Promise<Counts>;

  /** Fails if the data cannot be reached. */
  ping(): Promise<void>;
  close(): Promise<void>;
}
