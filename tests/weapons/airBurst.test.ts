import { beforeEach, describe, expect, it } from 'vitest';
import type { Hittable } from '../../src/combat/Hittable';
import { STEP } from '../../src/game/GameLoop';
import { GameWorld, type GameEvents } from '../../src/game/GameWorld';
import { TEAM_SPLASH } from '../../src/game-modes/modes';
import type { MapConfig } from '../../src/maps/MapConfig';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import type { RayHit } from '../../src/weapons/Projectile';
import type { WeaponConfig } from '../../src/weapons/WeaponConfig';
import { BUBBLE_GUN } from '../../src/weapons/weapons/BubbleGun';
import { CONFETTI_CANNON } from '../../src/weapons/weapons/ConfettiCannon';
import { seeded } from '../helpers';

/** How far a shot flies before it bursts. */
const FLIGHT = CONFETTI_CANNON.projectileSpeed * CONFETTI_CANNON.projectileLifetime;
/** High above everything, where shots cannot hit anything by accident. */
const HEIGHT = 30;

describe('shots that burst in the air', () => {
  let world: GameWorld;
  let physics: PhysicsWorld;
  let landed: Array<{ affected: readonly Hittable[]; leavesMark: boolean }>;
  let expired: number;
  let burstAt: number;

  const create = async (map: MapConfig): Promise<void> => {
    landed = [];
    expired = 0;
    const events = new Proxy({} as GameEvents, {
      get: (_, name) => (...values: unknown[]) => {
        if (name === 'projectileLanded') {
          landed.push({ affected: values[2] as Hittable[], leavesMark: values[3] as boolean });
          burstAt = -(values[0] as RayHit).point.z;
        }
        if (name === 'projectileExpired') expired++;
      },
    });
    const humans = [
      { id: 'a', name: 'A', color: 'toyRed', team: 'blue' },
      { id: 'b', name: 'B', color: 'toyBlue', team: 'orange' },
      { id: 'c', name: 'C', color: 'toyBlue', team: 'blue' },
    ] as const;
    physics = await PhysicsWorld.create();
    world = new GameWorld(map, TEAM_SPLASH, physics, events, { bots: 0, matchSeconds: 60, humans }, seeded(7));
  };

  /**
   * Fires along -z from x = 0. The others are at the given places beside its
   * path, normally 1.5 metres beside the place where the confetti bursts.
   */
  const shoot = (weapon: WeaponConfig, { b = 1.5, c = -1.5, away = FLIGHT } = {}): void => {
    // The world stands still: only shots move, so nobody falls down.
    for (const { sim, wetness } of world.humans) {
      // Nobody is protected any more after the start.
      wetness.step(60);
      const x = { a: 20, b, c }[sim.competitor.id]!;
      sim.controller.movement.teleport({ x, y: HEIGHT - 0.8, z: -away });
      sim.updateBody();
    }
    // Shots find bodies in their new places only after a step.
    physics.step(STEP);
    world.projectiles.fire(weapon, { x: 0, y: HEIGHT, z: 0 }, { x: 0, y: 0, z: -1 }, { id: 'a', side: 'blue' });
    for (let i = 0; i < Math.ceil(weapon.projectileLifetime / STEP) + 2; i++) world.projectiles.step(STEP);
  };
  const wetness = (id: string): number => world.humans.find(({ sim }) => sim.competitor.id === id)!.wetness.level;

  beforeEach(() => create(PLAYGROUND));

  it('confetti reaches an opponent it does not touch, but nobody of the own team', () => {
    shoot(CONFETTI_CANNON);
    expect(wetness('b')).toBeGreaterThan(0);
    expect(wetness('c')).toBe(0);
    expect(wetness('a')).toBe(0);
    expect(landed).toHaveLength(1);
    expect(landed[0]!.affected).toHaveLength(1);
    expect(landed[0]!.leavesMark).toBe(false);
    expect(expired).toBe(0);
  });

  it('walls block confetti', async () => {
    shoot(CONFETTI_CANNON);
    expect(wetness('b')).toBeGreaterThan(0);
    const wall = { shape: 'box', size: [0.2, 6, 6], position: [0.8, HEIGHT, -FLIGHT], color: 'wood' } as const;
    await create({ ...PLAYGROUND, pieces: [...PLAYGROUND.pieces, wall] });
    shoot(CONFETTI_CANNON);
    expect(wetness('b')).toBe(0);
    expect(landed).toHaveLength(1);
  });

  it('bubbles still do nothing', () => {
    // As far as the confetti, so that somebody would be near enough.
    shoot({ ...BUBBLE_GUN, projectileSpeed: CONFETTI_CANNON.projectileSpeed, projectileLifetime: CONFETTI_CANNON.projectileLifetime });
    expect(wetness('b')).toBe(0);
    expect(landed).toHaveLength(0);
    expect(expired).toBe(1);
  });

  it('nothing is left to mark in the air, not even for paint', () => {
    shoot({ ...CONFETTI_CANNON, effects: [...CONFETTI_CANNON.effects, { type: 'mark', radius: 0.4, seconds: 5 }], projectileLifetime: 0.1 });
    expect(landed).toEqual([{ affected: [], leavesMark: false }]);
  });

  describe('confetti that passes somebody on its way', () => {
    it('bursts beside an opponent', () => {
      shoot(CONFETTI_CANNON, { b: 1, c: 20, away: 4 });
      expect(wetness('b')).toBeGreaterThan(0);
      expect(landed).toHaveLength(1);
      expect(burstAt).toBeCloseTo(4, 1);
    });

    it('flies on past the own team, and past opponents too far away', () => {
      shoot(CONFETTI_CANNON, { b: 2.5, c: -1, away: 4 });
      expect(wetness('b')).toBe(0);
      expect(wetness('c')).toBe(0);
      expect(burstAt).toBeGreaterThan(FLIGHT - 1);
    });

    it('flies on past an opponent behind a wall', async () => {
      const wall = { shape: 'box', size: [0.1, 6, 6], position: [0.4, HEIGHT, -4], color: 'wood' } as const;
      await create({ ...PLAYGROUND, pieces: [...PLAYGROUND.pieces, wall] });
      shoot(CONFETTI_CANNON, { b: 1, c: 20, away: 4 });
      expect(wetness('b')).toBe(0);
      expect(burstAt).toBeGreaterThan(FLIGHT - 1);
    });

    it('still hits directly, which is stronger', async () => {
      shoot(CONFETTI_CANNON, { b: 1, c: 20, away: 4 });
      const beside = wetness('b');
      await create(PLAYGROUND);
      shoot(CONFETTI_CANNON, { b: 0, c: 20, away: 4 });
      expect(wetness('b')).toBeGreaterThan(beside);
      expect(burstAt).toBeLessThan(3.8);
    });

    it('only bursts early if the weapon says so', () => {
      shoot({ ...CONFETTI_CANNON, burstsNear: undefined }, { b: 1, c: 20, away: 4 });
      expect(wetness('b')).toBe(0);
      expect(burstAt).toBeGreaterThan(FLIGHT - 1);
    });
  });
});
