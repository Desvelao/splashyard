import type { CharacterLook } from '../characters/CharacterLook';
import type { Progress } from '../progress/progress';
import type { WeaponRules } from '../weapons/weaponRules';
import type { PlayerName } from './names';

/** What the browser and the server say to each other about accounts. */

export const API_PATH = '/api';

export const ACCOUNT_RULES = {
  /** Letters, digits, - and _. */
  user: /^[a-z0-9_-]{3,20}$/,
  password: { min: 8, max: 100 },
  pin: /^[0-9]{4,6}$/,
  maxProfiles: 6,
};

/**
 * Family: managed by parents, with a PIN and a profile for every child. Regular:
 * one account for every person, of any age, without a PIN.
 */
export const ACCOUNT_KINDS = ['family', 'regular'] as const;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];
/** What people can do without an account. */
export type GuestRights = 'alone' | 'all' | 'none';

/** Chosen by whoever runs the server. */
export interface PublicConfig {
  /** Which new accounts are allowed. Never empty. Others that exist go on working. */
  accounts: AccountKind[];
  signup: 'open' | 'closed';
  guests: GuestRights;
  parentalControls: boolean;
  /** Matches bring points, levels and stickers. */
  progression: boolean;
  /** Some things have to be earned with them. Only counts with progression. */
  lockItems: boolean;
  /** Players can type their own name. */
  customNames: boolean;
  weapons: WeaponRules;
}

export const TOGETHER_CHOICES = ['never', 'ask', 'always'] as const;
/** Whether a child may play with others: never, only with the PIN, or always. */
export type TogetherChoice = (typeof TOGETHER_CHOICES)[number];

/** Minutes per day; null is without a limit. */
export const DAILY_CHOICES = [null, 15, 30, 45, 60, 90, 120] as const;
export type DailyMinutes = (typeof DAILY_CHOICES)[number];

export interface ProfileInfo {
  id: string;
  name: PlayerName;
  look: CharacterLook;
  progress: Progress;
  together: TogetherChoice;
  dailyMinutes: DailyMinutes;
  /** Playing time that is left today. Null without a limit. */
  secondsLeft: number | null;
}

export interface AccountInfo {
  user: string;
  kind: AccountKind;
  hasPin: boolean;
  /** The parents' settings are in force. */
  controlled: boolean;
  profiles: ProfileInfo[];
}

export interface Reward {
  before: Progress;
  after: Progress;
}

/** Totals of a match of a single player, which only the browser knows. */
export interface SoloStats {
  soaks: number;
  targets: number;
  tiles: number;
  won: boolean;
}

/** Address, what is sent, and what comes back. */
export interface ApiCalls {
  '/config': [null, PublicConfig];
  /** For whoever watches over the server: 503 if the database does not answer. */
  '/health': [null, { ok: true }];
  '/me': [null, { account: AccountInfo | null }];
  '/sign-up': [
    { kind: AccountKind; user: string; password: string; pin: string | null; name: PlayerName; look: CharacterLook },
    { account: AccountInfo; recoveryCode: string },
  ];
  '/sign-in': [{ user: string; password: string }, { account: AccountInfo }];
  '/sign-out': [Record<string, never>, { account: null }];
  '/recover': [
    { user: string; recoveryCode: string; password: string; pin: string | null },
    { account: AccountInfo; recoveryCode: string },
  ];
  /** Signs out everywhere else. `pin` is needed by families with parental controls. */
  '/password': [{ current: string; password: string; pin: string | null }, { account: AccountInfo; recoveryCode: string }];
  /** `secret` is the old PIN, or the password for the first PIN. */
  '/pin': [{ pin: string; secret: string }, { account: AccountInfo }];
  '/check-pin': [{ pin: string }, { account: AccountInfo }];
  '/delete-account': [{ secret: string }, { account: null }];
  '/profile/add': [{ name: PlayerName; look: CharacterLook; secret: string }, { account: AccountInfo }];
  '/profile/change': [{ profile: string; name: PlayerName; look: CharacterLook }, { account: AccountInfo }];
  '/profile/limits': [
    { profile: string; together: TogetherChoice; dailyMinutes: DailyMinutes; pin: string },
    { account: AccountInfo },
  ];
  '/profile/reset': [{ profile: string; secret: string }, { account: AccountInfo }];
  '/profile/delete': [{ profile: string; secret: string }, { account: AccountInfo }];
  '/solo/start': [{ profile: string }, { match: string; secondsLeft: number | null }];
  /** `playing` tells whether the time since the last call was spent playing. */
  '/solo/beat': [{ match: string; playing: boolean }, { secondsLeft: number | null }];
  '/solo/finish': [{ match: string; stats: SoloStats }, { reward: Reward | null; secondsLeft: number | null }];
  '/ticket': [{ profile: string; pin: string | null }, { ticket: string }];
}

export type ApiPath = keyof ApiCalls;
/** These only read something. All others change something and are sent as POST. */
export const READING: readonly ApiPath[] = ['/config', '/health', '/me'];
