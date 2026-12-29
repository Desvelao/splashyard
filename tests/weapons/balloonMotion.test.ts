import { describe, expect, it } from 'vitest';
import { NEXT_BALLOON, roundColor, throwMotion } from '../../src/weapons/balloonMotion';
import { WATER_BALLOON } from '../../src/weapons/weapons/WaterBalloon';
import { WATER_GUN } from '../../src/weapons/weapons/WaterGun';

describe('throwing', () => {
  it('begins at rest and is over before the next throw', () => {
    for (const time of [0, 1 / WATER_BALLOON.fireRate, Infinity]) {
      expect(throwMotion(time).down).toBeCloseTo(0);
      expect(throwMotion(time).pitch).toBeCloseTo(0);
    }
  });

  it('never moves up or raises the tip, and hides the hand while it takes the next balloon', () => {
    for (let time = 0; time < 1; time += 0.01) {
      expect(throwMotion(time).down).toBeGreaterThanOrEqual(0);
      expect(throwMotion(time).pitch).toBeLessThanOrEqual(1e-9);
    }
    expect(throwMotion(NEXT_BALLOON).down).toBeGreaterThan(0.19);
  });
});

it('colours take turns only where they should', () => {
  const colors = [4, 3, 2, 1].map((round) => roundColor(WATER_BALLOON, round));
  expect(colors).toEqual(['toyRed', 'toyYellow', 'toyPurple', 'toyRed']);
  expect(roundColor(WATER_GUN, 5)).toBeUndefined();
});
