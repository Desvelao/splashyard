import { t } from '../i18n/language';
import { APP_ID } from '../app';
import {
  type AccountInfo,
  type ApiCalls,
  type ApiPath,
  type ProfileInfo,
  type PublicConfig,
  type Reward,
  type SoloStats,
} from '../net/accounts';
import { NO_PROGRESS, type Progress } from '../progress/progress';
import { allowedLook, itemsLocked } from '../progress/unlocks';
import type { Settings } from '../settings/Settings';
import { ApiError, callApi } from './callApi';
import { SoloReport } from './SoloReport';
import { DEFAULT_WEAPON_RULES, readPresets, type WeaponRules } from '../weapons/weaponRules';

/** Who plays in this tab. Forgotten when it is closed, so that the next child is asked again. */
const PROFILE_KEY = `${APP_ID}-profile`;
const RULES_KEY = `${APP_ID}-weapon-rules`;
const PROGRESSION_KEY = `${APP_ID}-progression`;
/** Milliseconds without a further change before a new look is saved. */
const SAVE_PAUSE = 600;
/** Seconds before the end of the playing time at which the player is told. */
const TIME_WARNING = 300;
/** Milliseconds until the server is asked again after it did not answer. The pause doubles up to the longest one. */
const FIRST_RETRY = 2000;
const LONGEST_RETRY = 60_000;

export const TIME_IS_UP = t('That was all the playing time for today. See you tomorrow!');

/** Whether someone can play with others: yes, with the PIN, or why not. */
export type TogetherAccess = 'yes' | 'pin' | 'sign-in' | 'choose' | 'never' | 'time' | 'no-pin';

type AccountPath = { [P in ApiPath]: ApiCalls[P][1] extends { account: AccountInfo | null } ? P : never }[ApiPath];

/**
 * The account in use, the player's profile, and what the server allows. The
 * server checks everything again; this only decides what the screens show.
 */
export class Account {
  /** Null as long as the server has not answered. Playing alone works anyway. */
  config: PublicConfig | null = null;
  info: AccountInfo | null = null;
  private readonly lastRules = rememberedRules();
  private readonly lastProgression = rememberedProgression();
  /** Whether the server has said who is signed in. Until then, the parents' limits are not known. */
  private known = false;
  private loading: Promise<void> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private retryPause = FIRST_RETRY;
  private profileId: string | null = null;
  private readonly listeners: Array<() => void> = [];
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private solo: SoloReport | null = null;
  /** Playing time left today, counted down here between two messages from the server. */
  private left: number | null = null;
  private warned = false;

  constructor(
    private readonly settings: Settings,
    /** Something the player should know, also during a match. */
    private readonly onNews: (message: string) => void,
    /** The server does not allow the match that has just begun. */
    private readonly onStop: (message: string) => void,
  ) {
    settings.follow(() => this.saveLater());
    globalThis.addEventListener?.('online', () => void this.refresh());
  }

  /** Which weapons can be chosen. Without the server, those from the last time. */
  get weaponRules(): WeaponRules {
    return this.config?.weapons ?? this.lastRules;
  }

  /** Whether matches bring points. Without the server, as it was the last time. */
  get progression(): boolean {
    return (this.config ?? this.lastProgression).progression;
  }

  get itemsLocked(): boolean {
    return itemsLocked(this.config ?? this.lastProgression);
  }

  get profile(): ProfileInfo | null {
    return this.info?.profiles.find(({ id }) => id === this.profileId) ?? null;
  }

  get progress(): Progress {
    return this.profile?.progress ?? NO_PROGRESS;
  }

  /** Calls the listener now and after every change. */
  follow(listener: () => void): void {
    this.listeners.push(listener);
    listener();
  }

  /** Asks the server who is signed in. Without an answer, it is asked again later. */
  load(): Promise<void> {
    this.loading ??= this.ask().finally(() => (this.loading = null));
    return this.loading;
  }

  /** Asks now if the server has not answered yet. */
  async refresh(): Promise<void> {
    if (!this.known) await this.load();
  }

