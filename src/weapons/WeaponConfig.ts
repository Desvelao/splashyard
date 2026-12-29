import type { SoundName } from '../audio/sounds';
import type { ParticleBurst } from '../effects/ParticleManager';
import type { ColorName } from '../style/VisualStyle';

export type WeaponCategory = 'water' | 'balloon' | 'slingshot' | 'paint' | 'bubble' | 'snow' | 'dart' | 'confetti';
export type ProjectileType = 'droplet' | 'balloon' | 'foam-ball' | 'paint' | 'bubble' | 'snowball' | 'dart' | 'confetti';

/** Something that happens where a projectile lands. */
export type WeaponEffect =
  | (ParticleBurst & { type: 'splash' })
  /** Also splashes things nearby. Radius in metres. */
  | { type: 'area'; radius: number }
  /** Slows opponents to a share of their speed. */
  | { type: 'slow'; factor: number; seconds: number }
  /** The projectile bounces off and lies on the ground for a while. Decoration only. */
  | { type: 'drop'; seconds: number }
  /** Leaves a coloured spot on scenery and opponents. Radius in metres. */
  | { type: 'mark'; radius: number; seconds: number };

/**
 * How the trigger works.
 * - auto: keeps firing while held
 * - single: one shot per press
 * - charge: hold to build up strength, release to shoot
 */
export type FiringMode =
  | { type: 'auto' }
  | { type: 'single' }
  | { type: 'charge'; /** Seconds to full strength. */ seconds: number; /** Strength of a quick tap, 0 to 1. */ minimum: number };

/** Everything that defines a weapon. Adding one should only need a new config and a model. */
export interface WeaponConfig {
  id: string;
  name: string;
  description: string;
  /** Name of its model in models/weapons.ts. */
  model: string;
  category: WeaponCategory;
  projectileType: ProjectileType;
  firing: FiringMode;

  /** Highest number of shots per second. */
  fireRate: number;
  ammoCapacity: number;
  /** Seconds. */
  reloadDuration: number;
  /** How wet one hit makes something; 1 is one water gun droplet. */
  power: number;

  /** Metres per second. */
  projectileSpeed: number;
  /** Seconds. */
  projectileLifetime: number;
  projectileRadius: number;
  /** One is picked at random for each shot. */
  projectileColors: readonly ColorName[];
  /** The colours take turns instead, so that the next one can be shown in the hand. */
  colorsInTurn?: boolean;
  /** Colour of the liquid in each tank of the model. The last tank empties first. */
  tankColors?: readonly ColorName[];
  /** Downward acceleration in m/s². Negative values float upwards. */
  projectileGravity: number;
  /** Share of speed lost per second; 0 keeps its speed. */
  projectileDrag: number;
  /** Degrees above the crosshair, so that thrown things land near it. */
  aimLift: number;
  /** Largest random deviation, in degrees. */
  spread: number;
  /** Shows the impact effect when a shot ends without hitting anything. With an `area`, it also splashes things nearby. */
  burstsInAir: boolean;
  /** Bursts early when it passes an opponent within this many metres. Needs `burstsInAir` and an `area`. */
  burstsNear?: number;

  /** 'spray' is a continuous hiss while firing. */
  fireSound: SoundName | 'spray';
  /** Should end within `reloadDuration` and fit the movement in reloadMotion.ts. */
  reloadSound: SoundName;
  impactSound: SoundName;

  /** Small burst at the tip of the weapon. */
  muzzleBurst: ParticleBurst;

  effects: readonly WeaponEffect[];
}
