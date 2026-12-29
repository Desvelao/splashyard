import { t, tText } from '../i18n/language';
import { Client, type Room } from '@colyseus/sdk';
import type { Reward } from './accounts';
import {
  CLOSE,
  ONLINE,
  ROOM_NAME,
  type ClientMessages,
  type JoinOptions,
  type MatchInfo,
  type MatchSnapshot,
  type RoomInfo,
  type RosterEntry,
} from './protocol';

export interface NetClientEvents {
  onRoom(info: RoomInfo): void;
  onMatch(info: MatchInfo): void;
  onRoster(roster: RosterEntry[]): void;
  onSnapshot(snapshot: MatchSnapshot): void;
  onReward(reward: Reward): void;
  /** The connection broke; it is being repaired. */
  onDropped(): void;
  onRestored(): void;
  /** The connection has ended. The message is for the player; empty if they left on purpose. */
  onClosed(message: string): void;
}

/** Thrown with a message that players can understand. */
export class JoinError extends Error {}

const CLOSED_ON_PURPOSE = 4000;
const LONGEST_PAUSE = 3000;
/**
 * Enough to keep trying for as long as the server keeps the place: the pauses
 * grow from 0.2 seconds to the longest one, which the first few do not reach.
 */
const RETRIES = Math.ceil((ONLINE.reconnectSeconds * 1000) / LONGEST_PAUSE) + 4;
/** The server notices a silent end of a connection after at most nine seconds. */
const RESUME_TRIES = 8;
const RESUME_PAUSE = 1500;

function explain(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? Number(error.code) : 0;
  const message = error instanceof Error ? error.message : '';
  if (code === 400 || code === 403 || code === 429 || code === 503) return tText(message);
  if (/locked/i.test(message)) return t('This room is locked or full.');
  if (/not found|invalid|seat|expired/i.test(message)) return t('There is no room with this code.');
  return t('The game server cannot be reached. Is it running?');
}

/** The connection to a room on the game server. */
export class NetClient {
  private leaving = false;

  private constructor(
    private readonly room: Room,
    events: NetClientEvents,
    /** Pretends that the connection is slow, for testing. Milliseconds each way. */
    private readonly delay: number,
  ) {
    room.reconnection.maxRetries = RETRIES;
    room.reconnection.maxDelay = LONGEST_PAUSE;
    // Also right after joining, when small hiccups are most likely.
    room.reconnection.minUptime = 0;
    // Old input is useless by the time the connection is back.
    room.reconnection.maxEnqueuedMessages = 0;
    room.onMessage('room', (info: RoomInfo) => this.later(() => events.onRoom(info)));
    room.onMessage('match', (info: MatchInfo) => this.later(() => events.onMatch(info)));
    room.onMessage('roster', (roster: RosterEntry[]) => this.later(() => events.onRoster(roster)));
    room.onMessage('snapshot', (snapshot: MatchSnapshot) => this.later(() => events.onSnapshot(snapshot)));
    room.onMessage('reward', (reward: Reward) => this.later(() => events.onReward(reward)));
    room.onDrop(() => events.onDropped());
    // Colyseus reports this just before it takes over the new token, so wait for that.
    room.onReconnect(() => queueMicrotask(() => events.onRestored()));
    room.onLeave((code) => {
      if (this.leaving || code === CLOSED_ON_PURPOSE) events.onClosed('');
      else if (code === CLOSE.removed) events.onClosed(t('The host has removed you from the room.'));
      else if (code === CLOSE.timeUp) events.onClosed(t('That was all the playing time for today. See you tomorrow!'));
      else if (code === CLOSE.switchedOff) events.onClosed(t('Playing together is switched off for you. Your parents can change this.'));
      else if (code === CLOSE.unchecked) events.onClosed(t('The settings of your parents cannot be checked at the moment. Please try again later.'));
      else events.onClosed(t('The connection to the game server was lost.'));
    });
  }

  static async create(address: string, options: JoinOptions, events: NetClientEvents, delay = 0): Promise<NetClient> {
    return NetClient.open(new Client(address).create(ROOM_NAME, options), events, delay);
  }

  static async join(
    address: string,
    code: string,
    options: JoinOptions,
    events: NetClientEvents,
    delay = 0,
  ): Promise<NetClient> {
    return NetClient.open(new Client(address).joinById(code, options), events, delay);
  }

  /**
   * Comes back after the page was loaded again. The server only lets a player
   * back once it has noticed that the old connection is gone, which can take a
   * few seconds, so this tries several times while `wanted` returns true.
   */
  static async resume(
    address: string,
    token: string,
    events: NetClientEvents,
    { delay = 0, wanted = (): boolean => true, tries = RESUME_TRIES } = {},
  ): Promise<NetClient> {
    for (let i = 1; ; i++) {
      try {
        return await NetClient.open(new Client(address).reconnect(token), events, delay);
      } catch (error) {
        if (i >= tries || !wanted()) throw error;
        await new Promise((resolve) => setTimeout(resolve, RESUME_PAUSE));
        if (!wanted()) throw error;
      }
    }
  }

  private static async open(joining: Promise<Room>, events: NetClientEvents, delay: number): Promise<NetClient> {
    try {
      return new NetClient(await joining, events, delay);
    } catch (error) {
      throw new JoinError(explain(error));
    }
  }

  /** Allows this browser, and nobody else, to come back for a short time. */
  get token(): string {
    return this.room.reconnectionToken;
  }

  send<T extends keyof ClientMessages>(type: T, message: ClientMessages[T]): void {
    this.later(() => {
      if (this.room.connection.isOpen) this.room.send(type, message);
    });
  }

  async leave(): Promise<void> {
    this.leaving = true;
    await this.room.leave(true);
  }

  private later(action: () => void): void {
    if (this.delay > 0) setTimeout(action, this.delay);
    else action();
  }
}
