import { t, tText } from '../i18n/language';
import type { PublicConfig } from '../net/accounts';
import {
  BACKPACKS,
  COSTUMES,
  DEFAULT_LOOK,
  EXTRAS,
  HATS,
  LOOK_COLORS,
  type BackpackId,
  type CharacterLook,
  type ExtraId,
  type HatId,
  type LookOption,
} from '../characters/CharacterLook';
import { ACHIEVEMENTS, hasAchievement, type Achievement, type AchievementId } from './achievements';
import { levelOf, NO_PROGRESS, type Progress } from './progress';

type Requirement = { level: number } | { achievement: AchievementId };

/** Things that have to be earned. Everything that is not listed is free for everybody. */
const UNLOCKS: {
  hat: Partial<Record<HatId, Requirement>>;
  backpack: Partial<Record<BackpackId, Requirement>>;
  extra: Partial<Record<ExtraId, Requirement>>;
} = {
  hat: {
    beanie: { level: 2 },
    headphones: { level: 4 },
    wizard: { level: 6 },
    chef: { achievement: 'balloons' },
    star: { achievement: 'champion' },
  },
  backpack: {
    kite: { level: 3 },
    rocket: { level: 5 },
    shell: { level: 8 },
    brush: { achievement: 'painter' },
  },
  extra: {
    glasses: { level: 2 },
    scarf: { level: 3 },
    bowtie: { achievement: 'first-win' },
  },
};

export type LookPart = keyof CharacterLook;

const OPTIONS: Record<LookPart, readonly LookOption[]> = {
  costume: COSTUMES,
  color: LOOK_COLORS,
  hat: HATS,
  backpack: BACKPACKS,
  extra: EXTRAS,
};

function requirement(part: LookPart, id: string): Requirement | null {
  const parts: Partial<Record<LookPart, Partial<Record<string, Requirement>>>> = UNLOCKS;
  return parts[part]?.[id] ?? null;
}

/** Whether things have to be earned on this server. Not as long as nothing is known about it. */
export function itemsLocked(config: Pick<PublicConfig, 'progression' | 'lockItems'> | null): boolean {
  return config !== null && config.progression && config.lockItems;
}

/** What is still missing, as a sentence for the player. Null if the thing can be worn. */
export function lockedBy(part: LookPart, id: string, progress: Progress, locked: boolean): string | null {
  const needed = locked ? requirement(part, id) : null;
  if (!needed) return null;
  if ('level' in needed) return levelOf(progress.xp) >= needed.level ? null : t('Reach level {level}', { level: needed.level });
  if (hasAchievement(progress, needed.achievement)) return null;
  return tText(ACHIEVEMENTS.find((one) => one.id === needed.achievement)!.description);
}

/** Replaces everything that has not been earned yet. */
export function allowedLook(look: CharacterLook, locked: boolean, progress: Progress = NO_PROGRESS): CharacterLook {
  return {
    ...look,
    hat: lockedBy('hat', look.hat, progress, locked) ? DEFAULT_LOOK.hat : look.hat,
    backpack: lockedBy('backpack', look.backpack, progress, locked) ? DEFAULT_LOOK.backpack : look.backpack,
    extra: lockedBy('extra', look.extra, progress, locked) ? DEFAULT_LOOK.extra : look.extra,
  };
}

/** Things that somebody can wear now, but could not before. */
export function newItems(before: Progress, after: Progress, locked: boolean): string[] {
  return (Object.keys(OPTIONS) as LookPart[]).flatMap((part) =>
    OPTIONS[part]
      .filter(({ id }) => lockedBy(part, id, before, locked) && !lockedBy(part, id, after, locked))
      .map(({ name }) => name),
  );
}

export function newAchievements(before: Progress, after: Progress): Achievement[] {
  return ACHIEVEMENTS.filter(({ id }) => !hasAchievement(before, id) && hasAchievement(after, id));
}
