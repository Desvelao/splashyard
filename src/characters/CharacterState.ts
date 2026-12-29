import type { Competitor } from '../game/Competitor';
import type { ColorName } from '../style/VisualStyle';
import type { Vec3 } from '../utils/MathUtils';
import type { CharacterLook } from './CharacterLook';

/** What a view needs to show a bot or another player. */
export interface CharacterState {
  readonly competitor: Competitor;
  readonly look: CharacterLook;
  /** Names of the weapon models it may hold, and the one in hand. */
  readonly weaponModels: readonly string[];
  readonly weaponIndex: number;
  readonly position: Readonly<Vec3>;
  /** Position and direction before the latest step. */
  readonly previous: Readonly<Vec3>;
  readonly yaw: number;
  readonly previousYaw: number;
  readonly velocity: Readonly<Vec3>;
  /** Soaked, and gone for a moment. */
  readonly isDown: boolean;
  /** Not taking part right now, e.g. after losing the connection. */
  readonly isAway: boolean;
  readonly isAttacking: boolean;
  /** Seconds since it went down or came back, since it appeared, and since the last hit. */
  readonly sincePhase: number;
  readonly sinceSpawn: number;
  readonly sinceHit: number;
  readonly paint: ReadonlyMap<ColorName, number>;
}
