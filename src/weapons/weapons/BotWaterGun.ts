import type { WeaponConfig } from '../WeaponConfig';
import { WATER_GUN } from './WaterGun';

/** The bots' water gun: slow, visible drops that can be dodged. */
export const BOT_WATER_GUN: WeaponConfig = {
  ...WATER_GUN,
  id: 'bot-water-gun',
  name: 'Bot Water Gun',
  description: 'Squirts slow drops.',
  fireRate: 6,
  ammoCapacity: 40,
  projectileSpeed: 13,
  projectileLifetime: 1.3,
  projectileRadius: 0.07,
  projectileGravity: 5,
  spread: 4,
  fireSound: 'squirt',
};
