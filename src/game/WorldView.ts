import type { CharacterState } from '../characters/CharacterState';
import type { GameMode } from '../game-modes/GameMode';
import type { CarriedItems } from '../items/CarriedItems';
import type { PlayerController } from '../player/PlayerController';
import type { MoveInput } from '../player/PlayerMovement';
import type { Ring } from '../ring/SafeRing';
import type { Target } from '../targets/Target';
import type { Territory } from '../territory/Territory';
import type { ProjectileManager } from '../weapons/ProjectileManager';
import type { WeaponInput, WeaponManager } from '../weapons/WeaponManager';
import type { Competitor } from './Competitor';
import type { MatchPhase } from './Match';

/**
 * A match as the screen, the sound and the interface see it. `GameWorld` runs
 * one on this computer; `NetWorld` shows one that runs on the game server.
 */
export interface WorldView {
  /** The person at this computer. */
  readonly you: Competitor;
  readonly player: PlayerController;
  readonly weapons: WeaponManager;
  readonly projectiles: ProjectileManager;
  readonly targets: { readonly targets: readonly Target[] };
  /** Bots and other players. The list may change during a match. */
  readonly characters: readonly CharacterState[];
  readonly territory: Territory | null;
  readonly items: CarriedItems | null;
  /** Where it does not rain. */
  readonly ring: Readonly<Ring> | null;
  readonly mode: Pick<GameMode, 'standings'>;
  readonly match: { readonly phase: MatchPhase; readonly secondsLeft: number; readonly introSecondsLeft: number };
  readonly wetness: { readonly level: number; readonly isProtected: boolean };
  step(move: MoveInput, weapon: WeaponInput, dt: number): void;
  reset(): void;
  /** One step while a menu is open, if the match goes on without the player. */
  rest?(dt: number): void;
  /** Called once per picture. */
  frame?(dt: number): void;
}
