import type { WeaponConfig } from '../WeaponConfig';
import { BOT_WEAPONS } from './botWeapons';
import { BUBBLE_GUN } from './BubbleGun';
import { CONFETTI_CANNON } from './ConfettiCannon';
import { FOAM_DART_BLASTER } from './FoamDartBlaster';
import { PAINT_BLASTER } from './PaintBlaster';
import { SLINGSHOT } from './Slingshot';
import { SNOWBALL_LAUNCHER } from './SnowballLauncher';
import { WATER_BALLOON } from './WaterBalloon';
import { WATER_GUN } from './WaterGun';

/** The player's weapons, in the order of the number keys. */
export const PLAYER_WEAPONS: readonly WeaponConfig[] = [
  WATER_GUN,
  WATER_BALLOON,
  SLINGSHOT,
  PAINT_BLASTER,
  BUBBLE_GUN,
  SNOWBALL_LAUNCHER,
  FOAM_DART_BLASTER,
  CONFETTI_CANNON,
];

/** Every weapon by its id, including those of the bots. */
export const WEAPONS_BY_ID: ReadonlyMap<string, WeaponConfig> = new Map(
  [...PLAYER_WEAPONS, ...BOT_WEAPONS].map((config) => [config.id, config]),
);
