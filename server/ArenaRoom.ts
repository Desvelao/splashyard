import { randomInt } from 'node:crypto';
import { Room, ServerError, type AuthContext, type Client, type Deferred } from '@colyseus/core';
import { DEFAULT_BOT_LEVEL } from '../src/bots/BotConfig';
import type { CharacterLook } from '../src/characters/CharacterLook';
import type { TeamId } from '../src/game/Competitor';
import { GameLoop } from '../src/game/GameLoop';
import { MAPS } from '../src/maps/maps';
import { freeName, nameText, randomName, type PlayerName } from '../src/net/names';
import {
  CLOSE,
  ONLINE,
  ONLINE_MODES,
  type ClientMessages,
  type RoomConfig,
  type RoomInfo,
  type ServerMessages,
} from '../src/net/protocol';
import { NO_PROGRESS, type Progress } from '../src/progress/progress';
import { allowedLook, itemsLocked } from '../src/progress/unlocks';
import { allowedWeapons, DEFAULT_WEAPON_RULES, type WeaponRules } from '../src/weapons/weaponRules';
import type { Accounts, Visitor } from './accounts/Accounts';
import { isSameSite } from './origin';
import { OnlineMatch, type Person } from './OnlineMatch';
import { readConfig, readJoin, readPacket, readProfile } from './validation';

/** Without vowels, so that no words appear, and without characters that look alike. */
const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
const CODE_LENGTH = 6;
/** So many senseless messages are forgiven, for example after an update. */
const MAX_MISTAKES = 10;
const TICKS_PER_SECOND = 60;
const OUT_OF_DATE = 'This game is out of date. Please reload the page.';
/** Shown to the player as it is. */
const REFUSED = 403;
const GOODBYE_MS = 100;
const PACKETS_PER_SECOND = TICKS_PER_SECOND / ONLINE.stepsPerPacket;
/**
 * After a stalled connection, all input of that time arrives at once. A silent
 * connection ends after nine seconds, so this many packets must be accepted.
 */
const MAX_INPUT_BURST = PACKETS_PER_SECOND * 10;
/** What one connection may send in a second at all: such a burst and more. Above it, the framework ends it. */
const MAX_MESSAGES_PER_SECOND = MAX_INPUT_BURST + 60;
/** Choices in the room, which are sent on to everybody. */
const MAX_CHOICES_PER_SECOND = 8;

interface Member {
  id: string;
  name: PlayerName;
  look: CharacterLook;
  team: TeamId;
  connected: boolean;
  mistakes: number;
  choices: number;
  /** Input packets that may still arrive. Grows again twice as fast as they are sent normally. */
  packets: number;
  /** Missing for guests. */
  account: { id: string; profile: string; limited: boolean } | null;
  progress: Progress;
  /** While the connection is lost: rejecting it ends the wait at once. */
  reconnection?: Deferred<Client>;
}

/** What is known about someone who wants to come in. */
type Entry = Visitor | 'guest';

function createCode(): string {
  return Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
}

/**
 * A private room. It can only be found with its code. Everything that players
 * send is checked here, and nothing about them is written down anywhere.
 */
export class ArenaRoom extends Room {
  /** Set by the server before the first room opens. Without accounts, everybody is a guest. */
  static accounts: Accounts | null = null;
  override maxClients = ONLINE.maxPlayers;
  override maxMessagesPerSecond = MAX_MESSAGES_PER_SECOND;
  // There is no shared state: snapshots are sent instead.
  override patchRate = null;
  private readonly members = new Map<string, Member>();
  /** Accounts that the host has removed. Forgotten when the room closes. */
  private readonly blocked = new Set<string>();
  /** Who has asked the host to remove whom. */
  private readonly reports = new Map<string, Set<string>>();
  private readonly loop = new GameLoop(() => this.step());
  private host = '';
  /** The host's own choice. `locked` of the framework is also true while the room is full. */
  private hostLocked = false;
  private count = 0;
  private config: RoomConfig = {
    map: MAPS[0]!.id,
    mode: ONLINE_MODES[0]!.id,
    minutes: ONLINE.minutes[1],
    botCount: null,
    botLevel: DEFAULT_BOT_LEVEL,
    weapons: null,
    hitZones: false,
  };
  private match: OnlineMatch | null = null;
  private matchCount = 0;
  private steps = 0;
  private starting = false;

