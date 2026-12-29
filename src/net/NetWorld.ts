import { findPass } from '../combat/findPass';
import type { HitRegistry, Hittable } from '../combat/Hittable';
import { Competitor, TEAMS } from '../game/Competitor';
import { MATCH_CONFIG } from '../game/GameConfig';
import { STEP } from '../game/GameLoop';
import { createTerritory, type GameEvents } from '../game/GameWorld';
import type { MatchPhase } from '../game/Match';
import type { WorldView } from '../game/WorldView';
import type { GameModeConfig, Standing } from '../game-modes/GameMode';
import { CarriedItems, type ItemState } from '../items/CarriedItems';
import type { MapConfig } from '../maps/MapConfig';
import { addMapColliders } from '../maps/mapColliders';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import type { MoveInput, MovementSnapshot } from '../player/PlayerMovement';
import { PlayerSim } from '../player/PlayerSim';
import type { Ring } from '../ring/SafeRing';
import { TargetManager } from '../targets/TargetManager';
import type { Territory } from '../territory/Territory';
import type { Vec3 } from '../utils/MathUtils';
import { SeededRandom } from '../utils/SeededRandom';
import { ProjectileManager } from '../weapons/ProjectileManager';
import type { WeaponInput, WeaponManager } from '../weapons/WeaponManager';
import { PLAYER_WEAPONS, WEAPONS_BY_ID } from '../weapons/weapons';
import { frameSeed, packFrame, unpackFrame } from './frames';
import {
  ONLINE,
  type InputFrame,
  type InputPacket,
  type MatchInfo,
  type MatchScores,
  type MatchSnapshot,
  type NetEvent,
  type OwnSnapshot,
  type RosterEntry,
} from './protocol';
import { RemoteCharacter } from './RemoteCharacter';

/** Others are shown this many seconds in the past, which hides uneven arrival of snapshots. */
const VIEW_DELAY = 0.1;
/** Smaller differences to the server are ignored, in metres. */
const TOLERANCE = 0.02;
/** Corrections up to this size are hidden by moving the view gradually, in metres. */
const SMOOTH_LIMIT = 2;
const SMOOTH_SPEED = 10;
/** Input that the server has not confirmed; at most five seconds. */
const MAX_PENDING = 300;
/** How fast the estimate of the server's clock follows new snapshots. */
const CLOCK_SMOOTHING = 0.05;

interface Prediction {
  number: number;
  frame: InputFrame;
  movement: MovementSnapshot;
  slot: number;
  ammo: number;
}

/** What only happens in matches on the server. */
export interface NetEvents extends GameEvents {
  /** Your shot has made something wet. */
  splashed(level: number): void;
}

/**
 * Shows a match that runs on the game server. Your own movement and shots are
 * calculated here at once and corrected if the server disagrees. Everything
 * else comes from the server.
 */
export class NetWorld implements WorldView {
  readonly projectiles: ProjectileManager;
  readonly targets: TargetManager;
  readonly territory: Territory | null;
  readonly items: CarriedItems | null;
  readonly ring: Ring | null;
  readonly match = { phase: 'intro' as MatchPhase, secondsLeft: 0, introSecondsLeft: 0 };
  readonly wetness = { level: 0, isProtected: false };
  readonly mode = { standings: (): readonly Standing[] => this.standings };
  /** For tests: the largest correction so far, in metres, and how many there were. */
  readonly corrections = { largest: 0, count: 0 };
  private readonly sim: PlayerSim;
  private readonly random = new SeededRandom();
  private readonly others = new Map<string, RemoteCharacter>();
  private characterList: readonly RemoteCharacter[] = [];
  private readonly competitors = new Map<string, Competitor>();
  private standings: readonly Standing[] = [];
  private pending: Prediction[] = [];
  private unsent: InputFrame[] = [];
  private nextFrame: number;
  private spawns = 0;
  /** Server time minus local time, in seconds. */
  private clockOffset: number | null = null;
  private latestTick = -1;
  /** Server time up to which balloons and ducks have moved, in seconds. */
  private targetTime: number;

