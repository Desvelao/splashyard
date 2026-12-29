import type { CharacterLook } from '../characters/CharacterLook';
import type { CharacterState } from '../characters/CharacterState';
import type { BotTask } from '../game-modes/GameMode';
import type { Competitor } from '../game/Competitor';
import type { Hit, Hittable } from '../combat/Hittable';
import { slowedBy } from '../combat/slowing';
import type { MoveInput, PlayerMovement } from '../player/PlayerMovement';
import type { ColorName } from '../style/VisualStyle';
import { clamp, copyVec, DEG_TO_RAD, type Vec3 } from '../utils/MathUtils';
import type { BotArms } from './BotArms';
import type { BotCharacter, BotConfig } from './BotConfig';
import type { NavGraph } from './NavGraph';

/**
 * - walk: wanders between waypoints
 * - warn: has seen an opponent, stops and shows it
 * - spray: sprays at that opponent
 * - paint: stands in an area and paints it
 * - tagged: soaked, away for a few seconds
 */
export type BotPhase = 'walk' | 'warn' | 'spray' | 'paint' | 'tagged';

/** The player or another bot, as seen by a bot. */
export interface Opponent {
  competitor: Competitor;
  /** Feet. */
  position: Readonly<Vec3>;
  velocity: Readonly<Vec3>;
  /** False while down or protected. */
  attackable: boolean;
}

const ARRIVAL_DISTANCE = 0.6;
/** Bots only walk when roughly facing their way, in degrees. */
const WALK_ANGLE = 50;
/** Without getting closer for this many seconds, a bot turns back. */
const STUCK_TIME = 1.5;
const PAINT_TIME = 10;
/** Height of an opponent's middle, which bots look and aim at. */
const CHEST_HEIGHT = 0.9;
/** Bots shoot at paint tiles once they face them this closely, in degrees. */
const PAINT_ANGLE = 12;
/** Stepping aside: share of the walking speed, and metres from where the bot stopped. */
const STRAFE_SPEED = 0.6;
const STRAFE_REACH = 1.5;
/** From further away than this, in metres, it also comes closer while spraying. */
const CLOSE = 6;
/** Seconds between two looks at whether the way is free, and metres that must be free. */
const STRAFE_CHECK = 0.15;
const STRAFE_ROOM = 1.2;
/** Opponents this close to each other, in metres, can be splashed together. */
const CROWD_DISTANCE = 3;
/** Someone who gets away faster than this, in m/s, is worth slowing down. */
const ESCAPE_SPEED = 1.5;

const STAND: MoveInput = { forward: 0, right: 0, run: false, jump: false };
const WALK: MoveInput = { ...STAND, forward: 1 };

/** Heading in degrees from one point to another; 0 looks along -z. */
export function headingTo(from: Readonly<Vec3>, to: Readonly<Vec3>): number {
  return Math.atan2(from.x - to.x, from.z - to.z) / DEG_TO_RAD;
}

/** One computer-controlled character. Decides where to walk and when to spray. */
export class Bot implements Hittable, CharacterState {
  readonly side: string;
  readonly competitorId: string;
  readonly isAway = false;
  /** What it shoots at while spraying or painting. */
  readonly aimPoint: Vec3 = { x: 0, y: 0, z: 0 };
  readonly previous: Vec3 = { x: 0, y: 0, z: 0 };
  previousYaw = 0;
  yaw = 0;
  /** Seconds since the phase began. */
  sincePhase = 0;
  /** Seconds since it last came back. */
  sinceSpawn = 0;
  sinceHit = Infinity;
  /** Paint on its clothes, with the seconds left. */
  readonly paint = new Map<ColorName, number>();
  private current: BotPhase = 'walk';
  private opponent: Opponent | null = null;
  private wetness = 0;
  private slowLeft = 0;
  private slowFactor = 1;
  private restLeft = 0;
  /** Waypoint indices. */
  private from = 0;
  private goal = 0;
  /** Where a journey across a big map ends. */
  private destination: number | null = null;
  private closest = Infinity;
  private stuckTime = 0;
  /** Where it began to spray, and how it steps aside from there: 1 right, -1 left, 0 not at all. */
  private readonly anchor: Vec3 = { x: 0, y: 0, z: 0 };
  private strafe = 0;
  private strafeLeft = 0;
  private checkLeft = 0;
  private comesCloser = false;
  /** Where the player that it goes after was seen last. */
  private readonly lastSeen: Vec3 = { x: 0, y: 0, z: 0 };
  private pursueLeft = 0;

