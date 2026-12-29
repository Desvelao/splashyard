import type { Pool } from '../maps/MapConfig';
import type { ColorName } from '../style/VisualStyle';
import { ObjectPool } from '../utils/ObjectPool';
import { copyVec, type Vec3 } from '../utils/MathUtils';

const CAPACITY = 40;
/** Share of the speed that is left after the hit, and the highest speed in m/s. */
const BOUNCE = 0.08;
const FASTEST = 2.4;
/** Extra speed upwards, so that it looks light. */
const LIFT = 1.1;
/** Largest random speed to each side, so that darts do not lie on top of each other. */
const SCATTER = 0.7;
const GRAVITY = 9.8;
/** Share of the speed that is left after touching the ground, and the speed below which it lies still. */
const SECOND_BOUNCE = 0.3;
const REST_SPEED = 0.7;
const SHRINK_TIME = 0.5;
/** From the middle of a dart to its ends, compared to its radius. */
export const DART_HALF_LENGTH = 3.5;

export interface FallenDart {
  readonly position: Vec3;
  readonly velocity: Vec3;
  color: ColorName;
  radius: number;
  age: number;
  lifetime: number;
  /** Direction it points, in radians. */
  yaw: number;
  pitch: number;
  /** Radians per second. */
  tumble: number;
  resting: boolean;
}

/** Height of the floor at most `reach` below a point, or null. */
export type FloorFinder = (from: Vec3, reach: number) => number | null;

/** The surface of water also counts as a floor, because foam floats. */
export function floatingOn(pools: readonly Pool[], groundBelow: FloorFinder): FloorFinder {
  return (from, reach) => {
    const ground = groundBelow(from, reach);
    const pool = pools.find(({ min, max }) => from.x > min[0] && from.x < max[0] && from.z > min[1] && from.z < max[1]);
    if (!pool || pool.surface > from.y || pool.surface < from.y - reach) return ground;
    return Math.max(pool.surface, ground ?? -Infinity);
  };
}

/** Darts that have hit something, bounce off and lie around for a while. Decoration only. */
export class FallenDarts {
  private readonly pool = new ObjectPool<FallenDart>(CAPACITY, () => ({
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    color: 'white',
    radius: 0,
    age: 0,
    lifetime: 0,
    yaw: 0,
    pitch: 0,
    tumble: 0,
    resting: false,
  }));

  constructor(
    private readonly isClear: (from: Vec3, to: Vec3) => boolean,
    private readonly floorBelow: FloorFinder,
    private readonly random: () => number = Math.random,
  ) {}

  get active(): readonly FallenDart[] {
    return this.pool.activeItems;
  }

  /** Bounces off a surface that was hit with this velocity. */
  add(point: Vec3, normal: Vec3, velocity: Vec3, color: ColorName, radius: number, lifetime: number): void {
    // The oldest one makes room.
    const dart = this.pool.acquire() ?? this.active.reduce((oldest, one) => (one.age > oldest.age ? one : oldest));
    const { x, y, z } = velocity;
    const into = 2 * (x * normal.x + y * normal.y + z * normal.z);
    const share = Math.min(BOUNCE, FASTEST / Math.max(0.01, Math.hypot(x, y, z)));
    dart.velocity.x = (x - into * normal.x) * share + (this.random() * 2 - 1) * SCATTER;
    dart.velocity.y = (y - into * normal.y) * share + (normal.y > -0.5 ? LIFT : 0);
    dart.velocity.z = (z - into * normal.z) * share + (this.random() * 2 - 1) * SCATTER;
    dart.position.x = point.x + normal.x * radius * 1.5;
    dart.position.y = point.y + normal.y * radius * 1.5;
    dart.position.z = point.z + normal.z * radius * 1.5;
    dart.yaw = Math.atan2(x, z) + (this.random() - 0.5) * 1.6;
    dart.pitch = Math.atan2(y, Math.hypot(x, z));
    dart.tumble = (6 + this.random() * 8) * (this.random() < 0.5 ? -1 : 1);
    dart.resting = false;
    Object.assign(dart, { color, radius, lifetime, age: 0 });
  }

  /** From 1 to 0 at the end of its time. */
  size({ age, lifetime }: FallenDart): number {
    return Math.min(1, Math.max(0, (lifetime - age) / SHRINK_TIME));
  }

  step(dt: number): void {
    this.pool.update((dart) => {
      dart.age += dt;
      if (!dart.resting) this.fall(dart, dt);
      return dart.age < dart.lifetime;
    });
  }

  clear(): void {
    this.pool.update(() => false);
  }

  private fall(dart: FallenDart, dt: number): void {
    const { position, velocity, radius } = dart;
    velocity.y -= GRAVITY * dt;
    dart.pitch += dart.tumble * dt;
    const speed = Math.hypot(velocity.x, velocity.z);
    if (speed > 0) {
      // Looks ahead by half a dart, so that no end pokes into a wall.
      const ahead = dt + (radius * DART_HALF_LENGTH) / speed;
      const to = { x: position.x + velocity.x * ahead, y: position.y, z: position.z + velocity.z * ahead };
      if (!this.isClear(position, to)) velocity.x = velocity.z = 0;
    }
    const next = { x: position.x + velocity.x * dt, y: position.y + velocity.y * dt, z: position.z + velocity.z * dt };
    const floor = velocity.y < 0 ? this.floorBelow({ x: next.x, y: position.y, z: next.z }, position.y - next.y + radius) : null;
    copyVec(position, next);
    if (floor === null) return;

    position.y = floor + radius;
    velocity.x *= SECOND_BOUNCE;
    velocity.y *= -SECOND_BOUNCE;
    velocity.z *= SECOND_BOUNCE;
    dart.tumble *= SECOND_BOUNCE;
    if (velocity.y > REST_SPEED) return;
    dart.resting = true;
    dart.pitch = 0;
  }
}
