import { t, tText } from '../i18n/language';
import type { Standing } from '../game-modes/GameMode';
import type { Competitor } from './Competitor';

export interface MatchResults {
  title: string;
  text: string;
  /** Empty when nobody competed. */
  standings: readonly Standing[];
  /** What the player did. */
  stats: ReadonlyArray<readonly [name: string, value: string]>;
}

/** Someone or some team has more points than all others. Nobody wins alone. */
export function hasWon(standings: readonly Standing[], id: string): boolean {
  const own = standings.find((standing) => standing.id === id);
  if (!own || standings.length < 2) return false;
  return standings.every((other) => other === own || other.points < own.points);
}

function headline(standings: readonly Standing[], teams: boolean): [title: string, text: string] {
  const yours = standings.find(({ isYours }) => isYours);
  if (!yours) return [t("Time's up!"), t('Great splashing!')];
  const better = standings.filter(({ points }) => points > yours.points).length;
  const equal = standings.filter(({ points }) => points === yours.points).length;
  if (teams) {
    if (equal > 1) return [t("It's a draw!"), t('Both teams were great!')];
    return better === 0
      ? [t('{team} wins!', { team: tText(yours.name) }), t('Great teamwork!')]
      : [t('{team} wins!', { team: tText(standings[0]!.name) }), t('So close! Try again?')];
  }
  if (better === 0) return equal > 1 ? [t('Shared first place!'), t('What a match!')] : [t('You won!'), t('Great splashing!')];
  const place = better + 1;
  const title = place === 2 ? t('You came 2nd!') : place === 3 ? t('You came 3rd!') : t('You came {place}th!', { place });
  return [title, t('Great splashing!')];
}

export function describeResults(
  you: Competitor,
  standings: readonly Standing[],
  { teams, targets, scoreLabel }: { teams: boolean; targets: boolean; scoreLabel: string },
): MatchResults {
  const [title, text] = headline(standings, teams);
  return {
    title,
    text,
    standings,
    stats: [
      [tText(scoreLabel), String(you.points)],
      ...(targets ? [[t('Balloons and ducks'), String(you.targets)] as const] : []),
      [t('Opponents you soaked'), String(you.soaks)],
      [t('Times you got soaked'), String(you.timesSoaked)],
    ],
  };
}