  static override async onAuth(_token: string, options: unknown, context: AuthContext): Promise<unknown> {
    if (!isSameSite(context.headers)) throw new ServerError(403, 'Not from this website');
    const join = readJoin(options);
    if (!join) throw new ServerError(400, OUT_OF_DATE);
    const { accounts } = ArenaRoom;
    if (accounts && join.ticket) {
      const visitor = await accounts.useTicket(join.ticket).catch(() => null);
      if (!visitor) throw new ServerError(REFUSED, 'That took too long. Please try again.');
      return visitor satisfies Entry;
    }
    if (accounts && accounts.config.guests !== 'all') throw new ServerError(REFUSED, 'Please sign in to play together.');
    return 'guest' satisfies Entry;
  }

  override async onCreate(): Promise<void> {
    this.roomId = createCode();
    // Not listed anywhere, and never offered to strangers.
    await this.setPrivate(true);
    // Measures the time itself: the framework's clock loses a little with every message.
    let last = performance.now();
    this.setTimestep(() => {
      const now = performance.now();
      this.loop.advance((now - last) / 1000);
      last = now;
    }, 1000 / TICKS_PER_SECOND);

    this.onMessage('input', (client: Client, message: unknown) => {
      const member = this.memberOf(client);
      if (member && --member.packets < 0) return void client.leave(CLOSE.misbehaved);
      const packet = readPacket(message);
      if (!packet) this.mistake(client);
      else this.match?.receive(member?.id ?? '', packet);
    });
    this.choice('profile', (member, message) => {
      const profile = readProfile(message);
      if (!profile || this.isBusy) return profile !== null;
      if (this.mayUse(profile.name)) member.name = freeName(profile.name, this.takenNames(member));
      member.look = allowedLook(profile.look, this.itemsLocked, member.progress);
      return true;
    });
    this.choice('team', (member) => {
      if (this.isBusy) return true;
      const other = member.team === 'blue' ? 'orange' : 'blue';
      if (this.teamSize(other) < ONLINE.maxTeamSize) member.team = other;
      return true;
    });
    this.choice('report', (member, message) => {
      if (typeof message !== 'string') return false;
      if (message === member.id || message === this.host || !this.isHere(message)) return true;
      const by = this.reports.get(message) ?? new Set();
      this.reports.set(message, by.add(member.id));
      return true;
    });
    this.hostChoice('configure', (message) => {
      const config = readConfig(message);
      if (config && !this.isBusy) this.config = config;
      return config !== null;
    });
    this.hostChoice('lock', (message) => {
      if (typeof message !== 'boolean') return false;
      this.setHostLock(message);
      return true;
    });
    this.hostChoice('remove', (message) => {
      if (typeof message !== 'string') return false;
      // Among the members, so that somebody whose connection is lost can be removed, too.
      const [sessionId, member] = [...this.members].find(([, one]) => one.id === message) ?? [];
      if (!member || message === this.host) return true;
      // Guests cannot be recognized, so the room is locked to keep them out.
      if (member.account) this.blocked.add(member.account.id);
      else this.setHostLock(true);
      // Without a connection there is nobody to tell. `onLeave` follows at once.
      if (member.reconnection) void member.reconnection.reject(false);
      else this.clients.find((client) => client.sessionId === sessionId)?.leave(CLOSE.removed);
      return true;
    });
    this.hostChoice('start', () => {
      void this.startMatch();
      return true;
    });
  }

  private mayUse(name: PlayerName): boolean {
    return typeof name !== 'string' || (ArenaRoom.accounts?.config.customNames ?? false);
  }

  private get itemsLocked(): boolean {
    return itemsLocked(ArenaRoom.accounts?.config ?? null);
  }

  override onUnhandledMessage(client: Client): void {
    this.mistake(client);
  }

  override onJoin(client: Client, options: unknown, auth?: Entry): void {
    const join = readJoin(options);
    if (!join || !auth) throw new ServerError(400, OUT_OF_DATE);
    const visitor = auth === 'guest' ? null : auth;
    if (visitor && this.blocked.has(visitor.accountId)) {
      // The browser only learns the reason once it is inside. Until then it is
      // not a member: it hears nothing about the room and cannot do anything.
      setTimeout(() => client.leave(CLOSE.removed), GOODBYE_MS);
      return;
    }
    const progress = visitor?.progress ?? NO_PROGRESS;
    const member: Member = {
      // Short numbers instead of the connection's own id, which others must not know.
      id: `p${++this.count}`,
      name: freeName(visitor?.name ?? (this.mayUse(join.name) ? join.name : randomName()), this.takenNames()),
      look: visitor?.look ?? allowedLook(join.look, this.itemsLocked),
      team: this.teamSize('orange') < this.teamSize('blue') ? 'orange' : 'blue',
      connected: true,
      mistakes: 0,
      choices: 0,
      packets: MAX_INPUT_BURST,
      account: visitor && { id: visitor.accountId, profile: visitor.profileId, limited: visitor.limited },
      progress,
    };
    this.members.set(client.sessionId, member);
    this.host ||= member.id;
    if (this.match) {
      this.match.add(this.person(member));
      this.tell(client, 'match', this.match.info(member.id));
      this.tellAll('roster', this.match.roster());
    }
    this.tellRoom();
  }

