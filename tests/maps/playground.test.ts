import { beforeEach, describe, expect, it } from 'vitest';
import { PLAYER_CONFIG } from '../../src/game/GameConfig';
import { STEP } from '../../src/game/GameLoop';
import { addMapColliders } from '../../src/maps/mapColliders';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { PlayerController } from '../../src/player/PlayerController';

const SPAWN = PLAYGROUND.spawns[0]!;
const NONE = { forward: 0, right: 0, run: false, jump: false };

describe('playground map', () => {
  let physics: PhysicsWorld;
  let player: PlayerController;

  /** Walks in a direction (yaw) from a point, and returns where the player ends up. */
  const walk = (from: [number, number, number], yaw: number, seconds: number, extra = {}) => {
    player.teleport({ x: from[0], y: from[1], z: from[2] });
    player.camera.set(yaw, 0);
    for (let t = 0; t < seconds; t += STEP) {
      player.step({ ...NONE, forward: 1, ...extra }, STEP);
      physics.step(STEP);
    }
    return player.movement.position;
  };

  beforeEach(async () => {
    physics = await PhysicsWorld.create();
    addMapColliders(PLAYGROUND, physics);
    player = new PlayerController(physics, PLAYGROUND.bounds, PLAYER_CONFIG, () => player.spawn(SPAWN));
    player.spawn(SPAWN);
    physics.step(STEP);
  });

  it('spawns the player on the ground with room to move', () => {
    const start = { ...player.movement.position };
    for (let i = 0; i < 60; i++) player.step(NONE, STEP);
    expect(player.movement.isGrounded).toBe(true);
    expect(player.movement.position.x).toBeCloseTo(start.x, 1);
    expect(player.movement.position.y).toBeCloseTo(0, 1);
  });

  it('lets the player walk up the ramp onto the tower', () => {
    expect(walk([0, 0.05, 9], 0, 2).y).toBeCloseTo(2.4, 1);
  });

  it('lets the player go down the slide', () => {
    const end = walk([0, 2.45, 0], -90, 1.8);
    expect(end.x).toBeGreaterThan(6.4);
    expect(end.y).toBeCloseTo(0, 1);
  });

  it('links the low platform to the tower with a ramp and a bridge', () => {
    expect(walk([-9, 0.05, 6.5], 0, 1.3).y).toBeCloseTo(1.2, 1);
    expect(walk([-9, 1.25, 0], -90, 1.7).y).toBeCloseTo(2.4, 1);
  });

  it('lets the player walk through the tunnel and step into the sandbox', () => {
    expect(walk([2, 0.05, -12], -90, 2.4).x).toBeGreaterThan(12);
    const inSand = walk([10, 0.05, 12.5], 0, 1.1);
    expect(inSand.z).toBeLessThan(10);
    expect(inSand.y).toBeCloseTo(0.1, 1);
  });

  it.each([0, 90, 180, 270])('keeps a running, jumping player inside the fence (yaw %i)', (yaw) => {
    const end = walk([15, 0.05, 1], yaw, 6, { run: true, jump: true });
    expect(Math.abs(end.x)).toBeLessThan(20);
    expect(Math.abs(end.z)).toBeLessThan(20);
  });

  it('returns the player to the spawn point when out of bounds', () => {
    player.teleport({ x: 100, y: 0, z: 0 });
    player.step(NONE, STEP);
    expect(player.movement.position).toEqual({ x: 4, y: 0.05, z: 15 });
    expect(player.camera.yaw).toBe(SPAWN.yaw);
  });
});
