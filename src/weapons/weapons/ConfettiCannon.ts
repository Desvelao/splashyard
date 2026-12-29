import type { WeaponConfig } from '../WeaponConfig';

export const CONFETTI_CANNON: WeaponConfig = {
  id: 'confetti-cannon',
  name: 'Confetti Cannon',
  description: 'Bursts in the air or beside an opponent and reaches everyone around. No careful aim needed.',
  model: 'confetti-cannon',
  category: 'confetti',
  projectileType: 'confetti',
  firing: { type: 'single' },

  fireRate: 1,
  ammoCapacity: 4,
  reloadDuration: 1.8,
  power: 8,

  projectileSpeed: 20,
  projectileLifetime: 0.65,
  projectileRadius: 0.14,
  projectileColors: ['pink', 'toyYellow', 'toyBlue', 'toyGreen'],
  projectileGravity: 3,
  projectileDrag: 0,
  aimLift: 2,
  spread: 0,
  burstsInAir: true,
  burstsNear: 1.5,

  fireSound: 'partyPop',
  reloadSound: 'refillConfetti',
  impactSound: 'confettiBurst',

  muzzleBurst: { colors: ['pink', 'toyYellow', 'toyBlue'], count: 8, speed: 1.2, size: 0.012, lifetime: 0.4, gravity: 2, confetti: true },

  effects: [
    { type: 'area', radius: 3 },
    {
      type: 'splash',
      colors: ['pink', 'toyYellow', 'toyBlue', 'toyGreen', 'toyPurple', 'toyOrange'],
      count: 60,
      speed: 7,
      size: 0.06,
      lifetime: 1.6,
      gravity: 4,
      confetti: true,
    },
  ],
};
