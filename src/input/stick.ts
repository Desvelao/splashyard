import type { MoveInput } from '../player/PlayerMovement';

/** Shares of the stick's radius: below the first nothing happens, beyond the second the player runs. */
const DEAD = 0.25;
const RUN = 0.85;
const EIGHTH = Math.PI / 4;

/**
 * Turns the finger's distance from the middle of the stick into one of eight
 * directions, the same ones that keys have. The game server knows no others.
 * `y` grows downwards, as on the screen.
 */
export function stickToMove(x: number, y: number, radius: number): Pick<MoveInput, 'forward' | 'right' | 'run'> {
  const share = Math.hypot(x, y) / radius;
  if (share < DEAD) return { forward: 0, right: 0, run: false };
  // 0 is ahead, and every step is 45 degrees to the right.
  const step = Math.round(Math.atan2(x, -y) / EIGHTH) * EIGHTH;
  return { forward: Math.round(Math.cos(step)), right: Math.round(Math.sin(step)), run: share > RUN };
}