  constructor(
    readonly competitor: Competitor,
    readonly character: BotCharacter,
    readonly config: BotConfig,
    readonly movement: PlayerMovement,
    private readonly nav: NavGraph,
    private readonly isClear: (from: Vec3, to: Vec3) => boolean,
    private readonly onTagged: (bot: Bot, hit: Hit | null) => void,
    private readonly random: () => number,
    readonly arms: BotArms,
    /** Has a flag or the duck. */
    private readonly isCarrying: (competitor: Competitor) => boolean,
  ) {
    this.side = competitor.side;
    this.competitorId = competitor.id;
  }

  get phase(): BotPhase {
    return this.current;
  }

  get weaponIndex(): number {
    return this.arms.slot;
  }

  get weaponModels(): readonly string[] {
    return this.arms.models;
  }

  get look(): CharacterLook {
    return this.character.look;
  }

  get position(): Readonly<Vec3> {
    return this.movement.position;
  }

  get velocity(): Readonly<Vec3> {
    return this.movement.velocity;
  }

  get isDown(): boolean {
    return this.current === 'tagged';
  }

  get isAttacking(): boolean {
    return this.current === 'warn' || this.current === 'spray';
  }

  /** The opponent it is warning or spraying. */
  get target(): Competitor | null {
    return this.isAttacking ? (this.opponent?.competitor ?? null) : null;
  }

  get soaked(): number {
    return Math.min(1, this.wetness / this.config.hitsNeeded);
  }

  get isSlowed(): boolean {
    return this.slowLeft > 0;
  }

  centre(out: Vec3): Vec3 {
    copyVec(out, this.movement.position);
    out.y += this.config.height / 2;
    return out;
  }

  feet(): Readonly<Vec3> {
    return this.movement.position;
  }

  takeHit(hit: Hit): void {
    if (this.isDown) return;
    const { power, paint, slow } = hit;
    this.wetness += power;
    this.sinceHit = 0;
    if (paint) this.paint.set(paint, PAINT_TIME);
    if (slow) {
      ({ factor: this.slowFactor, left: this.slowLeft } = slowedBy({ factor: this.slowFactor, left: this.slowLeft }, slow.factor, slow.seconds));
    }
    this.checkSoaked(hit);
  }

  /** `share` is how much of what soaks. */
  rain(share: number): void {
    if (this.isDown) return;
    this.wetness += share * this.config.hitsNeeded;
    this.checkSoaked(null);
  }

  private checkSoaked(hit: Hit | null): void {
    // Rounding errors must not keep it dry.
    if (this.wetness < this.config.hitsNeeded - 1e-6) return;
    this.enter('tagged');
    this.onTagged(this, hit);
  }

  /** Puts the bot, dry and clean, at a waypoint. */
  spawn(waypoint: number): void {
    this.movement.teleport(this.nav.points[waypoint]!);
    this.from = waypoint;
    this.opponent = this.destination = null;
    this.chooseGoal(null);
    this.yaw = this.previousYaw = headingTo(this.movement.position, this.nav.points[this.goal]!);
    copyVec(this.previous, this.movement.position);
    this.wetness = this.slowLeft = this.sinceSpawn = this.pursueLeft = 0;
    this.sinceHit = Infinity;
    this.restLeft = this.config.restTime;
    this.paint.clear();
    this.enter('walk');
  }

