import { describe, expect, it } from 'vitest';
import { bandPose, nextBallSize, SLING, slingPull, spareBalls, STRETCH } from '../../src/weapons/slingMotion';

describe('the slingshot', () => {
  it('follows the pull, snaps past its place and comes to rest', () => {
    expect(slingPull(0, Infinity, 1)).toBe(0);
    expect(slingPull(0.5, Infinity, 1)).toBe(0.5);
    expect(slingPull(0, 0, 0.7)).toBeCloseTo(0.7);
    const swing = Array.from({ length: 100 }, (_, i) => slingPull(0, i / 100, 1));
    expect(Math.min(...swing)).toBeLessThan(-0.2);
    // The pouch never reaches the fork.
    expect(SLING.pouchZ + STRETCH * Math.min(...swing)).toBeGreaterThan(SLING.forkZ + 0.05);
    expect(Math.abs(swing.at(-1)!)).toBe(0);
  });

  it.each([-1, 1])('keeps both ends of the band in place (side %d)', (side) => {
    for (const pull of [-0.4, 0, 0.5, 1]) {
      const { x, z, turn, length } = bandPose(side, pull);
      const angle = (turn * Math.PI) / 180;
      const [dx, dz] = [(Math.sin(angle) * length) / 2, (Math.cos(angle) * length) / 2];
      expect(x - dx).toBeCloseTo(side * SLING.forkX);
      expect(z - dz).toBeCloseTo(SLING.forkZ);
      expect(x + dx).toBeCloseTo(side * SLING.pouchX);
      expect(z + dz).toBeCloseTo(SLING.pouchZ + STRETCH * pull);
    }
  });

  it('shows one spare ball for three shots, besides the one in the pouch', () => {
    const shown = Array.from({ length: 13 }, (_, ammo) => spareBalls(ammo, 12, 4));
    expect(shown).toEqual([0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4]);
  });

  it('puts the next ball into the pouch after a moment', () => {
    expect([0, 0.1, 0.3, Infinity].map(nextBallSize)).toEqual([0, 0, 1, 1]);
  });
});
