import { describe, expect, it } from 'vitest';
import { PRACTICE, SPLASH_BATTLE, TERRITORY_CONTROL } from '../../src/game-modes/modes';
import type { MapConfig } from '../../src/maps/MapConfig';
import { MAPS } from '../../src/maps/maps';
import { BACKYARD } from '../../src/maps/maps/backyard';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { chooseSpawn } from '../../src/maps/spawns';
import type { Triple } from '../../src/utils/MathUtils';
import { createGame } from '../helpers';
import { ALL_MAPS } from './allMaps';

/** Metres from the centre to the invisible walls. */
const halfOf = (map: MapConfig): number => Math.max(...map.barriers.map(({ position: [x] }) => x)) - 0.4;

describe('map list', () => {
  it('loads every map on its own, with matching texts', async () => {
    for (const { id, name, description, load } of MAPS) {
      expect(await load()).toMatchObject({ id, name, description });
    }
  });
});

describe.each(ALL_MAPS)('$name', (map) => {
  it('has valid spawn points for both teams', async () => {
    const { world, run } = await createGame(map, PRACTICE, { bots: 0 });
    for (const team of ['blue', 'orange']) {
      expect(map.spawns.filter((spawn) => spawn.team === team).length).toBeGreaterThanOrEqual(3);
    }
    for (const spawn of map.spawns) {
      world.player.spawn(spawn);
      run(0.5);
      const { movement } = world.player;
      const [x, , z] = spawn.position;
      // Stands on the ground, and nothing pushed the player away.
      expect(movement.isGrounded).toBe(true);
      expect(Math.hypot(movement.position.x - x, movement.position.z - z)).toBeLessThan(0.05);
      expect(Math.abs(movement.position.y)).toBeLessThan(0.1);
      // Room to walk where the spawn point looks.
      run(0.5, { forward: 1 });
      expect(Math.hypot(movement.position.x - x, movement.position.z - z)).toBeGreaterThan(1.5);
    }
  });

  it('has spawn points, waypoints and areas that bots can all reach', async () => {
    const { world } = await createGame(map, PRACTICE, { bots: 0 });
    const { nav } = world;
    const seen = new Set([0]);
    for (const node of seen) for (const link of nav.links[node]!) seen.add(link);
    const lost = nav.points.filter((_, i) => !seen.has(i));
    expect(lost).toEqual([]);
  });

  it('has flags and a duck on free ground, equally far from both bases', async () => {
    const { world, run } = await createGame(map, PRACTICE, { bots: 0 });
    const { nav } = world;
    const { flags, duck } = map;
    for (const [x, y, z] of [flags.blue, flags.orange, duck]) {
      world.player.teleport({ x, y: y + 0.15, z });
      run(0.5);
      const { position, isGrounded } = world.player.movement;
      expect(isGrounded).toBe(true);
      expect(Math.hypot(position.x - x, position.z - z)).toBeLessThan(0.05);
    }
    /** Length of the way that bots take. */
    const way = (from: Triple, to: Triple): number => {
      const index = ([x, y, z]: Triple) => nav.nearest({ x, y, z });
      let length = 0;
      for (let at = index(from), hops = 0; at !== index(to); hops++) {
        expect(hops).toBeLessThan(30);
        const next = nav.next(at, index(to));
        length += Math.hypot(nav.points[at]!.x - nav.points[next]!.x, nav.points[at]!.z - nav.points[next]!.z);
        at = next;
      }
      return length;
    };
    const share = way(flags.blue, duck) / way(flags.orange, duck);
    expect(share).toBeGreaterThan(0.85);
    expect(share).toBeLessThan(1.18);
    // Each base is where its team starts.
    for (const team of ['blue', 'orange'] as const) {
      const own = map.spawns.filter((spawn) => spawn.team === team);
      const [x, , z] = flags[team];
      expect(Math.min(...own.map(({ position }) => Math.hypot(position[0] - x, position[2] - z)))).toBeLessThan(6);
    }
  });

  it('has five areas of similar size, equally far from both bases', async () => {
    const { world } = await createGame(map, TERRITORY_CONTROL, { bots: 0 });
    const territory = world.territory!;
    expect(territory.zones).toHaveLength(5);
    territory.zones.forEach((zone, i) => {
      const tiles = territory.tiles.filter((tile) => tile.zone === i);
      expect(tiles.length, zone.name).toBeGreaterThanOrEqual(20);
    });
    const base = (team: string): number => {
      const spawns = map.spawns.filter((spawn) => spawn.team === team);
      const total = map.zones.map(({ centre: [x, z] }) =>
        Math.min(...spawns.map(({ position }) => Math.hypot(position[0] - x, position[2] - z))),
      );
      return total.reduce((sum, distance) => sum + distance, 0);
    };
    expect(base('blue') / base('orange')).toBeGreaterThan(0.8);
    expect(base('blue') / base('orange')).toBeLessThan(1.25);
  });

  it('lets bots walk everywhere without getting stuck or falling in', async () => {
    const { world, run } = await createGame(map, { ...PRACTICE, targets: true }, { bots: 5, matchSeconds: 1200 });
    world.wetness.reset();
    const still = world.bots.bots.map(() => 0);
    const visited = new Set<number>();
    // Big maps have more ways to walk.
    run(halfOf(map) > 20 ? 600 : 180, {}, {}, () => {
      world.bots.bots.forEach((bot, i) => {
        const { position, velocity } = bot.movement;
        // Rarely, the physics engine snaps a bot up to 25 cm into flat ground, from where it rises again.
        expect(position.y).toBeGreaterThan(-0.3);
        const waiting = bot.phase !== 'walk' || Math.hypot(velocity.x, velocity.z) > 0.3;
        still[i] = waiting ? 0 : still[i]! + 1;
        expect(still[i], JSON.stringify(position)).toBeLessThan(240);
        world.nav.points.forEach((point, p) => {
          if (Math.hypot(point.x - position.x, point.z - position.z) < 1) visited.add(p);
        });
      });
    });
    expect(visited.size).toBeGreaterThan(world.nav.points.length * 0.7);
  });

  it('keeps the player inside', async () => {
    const { world, run } = await createGame(map, PRACTICE, { bots: 0 });
    for (const yaw of [0, 60, 120, 180, 240, 300]) {
      world.player.camera.set(yaw, 0);
      run(6, { forward: 1, run: true, jump: true });
      const { x, y, z } = world.player.movement.position;
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(halfOf(map) + 1);
      expect(y).toBeGreaterThan(-1.1);
    }
  });
});

