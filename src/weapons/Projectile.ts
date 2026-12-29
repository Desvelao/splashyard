import type { Side } from '../combat/Hittable';
import type { ColorName } from '../style/VisualStyle';
import type { Vec3 } from '../utils/MathUtils';
import type { WeaponConfig } from './WeaponConfig';

export interface Shooter {
  /** Id of the competitor. */
  id: string;
  side: Side;
  /** The shooter's own body, which its shots pass through. */
  bodyId?: number;
  /** Team colour for weapons that leave paint. */
  paint?: ColorName;
}

export interface Projectile {
  readonly position: Vec3;
  readonly velocity: Vec3;
  /** Seconds since it was fired. */
  age: number;
  weapon: WeaponConfig;
  color: ColorName;
  shooter: Shooter;
  /** Strength of the shot, from 0 to 1. */
  charge: number;
}

export interface RayHit {
  point: Vec3;
  /** Unit vector pointing away from the surface. */
  normal: Vec3;
  /** Identifies what was hit; see HitBody. */
  bodyId: number;
}

/** Finds the first solid thing between two points, optionally looking through one body. */
export type RayCaster = (from: Vec3, to: Vec3, ignoreBodyId?: number) => RayHit | null;
