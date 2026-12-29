import { t } from '../i18n/language';
import type { WeaponConfig } from './WeaponConfig';

/** Longer distances make no difference in the maps, in metres. */
const MAX_RANGE = 60;

function reach({ projectileSpeed, projectileLifetime, projectileDrag, projectileGravity }: WeaponConfig): number {
  // With drag, a shot covers less and less distance.
  const time = projectileDrag > 0 ? (1 - Math.exp(-projectileDrag * projectileLifetime)) / projectileDrag : projectileLifetime;
  // Strongly falling shots land early: distance of a throw at a slight upward angle.
  const fall = projectileGravity > 0 ? (projectileSpeed ** 2 * 0.6) / projectileGravity : Infinity;
  return Math.min(projectileSpeed * time, fall, MAX_RANGE);
}

/** Simple ratings from 0 to 1 for the weapon screen, calculated from the real settings. */
export function rateWeapon(
  config: WeaponConfig,
  all: readonly WeaponConfig[],
): ReadonlyArray<readonly [name: string, value: number]> {
  const compare = (measure: (weapon: WeaponConfig) => number): number =>
    // The square root keeps small differences between weak weapons visible.
    Math.sqrt(measure(config) / Math.max(...all.map(measure)));
  return [
    [t('Speed'), compare(({ fireRate }) => fireRate)],
    [t('Range'), compare(reach)],
    [t('Splash'), compare(({ power }) => power)],
  ];
}
