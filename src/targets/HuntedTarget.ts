import type { Vec3 } from '../utils/MathUtils';
import type { Target } from './Target';

/** Metres from which bots shoot at targets. From further away most drops would miss. */
const REACH = 7;
const NEAREST = 1;
/** Height of a bot's weapon. */
const MUZZLE_HEIGHT = 1.05;
/** Moments of the way of a moving target at which it is looked at, as shares of a round trip. */
const MOMENTS = [0, 0.15, 0.25, 0.35, 0.5];
/** A place is good if the target can be hit from there for this share of the moments. */
const GOOD_SHARE = 0.6;

/** A balloon or duck as a bot sees it: what it is worth, and from where it can be hit. */
export class HuntedTarget {
  constructor(
    private readonly target: Target,
    /** Places on the ground with a clear view. Empty if bots cannot get at it. */
    readonly places: readonly Vec3[],
  ) {}

  get isDown(): boolean {
    return this.target.isDown;
  }

  get points(): number {
    return this.target.points;
  }

  /** Where to aim from a place, so that a moving target runs into a shot of this speed, in m/s. */
  aimFrom(place: Readonly<Vec3>, shotSpeed: number): Vec3 {
    const now = this.target.position({ x: 0, y: 0, z: 0 });
    const flight = Math.hypot(now.x - place.x, now.z - place.z) / shotSpeed;
    const ahead = this.target.position(now, -flight);
    ahead.y += this.target.config.hitShape.centreY;
    return ahead;
  }
}

/** Finds the places for all targets. Done once at the start, because scenery does not move. */
export function findHunted(
  targets: readonly Target[],
  places: readonly Vec3[],
  isClear: (from: Vec3, to: Vec3) => boolean,
): HuntedTarget[] {
  return targets.map((target) => {
    const { motion } = target.placement;
    const ways = (motion ? MOMENTS : [0]).map((share) => {
      const point = target.position({ x: 0, y: 0, z: 0 }, -share * (motion?.period ?? 0));
      return { ...point, y: point.y + target.config.hitShape.centreY };
    });
    const good = places.filter((place) => {
      const muzzle = { x: place.x, y: place.y + MUZZLE_HEIGHT, z: place.z };
      const seen = ways.filter((point) => {
        const distance = Math.hypot(point.x - place.x, point.z - place.z);
        return distance > NEAREST && distance < REACH && isClear(muzzle, point);
      });
      return seen.length >= ways.length * GOOD_SHARE;
    });
    return new HuntedTarget(target, good);
  });
}
