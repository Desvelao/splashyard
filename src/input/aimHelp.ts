import type { WorldView } from '../game/WorldView';
import { clamp, DEG_TO_RAD, rotateByView, type Vec3 } from '../utils/MathUtils';
import type { Aim } from '../weapons/WeaponManager';

/** Metres. */
const REACH = 25;
/** Half the width of a character or target. */
const HALF_WIDTH = 0.4;
/** Degrees beside something at which the help begins. */
const MARGIN = 6;
/** Speed of the view while the crosshair is on something. */
const SLOWEST = 0.5;
/** Middle of a character above its feet. */
const CHEST = 0.8;

/** Middle of everything that is worth aiming at. */
export function aimCandidates({ you, characters, targets }: Pick<WorldView, 'you' | 'characters' | 'targets'>): Vec3[] {
  return [
    ...characters
      .filter(({ isDown, isAway, competitor }) => !isDown && !isAway && competitor.side !== you.side)
      .map(({ position: { x, y, z } }) => ({ x, y: y + CHEST, z })),
    ...targets.targets.filter(({ isDown }) => !isDown).map((target) => target.centre({ x: 0, y: 0, z: 0 })),
  ];
}

/**
 * Aiming with a stick is hard, so the view turns more slowly near something to
 * splash. It never turns by itself. Things behind walls do not count, because
 * that would reveal them.
 */
export function lookFactor(
  { eye, yaw, pitch }: Aim,
  candidates: readonly Vec3[],
  isClear: (from: Vec3, to: Vec3) => boolean,
): number {
  const view = rotateByView([0, 0, -1], yaw, pitch);
  let factor = 1;
  for (const point of candidates) {
    const [x, y, z] = [point.x - eye.x, point.y - eye.y, point.z - eye.z];
    const distance = Math.hypot(x, y, z);
    if (distance > REACH || distance < 0.01) continue;
    const angle = Math.acos(clamp((x * view.x + y * view.y + z * view.z) / distance, -1, 1)) / DEG_TO_RAD;
    const beside = angle - Math.atan(HALF_WIDTH / distance) / DEG_TO_RAD;
    if (beside >= MARGIN) continue;
    const t = clamp(beside / MARGIN, 0, 1);
    const smooth = SLOWEST + (1 - SLOWEST) * t * t * (3 - 2 * t);
    if (smooth < factor && isClear(eye, point)) factor = smooth;
  }
  return factor;
}
