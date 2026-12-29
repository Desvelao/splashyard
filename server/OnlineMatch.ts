import { BOT_CONFIGS, type BotLevel } from '../src/bots/BotConfig';
import type { CharacterLook } from '../src/characters/CharacterLook';
import type { Competitor, TeamId } from '../src/game/Competitor';
import { TEAMS } from '../src/game/Competitor';
import { STEP } from '../src/game/GameLoop';
import { hasWon } from '../src/game/results';
import { GameWorld, type GameEvents, type Human, type HumanConfig } from '../src/game/GameWorld';
import type { GameModeConfig } from '../src/game-modes/GameMode';
import type { ItemState } from '../src/items/CarriedItems';
import type { MapConfig } from '../src/maps/MapConfig';
import { frameSeed, unpackFrame } from '../src/net/frames';
import {
  FLAGS,
  ONLINE,
  type CharacterSnapshot,
  type InputPacket,
  type MatchInfo,
  type MatchScores,
  type MatchSnapshot,
  type NetEvent,
  type RosterEntry,
} from '../src/net/protocol';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import type { Hittable } from '../src/combat/Hittable';
import type { MoveInput } from '../src/player/PlayerMovement';
import type { MatchSummary } from '../src/progress/progress';
import { Target, type TargetState } from '../src/targets/Target';
import type { Triple } from '../src/utils/MathUtils';
import { SeededRandom } from '../src/utils/SeededRandom';
import type { Projectile } from '../src/weapons/Projectile';
import type { WeaponInput } from '../src/weapons/WeaponManager';
import { InputQueue } from './InputQueue';

const STAND: MoveInput = { forward: 0, right: 0, run: false, jump: false };
const IDLE: WeaponInput = { trigger: false, reload: false, select: null, cycle: 0 };
/** Without input for this many steps, a player stands still and falls to the ground. */
const IDLE_AFTER = 15;
/** Without input for this many steps, a player is taken off the map until the input goes on. */
const AWAY_AFTER = 240;

export interface Person {
  id: string;
  name: string;
  look: CharacterLook;
  team: TeamId;
}

export interface MatchSetup {
  number: number;
  map: MapConfig;
  mode: GameModeConfig;
  seconds: number;
  /** Null fills up the match. */
  botCount: number | null;
  botLevel: BotLevel;
  /** Ids of the weapons that people and bots may use. */
  weapons: readonly string[];
  /** Direct hits depend on where they land. */
  hitZones?: boolean;
  people: readonly Person[];
  random?: () => number;
}

interface Participant {
  person: Person;
  human: Human;
  input: InputQueue;
  random: SeededRandom;
  seed: number;
  connected: boolean;
  /** Steps since the last input. */
  quiet: number;
  /** Steps on the map. */
  active: number;
}

/** How many bots take part: as many as are needed to fill up the match, or the chosen number if there is room. */
export function countBots(mode: GameModeConfig, people: readonly Pick<Person, 'team'>[], chosen: number | null = null): number {
  if (chosen !== null) return Math.max(0, Math.min(chosen, ONLINE.maxPlayers - people.length));
  if (!mode.teams) return Math.max(0, mode.bots + 1 - people.length);
  const sizes = TEAMS.map(({ id }) => people.filter(({ team }) => team === id).length);
  return Math.max(ONLINE.fillTeamTo, ...sizes) * TEAMS.length - people.length;
}

function toHuman({ id, name, look, team }: Person, random: SeededRandom): HumanConfig {
  return { id, name, color: look.color, team, random: random.next };
}

/** A match on the server. It runs the same rules as a match of a single player. */
export class OnlineMatch {
  private readonly world: GameWorld;
  private readonly participants = new Map<string, Participant>();
  private readonly looks = new Map<string, CharacterLook>();
  private readonly events: NetEvent[] = [];
  private readonly sentTiles: Array<TeamId | null>;
  private sentScores = '';
  private sentItems = 0;
  /** The version of each balloon and duck that everybody knows. */
  private sentTargets: number[] = [];
  private tick = 0;

