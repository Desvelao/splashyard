import type { Competitor } from '../game/Competitor';
import type { Vec3 } from '../utils/MathUtils';
import type { BotTask, GameMode, GameModeConfig, GameModeContext, Standing } from './GameMode';

/** Free-for-all: everyone scores alone by soaking others. Also the base of the other modes. */
export class SplashBattle implements GameMode {
  constructor(
    readonly config: GameModeConfig,
    protected readonly context: GameModeContext,
  ) {}

  soaked(by: Competitor | null, _victim?: Competitor): void {
    if (by) by.points += this.config.pointsPerSoak;
  }

  targetDown(by: Competitor, points: number): void {
    by.points += points;
  }

  painted(_by: Competitor, _point: Vec3): boolean {
    return false;
  }

  step(_dt: number): void {}

  isDecided(): boolean {
    return false;
  }

  standings(): readonly Standing[] {
    return sorted(
      this.context.competitors.filter(({ hasLeft }) => !hasLeft).map(({ id, name, color, points, isPlayer }) => ({
        id,
        name,
        color,
        points,
        isYours: isPlayer,
      })),
    );
  }

  botTask(_bot: Competitor, _position: Readonly<Vec3>): BotTask | null {
    return null;
  }

  reset(): void {}
}

/** Best first. The order of equal entries does not change. */
export function sorted(standings: Standing[]): Standing[] {
  return standings.sort((a, b) => b.points - a.points);
}
