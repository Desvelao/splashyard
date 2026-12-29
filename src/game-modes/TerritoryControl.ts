import { TEAMS, type Competitor, type TeamId } from '../game/Competitor';
import type { Territory, Tile } from '../territory/Territory';
import type { Vec3 } from '../utils/MathUtils';
import type { BotTask, GameMode, GameModeConfig, GameModeContext, Standing } from './GameMode';
import { sorted } from './SplashBattle';

export const TERRITORY_CONFIG = {
  /** Metres around a paint shot that change colour. */
  claimRadius: 1.25,
  /** A held zone gives one point every this many seconds. */
  secondsPerPoint: 1,
  /** Bots move on when their team has this share of a zone. */
  botSatisfied: 0.8,
  /** Seconds a bot keeps aiming at the same tile. */
  botTileTime: 1.5,
};

interface Assignment {
  zone: number;
  tile: Tile;
  timeLeft: number;
}

/** Two teams paint areas of the map. Every held area gives points all the time. */
export class TerritoryControl implements GameMode {
  private readonly territory: Territory;
  private readonly teamPoints: Record<TeamId, number> = { blue: 0, orange: 0 };
  private readonly assignments = new Map<Competitor, Assignment>();
  private untilPoint = TERRITORY_CONFIG.secondsPerPoint;

  constructor(
    readonly config: GameModeConfig,
    private readonly context: GameModeContext,
  ) {
    if (!context.territory) throw new Error('Territory Control needs a map with zones');
    this.territory = context.territory;
  }

  /** Soaking an opponent wins time, not points. */
  soaked(): void {}

  targetDown(): void {}

  /** The competitor's own points count painted tiles. */
  painted(by: Competitor, point: Vec3): boolean {
    if (!by.team) return false;
    const changed = this.territory.claim(point, by.team.id, TERRITORY_CONFIG.claimRadius);
    by.points += changed ?? 0;
    return changed !== null;
  }

  step(dt: number): void {
    for (const assignment of this.assignments.values()) assignment.timeLeft -= dt;
    this.untilPoint -= dt;
    if (this.untilPoint > 0) return;
    this.untilPoint += TERRITORY_CONFIG.secondsPerPoint;
    this.territory.zones.forEach((_, zone) => {
      const holder = this.territory.holder(zone);
      if (holder) this.teamPoints[holder]++;
    });
  }

  isDecided(): boolean {
    return false;
  }

  standings(): readonly Standing[] {
    return sorted(
      TEAMS.map(({ id, name, color }) => ({
        id,
        name,
        color,
        points: this.teamPoints[id],
        isYours: this.context.competitors.some(({ isPlayer, team }) => isPlayer && team?.id === id),
      })),
    );
  }

  botTask(bot: Competitor, position: Readonly<Vec3>): BotTask | null {
    const team = bot.team?.id;
    if (!team) return null;
    let assignment = this.assignments.get(bot);
    const satisfied =
      assignment && this.territory.share(assignment.zone, team) >= TERRITORY_CONFIG.botSatisfied;
    if (!assignment || satisfied) {
      const zone = this.chooseZone(bot, team, position);
      const tile = this.chooseTile(zone, team);
      if (!tile) return null;
      assignment = { zone, tile, timeLeft: TERRITORY_CONFIG.botTileTime };
      this.assignments.set(bot, assignment);
    } else if (assignment.tile.owner === team || assignment.timeLeft <= 0) {
      assignment.tile = this.chooseTile(assignment.zone, team) ?? assignment.tile;
      assignment.timeLeft = TERRITORY_CONFIG.botTileTime;
    }
    const [x, z] = this.territory.zones[assignment.zone]!.centre;
    return { goal: { x, y: 0, z }, aimAt: assignment.tile.position, paints: true };
  }

  reset(): void {
    this.territory.reset();
    this.teamPoints.blue = this.teamPoints.orange = 0;
    this.untilPoint = TERRITORY_CONFIG.secondsPerPoint;
    this.assignments.clear();
  }

  /** Prefers close zones that need paint and where no team mate is going. */
  private chooseZone(bot: Competitor, team: TeamId, position: Readonly<Vec3>): number {
    const cost = (zone: number): number => {
      const [x, z] = this.territory.zones[zone]!.centre;
      const distance = Math.hypot(x - position.x, z - position.z);
      let mates = 0;
      for (const [other, { zone: goal }] of this.assignments) {
        if (other !== bot && other.team === bot.team && goal === zone) mates++;
      }
      return distance + mates * 15 + this.territory.share(zone, team) * 40 + this.context.random() * 8;
    };
    const costs = this.territory.zones.map((_, zone) => cost(zone));
    return costs.indexOf(Math.min(...costs));
  }

  private chooseTile(zone: number, team: TeamId): Tile | undefined {
    const inZone = this.territory.tiles.filter((tile) => tile.zone === zone);
    const open = inZone.filter((tile) => tile.owner !== team);
    const options = open.length > 0 ? open : inZone;
    return options[Math.floor(this.context.random() * options.length)];
  }
}
