import type { WeaponConfig } from '../WeaponConfig';

/** The pots on the model, from the one that empties last. */
export const PAINT_POTS = ['toyRed', 'toyYellow', 'toyBlue'] as const;

export const PAINT_BLASTER: WeaponConfig = {
  id: 'paint-blaster',
  name: 'Paint Blaster',
  description: 'Shoots blobs of washable paint that leave bright spots on everything.',
  model: 'paint-blaster',
  category: 'paint',
  projectileType: 'paint',
  firing: { type: 'auto' },

  fireRate: 5,
  ammoCapacity: 30,
  reloadDuration: 1.8,
  power: 2.5,

  projectileSpeed: 28,
  projectileLifetime: 1.5,
  projectileRadius: 0.09,
  projectileColors: ['toyRed', 'toyYellow', 'toyPurple', 'toyBlue'],
  tankColors: PAINT_POTS,
  projectileGravity: 9,
  projectileDrag: 0,
  aimLift: 0,
  spread: 1.5,
  burstsInAir: false,

  fireSound: 'plop',
  reloadSound: 'refillPaint',
  impactSound: 'splat',

  muzzleBurst: { colors: ['white'], count: 5, speed: 1, size: 0.011, lifetime: 0.22, matchProjectile: true },

  effects: [
    { type: 'mark', radius: 0.38, seconds: 14 },
    { type: 'splash', colors: ['toyRed', 'toyYellow', 'toyPurple', 'toyBlue'], count: 8, speed: 3, size: 0.06, lifetime: 0.45, matchProjectile: true },
  ],
};
