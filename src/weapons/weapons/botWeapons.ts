import type { WeaponConfig, WeaponEffect } from '../WeaponConfig';
import { BOT_PAINT_BLASTER } from './BotPaintBlaster';
import { BOT_WATER_GUN } from './BotWaterGun';
import { BUBBLE_GUN } from './BubbleGun';
import { CONFETTI_CANNON } from './ConfettiCannon';
import { FOAM_DART_BLASTER } from './FoamDartBlaster';
import { SLINGSHOT } from './Slingshot';
import { SNOWBALL_LAUNCHER } from './SnowballLauncher';
import { WATER_BALLOON } from './WaterBalloon';

/** Bots only hold the trigger, so all of their weapons keep firing by themselves. */
function forBots(weapon: WeaponConfig, changes: Partial<WeaponConfig>): WeaponConfig {
  return { ...weapon, id: `bot-${weapon.id}`, name: `Bot ${weapon.name}`, firing: { type: 'auto' }, ...changes };
}

function slowing(effects: readonly WeaponEffect[], factor: number, seconds: number): readonly WeaponEffect[] {
  return effects.map((effect) => (effect.type === 'slow' ? { ...effect, factor, seconds } : effect));
}

/** The weapons in the hands of bots, in the order of the player's: slower and weaker, so that shots can be dodged. */
export const BOT_WEAPONS: readonly WeaponConfig[] = [
  BOT_WATER_GUN,
  forBots(WATER_BALLOON, { fireRate: 0.8, power: 3, projectileSpeed: 13, projectileGravity: 7, spread: 3 }),
  forBots(SLINGSHOT, { fireRate: 1.2, power: 3.5, projectileSpeed: 17, projectileLifetime: 1.5, projectileGravity: 5, spread: 1 }),
  BOT_PAINT_BLASTER,
  forBots(BUBBLE_GUN, { fireRate: 5, power: 0.9, spread: 5, effects: slowing(BUBBLE_GUN.effects, 0.7, 1.2) }),
  forBots(SNOWBALL_LAUNCHER, {
    fireRate: 1.4, power: 3, projectileSpeed: 14, projectileLifetime: 1.6, projectileGravity: 7, spread: 1,
    effects: slowing(SNOWBALL_LAUNCHER.effects, 0.75, 1),
  }),
  forBots(FOAM_DART_BLASTER, { fireRate: 1.8, power: 2.2, projectileSpeed: 18, spread: 1 }),
  forBots(CONFETTI_CANNON, { fireRate: 0.8, power: 3, projectileSpeed: 13, projectileLifetime: 0.9, spread: 3 }),
];