it.each(ALL_MAPS.filter((map) => map !== PLAYGROUND && map !== BACKYARD))('$name is the same for both teams', ({ spawns, zones, waypoints, flags, trampolines = [], pools = [] }) => {
  const places = (points: ReadonlyArray<readonly [number, number]>, sign: number): string[] =>
    points.map(([x, z]) => `${(x * sign + 0).toFixed(2)},${(z * sign + 0).toFixed(2)}`).sort();
  const from = (team: string) => spawns.filter((spawn) => spawn.team === team).map(({ position: [x, , z] }) => [x, z] as const);
  expect(places(from('blue'), 1)).toEqual(places(from('orange'), -1));
  for (const points of [
    zones.map(({ centre }) => centre),
    waypoints.map(([x, , z]) => [x, z] as const),
    Object.values(flags).map(([x, , z]) => [x, z] as const),
    trampolines.map(({ position: [x, , z] }) => [x, z] as const),
    pools.map(({ min, max }) => [min[0] + max[0], min[1] + max[1]] as const),
  ]) {
    expect(places(points, 1)).toEqual(places(points, -1));
  }
});

describe('Backyard features', () => {
  const start = () => createGame(BACKYARD, PRACTICE, { bots: 0 });

  it('trampoline: bounces the player high enough to reach the treehouse', async () => {
    const { world, run, count } = await start();
    world.player.teleport({ x: -3.6, y: 1, z: -8 });
    world.player.camera.set(90, 0);
    let highest = 0;
    run(0.3);
    expect(count('bounced')).toBe(1);
    // Steers towards the treehouse while in the air.
    run(2, { forward: 1 }, {}, () => (highest = Math.max(highest, world.player.movement.position.y)));
    expect(highest).toBeGreaterThan(3.5);
    expect(world.player.movement.position.y).toBeCloseTo(3, 1);
  });

  it('treehouse: has a ramp', async () => {
    const { world, run } = await start();
    world.player.teleport({ x: -9, y: 0.05, z: 4.5 });
    world.player.camera.set(0, 0);
    run(2.3, { forward: 1 });
    expect(world.player.movement.position.y).toBeCloseTo(3, 1);
  });

  it('pool: is wet, slow, and has steps to get out', async () => {
    const { world, run, count } = await start();
    world.player.teleport({ x: 5, y: -0.9, z: 0 });
    world.player.camera.set(180, 0);
    run(0.5);
    expect(count('enteredWater')).toBe(1);
    run(0.3, { forward: 1 });
    expect(Math.hypot(world.player.movement.velocity.x, world.player.movement.velocity.z)).toBeLessThan(3.5);
    run(2, { forward: 1 });
    expect(world.player.movement.position.y).toBeGreaterThan(-0.05);
    expect(world.player.movement.position.z).toBeGreaterThan(3.5);
  });

  it('pool: can be left by jumping, and stops shots at the surface', async () => {
    const { world, run } = await start();
    world.player.teleport({ x: 7, y: -0.9, z: -2.5 });
    world.player.camera.set(0, 0);
    for (let i = 0; i < 3; i++) {
      run(1 / 60, { forward: 1, jump: true });
      run(0.8, { forward: 1 });
    }
    expect(world.player.movement.position.z).toBeLessThan(-3.5);
    world.player.teleport({ x: 7, y: 0.05, z: -5 });
    world.player.camera.set(180, -35);
    let lowest = Infinity;
    run(1, {}, { trigger: true }, () => {
      for (const { position } of world.projectiles.active) lowest = Math.min(lowest, position.y);
    });
    expect(lowest).toBeGreaterThan(-0.2);
  });

  it('shed: can be entered', async () => {
    const { world, run } = await start();
    world.player.teleport({ x: 12, y: 0.05, z: -6.5 });
    world.player.camera.set(0, 0);
    run(1.2, { forward: 1 });
    expect(world.player.movement.position.z).toBeLessThan(-10.5);
  });
});

