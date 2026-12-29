import { TEAMS } from '../game/Competitor';
import type { Standing } from './GameMode';
import { sorted, SplashBattle } from './SplashBattle';

/** Two teams. Soaking an opponent scores for the whole team. */
export class TeamSplash extends SplashBattle {
  override standings(): readonly Standing[] {
    return sorted(
      TEAMS.map((team) => {
        const members = this.context.competitors.filter((competitor) => competitor.team === team);
        return {
          id: team.id,
          name: team.name,
          color: team.color,
          points: members.reduce((sum, { points }) => sum + points, 0),
          isYours: members.some(({ isPlayer }) => isPlayer),
        };
      }),
    );
  }
}