  private async ask(): Promise<void> {
    clearTimeout(this.retryTimer);
    try {
      this.config = await callApi('/config', null);
      rememberRules(this.config.weapons);
      rememberProgression(this.config);
      // Typed on this computer while it was allowed.
      if (!this.config.customNames && !this.profile && typeof this.settings.data.onlineName === 'string') {
        this.settings.change({ onlineName: null });
      }
      const { account } = await callApi('/me', null);
      this.known = true;
      this.accept(account);
    } catch {
      this.changed();
      this.retryTimer = setTimeout(() => void this.refresh(), this.retryPause);
      this.retryPause = Math.min(LONGEST_RETRY, this.retryPause * 2);
    }
    // Something may be left from another player.
    if (!this.profile) this.settings.change({ look: allowedLook(this.settings.data.look, this.itemsLocked) });
  }

  /** Any call that changes the account. Throws an `ApiError` with a message for the player. */
  async act<P extends AccountPath>(path: P, body: ApiCalls[P][0]): Promise<ApiCalls[P][1]> {
    try {
      const answer = await callApi(path, body);
      this.accept((answer as { account: AccountInfo | null }).account);
      return answer;
    } catch (error) {
      this.checkSession(error);
      throw error;
    }
  }

  choose(id: string): void {
    const profile = this.info?.profiles.find((one) => one.id === id);
    if (!profile) return;
    this.profileId = id;
    remember(id);
    this.warned = false;
    this.setTime(profile.secondsLeft);
    this.settings.change({ look: profile.look, onlineName: profile.name });
    this.changed();
  }

  /** Why a match on this computer cannot begin, or null if it can. */
  get soloProblem(): 'sign-in' | 'choose' | 'time' | null {
    if (this.info && !this.profile) return 'choose';
    if (!this.info && this.config?.guests === 'none') return 'sign-in';
    return this.left === 0 ? 'time' : null;
  }

  get togetherAccess(): TogetherAccess {
    const { config, info, profile } = this;
    // Without an answer from the server, trying asks again, or shows what is wrong.
    if (!config || !this.known) return 'yes';
    if (!info) return config.guests === 'all' ? 'yes' : 'sign-in';
    if (!profile) return 'choose';
    if (!info.controlled) return 'yes';
    if (!info.hasPin) return 'no-pin';
    if (profile.together === 'never') return 'never';
    if (this.left === 0) return 'time';
    return profile.together === 'ask' ? 'pin' : 'yes';
  }

  /**
   * Permission to enter a room. Null for guests. Nobody enters before the
   * server has said who is signed in, or a child could pass as a guest.
   */
  async ticket(pin: string | null): Promise<string | null> {
    await this.refresh();
    if (!this.known) throw new ApiError(0, t('The game server cannot be reached. Is it running?'));
    if (this.info && !this.profile) throw new ApiError(0, t('First choose who is playing.'));
    if (!this.profile) return null;
    try {
      return (await callApi('/ticket', { profile: this.profile.id, pin })).ticket;
    } catch (error) {
      this.checkSession(error);
      throw error;
    }
  }

  // A match on this computer

  startSolo(): void {
    this.solo = null;
    if (!this.profile) return;
    const solo = new SoloReport(
      this.profile.id,
      (secondsLeft) => this.setTime(secondsLeft),
      (error) => {
        if (this.solo === solo && error instanceof ApiError) {
          if (error.status === 403) this.onStop(error.message);
          else this.onNews(t('This match does not count, because the server does not answer.'));
        }
        // Afterwards, because signing out forgets the match.
        this.checkSession(error);
      },
    );
    this.solo = solo;
  }

  pauseSolo(): void {
    this.solo?.pause();
  }

  resumeSolo(): void {
    this.solo?.resume();
  }

  async finishSolo(stats: SoloStats): Promise<Reward | null> {
    const { solo } = this;
    const reward = (await solo?.finish(stats)) ?? null;
    // Kept until here, so that the player hears if the result does not count.
    if (this.solo === solo) this.solo = null;
    if (reward) this.addReward(reward);
    return reward;
  }

  /** Forgets the match without a result. */
  dropSolo(): void {
    this.solo = null;
  }

  /** After any match. */
  addReward({ after }: Reward): void {
    const { profile } = this;
    if (!profile) return;
    profile.progress = after;
    this.changed();
  }

  /** Call with every picture while playing, alone or with others. */
  play(dt: number): void {
    this.solo?.tick(dt);
    this.countDown(dt);
  }

