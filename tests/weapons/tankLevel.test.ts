import { describe, expect, it } from 'vitest';
import { liquidGeometry, type LiquidShape } from '../../src/style/liquidGeometry';
import { tankColor, tankFill } from '../../src/weapons/tankLevel';
import { PAINT_BLASTER } from '../../src/weapons/weapons/PaintBlaster';
import { WATER_GUN } from '../../src/weapons/weapons/WaterGun';

describe('tank levels', () => {
  it('follows the ammunition with a single tank', () => {
    expect([1, 0.5, 0.01, 0].map((level) => tankFill(level, 0, 1))).toEqual([1, 0.5, 0.01, 0]);
  });

  it('empties three pots one after another', () => {
    const pots = (shots: number): number[] => [0, 1, 2].map((i) => tankFill(shots / 30, i, 3));
    const expected: Array<[number, number[]]> = [
      [30, [1, 1, 1]], [25, [1, 1, 0.5]], [20, [1, 1, 0]], [15, [1, 0.5, 0]], [10, [1, 0, 0]], [1, [0.1, 0, 0]], [0, [0, 0, 0]],
    ];
    for (const [shots, fills] of expected) {
      pots(shots).forEach((fill, i) => expect(fill, `${shots} shots, pot ${i + 1}`).toBeCloseTo(fills[i]!));
    }
    // Not even a trace is left at the boundaries.
    expect(pots(20)[2]).toBe(0);
    expect(pots(10)[1]).toBe(0);
    expect(pots(1)[0]).toBeGreaterThan(0);
  });
});

const SHAPES: LiquidShape[] = [{ type: 'ball', radius: 0.5 }, { type: 'cylinder', radius: 0.3, height: 1 }];

describe('the colour of a shot', () => {
  it('is that of the pot whose level goes down', () => {
    const { ammoCapacity, tankColors } = PAINT_BLASTER;
    const count = tankColors!.length;
    for (let round = ammoCapacity; round > 0; round--) {
      const fills = (rounds: number): number[] => tankColors!.map((_, i) => tankFill(rounds / ammoCapacity, i, count));
      const [before, after] = [fills(round), fills(round - 1)];
      const used = before.findIndex((fill, i) => fill - after[i]! > 1e-6);
      expect(tankColor(PAINT_BLASTER, round), `shot ${round}`).toBe(tankColors![used]);
    }
  });

  it('is not decided by weapons without coloured tanks', () => expect(tankColor(WATER_GUN, 5)).toBeUndefined());
});

describe.each(SHAPES)('liquid in a $type', (shape) => {
  it.each([1 / 32, 0.25, 0.5, 0.9, 1])('has a flat surface at %d', (fill) => {
    const { positions, normals, indices } = liquidGeometry(shape, fill);
    expect([...positions, ...normals].every(Number.isFinite)).toBe(true);
    const heights = positions.filter((_, i) => i % 3 === 1);
    expect(Math.max(...heights)).toBeCloseTo(fill - 0.5);
    expect(Math.min(...heights)).toBeCloseTo(-0.5);

    // Every triangle faces the way its normals point.
    const at = (list: number[], i: number): number[] => list.slice(i * 3, i * 3 + 3);
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(positions, indices[i + k]!)) as [number[], number[], number[]];
      const u = b.map((v, k) => v - a[k]!);
      const v = c.map((w, k) => w - a[k]!);
      const cross = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const normal = at(normals, indices[i]!);
      expect(cross.reduce((sum, value, k) => sum + value * normal[k]!, 0)).toBeGreaterThanOrEqual(-1e-9);
    }
  });
});
