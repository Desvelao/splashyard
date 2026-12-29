import { describe, expect, it } from 'vitest';
import { reloadMotion } from '../../src/weapons/reloadMotion';
import { WATER_BALLOON } from '../../src/weapons/weapons/WaterBalloon';
import { PLAYER_WEAPONS } from '../../src/weapons/weapons';

const MOMENTS = Array.from({ length: 201 }, (_, i) => i / 200);
const MODELS = [...PLAYER_WEAPONS.map(({ model }) => model), 'something-new'];

describe.each(MODELS)('refilling: %s', (model) => {
  it.each([0, 1])('is at rest at %d', (progress) => {
    const { parts, filled, ...whole } = reloadMotion(model, progress);
    for (const [name, value] of Object.entries(whole)) expect(value, name).toBeCloseTo(0);
    for (const [name, { offset, turn, scale }] of Object.entries(parts)) {
      for (const value of [...offset, ...turn]) expect(value, name).toBeCloseTo(0);
      expect(scale, name).toBeCloseTo(1);
    }
    for (const [name, value] of Object.entries(filled)) expect(value, name).toBeCloseTo(progress);
  });

  it('only ever adds liquid', () => {
    const last: Record<string, number> = {};
    for (const progress of MOMENTS) {
      for (const [name, value] of Object.entries(reloadMotion(model, progress).filled)) {
        expect(value, name).toBeGreaterThanOrEqual(last[name] ?? 0);
        expect(value, name).toBeLessThanOrEqual(1);
        last[name] = value;
      }
    }
  });

  it('never moves up or forwards, and all numbers are valid', () => {
    for (const progress of MOMENTS) {
      const { parts, down, back, pitch, yaw, roll } = reloadMotion(model, progress);
      expect(down).toBeGreaterThanOrEqual(-1e-9);
      expect(back).toBeGreaterThanOrEqual(-1e-9);
      const numbers = [pitch, yaw, roll, ...Object.values(parts).flatMap(({ offset, turn, scale }) => [...offset, ...turn, scale])];
      expect(numbers.every(Number.isFinite)).toBe(true);
      for (const { scale } of Object.values(parts)) expect(scale).toBeGreaterThanOrEqual(0);
    }
  });
});

it('every weapon refills in its own way', () => {
  const movements = MODELS.map((model) => JSON.stringify(MOMENTS.map((progress) => reloadMotion(model, progress))));
  expect(new Set(movements).size).toBe(MODELS.length);
  expect(new Set(PLAYER_WEAPONS.map(({ reloadSound }) => reloadSound)).size).toBe(PLAYER_WEAPONS.length);
});

it('refills one balloon for the hand and the others as spare ones', () => {
  expect(Object.keys(reloadMotion('water-balloon', 1).filled)).toHaveLength(WATER_BALLOON.ammoCapacity - 1);
});
