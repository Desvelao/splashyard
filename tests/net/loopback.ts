import { WEAPON_IDS } from '../../src/weapons/weaponRules';
import { DEFAULT_BOT_LEVEL, type BotLevel } from '../../src/bots/BotConfig';
import { DEFAULT_LOOK } from '../../src/characters/CharacterLook';
import type { Competitor, TeamId } from '../../src/game/Competitor';
import { STEP } from '../../src/game/GameLoop';
import type { GameModeConfig } from '../../src/game-modes/GameMode';
import type { MapConfig } from '../../src/maps/MapConfig';
import { NetWorld, type NetEvents } from '../../src/net/NetWorld';
import { ONLINE } from '../../src/net/protocol';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import type { MoveInput } from '../../src/player/PlayerMovement';
import type { WeaponInput } from '../../src/weapons/WeaponManager';
import { OnlineMatch } from '../../server/OnlineMatch';
import { readPacket } from '../../server/validation';
import { IDLE, seeded, STAND } from '../helpers';

export interface TestPlayer {
  id: string;
  world: NetWorld;
  log: string[];
  move: Partial<MoveInput>;
  weapon: Partial<WeaponInput>;
  /** Stops playing, as if a menu were open. */
  resting: boolean;
}

interface Options {
  /** True fills up the match. */
  bots?: boolean | number;
  weapons?: readonly string[];
  hitZones?: boolean;
  botLevel?: BotLevel;
  seconds?: number;
  teams?: TeamId[];
  /** One-way delay in simulation steps, and by how much it varies. */
  delay?: number;
  jitter?: number;
}

/** Connects browsers and server through a pretended network with a delay. */
export class Loopback {
  readonly players: TestPlayer[] = [];
  private time = 0;
  private readonly mail: Array<{ due: number; deliver: () => void }> = [];
  private readonly random = seeded(3);
  private steps = 0;

  private constructor(
    readonly server: OnlineMatch,
    private readonly options: Options,
  ) {}

  static async create(map: MapConfig, mode: GameModeConfig, people: number, options: Options = {}): Promise<Loopback> {
    const { bots = false, weapons = WEAPON_IDS, botLevel = DEFAULT_BOT_LEVEL, seconds = 120, teams = [], hitZones } = options;
    const server = await OnlineMatch.create({
      number: 1,
      map,
      mode,
      seconds,
      botCount: bots === true ? null : Number(bots),
      weapons,
      hitZones,
      botLevel,
      people: Array.from({ length: people }, (_, i) => ({
        id: `p${i + 1}`,
        name: `Player ${i + 1}`,
        look: DEFAULT_LOOK,
        team: teams[i] ?? (i % 2 === 0 ? 'blue' : 'orange'),
      })),
      random: seeded(11),
    });
    const link = new Loopback(server, options);
    for (let i = 0; i < people; i++) await link.connect(`p${i + 1}`, map, mode);
    return link;
  }

  async connect(id: string, map: MapConfig, mode: GameModeConfig): Promise<TestPlayer> {
    const log: string[] = [];
    const events = new Proxy({} as NetEvents, {
      get: (_, name) => (...args: unknown[]) => {
        const who = name === 'soaked' ? `:${(args[0] as Competitor).id}` : '';
        log.push(String(name) + who);
      },
    });
    const world = new NetWorld(
      map,
      mode,
      await PhysicsWorld.create(),
      events,
      structuredClone(this.server.info(id)),
      (packet) => this.post(() => {
        const checked = readPacket(structuredClone(packet));
        if (!checked) throw new Error('The browser sent something invalid');
        this.server.receive(id, checked);
      }),
      () => this.time,
    );
    const player = { id, world, log, move: {}, weapon: {}, resting: false };
    this.players.push(player);
    return player;
  }

  run(seconds: number, each: () => void = () => {}): void {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      this.time += STEP;
      for (const { world, move, weapon, resting } of this.players) {
        if (resting) world.rest(STEP);
        else world.step({ ...STAND, ...move }, { ...IDLE, ...weapon }, STEP);
        world.frame(STEP);
      }
      this.server.step();
      if (++this.steps % ONLINE.stepsPerSnapshot === 0) {
        for (const [id, snapshot] of this.server.takeSnapshots()) {
          const copy = structuredClone(snapshot);
          this.post(() => this.players.find((player) => player.id === id)?.world.receive(copy));
        }
      }
      for (const letter of this.mail.filter(({ due }) => due <= this.steps)) letter.deliver();
      for (let j = this.mail.length - 1; j >= 0; j--) if (this.mail[j]!.due <= this.steps) this.mail.splice(j, 1);
      each();
    }
  }

  /** Runs until the match has begun and everyone is in it. */
  begin(): void {
    this.run(ONLINE.introSeconds + 1);
  }

  private lastDue = 0;

  /** Like a real connection, messages stay in order. */
  private post(deliver: () => void): void {
    const { delay = 0, jitter = 0 } = this.options;
    const due = Math.max(this.lastDue, this.steps + delay + Math.round(this.random() * jitter));
    this.lastDue = due;
    this.mail.push({ due, deliver });
  }
}
