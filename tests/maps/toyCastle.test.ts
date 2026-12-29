import { beforeEach, describe, expect, it } from 'vitest';
import { PRACTICE } from '../../src/game-modes/modes';
import type { GameWorld } from '../../src/game/GameWorld';
import { TOY_CASTLE } from '../../src/maps/maps/toyCastle';
import { createGame, type TestGame } from '../helpers';

describe('Toy Castle', () => {
  let game: TestGame;
  let world: GameWorld;
  const stand = (x: number, y: number, z: number, yaw: number): void => {
    world.player.teleport({ x, y, z });
    world.player.camera.set(yaw, 0);
  };
  const feet = () => world.player.movement.position;

  beforeEach(async () => {
    game = await createGame(TOY_CASTLE, PRACTICE, { bots: 0 });
    world = game.world;
  });

  it('has a ramp onto the wall, which can be walked across the gate', () => {
    stand(-2.4, 0.05, 23.6, 90);
    game.run(2.4, { forward: 1 });
    expect(feet().y).toBeCloseTo(3, 1);
    stand(-9.2, 3.05, 22.1, -90);
    game.run(3, { forward: 1 });
    expect(feet().x).toBeGreaterThan(4);
    expect(feet().y).toBeCloseTo(3, 1);
  });

  it('has a cushion that bounces people onto the wall', () => {
    stand(7.4, 1, 25.2, 0);
    game.run(0.3);
    expect(game.count('bounced')).toBe(1);
    game.run(1, { forward: 0.75 });
    game.run(0.5);
    expect(feet().y).toBeCloseTo(3, 1);
  });

  it.each([[0, 26, 0, 8], [14, 20, 0, 8], [-14, 20, 0, 8]])('has a dry way out of the castle or past it at x = %d', (x, z, yaw, seconds) => {
    let lowest = Infinity;
    stand(x, 0.05, z, yaw);
    game.run(seconds / 3, { forward: 1 }, {}, () => (lowest = Math.min(lowest, feet().y)));
    expect(feet().z).toBeLessThan(13.5);
    expect(lowest).toBeGreaterThan(-0.05);
  });

  it.each([[9.4, -90], [-9.4, 90]])('has a gate in the side at x = %d', (x, yaw) => {
    stand(x, 0.05, 29, yaw);
    game.run(1.2, { forward: 1 });
    expect(Math.abs(feet().x)).toBeGreaterThan(14);
  });

  it.each([[17, -90], [-17, 90]])('has a way out of the moat at x = %d', (x, yaw) => {
    stand(x, -0.9, 15.5, yaw);
    game.run(0.3);
    expect(game.count('enteredWater')).toBe(1);
    game.run(2.2, { forward: 1 });
    expect(feet().y).toBeGreaterThan(-0.05);
  });
});
