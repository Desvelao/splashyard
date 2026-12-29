import { describe, expect, it } from 'vitest';
import { stickToMove } from '../../src/input/stick';

describe('the stick', () => {
  it('knows eight directions, like the keys', () => {
    const directions = [
      [0, -50, 1, 0], [40, -40, 1, 1], [50, 0, 0, 1], [40, 40, -1, 1],
      [0, 50, -1, 0], [-40, 40, -1, -1], [-50, 0, 0, -1], [-40, -40, 1, -1],
    ] as const;
    for (const [x, y, forward, right] of directions) {
      expect(stickToMove(x, y, 100), `${x}, ${y}`).toEqual({ forward, right, run: false });
      // A thumb is never exact.
      expect(stickToMove(x + 8, y + 5, 100), `about ${x}, ${y}`).toMatchObject({ forward, right });
    }
  });

  it('ignores a resting thumb, and runs when pushed far', () => {
    expect(stickToMove(10, 10, 100)).toEqual({ forward: 0, right: 0, run: false });
    expect(stickToMove(0, -80, 100).run).toBe(false);
    expect(stickToMove(0, -90, 100).run).toBe(true);
    expect(stickToMove(300, 0, 100)).toEqual({ forward: 0, right: 1, run: true });
  });
});
