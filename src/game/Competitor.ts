import type { Side } from '../combat/Hittable';
import type { ColorName } from '../style/VisualStyle';

export type TeamId = 'blue' | 'orange';

export interface Team {
  id: TeamId;
  name: string;
  color: ColorName;
  /** Tells the teams apart without colours. */
  symbol: string;
}

/** Blue and orange stay easy to tell apart for colour-blind players. */
export const TEAMS: readonly [Team, Team] = [
  { id: 'blue', name: 'Blue Team', color: 'toyBlue', symbol: '●' },
  { id: 'orange', name: 'Orange Team', color: 'toyOrange', symbol: '▲' },
];

/** Puts a new member into the team with fewer people; orange if both are equal. */
export function smallerTeam(competitors: readonly Competitor[]): Team {
  const [blue, orange] = TEAMS;
  const size = (team: Team): number => competitors.filter((one) => one.team === team && !one.hasLeft).length;
  return size(blue) < size(orange) ? blue : orange;
}

export const PLAYER_ID = 'you';

/** Someone who takes part in a match: the player or a bot. */
export class Competitor {
  /** Meaning depends on the game mode. */
  points = 0;
  /** Opponents soaked. */
  soaks = 0;
  timesSoaked = 0;
  /** Balloons and ducks. */
  targets = 0;
  /** Left during the match. The points still count for the team. */
  hasLeft = false;
  /** Soaked in a game where that is the end. */
  isOut = false;

  constructor(
    readonly id: string,
    readonly name: string,
    readonly color: ColorName,
    /** A person; on the screen, the person at this computer. */
    readonly isPlayer: boolean,
    /** Shots never affect their own side. */
    readonly side: Side,
    readonly team: Team | null,
  ) {}

  reset(): void {
    this.points = this.soaks = this.timesSoaked = this.targets = 0;
    this.isOut = false;
  }
}
