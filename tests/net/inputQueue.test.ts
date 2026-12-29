import { describe, expect, it } from 'vitest';
import { InputQueue } from '../../server/InputQueue';
import type { InputFrame } from '../../src/net/protocol';

const frames = (count: number): InputFrame[] => Array.from({ length: count }, () => [0, 0, 0, -1, 0]);

/** The numbers of all frames that are used in so many steps. */
function run(queue: InputQueue, steps: number): number[] {
  return Array.from({ length: steps }, () => queue.take().map(({ number }) => number)).flat();
}

describe('input waiting on the server', () => {
  it('does not stay behind after more came at once than can be caught up', () => {
    const queue = new InputQueue();
    // A second of silence, then all of it at once.
    run(queue, 60);
    for (let first = 0; first < 60; first += 2) queue.add({ first, frames: frames(2) });
    const used = run(queue, 20);
    expect(used.at(-1)).toBe(59);
    expect(queue.lastFrame).toBe(59);
    // Only the oldest were given up, and everything after them is used in order.
    expect(used).toEqual(Array.from({ length: used.length }, (_, i) => 60 - used.length + i));
    expect(used.length).toBeGreaterThanOrEqual(30);
  });

  it('keeps the numbers of waiting frames when there is a gap behind them', () => {
    const queue = new InputQueue();
    run(queue, 2);
    queue.add({ first: 0, frames: frames(4) });
    queue.add({ first: 10, frames: frames(2) });
    expect(queue.nextFrame).toBe(12);
    expect(run(queue, 8)).toEqual([0, 1, 2, 3, 10, 11]);
  });

  it('goes on from the next number after input was thrown away', () => {
    const queue = new InputQueue();
    queue.add({ first: 0, frames: frames(3) });
    queue.clear();
    expect([queue.lastFrame, queue.nextFrame]).toEqual([2, 3]);
  });
});
