import type { Vec3 } from '../utils/MathUtils';

/** Where a direct hit lands on a person or a bot. */
export type HitZone = 'head' | 'body' | 'arms' | 'legs';

/** Factors for the power of a hit, in matches where the zone counts. */
export const ZONE_POWER: Readonly<Record<HitZone, number>> = { head: 1.5, body: 1, arms: 0.75, legs: 0.75 };

/**
 * Metres above the feet, like the joints of every `Figure`. Costumes make no
 * difference.
 */
const NECK = 0.96;
const HIP = 0.36;
/** A shot that passes further than this beside the middle of the body meets an arm. */
const ARM_DISTANCE = 0.28;

/** `velocity` is that of the shot. Which way the victim faces does not matter. */
export function zoneOf(point: Readonly<Vec3>, velocity: Readonly<Vec3>, feet: Readonly<Vec3>): HitZone {
  const height = point.y - feet.y;
  if (height >= NECK) return 'head';
  if (height < HIP) return 'legs';
  const speed = Math.hypot(velocity.x, velocity.z);
  if (speed < 1e-6) return 'body';
  const beside = Math.abs((point.x - feet.x) * velocity.z - (point.z - feet.z) * velocity.x) / speed;
  return beside > ARM_DISTANCE ? 'arms' : 'body';
}