  static async create(setup: MatchSetup): Promise<OnlineMatch> {
    return new OnlineMatch(setup, await PhysicsWorld.create());
  }

  private constructor(
    private readonly setup: MatchSetup,
    private readonly physics: PhysicsWorld,
  ) {
    const { map, mode, seconds, botCount, botLevel, weapons, hitZones, people, random = Math.random } = setup;
    const randoms = people.map(() => new SeededRandom());
    this.world = new GameWorld(
      map,
      { ...mode, introSeconds: ONLINE.introSeconds },
      physics,
      this.createEvents(),
      {
        bots: countBots(mode, people, botCount),
        botConfig: BOT_CONFIGS[botLevel],
        matchSeconds: seconds,
        weapons,
        hitZones,
        humans: people.map((person, i) => toHuman(person, randoms[i]!)),
      },
      random,
    );
    people.forEach((person, i) => this.register(person, this.world.humans[i]!, randoms[i]!));
    this.sentTiles = this.tileOwners();
  }

  get isOver(): boolean {
    return this.world.match.phase === 'over';
  }

  /** Someone joins during the match. */
  add(person: Person): void {
    const random = new SeededRandom();
    this.register(person, this.world.addHuman(toHuman(person, random)), random);
  }

  private register(person: Person, human: Human, random: SeededRandom): void {
    this.looks.set(person.id, person.look);
    this.participants.set(person.id, {
      person,
      human,
      input: new InputQueue(),
      random,
      seed: Math.floor(Math.random() * 2 ** 31),
      connected: true,
      // Away until the first input shows that the player's browser is ready.
      quiet: AWAY_AFTER,
      active: 0,
    });
    human.wetness.isAway = true;
  }

  remove(id: string): void {
    this.participants.delete(id);
    this.world.removeHuman(id);
  }

  setConnected(id: string, connected: boolean): void {
    const participant = this.participants.get(id);
    if (!participant) return;
    participant.connected = connected;
    participant.input.clear();
    if (!connected) participant.quiet = AWAY_AFTER;
  }

  receive(id: string, packet: InputPacket): void {
    this.participants.get(id)?.input.add(packet);
  }

  /** One simulation step. */
  step(): void {
    const running = this.world.match.phase === 'running';
    for (const participant of this.participants.values()) this.movePerson(participant, running);
    this.world.advance(STEP);
    this.tick++;
  }

  info(id: string): MatchInfo {
    const { number, map, mode, seconds, weapons } = this.setup;
    const participant = this.participants.get(id);
    return {
      match: number,
      map: map.id,
      mode: mode.id,
      you: id,
      seconds,
      weapons,
      roster: this.roster(),
      seed: participant?.seed ?? 0,
      nextFrame: participant?.input.nextFrame ?? 0,
      tiles: this.tileOwners(),
      items: this.world.items?.save() ?? [],
      targets: this.world.targets.targets.map((target, i) => target.save(i)),
      tick: this.tick,
    };
  }

  roster(): RosterEntry[] {
    const botLooks = new Map(this.world.bots.bots.map((bot) => [bot.competitor.id, bot.look]));
    return this.world.competitors
      .filter(({ hasLeft }) => !hasLeft)
      .map(({ id, name, color, team, isPlayer, isOut }) => ({
        id,
        name,
        color,
        team: team?.id ?? null,
        look: (this.looks.get(id) ?? botLooks.get(id))!,
        bot: !isPlayer,
        out: isOut,
      }));
  }

  /** What someone has done so far, or in the whole match. */
  summary(id: string): MatchSummary | null {
    const participant = this.participants.get(id);
    if (!participant) return null;
    const { competitor } = participant.human.sim;
    return {
      seconds: participant.active * STEP,
      soaks: competitor.soaks,
      targets: competitor.targets,
      tiles: this.setup.mode.territory ? competitor.points : 0,
      won: hasWon(this.world.mode.standings(), competitor.team?.id ?? id),
      finished: this.isOver,
      together: this.participants.size > 1,
    };
  }

