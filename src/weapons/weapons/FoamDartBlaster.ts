import type { WeaponConfig } from '../WeaponConfig';

export const FOAM_DART_BLASTER: WeaponConfig = {
  id: 'foam-dart-blaster',
  name: 'Foam Dart Blaster',
  description: 'One fast foam dart for every press. Flies straight, for good aim.',
  model: 'foam-dart-blaster',
  category: 'dart',
  projectileType: 'dart',
  firing: { type: 'single' },

  fireRate: 4,
  ammoCapacity: 8,
  reloadDuration: 1.3,
  power: 4,

  projectileSpeed: 38,
  projectileLifetime: 1.5,
  projectileRadius: 0.045,
  projectileColors: ['toyBlue'],
  projectileGravity: 2,
  projectileDrag: 0,
  aimLift: 0,
  spread: 0,
  burstsInAir: false,

  fireSound: 'dartShot',
  reloadSound: 'refillDarts',
  impactSound: 'dartTap',

  muzzleBurst: { colors: ['white', 'toyYellow'], count: 4, speed: 0.9, size: 0.008, lifetime: 0.18 },

  effects: [
    { type: 'splash', colors: ['white'], count: 3, speed: 1.2, size: 0.025, lifetime: 0.2 },
    { type: 'drop', seconds: 6 },
  ],
};
