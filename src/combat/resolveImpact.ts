import type { Vec3 } from '../utils/MathUtils';
import { lerp } from '../utils/MathUtils';
import type { Projectile, RayHit } from '../weapons/Projectile';
import type { WeaponConfig } from '../weapons/WeaponConfig';
import { ZONE_POWER, zoneOf } from './hitZones';
import { BOTS_SIDE, NEUTRAL, type Hit, type HitRegistry, type Hittable } from './Hittable';

/** Share of the power that is left at the edge of an area splash. */
const EDGE_POWER = 0.4;
/** Starts sight lines just off the surface that was hit. */
const SURFACE_GAP = 0.05;

export function canAffect(projectile: Projectile, thing: Hittable): boolean {
  if (thing.isDown || thing.side === projectile.shooter.side) return false;
  // In practice, balloons and ducks are for the player to score with.
  return !(projectile.shooter.side === BOTS_SIDE && thing.side === NEUTRAL);
}

function createHit(weapon: WeaponConfig, projectile: Projectile, share: number): Hit {
  const hit: Hit = { by: projectile.shooter.id, power: weapon.power * projectile.charge * share };
  for (const effect of weapon.effects) {
    if (effect.type === 'slow') hit.slow = effect;
    if (effect.type === 'mark') hit.paint = projectile.color;
  }
  return hit;
}

/**
 * Applies a landed projectile to whatever it reaches. Returns the things
 * affected. With `hitZones`, a direct hit depends on where it lands; what only
 * splashes over from nearby does not.
 */
export function resolveImpact(
  { point, normal, bodyId }: RayHit,
  projectile: Projectile,
  registry: HitRegistry,
  isClear: (from: Vec3, to: Vec3) => boolean,
  hitZones = false,
): Hittable[] {
  const { weapon } = projectile;
  const area = weapon.effects.find((effect) => effect.type === 'area');
  const direct = registry.get(bodyId);
  const feet = hitZones ? direct?.feet?.() : undefined;
  const directShare = feet ? ZONE_POWER[zoneOf(point, projectile.velocity, feet)] : 1;
  const affected: Hittable[] = [];
  if (!area) {
    if (direct && canAffect(projectile, direct)) {
      direct.takeHit(createHit(weapon, projectile, directShare));
      affected.push(direct);
    }
    return affected;
  }

  const from = {
    x: point.x + normal.x * SURFACE_GAP,
    y: point.y + normal.y * SURFACE_GAP,
    z: point.z + normal.z * SURFACE_GAP,
  };
  const centre = { x: 0, y: 0, z: 0 };
  for (const thing of registry.values()) {
    if (!canAffect(projectile, thing)) continue;
    thing.centre(centre);
    const distance = Math.hypot(centre.x - point.x, centre.y - point.y, centre.z - point.z);
    // Walls and floors keep others dry.
    if (thing !== direct && (distance > area.radius || !isClear(from, centre))) continue;
    const share = thing === direct ? directShare : lerp(1, EDGE_POWER, distance / area.radius);
    thing.takeHit(createHit(weapon, projectile, share));
    affected.push(thing);
  }
  return affected;
}