  /**
   * `mayAttack` decides whose turn it is, `mayPursue` whether it has nothing more
   * important to do than to go after a player. Returns true while the trigger is held.
   */
  step(
    opponents: readonly Opponent[],
    mayAttack: (opponent: Opponent) => boolean,
    task: BotTask | null,
    mayPursue: boolean,
    dt: number,
  ): boolean {
    copyVec(this.previous, this.movement.position);
    this.previousYaw = this.yaw;
    this.sincePhase += dt;
    this.sinceSpawn += dt;
    this.sinceHit += dt;
    this.slowLeft = Math.max(0, this.slowLeft - dt);
    this.restLeft = Math.max(0, this.restLeft - dt);
    for (const [color, left] of this.paint) {
      if (left > dt) this.paint.set(color, left - dt);
      else this.paint.delete(color);
    }

    switch (this.current) {
      case 'tagged':
        return false;
      case 'paint':
        if (this.restLeft === 0) this.lookFor(opponents, mayAttack);
        // Having just seen somebody, it must not walk on, which would call off the warning.
        if (this.isAttacking) return this.attack(dt);
        return this.paintTile(task, dt);
      case 'walk':
        if (this.restLeft === 0) this.lookFor(opponents, mayAttack);
        this.walk(this.pursuit(mayPursue, dt) ?? task, dt);
        return false;
      case 'warn':
      case 'spray':
        return this.attack(dt);
    }
  }

  /** Turns to the closest visible opponent, if there is one. */
  private lookFor(opponents: readonly Opponent[], mayAttack: (opponent: Opponent) => boolean): void {
    const { position } = this.movement;
    const distance = (opponent: Opponent): number =>
      Math.hypot(opponent.position.x - position.x, opponent.position.z - position.z);
    let best: Opponent | null = null;
    for (const opponent of opponents) {
      if (opponent.competitor.side === this.side || !mayAttack(opponent)) continue;
      if (best && distance(opponent) >= distance(best)) continue;
      if (this.canSee(opponent)) best = opponent;
    }
    if (!best) return;
    this.opponent = best;
    this.takeWeaponFor(best, opponents, mayAttack);
    this.enter('warn');
  }

  /** Before the warning, so that everybody can see what is coming. */
  private takeWeaponFor(
    opponent: Opponent,
    opponents: readonly Opponent[],
    mayAttack: (opponent: Opponent) => boolean,
  ): void {
    const { x, z } = this.movement.position;
    const { position, velocity, competitor } = opponent;
    const distance = Math.hypot(position.x - x, position.z - z);
    const awaySpeed = (velocity.x * (position.x - x) + velocity.z * (position.z - z)) / Math.max(distance, 0.1);
    const beside = opponents.filter(
      (other) =>
        other !== opponent && other.attackable && other.competitor.side !== this.side &&
        Math.hypot(other.position.x - position.x, other.position.z - position.z) < CROWD_DISTANCE,
    );
    this.arms.choose({
      type: 'opponent',
      distance,
      crowd: beside.some(mayAttack),
      careful: beside.some((other) => !mayAttack(other)),
      slowDown: awaySpeed > ESCAPE_SPEED || this.isCarrying(competitor),
    });
  }

  private attack(dt: number): boolean {
    const { warningTime, burstTime, restTime, restTimeBots, pursueTime, strafes } = this.config;
    const { opponent } = this;
    const done = this.current === 'spray' && this.sincePhase >= burstTime;
    if (!opponent || done || !this.canSee(opponent)) {
      this.movement.step(STAND, this.yaw, dt);
      this.restLeft = opponent?.competitor.isPlayer ? restTime : restTimeBots;
      this.enter('walk');
      if (opponent?.competitor.isPlayer && opponent.attackable) this.pursueLeft = pursueTime;
      if (strafes) this.rejoinPaths();
      return false;
    }
    copyVec(this.lastSeen, opponent.position);
    this.aimAt(opponent);
    this.turnTo(headingTo(this.movement.position, this.aimPoint), dt);
    this.movement.step(strafes && this.current === 'spray' ? this.stepAside(opponent, dt) : STAND, this.yaw, dt);
    if (this.current === 'warn' && this.sincePhase >= warningTime) {
      this.enter('spray');
      copyVec(this.anchor, this.movement.position);
      this.strafeLeft = this.checkLeft = 0;
    }
    return this.current === 'spray';
  }

  /** Aims at the chest, and ahead of someone who moves. */
  private aimAt({ position, velocity }: Opponent): void {
    const { x, z } = this.movement.position;
    const ahead = (Math.hypot(position.x - x, position.z - z) / this.arms.config.projectileSpeed) * this.config.lead;
    this.aimPoint.x = position.x + velocity.x * ahead;
    this.aimPoint.y = position.y + CHEST_HEIGHT;
    this.aimPoint.z = position.z + velocity.z * ahead;
  }