  constructor(
    map: MapConfig,
    modeConfig: GameModeConfig,
    private readonly physics: PhysicsWorld,
    private readonly events: NetEvents,
    private readonly info: MatchInfo,
    private readonly send: (packet: InputPacket) => void,
    /** Local time in seconds. */
    private readonly now: () => number = () => performance.now() / 1000,
  ) {
    addMapColliders(map, physics);
    physics.step(STEP);
    this.territory = modeConfig.territory ? createTerritory(map, physics) : null;
    this.items = modeConfig.items && new CarriedItems(modeConfig.items, map);
    // The first snapshot tells where it is.
    this.ring = modeConfig.ring ? { x: 0, z: 0, radius: Infinity } : null;
    const targetBodies: HitRegistry = new Map();
    this.targets = new TargetManager(modeConfig.targets ? map.targets : [], physics, targetBodies, () => {});
    this.targets.restore(info.targets, 0);
    this.targetTime = info.tick * STEP;
    this.match.secondsLeft = info.seconds;
    this.match.introSecondsLeft = ONLINE.introSeconds;
    this.nextFrame = info.nextFrame;

    this.projectiles = new ProjectileManager(
      physics.rayCast,
      {
        // Only for show: the server decides what gets wet.
        onHit: (hit, projectile) => {
          const hitsSomeone = targetBodies.has(hit.bodyId) || this.characterList.some(({ body }) => body.id === hit.bodyId);
          const inZone = this.territory?.contains(hit.point) ?? false;
          events.projectileLanded(hit, projectile, [], !hitsSomeone && !inZone);
        },
        findPass: (projectile, from, to) => {
          const things = [...this.characterList, ...targetBodies.values(), this.yourself()];
          return findPass(projectile, from, to, things, physics.isClear);
        },
        onExpire: (projectile) => events.projectileExpired(projectile),
      },
      PLAYER_WEAPONS[0]!,
    );
    const own = info.roster.find(({ id }) => id === info.you);
    if (!own) throw new Error('You are not in this match');
    this.sim = new PlayerSim(
      this.competitor(own),
      map,
      physics,
      this.projectiles,
      events,
      // The server puts lost players back.
      () => {},
      this.random.next,
      info.weapons,
    );
    this.sim.weapons.reset(modeConfig.startWeapon ?? undefined);
    this.sim.controller.spawn(map.spawns[0]!);
    this.setRoster(info.roster);
    this.setTiles(info.tiles.map((owner, tile) => [tile, owner]));
    this.setItems(info.items);
  }

  get you(): Competitor {
    return this.sim.competitor;
  }

  get player(): PlayerController {
    return this.sim.controller;
  }

  get weapons(): WeaponManager {
    return this.sim.weapons;
  }

  get characters(): readonly RemoteCharacter[] {
    return this.characterList;
  }

  get matchNumber(): number {
    return this.info.match;
  }

  setRoster(roster: readonly RosterEntry[]): void {
    for (const entry of roster) {
      this.setOut(this.competitor(entry), entry.out);
      if (entry.id === this.info.you || this.others.has(entry.id)) continue;
      const models = PLAYER_WEAPONS.map(({ model }) => model);
      const body = this.physics.createHitBody(0.42, 1.5, { x: 0, y: -50, z: 0 });
      this.others.set(entry.id, new RemoteCharacter(this.competitor(entry), entry.look, models, body));
    }
    for (const [id, character] of this.others) {
      if (roster.some((entry) => entry.id === id)) continue;
      character.body.remove();
      this.others.delete(id);
    }
    this.characterList = [...this.others.values()];
  }

  /** One step of your own input. */
  step(move: MoveInput, weapon: WeaponInput, dt: number): void {
    if (this.match.phase === 'running') {
      const { camera, movement } = this.sim.controller;
      const frame = packFrame(move, weapon, camera.yaw, camera.pitch);
      const number = this.nextFrame++;
      this.random.seed(frameSeed(this.info.seed, number));
      this.sim.step(move, weapon, dt);
      const { activeIndex, active } = this.sim.weapons;
      this.pending.push({ number, frame, movement: movement.save(), slot: activeIndex, ammo: active.ammo });
      if (this.pending.length > MAX_PENDING) this.pending.shift();
      this.unsent.push(frame);
      if (this.unsent.length >= ONLINE.stepsPerPacket) this.sendInput();
    }
    this.stepScenery(dt);
  }

  /** One step while a menu is open. The match goes on. */
  rest(dt: number): void {
    this.sendInput();
    this.stepScenery(dt);
  }

  /** The server starts matches again, not the browser. */
  reset(): void {}

  frame(dt: number): void {
    const time = this.now() + (this.clockOffset ?? 0) - VIEW_DELAY;
    if (this.clockOffset !== null) this.moveTargets(time + VIEW_DELAY);
    for (const character of this.characterList) character.show(time, dt);
    this.items?.follow((id) => (id === this.you.id ? this.player.movement.position : this.others.get(id)?.position));
    const { viewOffset } = this.sim.controller;
    const kept = Math.exp(-SMOOTH_SPEED * dt);
    viewOffset.x *= kept;
    viewOffset.y *= kept;
    viewOffset.z *= kept;
  }

