import type { ColorName } from '../style/VisualStyle';
import { DEG_TO_RAD, normalize, rotateByView, type Triple, type Vec3 } from '../utils/MathUtils';
import type { RayCaster } from './Projectile';
import type { Aim } from './WeaponManager';

const AIM_DISTANCE = 40;
/** Closer aim points would make the shot leave the muzzle sideways. */
const MIN_AIM_DISTANCE = 1.5;

export interface Shot {
  origin: Vec3;
  /** Unit vector. */
  direction: Vec3;
  /** Only if it is known before the shot, not picked at random. */
  color?: ColorName;
}

/** A shot that starts at the muzzle and heads for whatever is under the crosshair. */
export function aimFromMuzzle(
  { eye, yaw, pitch }: Aim,
  muzzle: Triple,
  /** Degrees above the crosshair. */
  lift: number,
  rayCast: RayCaster,
  ignoreBodyId?: number,
): Shot {
  const along = (distance: number, forward: Vec3): Vec3 => ({
    x: eye.x + forward.x * distance,
    y: eye.y + forward.y * distance,
    z: eye.z + forward.z * distance,
  });
  const hit = rayCast(eye, along(AIM_DISTANCE, rotateByView([0, 0, -1], yaw, pitch)), ignoreBodyId);
  const distance = hit
    ? Math.hypot(hit.point.x - eye.x, hit.point.y - eye.y, hit.point.z - eye.z)
    : AIM_DISTANCE;
  const target = along(Math.max(distance, MIN_AIM_DISTANCE), rotateByView([0, 0, -1], yaw, pitch + lift));

  const offset = rotateByView(muzzle, yaw, pitch);
  const origin = { x: eye.x + offset.x, y: eye.y + offset.y, z: eye.z + offset.z };
  const direction = normalize({ x: target.x - origin.x, y: target.y - origin.y, z: target.z - origin.z });
  return { origin, direction };
}

/** Turns a unit vector by a small random angle of at most `degrees`. */
export function addSpread(direction: Vec3, degrees: number, random: () => number): Vec3 {
  const reach = Math.tan(degrees * DEG_TO_RAD);
  // A random point in a ball, added to the tip of the vector.
  const offset = normalize({ x: random() - 0.5, y: random() - 0.5, z: random() - 0.5 });
  const amount = reach * random();
  return normalize({
    x: direction.x + offset.x * amount,
    y: direction.y + offset.y * amount,
    z: direction.z + offset.z * amount,
  });
}
