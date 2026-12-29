import type { CharacterLook } from '../characters/CharacterLook';
import type { CharacterState } from '../characters/CharacterState';
import type { Hit, Hittable } from '../combat/Hittable';
import type { Competitor } from '../game/Competitor';
import type { HitBody } from '../physics/PhysicsWorld';
import type { ColorName } from '../style/VisualStyle';
import { lerp, type Vec3 } from '../utils/MathUtils';
import { FLAGS, type CharacterSnapshot } from './protocol';

/** Movements longer than this between two snapshots are jumps, in metres. */
const JUMP_DISTANCE = 3;
const PAINT_TIME = 10;
const KEEP_SECONDS = 1;
const HEIGHT = 1.5;

interface Sample {
  time: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/**
 * Another player or a bot whose movement comes from the server. It is shown a
 * little in the past, between two known positions, so that it moves smoothly.
 */
export class RemoteCharacter implements CharacterState, Hittable {
  readonly position: Vec3 = { x: 0, y: -50, z: 0 };
  readonly previous = this.position;
  readonly velocity: Vec3 = { x: 0, y: 0, z: 0 };
  readonly paint = new Map<ColorName, number>();
  readonly side: string;
  readonly competitorId: string;
  yaw = 0;
  isAttacking = false;
  weaponIndex = 0;
  sincePhase = 0;
  sinceSpawn = 0;
  sinceHit = Infinity;
  isDown = false;
  isAway = true;
  private readonly samples: Sample[] = [];

  constructor(
    readonly competitor: Competitor,
    readonly look: CharacterLook,
    readonly weaponModels: readonly string[],
    readonly body: HitBody,
  ) {
    this.side = competitor.side;
    this.competitorId = competitor.id;
  }

  get previousYaw(): number {
    return this.yaw;
  }

  centre(out: Vec3): Vec3 {
    return Object.assign(out, this.position, { y: this.position.y + HEIGHT / 2 });
  }

  /** The server decides about hits. */
  takeHit(_hit: Hit): void {}

  splash(paint?: ColorName): void {
    this.sinceHit = 0;
    if (paint) this.paint.set(paint, PAINT_TIME);
  }

  receive([, x, y, z, yaw, velocityX, velocityZ, flags, weapon]: CharacterSnapshot, time: number): void {
    const last = this.samples.at(-1);
    if (last && Math.hypot(last.x - x, last.y - y, last.z - z) > JUMP_DISTANCE) {
      this.samples.length = 0;
      this.sinceSpawn = 0;
      this.paint.clear();
    }
    this.samples.push({ time, x, y, z, yaw });
    while (this.samples.length > 2 && this.samples[0]!.time < time - KEEP_SECONDS) this.samples.shift();
    this.velocity.x = velocityX;
    this.velocity.z = velocityZ;
    this.weaponIndex = weapon;
    this.isAttacking = (flags & FLAGS.attacking) !== 0;

    const isDown = (flags & FLAGS.down) !== 0;
    if (isDown !== this.isDown) this.sincePhase = 0;
    if (this.isDown && !isDown) this.sinceSpawn = 0;
    this.isDown = isDown;
    const isAway = (flags & FLAGS.away) !== 0;
    if (this.isAway && !isAway) this.sinceSpawn = 0;
    this.isAway = isAway;
  }

  /** Moves to the place at the given time of the server. */
  show(time: number, dt: number): void {
    this.sincePhase += dt;
    this.sinceSpawn += dt;
    this.sinceHit += dt;
    for (const [color, left] of this.paint) {
      if (left > dt) this.paint.set(color, left - dt);
      else this.paint.delete(color);
    }

    const { samples } = this;
    if (samples.length === 0) return;
    let next = samples.findIndex((sample) => sample.time > time);
    // Without newer news, it stays where it was last seen.
    if (next === -1) next = samples.length - 1;
    const to = samples[next]!;
    const from = samples[Math.max(0, next - 1)]!;
    const span = to.time - from.time;
    const t = span > 0 ? Math.min(1, Math.max(0, (time - from.time) / span)) : 1;
    this.position.x = lerp(from.x, to.x, t);
    this.position.y = lerp(from.y, to.y, t);
    this.position.z = lerp(from.z, to.z, t);
    const turn = ((((to.yaw - from.yaw + 180) % 360) + 360) % 360) - 180;
    this.yaw = from.yaw + turn * t;

    this.body.setEnabled(!this.isDown && !this.isAway);
    this.body.moveTo({ x: this.position.x, y: this.position.y + HEIGHT / 2, z: this.position.z });
  }
}
