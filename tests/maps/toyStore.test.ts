import { beforeEach, describe, expect, it } from 'vitest';
import { PRACTICE } from '../../src/game-modes/modes';
import type { GameWorld } from '../../src/game/GameWorld';
import { TOY_STORE } from '../../src/maps/maps/toyStore';
import { createGame, type TestGame } from '../helpers';

describe('Toy Store', () => {
  let game: TestGame;
  let world: GameWorld;
  const stand = (x: number, y: number, z: number, yaw: number): void => {
    world.player.teleport({ x, y, z });
    world.player.camera.set(yaw, 0);
  };
  const feet = () => world.player.movement.position;

  beforeEach(async () => {
    game = await createGame(TOY_STORE, PRACTICE, { bots: 0 });
    world = game.world;
  });

  it('has a ramp up to the highest block', () => {
    stand(14, 0.05, 16, 0);
    game.run(2.2, { forward: 1 });
    expect(feet().y).toBeCloseTo(3, 1);
  });

  it('has blocks that can be climbed by jumping', () => {
    stand(9, 0.05, 8.6, -90);
    game.run(0.2);
    for (const top of [1, 2, 3]) {
      game.run(1 / 60, { forward: 1, jump: true });
      game.run(0.75, { forward: 0.6 });
      game.run(0.3);
      expect(feet().y).toBeCloseTo(top, 1);
    }
  });

  it.each([-8.5, -12.5, -17])('has a free aisle at x = %d', (x) => {
    stand(x, 0.05, 10.4, 0);
    game.run(2, { forward: 1 });
    expect(feet().z).toBeLessThan(1);
  });

  it('has shelves and walls that stop people and shots', () => {
    stand(-4.8, 0.05, 5.5, 90);
    game.run(1, { forward: 1 });
    expect(feet().x).toBeGreaterThan(-6);
    stand(17, 0.05, 0, -90);
    let farthest = 0;
    game.run(1.5, {}, { trigger: true }, () => {
      for (const { position } of world.projectiles.active) farthest = Math.max(farthest, position.x);
    });
    expect(farthest).toBeGreaterThan(18);
    expect(farthest).toBeLessThanOrEqual(19.1);
  });
});
