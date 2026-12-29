import type { Competitor } from '../game/Competitor';
import { objectiveOf } from '../items/objective';
import type { CarriedItems } from '../items/CarriedItems';
import { dropItem, moveItems, touches } from './carrying';
import type { BotTask, GameModeConfig, GameModeContext } from './GameMode';
import { SplashBattle } from './SplashBattle';

/** Seconds of holding the duck for one point. */
export const SECONDS_PER_POINT = 1;

/** Everyone alone. Whoever holds the golden duck gets points all the time. */
export class GoldenDuck extends SplashBattle {
  private readonly items: CarriedItems;
  private untilPoint = SECONDS_PER_POINT;

  constructor(config: GameModeConfig, context: GameModeContext) {
    super(config, context);
    if (!context.items) throw new Error('Golden Duck needs a duck');
    this.items = context.items;
  }

  override soaked(by: Competitor | null, victim: Competitor): void {
    super.soaked(by);
    const item = this.items.carriedBy(victim.id);
    if (item) dropItem(this.context, item);
  }

  override step(dt: number): void {
    const present = this.context.present();
    moveItems(this.context, present);
    const duck = this.items.items[0]!;
    if (duck.carrier === null) {
      const finder = present.find((one) => touches(one, duck.position));
      if (!finder) return;
      this.items.take(duck, finder.competitor.id);
      this.untilPoint = SECONDS_PER_POINT;
      this.context.itemChanged('taken', duck, finder.competitor.id);
      return;
    }
    this.untilPoint -= dt;
    // Rounding errors must not take away a point.
    if (this.untilPoint > 1e-6) return;
    this.untilPoint += SECONDS_PER_POINT;
    const holder = present.find(({ competitor }) => competitor.id === duck.carrier);
    if (holder) holder.competitor.points++;
  }

  override botTask(bot: Competitor): BotTask | null {
    const goal = objectiveOf(bot, this.items);
    return goal && { goal };
  }

  override reset(): void {
    this.items.reset();
    this.untilPoint = SECONDS_PER_POINT;
  }
}
