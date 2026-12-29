import type { Vec3 } from '../utils/MathUtils';
import type { Projectile } from '../weapons/Projectile';
import type { Hittable } from './Hittable';
import { canAffect } from './resolveImpact';

/**
 * Where a shot with `burstsNear` is closest to something it passes on the way
 * between two points, or null. While it is still getting closer nothing is
 * found, so that it can hit directly.
 */
export function findPass(
  projectile: Projectile,
  from: Readonly<Vec3>,
  to: Readonly<Vec3>,
  things: Iterable<Hittable>,
  isClear: (from: Vec3, to: Vec3) => boolean,
): Vec3 | null {
  const reach = projectile.weapon.burstsNear ?? 0;
  const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
  const lengthSquared = dx * dx + dy * dy + dz * dz;
  if (reach <= 0 || lengthSquared === 0) return null;

  const centre = { x: 0, y: 0, z: 0 };
  let first = Infinity;
  let place: Vec3 | null = null;
  for (const thing of things) {
    if (!canAffect(projectile, thing)) continue;
    thing.centre(centre);
    const closest = ((centre.x - from.x) * dx + (centre.y - from.y) * dy + (centre.z - from.z) * dz) / lengthSquared;
    // Things move, too: one that has just slipped past between two steps still counts.
    if (closest > 1 || closest < -1) continue;
    const t = Math.max(0, closest);
    if (t >= first) continue;
    const point = { x: from.x + dx * t, y: from.y + dy * t, z: from.z + dz * t };
    const distance = Math.hypot(centre.x - point.x, centre.y - point.y, centre.z - point.z);
    if (distance > reach || !isClear(point, centre)) continue;
    first = t;
    place = point;
  }
  return place;
}
