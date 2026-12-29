import type { Standing } from './GameMode';
import { SplashBattle } from './SplashBattle';

/** Balloons, ducks and bots to splash, with nobody to compete against. */
export class Practice extends SplashBattle {
  override standings(): readonly Standing[] {
    return [];
  }
}
