import type { WeaponConfig } from '../WeaponConfig';

export const WATER_BALLOON: WeaponConfig = {
  id: 'water-balloon',
  name: 'Water Balloon',
  description: 'Thrown in a high arc. Bursts into a big splash that reaches everything nearby.',
  model: 'water-balloon',
  category: 'balloon',
  projectileType: 'balloon',
  firing: { type: 'single' },

  fireRate: 1.6,
  ammoCapacity: 4,
  reloadDuration: 2,
  power: 9,

  projectileSpeed: 20,
  projectileLifetime: 4,
  projectileRadius: 0.16,
  projectileColors: ['toyRed', 'toyPurple', 'toyYellow'],
  colorsInTurn: true,
  projectileGravity: 14,
  projectileDrag: 0,
  aimLift: 6,
  spread: 0,
  burstsInAir: false,

  fireSound: 'throw',
  reloadSound: 'refillBalloon',
  impactSound: 'bigSplash',

  muzzleBurst: { colors: ['white'], count: 5, speed: 0.7, size: 0.01, lifetime: 0.25 },

  effects: [
    { type: 'area', radius: 2.8 },
    { type: 'splash', colors: ['water', 'water', 'white'], count: 40, speed: 6, size: 0.1, lifetime: 0.8 },
  ],
};
