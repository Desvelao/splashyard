import { TEAMS, type Competitor, type TeamId } from '../game/Competitor';
import type { CarriedItems } from '../items/CarriedItems';
import { objectiveOf } from '../items/objective';
import { dropItem, moveItems, touches } from './carrying';
import type { BotTask, GameModeConfig, GameModeContext, Standing } from './GameMode';
import { sorted, SplashBattle } from './SplashBattle';

/** Seconds after which a dropped flag goes home by itself. */
export const FLAG_RETURN_TIME = 15;

/**
 * Two teams. Whoever brings the other flag to the own base scores. The own
 * flag does not have to be there, so that nobody has to wait for anybody.
 */
export class CaptureTheFlag extends SplashBattle {
  private readonly items: CarriedItems;
  private readonly teamPoints: Record<TeamId, number> = { blue: 0, orange: 0 };

  constructor(config: GameModeConfig, context: GameModeContext) {
    super(config, context);
    if (!context.items) throw new Error('Capture the Flag needs flags');
    this.items = context.items;
  }

  /** Soaking an opponent wins time, and the flag. */
  override soaked(_by: Competitor | null, victim?: Competitor): void {
    const item = victim && this.items.carriedBy(victim.id);
    if (item) dropItem(this.context, item, FLAG_RETURN_TIME);
  }

  override step(dt: number): void {
    const { items, context } = this;
    const present = context.present();
    moveItems(context, present, FLAG_RETURN_TIME);
    for (const flag of items.items) {
      if (flag.isHome || flag.carrier !== null) continue;
      flag.returnLeft -= dt;
      if (flag.returnLeft > 0) continue;
      items.sendHome(flag);
      context.itemChanged('returned', flag, null);
    }

    for (const one of present) {
      const { id, team } = one.competitor;
      const own = items.items.find((item) => item.team === team?.id);
      const other = items.items.find((item) => item.team !== team?.id);
      if (!team || !own || !other) continue;
      if (!own.isHome && own.carrier === null && touches(one, own.position)) {
        items.sendHome(own);
        context.itemChanged('returned', own, id);
      }
      if (other.carrier === null && touches(one, other.position)) {
        items.take(other, id);
        context.itemChanged('taken', other, id);
      }
      if (other.carrier === id && touches(one, own.home)) {
        items.sendHome(other);
        one.competitor.points++;
        this.teamPoints[team.id]++;
        context.itemChanged('scored', other, id);
      }
    }
  }

  override standings(): readonly Standing[] {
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

  override botTask(bot: Competitor): BotTask | null {
    const goal = objectiveOf(bot, this.items);
    return goal && { goal };
  }

  override reset(): void {
    this.items.reset();
    this.teamPoints.blue = this.teamPoints.orange = 0;
  }
}
