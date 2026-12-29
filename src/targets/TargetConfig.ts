import type { ColorName } from '../style/VisualStyle';
import type { Triple } from '../utils/MathUtils';

export type TargetKind = 'balloon' | 'duck';

export interface TargetConfig {
  points: number;
  /** Extra points for targets that move. */
  movingBonus: number;
  /** Water hits needed to pop it or knock it over. */
  hitsNeeded: number;
  /** Seconds before it comes back. */
  respawnDelay: number;
  /** Upright capsule that shots can hit. */
  hitShape: { radius: number; height: number; centreY: number };
}

/** Where a target stands in a map. */
export interface TargetPlacement {
  kind: TargetKind;
  color: ColorName;
  /** Centre of a balloon, or base of a duck. */
  position: Triple;
  /** Direction it faces, in degrees; 0 faces +z. */
  yaw?: number;
  /** Glides back and forth between `position` and `position + offset`. */
  motion?: { offset: Triple; /** Seconds for a round trip. */ period: number };
}

export const TARGETS: Record<TargetKind, TargetConfig> = {
  balloon: {
    points: 1,
    movingBonus: 1,
    hitsNeeded: 4,
    respawnDelay: 4,
    hitShape: { radius: 0.42, height: 0.94, centreY: 0 },
  },
  duck: {
    points: 2,
    movingBonus: 1,
    hitsNeeded: 6,
    respawnDelay: 4,
    hitShape: { radius: 0.45, height: 1.15, centreY: 0.6 },
  },
};