describe('Playground features', () => {
  it('climbing frame: can be climbed by jumping', async () => {
    const { world, run } = await createGame(PLAYGROUND, PRACTICE, { bots: 0 });
    const climb = (yaw: number): void => {
      world.player.camera.set(yaw, 0);
      run(1 / 60, { forward: 1, jump: true });
      run(0.75, { forward: 0.6 });
      run(0.3);
    };
    world.player.teleport({ x: 16, y: 0.05, z: -3.7 });
    run(0.2);
    climb(0);
    expect(world.player.movement.position.y).toBeCloseTo(1, 1);
    climb(0);
    expect(world.player.movement.position.y).toBeCloseTo(2, 1);
    climb(-90);
    expect(world.player.movement.position.y).toBeCloseTo(3, 1);
  });
});

describe('chooseSpawn', () => {
  const { spawns } = PLAYGROUND;
  const at = (i: number) => ({ x: spawns[i]!.position[0], y: 0, z: spawns[i]!.position[2] });

  it('uses the base of the team', () => {
    for (const random of [0, 0.5, 0.99]) {
      expect(spawns[chooseSpawn(spawns, 'orange', [], [], () => random)]!.team).toBe('orange');
    }
  });

  it('keeps away from opponents, and does not stack friends', () => {
    for (const random of [0, 0.3, 0.6, 0.99]) {
      const chosen = at(chooseSpawn(spawns, null, [at(0)], [at(5)], () => random));
      expect(Math.hypot(chosen.x - at(0).x, chosen.z - at(0).z)).toBeGreaterThanOrEqual(9);
      expect(chosen).not.toEqual(at(5));
    }
  });

  it('still finds a place when opponents are everywhere', () => {
    const everywhere = spawns.map((_, i) => at(i));
    expect(spawns[chooseSpawn(spawns, 'blue', everywhere, [], () => 0.5)]).toBeDefined();
  });

  it('is used by all modes', async () => {
    const { world } = await createGame(BACKYARD, SPLASH_BATTLE);
    const { position } = world.player.movement;
    expect(BACKYARD.spawns.some((spawn) => spawn.position[0] === position.x && spawn.position[2] === position.z)).toBe(true);
  });
});
