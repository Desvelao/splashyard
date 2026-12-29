import { beforeEach, describe, expect, it } from 'vitest';
import { PRACTICE } from '../../src/game-modes/modes';
import type { GameWorld } from '../../src/game/GameWorld';
import { SPACE_STATION } from '../../src/maps/maps/spaceStation';
import { createGame, type TestGame } from '../helpers';

describe('Space Station', () => {
  let game: TestGame;
  let world: GameWorld;
  const stand = (x: number, y: number, z: number, yaw: number): void => {
    world.player.teleport({ x, y, z });
    world.player.camera.set(yaw, 0);
  };
  const feet = () => world.player.movement.position;

  beforeEach(async () => {
    game = await createGame(SPACE_STATION, PRACTICE, { bots: 0 });
    world = game.world;
  });

  it('has a rocket to walk under', () => {
    stand(0, 0.05, 7, 0);
    game.run(2.8, { forward: 1 });
    expect(feet().z).toBeLessThan(-5);
  });

  it('has a ramp onto the hangar', () => {
    stand(14.2, 0.05, 34.5, 90);
    game.run(2.1, { forward: 1 });
    expect(feet().y).toBeCloseTo(3, 1);
  });

  it.each([[-26.6, 14.6, 90], [-17.6, 14.4, -90], [-9.6, 34.5, -90]])('has a moon jump at %d, %d that leads up', (x, z, yaw) => {
    stand(x, 1, z, yaw);
    game.run(0.3);
    expect(game.count('bounced')).toBe(1);
    game.run(1, { forward: 0.75 });
    game.run(0.5);
    expect(feet().y).toBeCloseTo(3, 1);
  });

  it.each([[20, 22, 0], [-9, 22.4, 90]])('has a tunnel that is open on both sides, from %d, %d', (x, z, yaw) => {
    stand(x, 0.05, z, yaw);
    game.run(2.2, { forward: 1 });
    expect(Math.hypot(feet().x - x, feet().z - z)).toBeGreaterThan(9.5);
  });
});
