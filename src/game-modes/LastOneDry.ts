import type { Competitor } from '../game/Competitor';
import { beyondRing } from '../ring/SafeRing';
import type { Vec3 } from '../utils/MathUtils';
import type { BotTask } from './GameMode';
import { SplashBattle } from './SplashBattle';

/** Bots turn back this many metres before the rain. */
const BOT_MARGIN = 3;

/**
 * Battle royale: everyone alone, and whoever gets soaked is out. Each one who
 * goes out gives a point to all who are still dry, so the points are also the
 * order in which everybody finished.
 */
export class LastOneDry extends SplashBattle {
  override soaked(_by: Competitor | null, victim: Competitor): void {
    this.putOut(victim);
  }

  override step(_dt: number): void {
    for (const competitor of this.context.competitors) if (competitor.hasLeft) this.putOut(competitor);
  }

  /** With nobody but bots left, there is nothing to wait for. */
  override isDecided(): boolean {
    const { competitors } = this.context;
    const dry = this.dry();
    // Somebody who plays alone, without bots, may stay until the rain comes.
    return competitors.some(({ isOut }) => isOut) && (dry.length <= 1 || !dry.some(({ isPlayer }) => isPlayer));
  }

  override botTask(_bot: Competitor, position: Readonly<Vec3>): BotTask | null {
    const { ring } = this.context;
    if (!ring || beyondRing(ring, position) < -BOT_MARGIN) return null;
    return { goal: { x: ring.x, y: 0, z: ring.z }, urgent: true };
  }

  private dry(): Competitor[] {
    return this.context.competitors.filter(({ isOut, hasLeft }) => !isOut && !hasLeft);
  }

  private putOut(competitor: Competitor): void {
    if (competitor.isOut) return;
    competitor.isOut = true;
    for (const other of this.dry()) other.points++;
  }
}
