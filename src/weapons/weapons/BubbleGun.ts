import type { WeaponConfig } from '../WeaponConfig';

export const BUBBLE_GUN: WeaponConfig = {
  id: 'bubble-gun',
  name: 'Bubble Gun',
  description: 'Blows a cloud of floating bubbles that slow opponents down.',
  model: 'bubble-gun',
  category: 'bubble',
  projectileType: 'bubble',
  firing: { type: 'auto' },

  fireRate: 10,
  ammoCapacity: 60,
  reloadDuration: 1.6,
  power: 1.2,

  projectileSpeed: 11,
  projectileLifetime: 2.2,
  projectileRadius: 0.16,
  projectileColors: ['bubble'],
  projectileGravity: -0.7,
  projectileDrag: 0.8,
  aimLift: 0,
  spread: 7,
  burstsInAir: true,

  fireSound: 'blip',
  reloadSound: 'refillBubbles',
  impactSound: 'bubblePop',

  muzzleBurst: { colors: ['bubble', 'white'], count: 2, speed: 0.6, size: 0.012, lifetime: 0.35, gravity: -1.5 },

  effects: [
    { type: 'slow', factor: 0.4, seconds: 2.5 },
    { type: 'splash', colors: ['bubble', 'white'], count: 5, speed: 1.4, size: 0.035, lifetime: 0.3 },
  ],
};
