import type { Progress } from './progress';

interface AchievementConfig {
  id: string;
  name: string;
  /** Emoji on the sticker. */
  sticker: string;
  description: string;
  counts: Exclude<keyof Progress, 'xp'>;
  goal: number;
}

/** Stickers to collect. Each one is worked out from the player's totals. */
export const ACHIEVEMENTS = [
  { id: 'first-match', name: 'First splash', sticker: '💦', description: 'Finish a match', counts: 'matches', goal: 1 },
  { id: 'regular', name: 'Water fan', sticker: '🌊', description: 'Finish 25 matches', counts: 'matches', goal: 25 },
  { id: 'first-win', name: 'Winner', sticker: '🏅', description: 'Win a match', counts: 'wins', goal: 1 },
  { id: 'champion', name: 'Champion', sticker: '🏆', description: 'Win 10 matches', counts: 'wins', goal: 10 },
  { id: 'soaker', name: 'Soaker', sticker: '🚿', description: 'Soak 10 opponents', counts: 'soaks', goal: 10 },
  { id: 'rainmaker', name: 'Rainmaker', sticker: '⛈️', description: 'Soak 100 opponents', counts: 'soaks', goal: 100 },
  { id: 'balloons', name: 'Balloon popper', sticker: '🎈', description: 'Splash 25 balloons or ducks', counts: 'targets', goal: 25 },
  { id: 'ducks', name: 'Duck friend', sticker: '🦆', description: 'Splash 200 balloons or ducks', counts: 'targets', goal: 200 },
  { id: 'painter', name: 'Painter', sticker: '🎨', description: 'Paint 100 tiles', counts: 'tiles', goal: 100 },
  { id: 'artist', name: 'Great artist', sticker: '🌈', description: 'Paint 1000 tiles', counts: 'tiles', goal: 1000 },
  { id: 'friends', name: 'Good friend', sticker: '🤝', description: 'Finish a match with others', counts: 'together', goal: 1 },
  { id: 'party', name: 'Party time', sticker: '🎉', description: 'Finish 10 matches with others', counts: 'together', goal: 10 },
] as const satisfies readonly AchievementConfig[];

export type Achievement = (typeof ACHIEVEMENTS)[number];
export type AchievementId = Achievement['id'];

export function hasAchievement(progress: Progress, id: AchievementId): boolean {
  const { counts, goal } = ACHIEVEMENTS.find((one) => one.id === id)!;
  return progress[counts] >= goal;
}
