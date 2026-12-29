import { APP_ID } from '../app';
import type { CharacterLook } from '../characters/CharacterLook';
import type { Reward } from './accounts';
import type { PlayerName } from './names';
import { NetClient, type NetClientEvents } from './NetClient';
import {
  PROTOCOL_VERSION,
  SERVER_PATH,
  type ClientMessages,
  type JoinOptions,
  type MatchInfo,
  type MatchSnapshot,
  type RoomInfo,
  type RosterEntry,
} from './protocol';

/** Kept until this tab is closed, to come back after the page was loaded again. */
const TOKEN_KEY = `${APP_ID}-room`;

export interface OnlinePlayEvents {
  /** Something in the room has changed. */
  onRoom(info: RoomInfo): void;
  /** A match begins, or goes on after a lost connection. */
  onMatch(info: MatchInfo): void;
  onRoster(roster: RosterEntry[]): void;
  onSnapshot(snapshot: MatchSnapshot): void;
  /** What the last match was worth. */
  onReward(reward: Reward): void;
  onConnection(working: boolean): void;
  /** Not in a room any more. The message may be empty. */
  onClosed(message: string): void;
}

function store(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Then the way back after loading the page again does not work.
  }
}

function storedToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

/** Being in a room with others, or not. */
export class OnlinePlay {
  private client: NetClient | null = null;
  /** Counts new rooms, so that an older way back is given up. */
  private entries = 0;

  constructor(
    private readonly events: OnlinePlayEvents,
    /** Pretended delay in milliseconds, for testing. */
    private readonly delay: number,
  ) {
  }

  get isConnected(): boolean {
    return this.client !== null;
  }

  async create(ticket: string | null, name: PlayerName, look: CharacterLook): Promise<void> {
    this.entries++;
    const connection = this.connection();
    connection.enter(await NetClient.create(this.address, this.options(ticket, name, look), connection.events, this.delay));
  }

  async join(code: string, ticket: string | null, name: PlayerName, look: CharacterLook): Promise<void> {
    this.entries++;
    const connection = this.connection();
    connection.enter(await NetClient.join(this.address, code, this.options(ticket, name, look), connection.events, this.delay));
  }

  /** Returns to the room from before the page was loaded, if there is one and `wanted` stays true. */
  async resume(wanted: () => boolean): Promise<void> {
    const token = storedToken();
    if (!token) return;
    const before = this.entries;
    const stillWanted = (): boolean =>
      wanted() && this.entries === before && !this.isConnected && storedToken() === token;
    const connection = this.connection();
    try {
      const client = await NetClient.resume(this.address, token, connection.events, {
        delay: this.delay,
        wanted: stillWanted,
      });
      if (stillWanted()) connection.enter(client);
      else await client.leave();
    } catch {
      // The room is gone, or too much time has passed.
      if (storedToken() === token) store(null);
    }
  }

  send<T extends keyof ClientMessages>(type: T, message: ClientMessages[T]): void {
    this.client?.send(type, message);
  }

  leave(): void {
    void this.client?.leave();
  }

  /**
   * The events of one connection. They only count after `enter`, and only while
   * it is the current one: an old or unwanted connection cannot disturb.
   */
  private connection(): { events: NetClientEvents; enter(client: NetClient): void } {
    let own: NetClient | null = null;
    const current = <T extends unknown[]>(use: (...args: T) => void) => (...args: T): void => {
      if (own && own === this.client) use(...args);
    };
    const { events } = this;
    return {
      enter: (client) => {
        own = client;
        this.client = client;
        store(client.token);
      },
      events: {
        onRoom: current((info) => events.onRoom(info)),
        onMatch: current((info) => events.onMatch(info)),
        onRoster: current((roster) => events.onRoster(roster)),
        onSnapshot: current((snapshot) => events.onSnapshot(snapshot)),
        onReward: current((reward) => events.onReward(reward)),
        onDropped: current(() => events.onConnection(false)),
        onRestored: current(() => {
          store(this.client?.token ?? null);
          events.onConnection(true);
        }),
        onClosed: current((message) => {
          this.client = null;
          store(null);
          events.onClosed(message);
        }),
      },
    };
  }

  /** The game server is reached through the website, so it needs no address of its own. */
  private get address(): string {
    return window.location.origin + SERVER_PATH;
  }

  private options(ticket: string | null, name: PlayerName, look: CharacterLook): JoinOptions {
    return { version: PROTOCOL_VERSION, ticket, name, look };
  }
}
