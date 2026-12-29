import type { WeaponConfig } from '../WeaponConfig';

export const SLINGSHOT: WeaponConfig = {
  id: 'slingshot',
  name: 'Slingshot',
  description: 'Hold to pull back, release to shoot a foam ball. Precise at long range.',
  model: 'slingshot',
  category: 'slingshot',
  projectileType: 'foam-ball',
  firing: { type: 'charge', seconds: 0.7, minimum: 0.35 },

  fireRate: 2.5,
  ammoCapacity: 12,
  reloadDuration: 1.2,
  power: 9,

  projectileSpeed: 42,
  projectileLifetime: 2.5,
  projectileRadius: 0.09,
  projectileColors: ['toyOrange'],
  projectileGravity: 7,
  projectileDrag: 0,
  aimLift: 0,
  spread: 0,
  burstsInAir: false,

  fireSound: 'twang',
  reloadSound: 'refillSlingshot',
  impactSound: 'thump',

  muzzleBurst: { colors: ['white', 'toyYellow'], count: 5, speed: 0.9, size: 0.008, lifetime: 0.22 },

  effects: [{ type: 'splash', colors: ['toyOrange', 'white'], count: 8, speed: 2.5, size: 0.05, lifetime: 0.4 }],
};
