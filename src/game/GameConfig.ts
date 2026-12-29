import type { MovementConfig } from '../player/PlayerMovement';
import type { WetnessConfig } from '../player/PlayerWetness';
import { isStyleId, type StyleId } from '../style/VisualStyle';
import type { Triple } from '../utils/MathUtils';

/** Change this line to switch the game's default look. */
export const DEFAULT_STYLE: StyleId = 'cel';

/** `?style=cel` or `?style=toy` overrides the default, for comparing looks. */
export function resolveStyleId(search: string, chosen: StyleId | null = null): StyleId {
  const requested = new URLSearchParams(search).get('style');
  return isStyleId(requested) ? requested : (chosen ?? DEFAULT_STYLE);
}

/** Share of the normal speed while wading through a pool. */
export const WADING_SPEED = 0.6;

export const MATCH_CONFIG = {
  /** The last seconds are counted down with a sound. */
  countdownSeconds: 10,
};

export interface PlayerConfig {
  radius: number;
  height: number;
  eyeHeight: number;
  /** Degrees per pixel of mouse movement. */
  mouseSensitivity: number;
  movement: MovementConfig;
  wetness: WetnessConfig;
}

/**
 * How the weapon model sits in front of the camera. Small and close, so that it
 * stays inside the player's own radius and never pokes into walls.
 */
export const HELD_WEAPON = {
  position: [0.115, -0.092, -0.236],
  rotation: [2, 6, 0],
  scale: 0.27,
  /** Tip of the nozzle, relative to the camera. */
  muzzle: [0.104, -0.086, -0.341],
} as const satisfies Record<string, Triple | number>;

export const PLAYER_CONFIG: PlayerConfig = {
  radius: 0.35,
  height: 1.6,
  eyeHeight: 1.45,
  mouseSensitivity: 0.12,
  movement: {
    walkSpeed: 5,
    runSpeed: 8,
    groundAcceleration: 50,
    airAcceleration: 18,
    gravity: 20,
    jumpHeight: 1.25,
    maxFallSpeed: 30,
    coyoteTime: 0.1,
    jumpBuffer: 0.12,
  },
  wetness: { hitsNeeded: 14, dryDelay: 3, dryRate: 0.15, protectionTime: 3 },
};