  /** From side to side, changing at random moments, and closer to someone far away, but never into walls or holes. */
  private stepAside(opponent: Opponent, dt: number): MoveInput {
    this.strafeLeft -= dt;
    this.checkLeft -= dt;
    if (this.strafeLeft <= 0) {
      this.strafe = this.strafe === 0 ? (this.random() < 0.5 ? 1 : -1) : -this.strafe;
      this.strafeLeft = 0.4 + this.random() * 0.6;
      this.checkLeft = 0;
    }
    if (this.checkLeft <= 0) {
      this.checkLeft = STRAFE_CHECK;
      const { x, z } = this.movement.position;
      this.comesCloser = Math.hypot(opponent.position.x - x, opponent.position.z - z) > CLOSE && this.isFree(0, 1);
      // Straight on, because both at once could lead around a corner.
      if (this.comesCloser) copyVec(this.anchor, this.movement.position);
      else if (this.strafe !== 0 && !this.hasRoom(this.strafe)) this.strafe = this.hasRoom(-this.strafe) ? -this.strafe : 0;
    }
    const speed = STRAFE_SPEED * (this.isSlowed ? this.slowFactor : 1);
    return this.comesCloser ? { ...STAND, forward: speed } : { ...STAND, right: this.strafe * speed };
  }

  private hasRoom(side: number): boolean {
    const { x, z } = this.movement.position;
    const angle = this.yaw * DEG_TO_RAD;
    const away = ((x - this.anchor.x) * Math.cos(angle) - (z - this.anchor.z) * Math.sin(angle)) * side;
    return away <= STRAFE_REACH && this.isFree(side, 0);
  }

  /** Whether it can take a step to the right (1) or left (-1), or forward (1). */
  private isFree(right: number, forward: number): boolean {
    const { x, y, z } = this.movement.position;
    const angle = this.yaw * DEG_TO_RAD;
    const stepX = (Math.cos(angle) * right - Math.sin(angle) * forward) * STRAFE_ROOM;
    const stepZ = (-Math.sin(angle) * right - Math.cos(angle) * forward) * STRAFE_ROOM;
    return this.nav.canStep({ x, y, z }, { x: x + stepX, y, z: z + stepZ });
  }

  /** Having left the straight way between two waypoints, it first goes to one that it can reach. */
  private rejoinPaths(): void {
    const { x, y, z } = this.movement.position;
    const point = this.nav.nearestInReach({ x, y, z });
    if (point !== null) this.from = this.goal = point;
  }

  /** The way to the player that it goes after, or null. */
  private pursuit(mayPursue: boolean, dt: number): BotTask | null {
    this.pursueLeft = Math.max(0, this.pursueLeft - dt);
    const { opponent } = this;
    if (!mayPursue || !opponent?.attackable) this.pursueLeft = 0;
    if (this.pursueLeft === 0 || !opponent) return null;
    if (this.canSee(opponent)) copyVec(this.lastSeen, opponent.position);
    return { goal: this.lastSeen };
  }

  /** Shoots at the tile of the task, or walks on when the task is elsewhere. */
  private paintTile(task: BotTask | null, dt: number): boolean {
    if (!task?.aimAt || this.nav.nearest(task.goal) !== this.from) {
      this.enter('walk');
      this.chooseGoal(task);
      this.walk(task, dt);
      return false;
    }
    copyVec(this.aimPoint, task.aimAt);
    const angle = this.turnTo(headingTo(this.movement.position, task.aimAt), dt);
    this.movement.step(STAND, this.yaw, dt);
    return Math.abs(angle) < PAINT_ANGLE;
  }

  private canSee({ position, attackable }: Opponent): boolean {
    if (!attackable) return false;
    const { x, y, z } = this.movement.position;
    if (Math.hypot(position.x - x, position.y - y, position.z - z) > this.config.sightRange) return false;
    return this.isClear(
      { x, y: y + this.config.eyeHeight, z },
      { x: position.x, y: position.y + CHEST_HEIGHT, z: position.z },
    );
  }