  /** What has happened since the last call, for every player. */
  takeSnapshots(): Map<string, MatchSnapshot> {
    const { match, ring } = this.world;
    const common = {
      match: this.setup.number,
      tick: this.tick,
      phase: match.phase,
      secondsLeft: match.secondsLeft,
      introLeft: match.introSecondsLeft,
      characters: this.characters(),
      tiles: this.changedTiles(),
      ...(ring && { ring: [ring.x, ring.z, ring.radius] as Triple }),
      ...this.changedItems(),
      ...this.changedTargets(),
      ...this.changedScores(),
    };
    const events = this.events.splice(0);
    const snapshots = new Map<string, MatchSnapshot>();
    for (const [id, participant] of this.participants) {
      snapshots.set(id, {
        ...common,
        // Players already see their own shots.
        events: events.filter((event) => event.type !== 'shot' || event.by !== id),
        own: this.ownSnapshot(participant),
      });
    }
    return snapshots;
  }

  dispose(): void {
    this.physics.dispose();
  }

  private movePerson(participant: Participant, running: boolean): void {
    const { human, input, random, seed, connected } = participant;
    const { sim, wetness } = human;
    if (!running) {
      input.clear();
      return;
    }
    const frames = connected ? input.take() : [];
    participant.quiet = frames.length > 0 ? 0 : participant.quiet + 1;
    wetness.isAway = sim.competitor.isOut || participant.quiet >= AWAY_AFTER;
    if (!wetness.isAway) participant.active++;
    for (const { frame, number } of frames) {
      const { move, weapon } = unpackFrame(frame);
      sim.controller.camera.set(frame[1], frame[2]);
      random.seed(frameSeed(seed, number));
      sim.step(move, weapon, STEP);
    }
    if (participant.quiet > IDLE_AFTER) sim.step(STAND, IDLE, STEP);
  }

  private characters(): CharacterSnapshot[] {
    const people = [...this.participants.values()].map(({ human: { sim, wetness }, quiet }): CharacterSnapshot => {
      const { movement, camera } = sim.controller;
      const { position, velocity } = movement;
      const { isOut } = sim.competitor;
      const isAway = isOut ? quiet >= AWAY_AFTER : wetness.isAway;
      const flags = (isOut ? FLAGS.down : 0) | (isAway ? FLAGS.away : 0);
      const { x, y, z } = position;
      return [sim.competitor.id, x, y, z, camera.yaw, velocity.x, velocity.z, flags, sim.weapons.activeIndex];
    });
    const bots = this.world.bots.bots.map((bot): CharacterSnapshot => {
      const { x, y, z } = bot.position;
      const flags = (bot.isDown ? FLAGS.down : 0) | (bot.isAttacking ? FLAGS.attacking : 0);
      return [bot.competitor.id, x, y, z, bot.yaw, bot.velocity.x, bot.velocity.z, flags, bot.weaponIndex];
    });
    return [...people, ...bots];
  }

  private ownSnapshot({ human: { sim, wetness }, input }: Participant): MatchSnapshot['own'] {
    const { controller, weapons } = sim;
    return {
      frame: input.lastFrame,
      spawns: controller.spawnCount,
      yaw: controller.camera.yaw,
      movement: controller.movement.save(),
      weapon: [weapons.activeIndex, weapons.active.ammo, weapons.active.reloadTimeLeft],
      wetness: wetness.level,
      protected: wetness.isProtected,
    };
  }

  private tileOwners(): Array<TeamId | null> {
    return this.world.territory?.tiles.map(({ owner }) => owner) ?? [];
  }

  private changedTiles(): MatchSnapshot['tiles'] {
    const changes: MatchSnapshot['tiles'] = [];
    this.world.territory?.tiles.forEach(({ owner }, i) => {
      if (owner === this.sentTiles[i]) return;
      this.sentTiles[i] = owner;
      changes.push([i, owner]);
    });
    return changes;
  }