  receive(snapshot: MatchSnapshot): void {
    // Another match, or older than what is already known.
    if (snapshot.match !== this.info.match || snapshot.tick <= this.latestTick) return;
    this.latestTick = snapshot.tick;
    const serverTime = snapshot.tick * STEP;
    this.followClock(serverTime);

    for (const character of snapshot.characters) this.others.get(character[0])?.receive(character, serverTime);
    // First, because carriers cannot run, which the correction has to know.
    if (snapshot.items) this.setItems(snapshot.items);
    if (snapshot.own) this.reconcile(snapshot.own);
    this.setTiles(snapshot.tiles);
    if (this.ring && snapshot.ring) [this.ring.x, this.ring.z, this.ring.radius] = snapshot.ring;
    this.moveTargets(serverTime);
    // The others may have moved on already.
    if (snapshot.targets) this.targets.restore(snapshot.targets, this.targetTime - serverTime);
    if (snapshot.scores) this.setScores(snapshot.scores);
    for (const event of snapshot.events) this.showEvent(event);
    this.updateMatch(snapshot);
  }

  /** After a lost connection: throws away everything that may be out of date. */
  resume(info: MatchInfo): void {
    this.setRoster(info.roster);
    this.setTiles(info.tiles.map((owner, tile) => [tile, owner]));
    this.setItems(info.items);
    this.targets.restore(info.targets, 0);
    this.targetTime = info.tick * STEP;
    this.pending = [];
    this.unsent = [];
    this.nextFrame = Math.max(this.nextFrame, info.nextFrame);
    this.clockOffset = null;
  }

  private competitor({ id, name, color, team }: RosterEntry): Competitor {
    let competitor = this.competitors.get(id);
    if (!competitor) {
      const own = TEAMS.find((one) => one.id === team) ?? null;
      competitor = new Competitor(id, name, color, id === this.info.you, own?.id ?? id, own);
      this.competitors.set(id, competitor);
    }
    return competitor;
  }

  private sendInput(): void {
    if (this.unsent.length === 0) return;
    this.send({ first: this.nextFrame - this.unsent.length, frames: this.unsent });
    this.unsent = [];
  }

  private stepScenery(dt: number): void {
    this.projectiles.step(dt);
    this.sim.updateBody();
    this.physics.step(dt);
  }

  private followClock(serverTime: number): void {
    const offset = serverTime - this.now();
    if (this.clockOffset === null || Math.abs(offset - this.clockOffset) > 0.5) this.clockOffset = offset;
    else this.clockOffset += (offset - this.clockOffset) * CLOCK_SMOOTHING;
  }

  /** Compares the server's result for a frame with the prediction for the same frame. */
  private reconcile(own: OwnSnapshot): void {
    this.wetness.level = own.wetness;
    this.wetness.isProtected = own.protected;
    const { controller, weapons } = this.sim;
    if (own.spawns !== this.spawns) {
      // Soaked, or just joined: a new place without any smoothing.
      this.spawns = own.spawns;
      this.pending = this.pending.filter(({ number }) => number > own.frame);
      controller.restore(own.movement);
      // The server still applies the input on its way, after the new place.
      this.repeatPending();
      controller.camera.set(own.yaw, 0);
      Object.assign(controller.viewOffset, { x: 0, y: 0, z: 0 });
      weapons.correct(...own.weapon);
      weapons.releaseTrigger();
      return;
    }

    const index = this.pending.findIndex(({ number }) => number === own.frame);
    const known = this.pending[index];
    if (index >= 0) this.pending.splice(0, index + 1);
    // Without input on its way, the server's state is simply newer.
    if (!known && this.pending.length > 0) return;

    const [slot, ammo] = own.weapon;
    if (known ? known.slot !== slot || known.ammo !== ammo : weapons.activeIndex !== slot) {
      weapons.correct(...own.weapon);
    }
    const guess = known ? known.movement.position : controller.movement.position;
    const { position } = own.movement;
    const error = Math.hypot(guess.x - position.x, guess.y - position.y, guess.z - position.z);
    if (error > TOLERANCE) this.correct(own.movement, error);
  }

  /** Goes back to the server's state and repeats all input since then. */
  private correct(state: MovementSnapshot, error: number): void {
    this.corrections.count++;
    this.corrections.largest = Math.max(this.corrections.largest, error);
    const { controller } = this.sim;
    const { camera, movement, viewOffset } = controller;
    const [yaw, pitch] = [camera.yaw, camera.pitch];
    const before: Vec3 = { ...movement.position };
    controller.restore(state);
    this.repeatPending();
    camera.set(yaw, pitch);
    if (error > SMOOTH_LIMIT) return;
    viewOffset.x += before.x - movement.position.x;
    viewOffset.y += before.y - movement.position.y;
    viewOffset.z += before.z - movement.position.z;
  }

