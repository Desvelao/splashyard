import type { TeamId } from '../game/Competitor';
import type { Vec3 } from '../utils/MathUtils';

/** An area of a map that teams can paint. */
export interface ZoneConfig {
  name: string;
  /** Centre on the ground: x and z. */
  centre: readonly [x: number, z: number];
  /** Whole metres along x and z. */
  size: readonly [x: number, z: number];
}

export interface Tile {
  readonly position: Vec3;
  readonly zone: number;
  owner: TeamId | null;
}

/** Finds the height of the ground, or null where nobody could stand. */
export type GroundFinder = (x: number, z: number) => number | null;

/** Paint must land this close above or below a tile, in metres, to colour it. */
const HEIGHT_REACH = 1.6;

/** Painted tiles in the zones of a map. A team holds a zone with more than half of its tiles. */
export class Territory {
  readonly tiles: readonly Tile[];
  /** Goes up with every change, so that views know when to update. */
  version = 0;

  constructor(
    readonly zones: readonly ZoneConfig[],
    ground: GroundFinder,
  ) {
    this.tiles = zones.flatMap(({ centre, size }, zone) => {
      const tiles: Tile[] = [];
      for (let i = 0; i < size[0]; i++) {
        for (let j = 0; j < size[1]; j++) {
          const x = centre[0] - size[0] / 2 + i + 0.5;
          const z = centre[1] - size[1] / 2 + j + 0.5;
          const y = ground(x, z);
          if (y !== null) tiles.push({ position: { x, y, z }, zone, owner: null });
        }
      }
      return tiles;
    });
  }

  /** Colours the tiles around a point. Returns how many changed, or null outside all zones. */
  claim(point: Readonly<Vec3>, team: TeamId, radius: number): number | null {
    let near = false;
    let changed = 0;
    for (const tile of this.tiles) {
      const { x, y, z } = tile.position;
      if (Math.abs(point.y - y) > HEIGHT_REACH || Math.hypot(point.x - x, point.z - z) > radius) continue;
      near = true;
      if (tile.owner === team) continue;
      tile.owner = team;
      changed++;
    }
    if (changed > 0) this.version++;
    return near ? changed : null;
  }

  /** Takes over a decision of the game server. */
  setOwner(index: number, owner: TeamId | null): void {
    const tile = this.tiles[index];
    if (!tile || tile.owner === owner) return;
    tile.owner = owner;
    this.version++;
  }

  /** True on or just above a tile. */
  contains({ x, y, z }: Readonly<Vec3>): boolean {
    return this.tiles.some(
      ({ position }) =>
        Math.abs(position.x - x) <= 0.5 && Math.abs(position.z - z) <= 0.5 && Math.abs(position.y - y) < 0.5,
    );
  }

  /** Share of a zone's tiles in a team's colour, from 0 to 1. */
  share(zone: number, team: TeamId): number {
    let all = 0;
    let own = 0;
    for (const tile of this.tiles) {
      if (tile.zone !== zone) continue;
      all++;
      if (tile.owner === team) own++;
    }
    return all > 0 ? own / all : 0;
  }

  holder(zone: number): TeamId | null {
    if (this.share(zone, 'blue') > 0.5) return 'blue';
    return this.share(zone, 'orange') > 0.5 ? 'orange' : null;
  }

  reset(): void {
    for (const tile of this.tiles) tile.owner = null;
    this.version++;
  }
}
