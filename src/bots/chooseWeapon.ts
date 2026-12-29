import type { WeaponConfig } from '../weapons/WeaponConfig';

/** What a bot is about to shoot at. */
export type Situation =
  /** An area of the floor that belongs to nobody or the others. */
  | { type: 'paint' }
  /** A balloon or duck. */
  | { type: 'target' }
  | {
      type: 'opponent';
      /** Metres. */
      distance: number;
      /** Others beside the opponent may be splashed, too. */
      crowd: boolean;
      /** Somebody stands beside the opponent whom the bot should leave alone. */
      careful: boolean;
      /** The opponent runs away or carries something. */
      slowDown: boolean;
    };

export interface WeaponOption {
  config: WeaponConfig;
  /** False while it is being refilled. */
  ready: boolean;
}

const FAR = 7;
const CLOSE = 5;
/** So that bots do not all choose the same. Less than what a clear advantage is worth. */
const LUCK = 2;
const ADVANTAGE = 3;
const NOT_READY = -50;
const OUT_OF_REACH = -100;

/** How far shots fly, in metres. */
function reach({ projectileSpeed, projectileLifetime, projectileDrag }: WeaponConfig): number {
  if (projectileDrag === 0) return projectileSpeed * projectileLifetime;
  return (projectileSpeed / projectileDrag) * (1 - Math.exp(-projectileDrag * projectileLifetime));
}

function rate(config: WeaponConfig, situation: Situation): number {
  const has = (type: string): boolean => config.effects.some((effect) => effect.type === type);
  const isPrecise = config.spread <= 1 && !has('area');
  switch (situation.type) {
    case 'paint':
      return has('mark') ? -OUT_OF_REACH : 0;
    case 'target':
      return isPrecise ? ADVANTAGE : 0;
    case 'opponent': {
      const { distance, crowd, careful, slowDown } = situation;
      let score = reach(config) < distance ? OUT_OF_REACH : 0;
      if (has('area')) score += (crowd ? ADVANTAGE : 0) - (careful ? 2 * ADVANTAGE : 0);
      if (slowDown && has('slow')) score += ADVANTAGE;
      if (distance > FAR && isPrecise) score += ADVANTAGE;
      if (distance < CLOSE && (config.fireRate >= 4 || config.burstsNear)) score += ADVANTAGE;
      return score;
    }
  }
}

/** Returns the index of the best option. There must be at least one. */
export function chooseWeapon(options: readonly WeaponOption[], situation: Situation, random: () => number): number {
  if (options.length === 1) return 0;
  const scores = options.map(
    ({ config, ready }) => rate(config, situation) + (ready ? 0 : NOT_READY) + random() * LUCK,
  );
  return scores.indexOf(Math.max(...scores));
}
