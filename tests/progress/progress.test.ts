import { describe, expect, it } from 'vitest';
import { BACKPACKS, COSTUMES, DEFAULT_LOOK, EXTRAS, HATS, LOOK_COLORS } from '../../src/characters/CharacterLook';
import { ACHIEVEMENTS, hasAchievement } from '../../src/progress/achievements';
import {
  applyMatch,
  levelOf,
  levelShare,
  NO_PROGRESS,
  plausible,
  readProgress,
  xpForLevel,
  type MatchSummary,
} from '../../src/progress/progress';
import { allowedLook, itemsLocked, lockedBy, newAchievements, newItems } from '../../src/progress/unlocks';

const match = (changes: Partial<MatchSummary> = {}): MatchSummary => ({
  seconds: 300,
  soaks: 6,
  targets: 0,
  tiles: 0,
  won: false,
  finished: true,
  together: false,
  ...changes,
});
const EVERYTHING = { matches: 1000, wins: 1000, together: 1000, soaks: 9999, targets: 9999, tiles: 9999, xp: 99_999 };

describe('levels', () => {
  it('begin at 1 and take longer every time', () => {
    expect(levelOf(0)).toBe(1);
    for (let level = 2; level < 30; level++) {
      expect(levelOf(xpForLevel(level) - 1)).toBe(level - 1);
      expect(levelOf(xpForLevel(level))).toBe(level);
      expect(xpForLevel(level + 1) - xpForLevel(level)).toBeGreaterThan(xpForLevel(level) - xpForLevel(level - 1));
    }
    expect(levelShare(0)).toBe(0);
    expect(levelShare(50)).toBe(0.5);
    expect(levelShare(100)).toBe(0);
  });
});

describe('matches', () => {
  it('add up', () => {
    const once = applyMatch(NO_PROGRESS, match({ won: true, together: true }));
    expect(once).toEqual({ matches: 1, wins: 1, together: 1, soaks: 6, targets: 0, tiles: 0, xp: 105 });
    expect(applyMatch(once, match())).toMatchObject({ matches: 2, wins: 1, together: 1, soaks: 12, xp: 185 });
  });

  it('give almost nothing when they are very short, and no win when they were left', () => {
    const short = applyMatch(NO_PROGRESS, match({ seconds: 6, soaks: 0, won: true }));
    expect(short).toMatchObject({ matches: 0, wins: 0, xp: 1 });
    expect(applyMatch(NO_PROGRESS, match({ finished: false, won: true }))).toMatchObject({ matches: 0, wins: 0 });
  });

  it('are limited to what is possible', () => {
    const wild = plausible(match({ seconds: 60, soaks: 1e9, targets: 1e9, tiles: -5 }));
    expect(wild).toMatchObject({ soaks: 20, targets: 60, tiles: 0 });
    expect(plausible(match())).toEqual(match());
  });

  it('are read back safely', () => {
    expect(readProgress(null)).toEqual(NO_PROGRESS);
    expect(readProgress({ xp: 'many', wins: -3, soaks: 2.7, matches: Infinity })).toEqual({ ...NO_PROGRESS, soaks: 2 });
  });
});

describe('unlocks', () => {
  it('leave everything free that was free before', () => {
    const free = {
      costume: COSTUMES.map(({ id }) => id),
      color: LOOK_COLORS.map(({ id }) => id),
      hat: ['costume', 'party', 'crown', 'propeller', 'flower', 'none'],
      backpack: ['costume', 'tank', 'wings', 'balloon', 'none'],
    };
    for (const [part, ids] of Object.entries(free)) {
      for (const id of ids) expect(lockedBy(part as keyof typeof free, id, NO_PROGRESS, true), id).toBeNull();
    }
  });

  it('can all be earned', () => {
    for (const [part, options] of [['hat', HATS], ['backpack', BACKPACKS], ['extra', EXTRAS]] as const) {
      for (const { id } of options) expect(lockedBy(part, id, EVERYTHING, true), id).toBeNull();
    }
    for (const { id } of ACHIEVEMENTS) {
      expect(hasAchievement(NO_PROGRESS, id)).toBe(false);
      expect(hasAchievement(EVERYTHING, id)).toBe(true);
    }
  });

  it('take away what has not been earned, and nothing else', () => {
    const look = { ...DEFAULT_LOOK, costume: 'cat', hat: 'wizard', backpack: 'wings', extra: 'scarf' } as const;
    expect(allowedLook(look, true)).toEqual({ ...look, hat: 'costume', extra: 'none' });
    expect(allowedLook(look, true, EVERYTHING)).toEqual(look);
    expect(lockedBy('hat', 'wizard', NO_PROGRESS, true)).toBe('Reach level 6');
  });

  it('are not there unless the server wants them', () => {
    const look = { ...DEFAULT_LOOK, hat: 'wizard', extra: 'scarf' } as const;
    expect(allowedLook(look, false)).toEqual(look);
    expect(lockedBy('hat', 'wizard', NO_PROGRESS, false)).toBeNull();
    expect(itemsLocked(null)).toBe(false);
    expect(itemsLocked({ progression: true, lockItems: false })).toBe(false);
    expect(itemsLocked({ progression: false, lockItems: true })).toBe(false);
    expect(itemsLocked({ progression: true, lockItems: true })).toBe(true);
  });

  it('are announced once', () => {
    const after = applyMatch(NO_PROGRESS, match({ won: true }));
    expect(newAchievements(NO_PROGRESS, after).map(({ id }) => id)).toEqual(['first-match', 'first-win']);
    expect(newItems(NO_PROGRESS, after, true)).toEqual(['Beanie', 'Glasses', 'Bow tie']);
    expect(newItems(after, after, true)).toEqual([]);
  });
});
