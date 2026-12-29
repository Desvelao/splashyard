import type { ColorName } from '../style/VisualStyle';
import type { Vec3 } from '../utils/MathUtils';

/**
 * Who a shot or a thing belongs to: a team, or a single competitor. Shots never
 * affect their own side. Balloons and ducks are NEUTRAL.
 */
export type Side = string;

export const NEUTRAL: Side = 'neutral';
export const PLAYER_SIDE: Side = 'player';
export const BOTS_SIDE: Side = 'bots';

export interface Hit {
  /** Id of the competitor who fired. */
  by: string;
  /** How wet it makes things; 1 is one water gun droplet. */
  power: number;
  /** Colour left behind by paint. */
  paint?: ColorName;
  slow?: { factor: number; seconds: number };
}

/** Anything that reacts to being splashed. */
export interface Hittable {
  readonly side: Side;
  /** Set for players and bots. */
  readonly competitorId?: string;
  /** While down, it ignores hits. */
  readonly isDown: boolean;
  /** Writes the middle of its hit shape to `out`. */
  centre(out: Vec3): Vec3;
  /** Where it stands. Only people and bots, whose head, body, arms and legs can count differently. */
  feet?(): Readonly<Vec3>;
  takeHit(hit: Hit): void;
}

/** Everything that can be hit, by the id of its physics body. */
export type HitRegistry = Map<number, Hittable>;