  private walk(task: BotTask | null, dt: number): void {
    const { position } = this.movement;
    if (task?.urgent) this.turnBackFor(task.goal);
    const goal = this.nav.points[this.goal]!;
    const distance = Math.hypot(goal.x - position.x, goal.z - position.z);
    if (distance < ARRIVAL_DISTANCE) {
      if (this.arrive(task)) return;
    } else if (distance < this.closest - 0.2) {
      this.closest = distance;
      this.stuckTime = 0;
    } else if ((this.stuckTime += dt) > STUCK_TIME) {
      [this.from, this.goal] = [this.goal, this.from];
      this.destination = null;
      this.closest = Infinity;
      this.stuckTime = 0;
    }

    const angle = this.turnTo(headingTo(position, this.nav.points[this.goal]!), dt);
    const speed = this.isSlowed ? this.slowFactor : 1;
    this.movement.step(Math.abs(angle) < WALK_ANGLE ? { ...WALK, forward: speed } : STAND, this.yaw, dt);
  }

  /** Does not go on to the next point if that makes the walk to an urgent goal longer. */
  private turnBackFor(place: Readonly<Vec3>): void {
    const target = this.nav.nearest(place);
    // By the paths, which may first lead away, around a wall or a pool.
    const distance = (point: number): number => {
      const { x, z } = this.nav.points[point]!;
      const { position } = this.movement;
      return Math.hypot(x - position.x, z - position.z) + this.nav.distance(point, target);
    };
    if (distance(this.from) >= distance(this.goal)) return;
    [this.from, this.goal] = [this.goal, this.from];
    this.destination = null;
    this.closest = Infinity;
    this.stuckTime = 0;
  }

  /** Returns true when there is work to do here. */
  private arrive(task: BotTask | null): boolean {
    const cameFrom = this.from;
    this.from = this.goal;
    const isThere = task !== null && this.nav.nearest(task.goal) === this.from;
    if (isThere && task.aimAt) {
      // The warning that has just begun goes first.
      if (this.isAttacking) return true;
      this.arms.choose({ type: task.paints ? 'paint' : 'target' });
      this.enter('paint');
      return true;
    }
    // Without anything to shoot at, it stays near the place.
    if (isThere) this.goAnywhere(cameFrom);
    else this.chooseGoal(task, cameFrom);
    return false;
  }

  /** The next point on the way to the task, on a journey, or a random one. */
  private chooseGoal(task: BotTask | null, avoid?: number): void {
    this.closest = Infinity;
    this.stuckTime = 0;
    if (task) {
      this.goal = this.nav.next(this.from, this.nav.nearest(task.goal));
      return;
    }
    if (this.nav.meetingPoints.length > 0) this.travel();
    else this.goAnywhere(avoid);
  }

  /** The next point on the way across a big map. */
  private travel(): void {
    const { nav, from } = this;
    if (this.destination === null || this.destination === from) {
      const places = this.random() < 0.5 ? nav.meetingPoints : nav.points.map((_, i) => i);
      const others = places.filter((place) => place !== from);
      this.destination = others[Math.floor(this.random() * others.length)] ?? from;
    }
    this.goal = nav.next(from, this.destination);
  }

  /** A random neighbour. */
  private goAnywhere(avoid?: number): void {
    this.closest = Infinity;
    this.stuckTime = 0;
    const links = this.nav.links[this.from]!;
    const fresh = links.filter((link) => link !== avoid);
    const options = fresh.length > 0 ? fresh : links;
    this.goal = options[Math.floor(this.random() * options.length)] ?? this.from;
  }

  /** Turns towards a heading and returns the angle that is left. */
  private turnTo(heading: number, dt: number): number {
    const angle = ((((heading - this.yaw + 180) % 360) + 360) % 360) - 180;
    const speed = this.config.turnSpeed * (this.isSlowed ? this.slowFactor : 1);
    const turn = clamp(angle, -speed * dt, speed * dt);
    this.yaw += turn;
    return angle - turn;
  }

  private enter(phase: BotPhase): void {
    this.current = phase;
    this.sincePhase = 0;
    if (phase === 'walk') {
      this.closest = Infinity;
      this.stuckTime = 0;
    }
  }
}
