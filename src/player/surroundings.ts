import { PLAYER_CONFIG, WADING_SPEED } from '../game/GameConfig';
import type { MapConfig } from '../maps/MapConfig';
import type { PlayerMovement } from './PlayerMovement';

/** Trampolines and pools. Call after every movement step. */
export function useSurroundings(
  map: MapConfig,
  movement: PlayerMovement,
): { bounced: boolean; enteredWater: boolean } {
  const { x, y, z } = movement.position;
  const pad = movement.isGrounded
    ? map.trampolines?.find(
        ({ position, radius }) =>
          Math.hypot(position[0] - x, position[2] - z) < radius && Math.abs(position[1] - y) < 0.15,
      )
    : undefined;
  if (pad) movement.launch(Math.sqrt(2 * PLAYER_CONFIG.movement.gravity * pad.height));

  const wasInWater = movement.speedFactor < 1;
  const inWater =
    map.pools?.some(
      ({ min, max, surface }) => x > min[0] && x < max[0] && z > min[1] && z < max[1] && y < surface - 0.1,
    ) ?? false;
  movement.speedFactor = inWater ? WADING_SPEED : 1;
  return { bounced: pad !== undefined, enteredWater: inWater && !wasInWater };
}
