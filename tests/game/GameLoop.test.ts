import { describe, expect, it } from 'vitest';
import { GameLoop, STEP } from '../../src/game/GameLoop';

describe('GameLoop', () => {
  it.each([30, 60, 144])('simulates the same time at %i frames per second', (fps) => {
    let steps = 0;
    const loop = new GameLoop(() => steps++);
    for (let i = 0; i < fps * 2; i++) loop.advance(1 / fps);
    expect(Math.abs(steps - 120)).toBeLessThanOrEqual(1);
  });

  it('does not try to catch up after a long stall', () => {
    let steps = 0;
    new GameLoop(() => steps++).advance(10);
    expect(steps * STEP).toBeLessThanOrEqual(0.1);
  });
});
