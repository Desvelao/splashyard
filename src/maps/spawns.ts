import type { TeamId } from '../game/Competitor';
import type { Triple, Vec3 } from '../utils/MathUtils';

export interface SpawnPoint {
  position: Triple;
  /** Direction to face, in degrees; 0 looks along -z. */
  yaw: number;
  /** The team whose base this belongs to. Without teams, anyone uses it. */
  team: TeamId;
}

/** Opponents should be at least this far away, in metres. */
const OPPONENT_DISTANCE = 9;
const FRIEND_DISTANCE = 2;

function closest(spawn: SpawnPoint, others: readonly Readonly<Vec3>[]): number {
  const [x, , z] = spawn.position;
  return others.reduce((min, other) => Math.min(min, Math.hypot(other.x - x, other.z - z)), Infinity);
}

/** The place that is farthest away from everybody else, or a random one if nobody is there. Returns its index. */
export function farthestPlace(places: readonly Readonly<Vec3>[], others: readonly Readonly<Vec3>[], random: () => number): number {
  if (others.length === 0) return Math.floor(random() * places.length);
  const room = places.map(({ x, z }) => Math.min(...others.map((other) => Math.hypot(other.x - x, other.z - z))));
  return room.indexOf(Math.max(...room));
}

/** Picks a random spawn point away from others, or the best one if all are close. Returns its index. */
export function chooseSpawn(
  spawns: readonly SpawnPoint[],
  team: TeamId | null,
  opponents: readonly Readonly<Vec3>[],
  friends: readonly Readonly<Vec3>[],
  random: () => number,
): number {
  const own = spawns.flatMap((spawn, i) => (team === null || spawn.team === team ? [i] : []));
  const free = own.filter((i) => closest(spawns[i]!, friends) >= FRIEND_DISTANCE);
  const options = free.length > 0 ? free : own;
  const safe = options.filter((i) => closest(spawns[i]!, opponents) >= OPPONENT_DISTANCE);
  if (safe.length > 0) return safe[Math.floor(random() * safe.length)] ?? safe[0]!;
  return options.reduce((best, i) => (closest(spawns[i]!, opponents) > closest(spawns[best]!, opponents) ? i : best));
}