  /** Moves again as the input says that the server has not used yet. */
  private repeatPending(): void {
    for (const prediction of this.pending) {
      const { move } = unpackFrame(prediction.frame);
      this.sim.repeatMove(move, prediction.frame[1], prediction.frame[2], STEP);
      prediction.movement = this.sim.controller.movement.save();
    }
  }

  private setItems(states: readonly ItemState[]): void {
    this.items?.restore(states);
    this.sim.mayRun = !this.items?.carriedBy(this.you.id);
  }

  /** Follows the clock of the server, so that pictures left out by a slow browser do not matter. */
  private moveTargets(time: number): void {
    const passed = time - this.targetTime;
    if (passed <= 0) return;
    this.targetTime = time;
    if (this.match.phase === 'running') this.targets.step(passed);
  }

  private setTiles(tiles: MatchSnapshot['tiles']): void {
    for (const [tile, owner] of tiles) this.territory?.setOwner(tile, owner);
  }

  private setOut(competitor: Competitor, isOut: boolean): void {
    if (competitor === this.you && isOut && !competitor.isOut) this.weapons.releaseTrigger();
    competitor.isOut = isOut;
  }

  private setScores({ standings, stats, out }: MatchScores): void {
    for (const competitor of this.competitors.values()) this.setOut(competitor, out.includes(competitor.id));
    for (const [id, points, soaks, timesSoaked, targets] of stats) {
      const competitor = this.competitors.get(id);
      if (competitor) Object.assign(competitor, { points, soaks, timesSoaked, targets });
    }
    this.standings = standings.flatMap(([id, points]) => {
      const team = TEAMS.find((one) => one.id === id);
      const source = team ?? this.competitors.get(id);
      if (!source) return [];
      const isYours = team ? this.you.team === team : id === this.you.id;
      return [{ id, name: isYours && !team ? 'You' : source.name, color: source.color, points, isYours }];
    });
  }

  private showEvent(event: NetEvent): void {
    const { events, competitors, others } = this;
    switch (event.type) {
      case 'shot': {
        const weapon = WEAPONS_BY_ID.get(event.weapon);
        const shooter = others.get(event.by);
        if (!weapon || !shooter) return;
        const [ox, oy, oz] = event.origin;
        const [vx, vy, vz] = event.velocity;
        this.projectiles.launch(
          weapon,
          { x: ox, y: oy, z: oz },
          { x: vx, y: vy, z: vz },
          event.color,
          { id: event.by, side: shooter.side, bodyId: shooter.body.id },
          event.charge,
        );
        events.botFired(shooter, weapon);
        return;
      }
      case 'hit':
        others.get(event.who)?.splash(event.paint);
        if (event.by === this.you.id) events.splashed(event.level);
        if (event.who === this.you.id) {
          events.playerHit(others.get(event.by)?.position ?? this.player.movement.position, this.you);
        }
        return;
      case 'soaked': {
        const victim = competitors.get(event.who);
        const by = event.by === null ? null : competitors.get(event.by);
        if (victim && by !== undefined) events.soaked(victim, by, event.points, others.get(event.who) ?? this.yourself());
        return;
      }
      case 'warned': {
        const bot = others.get(event.bot);
        const target = competitors.get(event.target);
        if (bot && target) events.botWarned(bot, target);
        return;
      }
      case 'targetHit':
        if (event.by === this.you.id) events.splashed(event.level);
        return;
      case 'targetDown': {
        const target = this.targets.targets[event.target];
        const by = competitors.get(event.by);
        if (target && by) events.targetDown(target, by);
        return;
      }
      case 'item': {
        const item = this.items?.items.find(({ id }) => id === event.item);
        if (item) events.itemChanged(event.change, item, event.by === null ? null : (competitors.get(event.by) ?? null));
      }
    }
  }

  private yourself(): Hittable {
    const { position } = this.player.movement;
    return {
      side: this.you.side,
      isDown: false,
      centre: (out) => Object.assign(out, position, { y: position.y + 0.8 }),
      takeHit: () => {},
    };
  }

  private updateMatch({ phase, secondsLeft, introLeft }: MatchSnapshot): void {
    const { match, events } = this;
    const before = { ...match };
    Object.assign(match, { phase, secondsLeft, introSecondsLeft: introLeft });
    if (phase === 'over') {
      if (before.phase !== 'over') events.matchEnded();
    } else if (phase === 'running') {
      if (before.phase === 'intro') events.matchStarted();
      else if (secondsLeft < before.secondsLeft && secondsLeft <= MATCH_CONFIG.countdownSeconds) {
        events.countdown(secondsLeft);
      }
    } else if (introLeft < before.introSecondsLeft && introLeft <= 3) {
      events.intro(introLeft);
    }
  }
}
