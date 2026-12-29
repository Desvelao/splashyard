import { beforeEach, describe, expect, it } from 'vitest';
import { PRACTICE } from '../../src/game-modes/modes';
import type { GameWorld } from '../../src/game/GameWorld';
import { WATER_PARK } from '../../src/maps/maps/waterPark';
import { createGame, type TestGame } from '../helpers';

describe('Water Park', () => {
  let game: TestGame;
  let world: GameWorld;
  const stand = (x: number, y: number, z: number, yaw: number): void => {
    world.player.teleport({ x, y, z });
    world.player.camera.set(yaw, 0);
  };
  const feet = () => world.player.movement.position;

  beforeEach(async () => {
    game = await createGame(WATER_PARK, PRACTICE, { bots: 0 });
    world = game.world;
  });

  it.each([[-2, 11.5, 90], [2, -11.5, -90]])('has a ramp up to the tower from x = %d', (x, z, yaw) => {
    stand(x, 0.05, z, yaw);
    game.run(2.2, { forward: 1 });
    expect(feet().y).toBeCloseTo(3, 1);
  });

  it('has slides that lead into the pools', () => {
    stand(-9, 3.05, 11.5, 0);
    game.run(2.2, { forward: 1 });
    expect(game.count('enteredWater')).toBe(1);
    expect(feet().y).toBeCloseTo(-1, 1);
  });

  it.each([[-5.5, 2, 180], [-12, -2, 0], [5.5, -2, 0], [12, 2, 180]])('has steps out of the water at x = %d', (x, z, yaw) => {
    stand(x, -0.9, z, yaw);
    game.run(0.5);
    expect(game.count('enteredWater')).toBe(1);
    game.run(2, { forward: 1 });
    expect(feet().y).toBeGreaterThan(-0.05);
  });

  it('has a bridge that keeps feet dry, and fountains that slow nobody', () => {
    let lowest = Infinity;
    const watch = () => (lowest = Math.min(lowest, feet().y));
    stand(0, 0.05, 5, 0);
    game.run(2, { forward: 1 }, {}, watch);
    expect(feet().z).toBeLessThan(-4);
    // Through a jet of water.
    stand(8.1, 0.1, 14, 0);
    game.run(1, { forward: 1 }, {}, watch);
    expect(feet().z).toBeLessThan(9.5);
    expect(lowest).toBeGreaterThan(-0.05);
    expect(game.count('enteredWater')).toBe(0);
  });
});
