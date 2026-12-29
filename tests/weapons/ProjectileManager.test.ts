import { beforeEach, describe, expect, it } from 'vitest';
import { HELD_WEAPON } from '../../src/game/GameConfig';
import { STEP } from '../../src/game/GameLoop';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { addSpread, aimFromMuzzle } from '../../src/weapons/aiming';
import type { RayHit, Shooter } from '../../src/weapons/Projectile';
import { ProjectileManager } from '../../src/weapons/ProjectileManager';
import { WATER_GUN } from '../../src/weapons/weapons/WaterGun';

const ORIGIN = { x: 0, y: 1.5, z: 0 };
const PLAYER: Shooter = { id: 'you', side: 'player' };
const FORWARD = { x: 0, y: 0, z: -1 };

describe('ProjectileManager', () => {
  let physics: PhysicsWorld;
  let projectiles: ProjectileManager;
  let hits: RayHit[];

  const run = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) projectiles.step(STEP);
  };

  beforeEach(async () => {
    physics = await PhysicsWorld.create();
    hits = [];
    projectiles = new ProjectileManager(physics.rayCast, { onHit: (hit) => void hits.push(hit) }, WATER_GUN);
  });

  it('flies forward in an arc', () => {
    projectiles.fire(WATER_GUN, ORIGIN, FORWARD, PLAYER);
    run(0.5);
    const { position } = projectiles.active[0]!;
    expect(position.z).toBeCloseTo(-WATER_GUN.projectileSpeed * 0.5, 1);
    expect(position.y).toBeCloseTo(1.5 - (WATER_GUN.projectileGravity * 0.5 ** 2) / 2, 1);
  });

  it('disappears after its lifetime without a hit', () => {
    projectiles.fire(WATER_GUN, ORIGIN, FORWARD, PLAYER);
    run(WATER_GUN.projectileLifetime + 0.1);
    expect(projectiles.active).toHaveLength(0);
    expect(hits).toHaveLength(0);
  });

  it('hits a surface once, with position and normal', () => {
    physics.addBox([4, 4, 1], [0, 1.5, -5.5]);
    physics.step(STEP);
    projectiles.fire(WATER_GUN, ORIGIN, FORWARD, PLAYER);
    run(1);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.point.z).toBeCloseTo(-5);
    expect(hits[0]!.normal.z).toBeCloseTo(1);
    expect(projectiles.active).toHaveLength(0);
  });

  it('does not skip over thin objects at high speed', () => {
    physics.addBox([4, 4, 0.01], [0, 1.5, -5.2]);
    physics.step(STEP);
    projectiles.fire({ ...WATER_GUN, projectileSpeed: 300 }, ORIGIN, FORWARD, PLAYER);
    run(0.1);
    expect(hits).toHaveLength(1);
  });

  it('passes through players and invisible barriers', () => {
    physics.createCharacter(0.35, 1.6, { x: 0, y: 0.5, z: -2 });
    physics.addBarrier([4, 4, 1], [0, 1.5, -4]);
    physics.step(STEP);
    projectiles.fire(WATER_GUN, ORIGIN, FORWARD, PLAYER);
    run(0.5);
    expect(hits).toHaveLength(0);
  });

  it('reuses projectiles, and drops shots beyond the pool size', () => {
    for (let i = 0; i < 1000; i++) projectiles.fire(WATER_GUN, ORIGIN, FORWARD, PLAYER);
    const count = projectiles.active.length;
    expect(count).toBeLessThan(1000);
    run(2);
    projectiles.fire(WATER_GUN, ORIGIN, FORWARD, PLAYER);
    expect(projectiles.active).toHaveLength(1);
    expect(projectiles.active[0]!.age).toBe(0);
  });
});

describe('aiming', () => {
  it.each([[0, 0], [130, -40], [-75, 60]])('goes from the muzzle to the crosshair point (yaw %i, pitch %i)', (yaw, pitch) => {
    // A hit 6 m along the view line, whatever the direction.
    const rayCast = (from: typeof ORIGIN, to: typeof ORIGIN): RayHit => {
      const t = 6 / Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
      const mix = (a: number, b: number): number => a + (b - a) * t;
      return { point: { x: mix(from.x, to.x), y: mix(from.y, to.y), z: mix(from.z, to.z) }, normal: FORWARD, bodyId: 0 };
    };
    const { origin, direction } = aimFromMuzzle({ eye: ORIGIN, yaw, pitch }, HELD_WEAPON.muzzle, 0, rayCast);
    const target = rayCast(ORIGIN, {
      x: -Math.sin((yaw * Math.PI) / 180) * Math.cos((pitch * Math.PI) / 180) * 40,
      y: 1.5 + Math.sin((pitch * Math.PI) / 180) * 40,
      z: -Math.cos((yaw * Math.PI) / 180) * Math.cos((pitch * Math.PI) / 180) * 40,
    }).point;
    const reach = Math.hypot(target.x - origin.x, target.y - origin.y, target.z - origin.z);
    expect(origin.x + direction.x * reach).toBeCloseTo(target.x);
    expect(origin.y + direction.y * reach).toBeCloseTo(target.y);
    expect(origin.z + direction.z * reach).toBeCloseTo(target.z);
  });

  it('keeps spread within the limit', () => {
    for (let i = 0; i < 200; i++) {
      const { x, y, z } = addSpread(FORWARD, 2, Math.random);
      expect(Math.hypot(x, y, z)).toBeCloseTo(1);
      expect((Math.acos(Math.min(1, -z)) * 180) / Math.PI).toBeLessThanOrEqual(2.001);
    }
  });
});
