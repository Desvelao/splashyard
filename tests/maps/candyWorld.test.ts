import { beforeEach, describe, expect, it } from 'vitest';
import { PRACTICE } from '../../src/game-modes/modes';
import type { GameWorld } from '../../src/game/GameWorld';
import { CANDY_WORLD } from '../../src/maps/maps/candyWorld';
import { createGame, type TestGame } from '../helpers';

describe('Candy World', () => {
  let game: TestGame;
  let world: GameWorld;
  const stand = (x: number, y: number, z: number, yaw: number): void => {
    world.player.teleport({ x, y, z });
    world.player.camera.set(yaw, 0);
  };
  const feet = () => world.player.movement.position;

  beforeEach(async () => {
    game = await createGame(CANDY_WORLD, PRACTICE, { bots: 0 });
    world = game.world;
  });

  it('has a wafer up to the top of the cake', () => {
    stand(-1, 0.05, 10.5, -90);
    game.run(2, { forward: 1 });
    expect(feet().y).toBeCloseTo(2.6, 1);
  });

  it.each([['cake', 5.3, 180, 2.5], ['roof of the house', -5.3, 0, 2.3]])('a marshmallow leads to the %s', (_, z, yaw, height) => {
    stand(Math.sign(z) * 10, 1.1, z, yaw);
    game.run(0.3);
    expect(game.count('bounced')).toBe(1);
    game.run(1.4, { forward: 1 });
    expect(feet().y).toBeGreaterThan(height);
    expect(world.player.movement.isGrounded).toBe(true);
  });

  it.each([[-13, 1.5, 180], [-5.5, 3.5, 0], [5.5, -3.5, 180], [13, -1.5, 0]])('has steps out of the river at %d', (x, z, yaw) => {
    stand(x, -0.9, z, yaw);
    game.run(0.5);
    expect(game.count('enteredWater')).toBe(1);
    game.run(2.2, { forward: 1 });
    expect(feet().y).toBeGreaterThan(-0.05);
  });

  it('has bridges that keep feet dry, and shots stop at the chocolate', () => {
    for (const [x, z, yaw] of [[0, 6, 0], [-9, 6, 0], [9, -6, 180]] as const) {
      stand(x, 0.05, z, yaw);
      let lowest = Infinity;
      game.run(1.8, { forward: 1 }, {}, () => (lowest = Math.min(lowest, feet().y)));
      expect(lowest).toBeGreaterThan(-0.05);
      expect(Math.abs(feet().z - z)).toBeGreaterThan(5);
    }
    expect(game.count('enteredWater')).toBe(0);
    stand(-5.5, 0.05, 5.6, 0);
    world.player.camera.set(0, -35);
    let lowest = Infinity;
    game.run(1, {}, { trigger: true }, () => {
      for (const { position } of world.projectiles.active) lowest = Math.min(lowest, position.y);
    });
    expect(lowest).toBeGreaterThan(-0.2);
  });

  it('lets people walk through the gingerbread house', () => {
    stand(-10, 0.05, -14.6, 180);
    game.run(1.7, { forward: 1 });
    expect(feet().z).toBeGreaterThan(-8.2);
  });
});