  /** The connection was lost, but not on purpose. */
  override async onDrop(client: Client, code?: number): Promise<void> {
    const member = this.memberOf(client);
    if (!member) return;
    // Sent away on purpose, so there is no way back with the old token. `onLeave` follows at once.
    if (Object.values(CLOSE).some((reason) => reason === code)) return;
    member.connected = false;
    this.match?.setConnected(member.id, false);
    this.chooseHost();
    this.tellRoom();
    // Ends by itself: either onReconnect or onLeave follows.
    member.reconnection = this.allowReconnection(client, ONLINE.reconnectSeconds);
    member.reconnection.catch(() => {});
  }

  override onReconnect(client: Client): void {
    const member = this.memberOf(client);
    // Sent away just as the connection came back.
    if (!member) return void client.leave(CLOSE.removed);
    member.connected = true;
    delete member.reconnection;
    this.match?.setConnected(member.id, true);
    if (this.match) this.tell(client, 'match', this.match.info(member.id));
    this.chooseHost();
    this.tellRoom();
  }

  override onLeave(client: Client): void {
    this.forget(client.sessionId);
  }

  /** Takes somebody out of the room. Does nothing the second time. */
  private forget(sessionId: string): void {
    const member = this.members.get(sessionId);
    this.members.delete(sessionId);
    if (!member) return;
    this.reports.delete(member.id);
    for (const by of this.reports.values()) by.delete(member.id);
    if (this.match) {
      void this.reward(member, this.match);
      this.match.remove(member.id);
      this.tellAll('roster', this.match.roster());
    }
    member.connected = false;
    this.chooseHost();
    this.tellRoom();
  }

  override onDispose(): void {
    this.match?.dispose();
    this.match = null;
  }

  private setHostLock(locked: boolean): void {
    this.hostLocked = locked;
    void (locked ? this.lock() : this.unlock());
  }

  private get isBusy(): boolean {
    return this.match !== null || this.starting;
  }

  private step(): void {
    const { match } = this;
    this.steps++;
    for (const member of this.members.values()) member.packets = Math.min(MAX_INPUT_BURST, member.packets + 1);
    if (this.steps % TICKS_PER_SECOND === 0) for (const member of this.members.values()) member.choices = 0;
    if (!match) return;
    match.step();
    if (this.steps % ONLINE.stepsPerSnapshot !== 0 && !match.isOver) return;
    const snapshots = match.takeSnapshots();
    for (const client of this.clients) {
      const snapshot = snapshots.get(this.memberOf(client)?.id ?? '');
      if (snapshot) this.tell(client, 'snapshot', snapshot);
    }
    if (!match.isOver) return;
    this.match = null;
    for (const member of this.members.values()) void this.reward(member, match);
    match.dispose();
    this.tellRoom();
  }

  /** Writes down what someone has done in the match, and tells them. */
  private async reward(member: Member, match: OnlineMatch): Promise<void> {
    // Read at once, because the match goes on or is thrown away.
    const summary = match.summary(member.id);
    const { accounts } = ArenaRoom;
    if (!summary || !member.account || !accounts) return;
    try {
      const reward = await accounts.finishTogether(member.account.profile, summary);
      if (!reward) return;
      member.progress = reward.after;
      const client = this.clients.find((one) => this.memberOf(one) === member);
      if (client) this.tell(client, 'reward', reward);
    } catch {
      console.error('The result of a match could not be saved');
    }
  }

  /**
   * Before a match: whoever may not play together any more has to leave. The
   * parents may have changed something since the player came into the room.
   */
  private async sendHome(): Promise<void> {
    const { accounts } = ArenaRoom;
    if (!accounts) return;
    // All members: somebody whose connection is lost still takes part in the next match.
    const checks = [...this.members].map(async ([sessionId, { account }]) => {
      if (!account) return null;
      // If it cannot be checked, parents' settings count as a refusal.
      const refusal = await accounts.togetherRefusal(account.profile).catch(() => (account.limited ? 'unchecked' : null));
      return refusal && { sessionId, code: { off: CLOSE.switchedOff, time: CLOSE.timeUp, unchecked: CLOSE.unchecked }[refusal] };
    });
    for (const refused of await Promise.all(checks)) {
      if (!refused) continue;
      // A connection may have broken or come back while the checks ran, so look only now.
      const client = this.clients.find((one) => one.sessionId === refused.sessionId);
      if (client) client.leave(refused.code);
      else void this.members.get(refused.sessionId)?.reconnection?.reject(false);
      // Leaving takes a moment. The match must not begin with them.
      this.forget(refused.sessionId);
    }
  }