  private countDown(dt: number): void {
    if (this.left === null || this.left === 0) return;
    this.left = Math.max(0, this.left - dt);
    if (this.left === 0) this.onNews(t('Your playing time is over. You can finish this match.'));
    else if (this.left <= TIME_WARNING && !this.warned) {
      this.warned = true;
      const minutes = Math.ceil(this.left / 60);
      this.onNews(minutes === 1 ? t('You can play one more minute today.') : t('You can play {minutes} more minutes today.', { minutes }));
    }
  }

  private setTime(secondsLeft: number | null): void {
    if (secondsLeft === null || secondsLeft > TIME_WARNING) this.warned = false;
    // The message about the end is only shown once, by whoever notices it first.
    if (secondsLeft === 0 && this.left !== null && this.left > 0 && this.solo) this.countDown(this.left);
    this.left = secondsLeft;
  }

  private accept(info: AccountInfo | null): void {
    const before = this.profile;
    this.info = info;
    if (!info) {
      const wasSignedIn = this.profileId !== null;
      this.profileId = null;
      this.left = null;
      this.solo = null;
      remember(null);
      if (wasSignedIn) this.settings.change({ look: allowedLook(this.settings.data.look, this.itemsLocked) });
      this.changed();
      return;
    }
    const { profiles } = info;
    const wanted = this.profileId ?? remembered();
    const next = profiles.find(({ id }) => id === wanted) ?? (profiles.length === 1 ? profiles[0]! : null);
    if (next && next.id === before?.id) {
      this.setTime(next.secondsLeft);
      // After deleting the progress, some things cannot be worn any more.
      const look = allowedLook(this.settings.data.look, this.itemsLocked, next.progress);
      if (JSON.stringify(look) !== JSON.stringify(this.settings.data.look)) this.settings.change({ look });
      this.changed();
    } else if (next) {
      this.choose(next.id);
    } else {
      this.profileId = null;
      this.left = null;
      this.changed();
    }
  }

  /** Someone has signed out in another tab, or too much time has passed. */
  private checkSession(error: unknown): void {
    if (error instanceof ApiError && error.status === 401 && this.info) this.accept(null);
  }

  /** The profile keeps the look and the name. */
  private saveLater(): void {
    clearTimeout(this.saveTimer);
    const { profile } = this;
    if (!profile || !this.differs(profile)) return;
    this.saveTimer = setTimeout(() => {
      if (this.profile?.id !== profile.id) return;
      const { look, onlineName } = this.settings.data;
      // If this fails, the choice stays in the browser and is sent with the next change.
      this.act('/profile/change', { profile: profile.id, name: onlineName ?? profile.name, look }).catch(() => {});
    }, SAVE_PAUSE);
  }

  private differs({ look, name }: ProfileInfo): boolean {
    const { data } = this.settings;
    const key = (one: ProfileInfo['look']): string => [one.costume, one.color, one.hat, one.backpack, one.extra].join();
    return key(look) !== key(data.look) || String(name) !== String(data.onlineName ?? name);
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}

function rememberRules(rules: WeaponRules): void {
  try {
    localStorage.setItem(RULES_KEY, JSON.stringify(rules));
  } catch {
    // Then the usual ones count without the server.
  }
}

function rememberedRules(): WeaponRules {
  try {
    const { ownChoice, presets } = JSON.parse(localStorage.getItem(RULES_KEY) ?? '') as Partial<WeaponRules>;
    return { ownChoice: ownChoice !== false, presets: readPresets(presets) };
  } catch {
    return DEFAULT_WEAPON_RULES;
  }
}

type ProgressionRules = Pick<PublicConfig, 'progression' | 'lockItems'>;

function rememberProgression({ progression, lockItems }: PublicConfig): void {
  try {
    localStorage.setItem(PROGRESSION_KEY, JSON.stringify({ progression, lockItems }));
  } catch {
    // Then nothing is locked without the server.
  }
}

function rememberedProgression(): ProgressionRules {
  try {
    const { progression, lockItems } = JSON.parse(localStorage.getItem(PROGRESSION_KEY) ?? '') as Partial<ProgressionRules>;
    return { progression: progression !== false, lockItems: lockItems === true };
  } catch {
    return { progression: true, lockItems: false };
  }
}

function remember(id: string | null): void {
  try {
    if (id) sessionStorage.setItem(PROFILE_KEY, id);
    else sessionStorage.removeItem(PROFILE_KEY);
  } catch {
    // Then the player is asked again after loading the page.
  }
}

function remembered(): string | null {
  try {
    return sessionStorage.getItem(PROFILE_KEY);
  } catch {
    return null;
  }
}
