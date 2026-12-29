import { describe, expect, it } from 'vitest';
import { FallenDarts, floatingOn, type FloorFinder } from '../../src/effects/FallenDarts';
import type { Vec3 } from '../../src/utils/MathUtils';

const RADIUS = 0.045;
const flat: FloorFinder = ({ y }, reach) => (y >= 0 && y - reach <= 0 ? 0 : null);

describe('FallenDarts', () => {
  const create = (isClear: (from: Vec3, to: Vec3) => boolean = () => true, floor = flat) => new FallenDarts(isClear, floor, () => 0.4);
  /** Hits a wall in the north from the south. */
  const hitWall = (darts: FallenDarts, point = { x: 0, y: 1.5, z: 0 }): void =>
    darts.add(point, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -38 }, 'toyBlue', RADIUS, 6);
  const run = (darts: FallenDarts, seconds: number): void => {
    for (let i = 0; i < Math.round(seconds * 60); i++) darts.step(1 / 60);
  };

  it('bounce off a wall, and come to rest flat on the ground nearby', () => {
    const darts = create();
    hitWall(darts);
    run(darts, 0.1);
    expect(darts.active[0]!.position.z).toBeGreaterThan(0.1);
    run(darts, 2);
    const { position, pitch, resting } = darts.active[0]!;
    expect(resting).toBe(true);
    expect(pitch).toBe(0);
    expect(position.y).toBeCloseTo(RADIUS);
    expect(position.z).toBeLessThan(3);
  });

  it('do not go through a wall behind', () => {
    const darts = create((_, to) => to.z < 0.5);
    hitWall(darts);
    run(darts, 2);
    expect(darts.active[0]!.position.z).toBeLessThan(0.5);
    expect(darts.active[0]!.resting).toBe(true);
  });

  it('float on water, but lie on what stands in it', () => {
    const pools = [{ min: [-5, -5], max: [5, 5], surface: -0.15 }] as const;
    const bottom: FloorFinder = ({ x, y }, reach) => {
      const height = x > 2 ? 0.1 : -1;
      return y >= height && y - reach <= height ? height : null;
    };
    const darts = create(undefined, floatingOn(pools, bottom));
    hitWall(darts);
    hitWall(darts, { x: 3, y: 1.5, z: 0 });
    run(darts, 3);
    expect(darts.active.map(({ position }) => position.y).sort()).toEqual([expect.closeTo(-0.15 + RADIUS), expect.closeTo(0.1 + RADIUS)]);
  });

  it('shrink and disappear, and the oldest one makes room', () => {
    const darts = create();
    hitWall(darts, { x: 99, y: 1, z: 0 });
    run(darts, 1);
    for (let i = 0; i < 40; i++) hitWall(darts);
    expect(darts.active).toHaveLength(40);
    expect(darts.active.some(({ position }) => position.x === 99)).toBe(false);
    run(darts, 5.75);
    expect(darts.size(darts.active[0]!)).toBeCloseTo(0.5, 1);
    run(darts, 0.3);
    expect(darts.active).toHaveLength(0);
  });
});
