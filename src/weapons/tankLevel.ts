import type { ColorName } from '../style/VisualStyle';
import { clamp } from '../utils/MathUtils';
import type { WeaponConfig } from './WeaponConfig';

/** Less than any single shot; hides rounding errors. */
const NOTHING = 1e-6;

/**
 * How full one of a weapon's tanks is, from 0 to 1. `level` is that of the
 * whole weapon. The last tank empties first, the first one last.
 */
export function tankFill(level: number, index: number, count: number): number {
  const fill = clamp(level * count - index, 0, 1);
  return fill < NOTHING ? 0 : fill;
}

/** The colour of the tank that a shot comes from. `round` is the ammunition before the shot. */
export function tankColor({ tankColors, ammoCapacity }: WeaponConfig, round: number): ColorName | undefined {
  return tankColors?.[Math.ceil((round * tankColors.length) / ammoCapacity) - 1];
}