  private changedItems(): { items?: ItemState[] } {
    const { items } = this.world;
    if (!items || items.version === this.sentItems) return {};
    this.sentItems = items.version;
    return { items: items.save() };
  }

  private changedTargets(): { targets?: TargetState[] } {
    const { targets } = this.world.targets;
    const changed = targets.flatMap((target, i) => (target.version === this.sentTargets[i] ? [] : [target.save(i)]));
    // They begin to move with the match, so everybody gets all of them once more then.
    this.sentTargets = this.world.match.phase === 'intro' ? [] : targets.map(({ version }) => version);
    return changed.length > 0 ? { targets: changed } : {};
  }

  private changedScores(): { scores?: MatchScores } {
    const scores: MatchScores = {
      standings: this.world.mode.standings().map(({ id, points }) => [id, points]),
      stats: this.world.competitors
        .filter(({ isPlayer, hasLeft }) => isPlayer && !hasLeft)
        .map(({ id, points, soaks, timesSoaked, targets }) => [id, points, soaks, timesSoaked, targets]),
      out: this.world.competitors.filter(({ isOut }) => isOut).map(({ id }) => id),
    };
    const key = JSON.stringify(scores);
    // Now and then everything is sent, for players who have just come back.
    if (key === this.sentScores && this.tick % 60 >= ONLINE.stepsPerSnapshot) return {};
    this.sentScores = key;
    return { scores };
  }

  private numberOf(target: Target): number {
    return this.world.targets.targets.indexOf(target);
  }

  /** Remembers the events that others need to know about. */
  private createEvents(): GameEvents {
    const nothing = (): void => {};
    const level = (thing: Hittable): number => {
      if ('soaked' in thing && typeof thing.soaked === 'number') return thing.soaked;
      return 'level' in thing && typeof thing.level === 'number' ? thing.level : 0;
    };
    return {
      jumped: nothing,
      bounced: nothing,
      enteredWater: nothing,
      landed: nothing,
      weaponFired: nothing,
      weaponSwitched: nothing,
      reloadStarted: nothing,
      projectileExpired: nothing,
      playerHit: nothing,
      botFired: nothing,
      intro: nothing,
      matchStarted: nothing,
      countdown: nothing,
      matchEnded: nothing,
      projectileFired: ({ shooter, weapon, position: p, velocity: v, color, charge }: Projectile) =>
        void this.events.push({
          type: 'shot',
          by: shooter.id,
          weapon: weapon.id,
          origin: [p.x, p.y, p.z],
          velocity: [v.x, v.y, v.z],
          color,
          charge,
        }),
      projectileLanded: (_hit, projectile, affected) => {
        const paint = projectile.weapon.effects.some(({ type }) => type === 'mark') ? projectile.color : undefined;
        for (const thing of affected) {
          if (thing instanceof Target) {
            this.events.push({ type: 'targetHit', target: this.numberOf(thing), by: projectile.shooter.id, level: thing.soaked });
            continue;
          }
          if (!thing.competitorId) continue;
          this.events.push({
            type: 'hit',
            who: thing.competitorId,
            by: projectile.shooter.id,
            level: level(thing),
            ...(paint && { paint }),
          });
        }
      },
      targetDown: (target, by) => void this.events.push({ type: 'targetDown', target: this.numberOf(target), by: by.id }),
      soaked: (victim: Competitor, by: Competitor | null, points: number) =>
        void this.events.push({ type: 'soaked', who: victim.id, by: by?.id ?? null, points }),
      itemChanged: (change, item, by) => void this.events.push({ type: 'item', change, item: item.id, by: by?.id ?? null }),
      botWarned: (bot, target) =>
        void this.events.push({ type: 'warned', bot: bot.competitor.id, target: target.id }),
    };
  }
}
