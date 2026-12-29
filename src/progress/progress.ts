/**
 * What a player has done so far, and what it is worth. The browser and the
 * server use the same rules; only the server's result counts.
 */
export interface Progress {
  /** Finished matches. */
  matches: number;
  wins: number;
  /** Finished matches with other people. */
  together: number;
  soaks: number;
  /** Balloons and ducks. */
  targets: number;
  /** Painted tiles. */
  tiles: number;
  xp: number;
}

/** What someone did in one match. */
export interface MatchSummary {
  /** Time really played. */
  seconds: number;
  soaks: number;
  targets: number;
  tiles: number;
  won: boolean;
  /** Played until the end. */
  finished: boolean;
  together: boolean;
}

export const NO_PROGRESS: Readonly<Progress> = {
  matches: 0,
  wins: 0,
  together: 0,
  soaks: 0,
  targets: 0,
  tiles: 0,
  xp: 0,
};

const XP = { minute: 10, soak: 5, target: 2, tile: 1, win: 25 };
/** Shorter matches do not count as matches or wins. */
const SHORTEST_MATCH = 60;
/** The most that anybody can do in a second. Matches of a single player cannot be checked in any other way. */
const PER_SECOND = { soaks: 1 / 3, targets: 1, tiles: 2 };
const LARGEST = 1_000_000_000;

/** Reads stored progress. Missing or damaged values become 0. */
export function readProgress(value: unknown): Progress {
  const data = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const progress = { ...NO_PROGRESS };
  for (const key of Object.keys(progress) as Array<keyof Progress>) {
    const number = data[key];
    if (typeof number === 'number' && Number.isFinite(number)) {
      progress[key] = Math.min(LARGEST, Math.max(0, Math.floor(number)));
    }
  }
  return progress;
}

/** Limits a result to what is possible in the time. */
export function plausible(summary: MatchSummary): MatchSummary {
  const limit = (count: number, perSecond: number): number =>
    Math.max(0, Math.min(Math.floor(count), Math.ceil(summary.seconds * perSecond)));
  return {
    ...summary,
    soaks: limit(summary.soaks, PER_SECOND.soaks),
    targets: limit(summary.targets, PER_SECOND.targets),
    tiles: limit(summary.tiles, PER_SECOND.tiles),
  };
}

export function applyMatch(before: Progress, { seconds, soaks, targets, tiles, won, finished, together }: MatchSummary): Progress {
  const counts = finished && seconds >= SHORTEST_MATCH;
  const xp =
    (seconds / 60) * XP.minute +
    soaks * XP.soak +
    targets * XP.target +
    tiles * XP.tile +
    (counts && won ? XP.win : 0);
  return readProgress({
    matches: before.matches + (counts ? 1 : 0),
    wins: before.wins + (counts && won ? 1 : 0),
    together: before.together + (counts && together ? 1 : 0),
    soaks: before.soaks + soaks,
    targets: before.targets + targets,
    tiles: before.tiles + tiles,
    xp: before.xp + Math.round(xp),
  });
}

/** Points needed to reach a level. Every level takes a little longer than the one before. */
export function xpForLevel(level: number): number {
  return 50 * level * (level - 1);
}

/** Everybody starts at level 1. There is no highest level. */
export function levelOf(xp: number): number {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  return level;
}

/** How much of the way to the next level is done, from 0 to 1. */
export function levelShare(xp: number): number {
  const level = levelOf(xp);
  return (xp - xpForLevel(level)) / (xpForLevel(level + 1) - xpForLevel(level));
}
