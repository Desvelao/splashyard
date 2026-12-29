import type { Vec3 } from '../utils/MathUtils';

/** The dry circle on the map. It rains everywhere else. */
export interface Ring {
  /** Middle. */
  x: number;
  z: number;
  radius: number;
}

export const RING_CONFIG = {
  /** Shares of the match: the circle begins to shrink, is small, begins to close, and is gone. */
  shrinksFrom: 0.12,
  smallFrom: 0.75,
  closesFrom: 0.85,
  goneFrom: 0.95,
  /** Radius of the small circle, in metres. */
  small: 6,
  /** Metres between the circle and the places farthest away when a match begins. */
  spare: 4,
  /** Seconds of rain that soak someone. */
  soakSeconds: 8,
  /** The same for people who are away. It rains on them everywhere, so that nobody wins by opening the menu. */
  awaySeconds: 20,
  /** Bots leave everybody alone for this long at the start, and each other whenever one of them is out. */
  truceSeconds: 10,
};

/** Metres from the edge of the circle; negative inside. */
export function beyondRing({ x, z, radius }: Ring, position: Readonly<Vec3>): number {
  return Math.hypot(position.x - x, position.z - z) - radius;
}

/** A circle around a random place, which gets smaller until the whole map is wet. */
export class SafeRing implements Ring {
  x = 0;
  z = 0;
  radius = Infinity;
  private full = 0;

  constructor(
    /** Where the last circle can be. */
    private readonly middles: readonly Readonly<Vec3>[],
    /** Everything that must be dry at the start. */
    private readonly places: readonly Readonly<Vec3>[],
    private readonly random: () => number,
  ) {}

  /** Somewhere else for every match. */
  reset(): void {
    const { x, z } = this.middles[Math.floor(this.random() * this.middles.length)]!;
    Object.assign(this, { x, z });
    this.full = Math.max(...this.places.map((place) => Math.hypot(place.x - x, place.z - z))) + RING_CONFIG.spare;
    this.update(0);
  }

  /** `progress` is the share of the match that is over. */
  update(progress: number): void {
    const { shrinksFrom, smallFrom, closesFrom, goneFrom, small } = RING_CONFIG;
    const share = (from: number, to: number): number => Math.min(1, Math.max(0, (progress - from) / (to - from)));
    this.radius = (this.full + (small - this.full) * share(shrinksFrom, smallFrom)) * (1 - share(closesFrom, goneFrom));
  }
}
