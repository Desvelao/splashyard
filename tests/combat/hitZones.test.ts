import { describe, expect, it } from 'vitest';
import type { Hit, Hittable } from '../../src/combat/Hittable';
import { zoneOf } from '../../src/combat/hitZones';
import { resolveImpact } from '../../src/combat/resolveImpact';
import { SPLASH_BATTLE } from '../../src/game-modes/modes';
import type { GameWorld } from '../../src/game/GameWorld';
import { STEP } from '../../src/game/GameLoop';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import type { Projectile } from '../../src/weapons/Projectile';
import { WEAPONS_BY_ID } from '../../src/weapons/weapons';
import { createGame } from '../helpers';
import { Loopback } from '../net/loopback';

const FEET = { x: 3, y: 2, z: -5 };

describe('the zone of a hit', () => {
  it('depends on the height', () => {
    const at = (height: number) => zoneOf({ x: 3, y: 2 + height, z: -4.65 }, { x: 0, y: 0, z: -20 }, FEET);
    expect([0, 0.3, 0.4, 0.9, 1, 1.5].map(at)).toEqual(['legs', 'legs', 'body', 'body', 'head', 'head']);
  });

  it('is an arm beside the body, from every direction', () => {
    for (let angle = 0; angle < 360; angle += 30) {
      const [x, z] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
      const at = (beside: number, height = 0.7) =>
        zoneOf({ x: 3 - x * 0.2 - z * beside, y: 2 + height, z: -5 - z * 0.2 + x * beside }, { x: x * 20, y: -3, z: z * 20 }, FEET);
      expect([-0.34, -0.2, 0, 0.2, 0.34].map((beside) => at(beside))).toEqual(['arms', 'body', 'body', 'body', 'arms']);
      expect(at(0.34, 1.1)).toBe('head');
      expect(at(0.34, 0.2)).toBe('legs');
    }
  });

  it('is known for shots straight down', () => {
    expect(zoneOf({ x: 3, y: 3.4, z: -5 }, { x: 0, y: -9, z: 0 }, FEET)).toBe('head');
    expect(zoneOf({ x: 3.3, y: 2.7, z: -5 }, { x: 0, y: -9, z: 0 }, FEET)).toBe('body');
  });
});

describe('the power of a hit', () => {
  /** Power that reaches a character, or something without zones, and somebody 1 m beside it. */
  const powers = (weaponId: string, height: number, hitZones?: boolean, hasFeet = true): number[] => {
    const weapon = WEAPONS_BY_ID.get(weaponId)!;
    const thing = (x: number): Hittable & { hits: Hit[] } => {
      const hits: Hit[] = [];
      return {
        side: 'other', isDown: false, hits,
        centre: (out) => Object.assign(out, { x, y: 0.7, z: 0 }),
        ...(hasFeet ? { feet: () => ({ x, y: 0, z: 0 }) } : {}),
        takeHit: (hit) => void hits.push(hit),
      };
    };
    const things = [thing(0), thing(1)];
    const projectile: Projectile = {
      position: { x: 0, y: height, z: 0.35 }, velocity: { x: 0, y: 0, z: -20 }, age: 0,
      weapon, color: 'white', shooter: { id: 'me', side: 'mine' }, charge: 1,
    };
    const registry = new Map(things.map((one, i) => [i + 1, one]));
    resolveImpact({ point: projectile.position, normal: { x: 0, y: 0, z: 1 }, bodyId: 1 }, projectile, registry, () => true, hitZones);
    return things.map(({ hits }) => (hits[0]?.power ?? 0) / weapon.power);
  };

  it('depends on the zone only if the match wants that', () => {
    const at = (hitZones?: boolean) => [1.2, 0.7, 0.2].map((height) => powers('water-gun', height, hitZones)[0]);
    expect(at(true)).toEqual([1.5, 1, 0.75]);
    expect(at(false)).toEqual([1, 1, 1]);
    expect(at()).toEqual([1, 1, 1]);
  });

  it('does not change what splashes over from nearby', () => {
    const [direct, beside] = powers('water-balloon', 1.2, true);
    expect(direct).toBe(1.5);
    expect(beside).toBeGreaterThan(0);
    expect(beside).toBe(powers('water-balloon', 1.2, false)[1]);
  });

  it('stays the same for balloons and ducks', () => {
    expect(powers('water-gun', 1.2, true, false)[0]).toBe(1);
  });
});

describe('in a match', () => {
  /** One drop from the left of somebody, who stands at `feet`. */
  const splash = (world: GameWorld, feet: { x: number; y: number; z: number }, height: number, by: string): void => {
    const origin = { x: feet.x + 0.8, y: feet.y + height, z: feet.z };
    world.projectiles.fire(WEAPONS_BY_ID.get('water-gun')!, origin, { x: -1, y: 0, z: 0 }, { id: by, side: 'test' });
    for (let i = 0; i < 6; i++) world.projectiles.step(STEP);
  };

  it('people and bots get wetter from a hit on the head', async () => {
    for (const hitZones of [true, false]) {
      const wetness = async (height: number) => {
        const { world, run } = await createGame(PLAYGROUND, SPLASH_BATTLE, { bots: 1, hitZones });
        run(3.5);
        const bot = world.bots.bots[0]!;
        const before = [world.wetness.level, bot.soaked];
        splash(world, world.player.movement.position, height, bot.competitor.id);
        splash(world, bot.position, height, world.you.id);
        return [(world.wetness.level - before[0]!) * 14, (bot.soaked - before[1]!) * 16];
      };
      const [head, legs] = [await wetness(1.15), await wetness(0.2)];
      for (const power of head) expect(power).toBeCloseTo(hitZones ? 1.5 : 1);
      for (const power of legs) expect(power).toBeCloseTo(hitZones ? 0.75 : 1);
    }
  });

  it('the server follows the choice of the room', async () => {
    for (const hitZones of [true, false]) {
      const link = await Loopback.create(PLAYGROUND, SPLASH_BATTLE, 2, { hitZones });
      link.begin();
      link.run(4);
      const world = link.server['world'];
      splash(world, world.humans[1]!.sim.controller.movement.position, 1.15, 'p1');
      link.run(0.2);
      expect(link.players[1]!.world.wetness.level * 14).toBeCloseTo(hitZones ? 1.5 : 1, 1);
    }
  });
});
