import { readLook } from '../../src/characters/CharacterLook';
import { ACCOUNT_KINDS, DAILY_CHOICES, TOGETHER_CHOICES } from '../../src/net/accounts';
import { isPlayerName } from '../../src/net/names';
import { readProgress } from '../../src/progress/progress';
import type { AccountRow, ProfileRow } from './Store';

/** A row of either database. Both have the same names for the columns. */
export type Row = Record<string, unknown>;

// The kind with the stricter rules, should the database ever contain something unknown.
export const toKind = (value: unknown) => ACCOUNT_KINDS.find((one) => one === value) ?? 'family';

export const toAccount = (row: Row): AccountRow => ({
  id: String(row.id),
  kind: toKind(row.kind),
  user: String(row.user_name),
  passwordHash: String(row.password_hash),
  recoveryHash: String(row.recovery_hash),
  pinHash: row.pin_hash === null ? null : String(row.pin_hash),
  passwordTries: Number(row.password_tries),
  passwordBlockedUntil: Number(row.password_blocked_until),
  pinTries: Number(row.pin_tries),
  pinBlockedUntil: Number(row.pin_blocked_until),
});

export const toProfile = (row: Row): ProfileRow => ({
  id: String(row.id),
  accountId: String(row.account_id),
  name: isPlayerName(row.name) ? row.name : [0, 0],
  look: readLook(row.look),
  progress: readProgress(row.progress),
  // The strictest choice, should the database ever contain something unknown.
  together: TOGETHER_CHOICES.find((one) => one === row.together) ?? 'never',
  dailyMinutes: DAILY_CHOICES.find((one) => one === row.daily_minutes) ?? null,
  playedDay: String(row.played_day),
  playedSeconds: Number(row.played_seconds),
});
