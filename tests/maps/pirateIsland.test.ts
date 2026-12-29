import { beforeEach, describe, expect, it } from 'vitest';
import { PRACTICE } from '../../src/game-modes/modes';
import type { GameWorld } from '../../src/game/GameWorld';
import { PIRATE_ISLAND } from '../../src/maps/maps/pirateIsland';
import { createGame, type TestGame } from '../helpers';

describe('Pirate Island', () => {
  let game: TestGame;
  let world: GameWorld;
  const stand = (x: number, y: number, z: number, yaw: number): void => {
    world.player.teleport({ x, y, z });
    world.player.camera.set(yaw, 0);
  };
  const feet = () => world.player.movement.position;

  beforeEach(async () => {
    game = await createGame(PIRATE_ISLAND, PRACTICE, { bots: 0 });
    world = game.world;
  });

  it.each([[12.2, 3.4, 90], [-12.2, -3.4, -90], [-3.4, 12.2, 0], [3.4, -12.2, 180]])('has a ramp up the hill from %d, %d', (x, z, yaw) => {
    stand(x, 0.05, z, yaw);
    game.run(2, { forward: 1 });
    expect(feet().y).toBeCloseTo(3, 1);
  });

  it.each([[0, 7, 0], [7, 0, 90]])('has a cave that is open on both sides, from %d, %d', (x, z, yaw) => {
    stand(x, 0.05, z, yaw);
    game.run(3, { forward: 1 });
    expect(Math.min(feet().x, feet().z)).toBeLessThan(-6);
    expect(feet().y).toBeLessThan(0.1);
  });

  it.each([[3.7, 25.4, 180], [-3.7, -25.4, 0]])('has a gangplank up to the ship at x = %d', (x, z, yaw) => {
    stand(x, 0.05, z, yaw);
    game.run(1.7, { forward: 1 });
    expect(feet().y).toBeCloseTo(2, 1);
  });

  it('has a drum that bounces people onto the stern', () => {
    stand(-8.6, 1, 32.4, -90);
    game.run(0.3);
    expect(game.count('bounced')).toBe(1);
    game.run(1.1, { forward: 0.7 });
    game.run(0.5);
    expect(feet().y).toBeCloseTo(3, 1);
  });

  it('has bridges that keep feet dry', () => {
    let lowest = Infinity;
    stand(17, 0.05, 18, 0);
    game.run(3, { forward: 1 }, {}, () => (lowest = Math.min(lowest, feet().y)));
    expect(feet().z).toBeLessThan(4.5);
    expect(lowest).toBeGreaterThan(-0.05);
    expect(game.count('enteredWater')).toBe(0);
  });

  it.each([[13, 10.5, 90], [24, 10, -90], [21.5, 9.6, 0], [13, 11.4, 180]])('has a way out of the water from %d, %d', (x, z, yaw) => {
    stand(x, -0.9, z, yaw);
    game.run(0.3);
    expect(game.count('enteredWater')).toBe(1);
    game.run(2.2, { forward: 1 });
    expect(feet().y).toBeGreaterThan(-0.05);
  });
});
