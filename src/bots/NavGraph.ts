import type { Vec3 } from '../utils/MathUtils';

const MAX_EDGE_LENGTH = 16;
/** Heights and side offsets, in metres, that must be free for a bot to walk past. */
const CHECK_HEIGHTS = [0.4, 1, 1.6];
const CHECK_SIDES = [-0.5, 0, 0.5];
/** Distance between two looks at the floor, and how uneven it may be. */
const FLOOR_STEP = 0.4;
const FLOOR_TOLERANCE = 0.35;

export interface NavProbe {
  /** True when no scenery lies between two points. */
  isClear(from: Vec3, to: Vec3): boolean;
  /** Height of the ground just below a point, or null. */
  groundBelow(from: Vec3, reach: number): number | null;
}

/** Points on the ground, linked wherever a bot can walk straight from one to the other. */
export class NavGraph {
  readonly links: readonly (readonly number[])[];
  /** For every start and end, the next point on the shortest way. */
  private readonly nextHop: readonly (readonly number[])[];
  /** And how long that way is, in metres. */
  private readonly lengths: readonly (readonly number[])[];
  /** Points where bots like to meet; see MapConfig. */
  readonly meetingPoints: readonly number[];

  constructor(
    readonly points: readonly Vec3[],
    private readonly probe: NavProbe,
    meetingPlaces: readonly Vec3[] = [],
  ) {
    this.meetingPoints = meetingPlaces.map((place) => this.nearest(place));
    this.links = points.map((from, i) => points.flatMap((to, j) => (i !== j && canWalk(from, to, probe) ? [j] : [])));
    ({ next: this.nextHop, length: this.lengths } = shortestWays(points, this.links));
  }

  /** Metres to walk from one point to another; infinite if there is no way. */
  distance(from: number, to: number): number {
    return this.lengths[from]![to]!;
  }

  /** The point to walk to next on the way from one point to another. */
  next(from: number, to: number): number {
    return this.nextHop[from]![to]!;
  }

  /** True if a bot can walk straight from one place to another. */
  canStep(from: Vec3, to: Vec3): boolean {
    return canWalk(from, to, this.probe);
  }

  /** The nearest point with a straight way to it, or null. */
  nearestInReach(place: Vec3): number | null {
    const distance = (i: number): number => between(this.points[i]!, place);
    const order = this.points.map((_, i) => i).sort((a, b) => distance(a) - distance(b));
    return order.find((i) => distance(i) === 0 || this.canStep(place, this.points[i]!)) ?? null;
  }

  nearest(place: Readonly<Vec3>): number {
    const distance = (i: number): number => between(this.points[i]!, place);
    return this.points.reduce((best, _, i) => (distance(i) < distance(best) ? i : best), 0);
  }
}

function between(a: Readonly<Vec3>, b: Readonly<Vec3>): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function canWalk(from: Vec3, to: Vec3, probe: NavProbe): boolean {
  const [dx, dz] = [to.x - from.x, to.z - from.z];
  const length = Math.hypot(dx, dz);
  if (length > MAX_EDGE_LENGTH || length === 0) return false;
  return CHECK_SIDES.every((side) => {
    const [ox, oz] = [(-dz / length) * side, (dx / length) * side];
    const free = CHECK_HEIGHTS.every((height) =>
      probe.isClear(
        { x: from.x + ox, y: from.y + height, z: from.z + oz },
        { x: to.x + ox, y: to.y + height, z: to.z + oz },
      ),
    );
    return free && hasFloor(from, to, length, ox, oz, probe);
  });
}

/** Keeps bots out of holes such as a pool. */
function hasFloor(from: Vec3, to: Vec3, length: number, ox: number, oz: number, probe: NavProbe): boolean {
  const steps = Math.ceil(length / FLOOR_STEP);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = from.y + (to.y - from.y) * t;
    const place = { x: from.x + (to.x - from.x) * t + ox, y: y + 0.5, z: from.z + (to.z - from.z) * t + oz };
    if (probe.groundBelow(place, 0.5 + FLOOR_TOLERANCE) === null) return false;
  }
  return true;
}

/** Floyd-Warshall. Maps have about a hundred points at most. */
function shortestWays(points: readonly Vec3[], links: readonly (readonly number[])[]): { next: number[][]; length: number[][] } {
  const count = points.length;
  const length = points.map((_, i) => points.map((__, j) => (i === j ? 0 : Infinity)));
  const next = points.map((_, i) => points.map(() => i));
  links.forEach((targets, i) => {
    for (const j of targets) {
      length[i]![j] = between(points[i]!, points[j]!);
      next[i]![j] = j;
    }
  });
  for (let via = 0; via < count; via++) {
    for (let i = 0; i < count; i++) {
      for (let j = 0; j < count; j++) {
        const detour = length[i]![via]! + length[via]![j]!;
        if (detour < length[i]![j]!) {
          length[i]![j] = detour;
          next[i]![j] = next[i]![via]!;
        }
      }
    }
  }
  return { next, length };
}
