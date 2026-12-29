import type { WeaponConfig } from '../WeaponConfig';

export const SNOWBALL_LAUNCHER: WeaponConfig = {
  id: 'snowball-launcher',
  name: 'Snowball Launcher',
  description: 'Lobs big snowballs in an arc. A hit slows opponents down for a moment.',
  model: 'snowball-launcher',
  category: 'snow',
  projectileType: 'snowball',
  firing: { type: 'auto' },

  fireRate: 2.5,
  ammoCapacity: 10,
  reloadDuration: 1.7,
  power: 4.5,

  projectileSpeed: 20,
  projectileLifetime: 2.5,
  projectileRadius: 0.13,
  projectileColors: ['white'],
  projectileGravity: 11,
  projectileDrag: 0,
  aimLift: 3,
  spread: 0.5,
  burstsInAir: false,

  fireSound: 'puff',
  reloadSound: 'refillSnow',
  impactSound: 'snowCrunch',

  muzzleBurst: { colors: ['white', 'bubble'], count: 5, speed: 1, size: 0.011, lifetime: 0.25 },

  effects: [
    { type: 'slow', factor: 0.6, seconds: 1.5 },
    { type: 'splash', colors: ['white', 'white', 'bubble'], count: 14, speed: 3, size: 0.06, lifetime: 0.5 },
  ],
};
