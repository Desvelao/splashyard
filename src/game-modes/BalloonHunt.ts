import type { Competitor } from '../game/Competitor';
import type { HuntedTarget } from '../targets/HuntedTarget';
import type { Vec3 } from '../utils/MathUtils';
import type { BotTask } from './GameMode';
import { SplashBattle } from './SplashBattle';

export const HUNT_CONFIG = {
  /** Seconds after which a bot gives up on a target. */
  patience: 14,
  /** Seconds a bot looks around after it has got one, or given up. This is what makes it easier or harder to win. */
  rest: 5,
};

interface Hunt {
  /** Null while looking around. */
  target: HuntedTarget | null;
  place: Vec3;
  timeLeft: number;
}

/** Everyone alone. Balloons and ducks give points; soaking others only costs them time. */
export class BalloonHunt extends SplashBattle {
  private readonly hunts = new Map<Competitor, Hunt>();

  override step(dt: number): void {
    for (const hunt of this.hunts.values()) hunt.timeLeft -= dt;
  }

  override botTask(bot: Competitor, position: Readonly<Vec3>): BotTask | null {
    let hunt = this.hunts.get(bot);
    if (hunt?.target && (hunt.target.isDown || hunt.timeLeft <= 0)) {
      hunt.target = null;
      hunt.timeLeft = HUNT_CONFIG.rest * (0.5 + this.context.random());
    }
    if (hunt?.target === null && hunt.timeLeft > 0) return null;
    if (!hunt?.target) {
      hunt = this.choose(bot, position) ?? undefined;
      if (!hunt) return null;
      this.hunts.set(bot, hunt);
    }
    return { goal: hunt.place, aimAt: hunt.target!.aimFrom(position, this.context.shotSpeed(bot)) };
  }

  override reset(): void {
    this.hunts.clear();
  }

  /** Prefers what is close and what no other bot is after. */
  private choose(bot: Competitor, position: Readonly<Vec3>): Hunt | null {
    let best: Hunt | null = null;
    let lowest = Infinity;
    for (const target of this.context.hunted) {
      if (target.isDown) continue;
      const rivals = [...this.hunts].filter(([other, hunt]) => other !== bot && hunt.target === target).length;
      const luck = this.context.random() * 8;
      for (const place of target.places) {
        const cost = Math.hypot(place.x - position.x, place.z - position.z) + rivals * 12 + luck - target.points * 2;
        if (cost >= lowest) continue;
        lowest = cost;
        best = { target, place, timeLeft: HUNT_CONFIG.patience };
      }
    }
    return best;
  }
}