  private async startMatch(): Promise<void> {
    if (this.isBusy) return;
    this.starting = true;
    try {
      await this.sendHome();
      if (this.members.size === 0) return;
      const { config } = this;
      const map = await MAPS.find(({ id }) => id === config.map)!.load();
      const mode = ONLINE_MODES.find(({ id }) => id === config.mode)!;
      const members = [...this.members.values()];
      const match = await OnlineMatch.create({
        number: ++this.matchCount,
        map,
        mode,
        seconds: config.minutes * 60,
        botCount: config.botCount,
        weapons: allowedWeapons(this.weaponRules, config.weapons, mode.startWeapon),
        botLevel: config.botLevel,
        hitZones: config.hitZones,
        people: members.map((member) => this.person(member)),
      });
      // People may have come or gone while the map was loading.
      for (const { id } of members) if (!this.isHere(id)) match.remove(id);
      for (const member of this.members.values()) if (!members.includes(member)) match.add(this.person(member));
      for (const { id, connected } of this.members.values()) if (!connected) match.setConnected(id, false);
      this.match = match;
    } finally {
      this.starting = false;
      if (!this.match) this.tellRoom();
    }
    for (const client of this.clients) {
      const member = this.memberOf(client);
      if (member) this.tell(client, 'match', this.match.info(member.id));
    }
    this.tellRoom();
  }

  /** The administrator can change them at any time. */
  private get weaponRules(): WeaponRules {
    return ArenaRoom.accounts?.config.weapons ?? DEFAULT_WEAPON_RULES;
  }

  private person({ id, name, look, team }: Member): Person {
    return { id, name: nameText(name), look, team };
  }

  private isHere(id: string): boolean {
    return [...this.members.values()].some((member) => member.id === id);
  }

  private memberOf(client: Client): Member | undefined {
    return this.members.get(client.sessionId);
  }

  private teamSize(team: TeamId): number {
    return [...this.members.values()].filter((member) => member.team === team).length;
  }

  private takenNames(except?: Member): string[] {
    return [...this.members.values()].filter((member) => member !== except).map(({ name }) => nameText(name));
  }

  /** The host stays the same as long as possible. */
  private chooseHost(): void {
    const members = [...this.members.values()];
    if (members.some(({ id, connected }) => id === this.host && connected)) return;
    this.host = (members.find(({ connected }) => connected) ?? members[0])?.id ?? '';
  }

  /** Registers a message that changes something for everybody. The reader returns false for nonsense. */
  private choice(type: keyof ClientMessages, use: (member: Member, message: unknown) => boolean): void {
    this.onMessage(type, (client: Client, message: unknown) => {
      const member = this.memberOf(client);
      if (!member) return;
      if (++member.choices > MAX_CHOICES_PER_SECOND || !use(member, message)) this.mistake(client);
      else this.tellRoom();
    });
  }

  private hostChoice(type: keyof ClientMessages, use: (message: unknown) => boolean): void {
    // Others cannot press these buttons, so their messages count as mistakes.
    this.choice(type, (member, message) => member.id === this.host && use(message));
  }

  private mistake(client: Client): void {
    const member = this.memberOf(client);
    if (member && ++member.mistakes > MAX_MISTAKES) client.leave(CLOSE.misbehaved);
  }

  private tell<T extends keyof ServerMessages>(client: Client, type: T, message: ServerMessages[T]): void {
    client.send(type, message);
  }

  private tellAll<T extends keyof ServerMessages>(type: T, message: ServerMessages[T]): void {
    this.broadcast(type, message);
  }

  private tellRoom(): void {
    const info = {
      code: this.roomId,
      host: this.host,
      locked: this.hostLocked,
      playing: this.isBusy,
      config: this.config,
      weaponRules: this.weaponRules,
      members: [...this.members.values()].map(({ id, name, look, team, connected }) => ({
        id,
        name: nameText(name),
        look,
        team,
        away: !connected,
      })),
    } satisfies Omit<RoomInfo, 'you' | 'members'> & { members: unknown };
    for (const client of this.clients) {
      const member = this.memberOf(client);
      if (!member) continue;
      const members = info.members.map((one) => {
        const by = this.reports.get(one.id);
        // Only the host learns that somebody has asked, and never who it was.
        return { ...one, reported: by?.has(member.id) ?? false, reports: member.id === this.host ? (by?.size ?? 0) : 0 };
      });
      this.tell(client, 'room', { ...info, members, you: member.id });
    }
  }
}
