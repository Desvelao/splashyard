import type { ColorName } from '../style/VisualStyle';
import { ease, hop } from './easing';
import type { WeaponConfig } from './WeaponConfig';

/** Seconds after a throw at which the next balloon is in the hand, which is out of view then. */
export const NEXT_BALLOON = 0.26;
/** Same as during a refill, enough to hide the hand. */
const DIP = 0.2;
const FLICK = 22;

/** Movement of the hand after a throw: a flick, then down and up again with the next balloon. */
export function throwMotion(sinceShot: number): { down: number; pitch: number } {
  return {
    down: DIP * ease(sinceShot, 0.06, 0.25) * (1 - ease(sinceShot, 0.27, 0.5)),
    pitch: -FLICK * hop(sinceShot, 0, 0.2),
  };
}

/**
 * The colour of a shot, if the colours take turns. `round` is the ammunition
 * before the shot, which every computer knows, so all of them agree.
 */
export function roundColor({ colorsInTurn, projectileColors }: WeaponConfig, round: number): ColorName | undefined {
  return colorsInTurn ? projectileColors[(round - 1) % projectileColors.length] : undefined;
}
