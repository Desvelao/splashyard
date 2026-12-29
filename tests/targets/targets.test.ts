import { beforeEach, describe, expect, it } from 'vitest';
import type { Hit, HitRegistry } from '../../src/combat/Hittable';
import { resolveImpact } from '../../src/combat/resolveImpact';
import { STEP } from '../../src/game/GameLoop';
import { addMapColliders } from '../../src/maps/mapColliders';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { Target } from '../../src/targets/Target';
import { TARGETS, type TargetPlacement } from '../../src/targets/TargetConfig';
import { TargetManager } from '../../src/targets/TargetManager';
import type { Projectile, RayHit } from '../../src/weapons/Projectile';
import { ProjectileManager } from '../../src/weapons/ProjectileManager';
import { WATER_GUN } from '../../src/weapons/weapons/WaterGun';
import { ALL_MAPS } from '../maps/allMaps';

const BALLOON: TargetPlacement = { kind: 'balloon', color: 'toyRed', position: [0, 1.5, -5] };
const MOVING: TargetPlacement = { ...BALLOON, motion: { offset: [4, 0, 0], period: 2 } };
const HIT: Hit = { by: 'you', power: 1 };
const at = (target: Target) => target.position({ x: 0, y: 0, z: 0 });

describe('Target', () => {
  const advance = (target: Target, seconds: number): void => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) target.step(STEP);
  };
  const takeDown = (target: Target): void => {
    while (!target.isDown) target.takeHit(HIT);
  };

  it('goes down after the configured number of hits', () => {
    const target = new Target(BALLOON);
    for (let i = 1; i < TARGETS.balloon.hitsNeeded; i++) target.takeHit(HIT);
    expect(target.isDown).toBe(false);
    target.takeHit(HIT);
    expect(target.isDown).toBe(true);
  });

  it('ignores hits while down', () => {
    let downs = 0;
    const target = new Target(BALLOON, () => downs++);
    takeDown(target);
    for (let i = 0; i < 50; i++) target.takeHit(HIT);
    expect(downs).toBe(1);
  });

  it('comes back dry after the delay', () => {
    const target = new Target(BALLOON);
    takeDown(target);
    advance(target, TARGETS.balloon.respawnDelay - 0.1);
    expect(target.isDown).toBe(true);
    advance(target, 0.2);
    expect(target.isDown).toBe(false);
    expect(target.soaked).toBe(0);
  });

  it('glides to its end point and back, and waits while down', () => {
    const target = new Target(MOVING);
    advance(target, 1);
    expect(at(target).x).toBeCloseTo(4, 1);
    advance(target, 0.5);
    takeDown(target);
    const { x } = at(target);
    advance(target, 1);
    expect(at(target).x).toBe(x);
  });

  it('gives extra points for moving targets', () => {
    expect(new Target(MOVING).points).toBeGreaterThan(new Target(BALLOON).points);
  });
});

describe('TargetManager', () => {
  let physics: PhysicsWorld;
  let points: number;

  beforeEach(async () => {
    physics = await PhysicsWorld.create();
    points = 0;
  });

  /** Sprays straight ahead for a while and returns the targets. */
  const spray = (placement: TargetPlacement, seconds: number): TargetManager => {
    const registry: HitRegistry = new Map();
    const targets = new TargetManager([placement], physics, registry, (target) => (points += target.points));
    const onHit = (hit: RayHit, projectile: Projectile) =>
      void resolveImpact(hit, projectile, registry, physics.isClear);
    const projectiles = new ProjectileManager(physics.rayCast, { onHit }, WATER_GUN);
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      if (i % 3 === 0) projectiles.fire(WATER_GUN, { x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: -1 }, { id: 'you', side: 'player' });
      targets.step(STEP);
      projectiles.step(STEP);
      physics.step(STEP);
    }
    return targets;
  };

  it('scores once when water takes a target down', () => {
    const { targets } = spray(BALLOON, 2);
    expect(targets[0]!.isDown).toBe(true);
    expect(points).toBe(TARGETS.balloon.points);
  });

  it('scores again after the target has come back', () => {
    spray(BALLOON, TARGETS.balloon.respawnDelay + 2);
    expect(points).toBe(TARGETS.balloon.points * 2);
  });

  it('does not score for shots that hit something else', () => {
    physics.addBox([4, 4, 0.2], [0, 1.5, -3]);
    const { targets } = spray(BALLOON, 2);
    expect(targets[0]!.soaked).toBe(0);
    expect(points).toBe(0);
  });

  it('moves the hit shape with the target', () => {
    const registry: HitRegistry = new Map();
    const targets = new TargetManager([MOVING], physics, registry, () => {});
    for (let i = 0; i < 60; i++) {
      targets.step(STEP);
      physics.step(STEP);
    }
    const cast = (x: number) => physics.rayCast({ x, y: 1.5, z: 0 }, { x, y: 1.5, z: -10 });
    expect(cast(0)).toBeNull();
    expect(registry.get(cast(4)!.bodyId)).toBe(targets.targets[0]);
  });

  it('lets players walk through targets', () => {
    new TargetManager([{ kind: 'duck', color: 'toyRed', position: [0, 0, -1] }], physics, new Map(), () => {});
    const player = physics.createCharacter(0.35, 1.6, { x: 0, y: 0, z: 0 });
    physics.step(STEP);
    for (let i = 0; i < 20; i++) player.move({ x: 0, y: 0, z: -0.1 });
    expect(player.position.z).toBeCloseTo(-2, 1);
  });
});

describe.each(ALL_MAPS)('$name targets', (map) => {
  it('never touch the scenery along their whole path', async () => {
    const physics = await PhysicsWorld.create();
    addMapColliders(map, physics);
    physics.step(STEP);
    for (const placement of map.targets) {
      const target = new Target(placement);
      const { radius, centreY } = target.config.hitShape;
      for (let t = 0; t < (placement.motion?.period ?? STEP); t += 0.1) {
        const { x, y, z } = at(target);
        const centre = { x, y: y + centreY, z };
        for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
          const edge = { x: x + Math.cos(angle) * radius, y: centre.y, z: z + Math.sin(angle) * radius };
          expect(physics.rayCast(centre, edge), `${placement.kind} at ${placement.position}`).toBeNull();
        }
        for (let i = 0; i < 6; i++) target.step(STEP);
      }
    }
  });
});
