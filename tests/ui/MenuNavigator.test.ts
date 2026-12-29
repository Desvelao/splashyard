import { expect, it } from 'vitest';
import { distanceTowards, type Spot } from '../../src/ui/MenuNavigator';

const at = (left: number, top: number, width = 100, height = 40): Spot => ({ left, top, right: left + width, bottom: top + height });
const DOWN = { x: 0, y: 1 };
const RIGHT = { x: 1, y: 0 };

it('finds neighbours in the direction', () => {
  const from = at(0, 0);
  expect(distanceTowards(from, at(0, 50), DOWN)).toBe(10);
  expect(distanceTowards(from, at(0, 50), RIGHT)).toBeNull();
  expect(distanceTowards(from, at(110, 0), RIGHT)).toBe(10);
  expect(distanceTowards(from, at(110, 0), { x: -1, y: 0 })).toBeNull();
  expect(distanceTowards(at(0, 50), from, { x: 0, y: -1 })).toBe(10);
});

it('prefers the same column to something nearer beside it', () => {
  const from = at(0, 0);
  expect(distanceTowards(from, at(0, 80), DOWN)!).toBeLessThan(distanceTowards(from, at(150, 45), DOWN)!);
});
