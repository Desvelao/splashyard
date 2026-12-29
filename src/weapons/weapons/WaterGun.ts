import type { WeaponConfig } from '../WeaponConfig';

export const WATER_GUN: WeaponConfig = {
  id: 'water-gun',
  name: 'Water Gun',
  description: 'Sprays a quick stream of water. Easy to aim, short range.',
  model: 'water-gun',
  category: 'water',
  projectileType: 'droplet',
  firing: { type: 'auto' },

  fireRate: 20,
  ammoCapacity: 100,
  reloadDuration: 1.4,
  power: 1,

  projectileSpeed: 24,
  projectileLifetime: 0.7,
  projectileRadius: 0.05,
  projectileColors: ['water'],
  projectileGravity: 6,
  projectileDrag: 0,
  aimLift: 0,
  spread: 0.8,
  burstsInAir: false,

  fireSound: 'spray',
  reloadSound: 'refillWater',
  impactSound: 'splash',

  muzzleBurst: { colors: ['water', 'white'], count: 2, speed: 0.9, size: 0.009, lifetime: 0.16 },

  effects: [{ type: 'splash', colors: ['water', 'water', 'white'], count: 7, speed: 2.6, size: 0.05, lifetime: 0.5 }],
};
