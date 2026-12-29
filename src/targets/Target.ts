import { NEUTRAL, type Hit, type Hittable } from '../combat/Hittable';
import type { Vec3 } from '../utils/MathUtils';
import { TARGETS, type TargetConfig, type TargetPlacement } from './TargetConfig';

/** What others need to know about a target: number, down, water taken, and seconds of movement. */
export type TargetState = [index: number, down: boolean, wetness: number, travelTime: number];

/** One balloon or duck: takes hits, goes down, comes back. */
export class Target implements Hittable {
  readonly side = NEUTRAL;
  readonly config: TargetConfig;
  private down = false;
  /** Water taken so far, in water gun hits. */
  private wetness = 0;
  /** Seconds of movement so far. Stands still while down. */
  private travelTime = 0;
  /** Goes up when it is hit, goes down or comes back, but not while it moves. */
  version = 0;
  /** Seconds since it last went down or came back. */
  sinceChange = Infinity;
  /** Seconds since the last hit. */
  sinceHit = Infinity;

  constructor(
    readonly placement: TargetPlacement,
    private readonly onDown: (target: Target, hit: Hit) => void = () => {},
  ) {
    this.config = TARGETS[placement.kind];
  }

  get isDown(): boolean {
    return this.down;
  }

  /** How close it is to going down, from 0 to 1. */
  get soaked(): number {
    return Math.min(1, this.wetness / this.config.hitsNeeded);
  }

  get points(): number {
    return this.config.points + (this.placement.motion ? this.config.movingBonus : 0);
  }

  /** Hits while down do nothing. */
  takeHit(hit: Hit): void {
    if (this.down) return;
    this.version++;
    this.wetness += hit.power;
    this.sinceHit = 0;
    if (this.wetness < this.config.hitsNeeded) return;
    this.down = true;
    this.sinceChange = 0;
    this.onDown(this, hit);
  }

  centre(out: Vec3): Vec3 {
    this.position(out);
    out.y += this.config.hitShape.centreY;
    return out;
  }

  reset(): void {
    this.version++;
    this.down = false;
    this.wetness = 0;
    this.travelTime = 0;
    this.sinceChange = this.sinceHit = Infinity;
  }

  step(dt: number): void {
    this.sinceHit += dt;
    this.sinceChange += dt;
    if (!this.down) {
      this.travelTime += dt;
    } else if (this.sinceChange >= this.config.respawnDelay) {
      this.version++;
      this.down = false;
      this.wetness = 0;
      this.sinceChange = 0;
    }
  }

  save(index: number): TargetState {
    return [index, this.down, this.wetness, this.travelTime];
  }

  /** Takes over the state of the game server, which is `age` seconds old. */
  restore([, down, wetness, travelTime]: TargetState, age: number): void {
    if (down !== this.down) this.sinceChange = 0;
    if (wetness > this.wetness) this.sinceHit = 0;
    this.down = down;
    this.wetness = wetness;
    this.travelTime = travelTime + (down ? 0 : age);
  }

  /** Writes the position to `out`, optionally a moment before the latest step, or after it if negative. */
  position(out: Vec3, secondsBack = 0): Vec3 {
    const { position, motion } = this.placement;
    const time = this.down ? this.travelTime : Math.max(0, this.travelTime - secondsBack);
    // Slows down smoothly at both ends.
    const along = motion ? (1 - Math.cos((time / motion.period) * Math.PI * 2)) / 2 : 0;
    out.x = position[0] + (motion?.offset[0] ?? 0) * along;
    out.y = position[1] + (motion?.offset[1] ?? 0) * along;
    out.z = position[2] + (motion?.offset[2] ?? 0) * along;
    return out;
  }
}
